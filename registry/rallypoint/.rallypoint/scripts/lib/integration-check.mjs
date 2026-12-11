// The merger's last gate: does the pull request still work once it is
// combined with what the integration branch holds *now*?
//
// A pull request is reviewed and refereed at its own head. That head was cut
// from an integration tip that may be several merges old by the time a merger
// reaches it, and two changes that are each green alone can be red together —
// a test stub missing an export that a newly reachable import graph needs, say.
// Nothing in the loop looked at that combination before it landed, so the
// first thing to run it was every worker's referee on the next claim, and the
// whole swarm stalled red until a fix merged.
//
// This module builds that combination locally — the current integration tip
// with the pull request head merged in, in a throwaway worktree — runs the
// adopter's check command on it, and decides:
//
// - **Pass** — the combination is what will land, and it is green. A branch
//   that is merely *behind* the integration branch may merge as it is: the
//   approve verdict stays bound to the head SHA it was recorded against, and
//   that head is exactly what merges, so no rebase and no re-review round is
//   owed for being behind. `--merge` then merges with
//   `--match-head-commit <head>` and records the verified integration SHA in
//   the merge commit and in a PR comment.
// - **Conflict or fail** — the merger does not merge. It hands the pull
//   request to the fixer: `status:changes-requested` on the pull request and
//   its authoring issue, and a comment carrying the failing output.
//
// What this never does is *grant* anything. It runs after `review.mjs check`
// has already established an independent approve at the head, it never writes
// or removes `review:approved` (`review.mjs` is the only writer of that
// label), and it never records a verdict. A pass is necessary for a merge,
// never sufficient. The independent-review guarantee is unchanged.
//
// Every call to `gh`, `git` and the check runner is injected, so the decision
// is testable against a fixture repository and a fake `gh`.

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";

import { branchIssue } from "../provenance.mjs";
import { parseVerdicts } from "../verdicts.mjs";

// Exit codes are a public interface: `roles/merger.md` branches on them. Keep
// them in sync with the table there and in docs/AGENT_LOOP.md.
export const EXIT = {
  ok: 0, // the combined result passed (and, with --merge, merged)
  usage: 1,
  conflict: 2, // the head does not merge cleanly into the integration tip — handed off
  failed: 3, // the combined result failed the check — handed off
  inconclusive: 4, // could not establish a result (fetch, worktree, setup, GitHub) — nothing handed off
  moved: 5, // the head or the integration tip moved while checking — re-run
  untested: 6, // merges cleanly, but no check command is configured
};

// Exit codes for `--clear-hand-off`, the fixer's step.
export const CLEAR_EXIT = {
  cleared: 0,
  usage: 1,
  kept: 2, // nothing to clear, or the label is still owed (see `handOffCleared`)
  inconclusive: 4,
};

/** Stamped into every record comment, so the newest one can be found again. */
export const MARKER = "rallypoint:integration-check";

const DEFAULT_TIMEOUT_SECONDS = 1800;
const TAIL_LINES = 40;

/**
 * @typedef {{ name: string, command: string }} Check
 * @typedef {{ setup: string | null, checks: Check[], timeoutSeconds: number, source: string }} Plan
 */

const isCommand = (value) => typeof value === "string" && value.trim() !== "";

/**
 * Validates the optional `integrationCheck` block of `.rallypoint/config.json`.
 * Absent is valid: the check then falls back to the Swarm referee's `checks`.
 *
 * @param {unknown} block
 * @returns {string[]}
 */
export const validateIntegrationCheck = (block) => {
  if (block === undefined) return [];
  if (typeof block !== "object" || block === null || Array.isArray(block)) {
    return ["`integrationCheck` must be an object when present."];
  }
  const problems = [];
  const { command, setup, timeoutSeconds } = /** @type {Record<string, unknown>} */ (block);
  const commands = Array.isArray(command) ? command : [command];
  if (commands.length === 0 || !commands.every(isCommand)) {
    problems.push("`integrationCheck.command` must be a non-empty command or a non-empty list of them.");
  }
  if (setup !== undefined && !isCommand(setup)) {
    problems.push("`integrationCheck.setup` must be a non-empty command when present.");
  }
  if (timeoutSeconds !== undefined && !(Number.isFinite(timeoutSeconds) && Number(timeoutSeconds) > 0)) {
    problems.push("`integrationCheck.timeoutSeconds` must be a positive number when present.");
  }
  return problems;
};

/**
 * Which commands judge the combined result, in precedence order:
 *
 * 1. `--command` on the command line (repeatable), for a one-off run;
 * 2. `integrationCheck` in `.rallypoint/config.json`, the adopter's test command;
 * 3. the Swarm referee in `.rallypoint/swarm.json`, when its measure runs in
 *    `checks` mode — the same commands every worker's referee already runs.
 *
 * A `score`-mode referee is not reused: a score needs a baseline to mean
 * anything, and "the integration tip" is not a baseline a candidate must beat.
 * `review` mode has nothing to run. Either way, with nothing configured the
 * result is `untested`, never a guessed `npm test`.
 *
 * @param {{ overrides?: string[], config?: any, swarm?: any }} input
 * @returns {Plan | null}
 */
export const resolvePlan = ({ overrides = [], config = {}, swarm = null }) => {
  const block = config?.integrationCheck;
  const timeoutSeconds = Number(block?.timeoutSeconds ?? swarm?.measure?.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS);
  if (overrides.length) {
    return {
      setup: isCommand(block?.setup) ? block.setup : null,
      checks: overrides.map((command, index) => ({ name: `command ${index + 1}`, command })),
      timeoutSeconds,
      source: "--command",
    };
  }
  if (block && validateIntegrationCheck(block).length === 0) {
    const commands = Array.isArray(block.command) ? block.command : [block.command];
    return {
      setup: block.setup ?? null,
      checks: commands.map((command, index) => ({
        name: commands.length === 1 ? "integrationCheck" : `integrationCheck ${index + 1}`,
        command,
      })),
      timeoutSeconds,
      source: ".rallypoint/config.json integrationCheck",
    };
  }
  const measure = swarm?.measure;
  if (measure?.mode === "checks" && Array.isArray(measure.checks)) {
    const checks = measure.checks.filter((check) => check?.name && isCommand(check?.command));
    if (checks.length) {
      return {
        setup: isCommand(measure.setup) ? measure.setup : null,
        checks: checks.map(({ name, command }) => ({ name, command })),
        timeoutSeconds,
        source: ".rallypoint/swarm.json referee checks",
      };
    }
  }
  return null;
};

/** The last `count` non-empty-trailing lines of a command's output. */
export const tail = (text, count = TAIL_LINES) => {
  const lines = String(text ?? "").replace(/\s+$/u, "").split(/\r?\n/);
  return lines.slice(-count).join("\n");
};

/** A code fence longer than any backtick run inside `text`, so output cannot close it early. */
const fence = (text) => {
  const longest = Math.max(2, ...[...String(text).matchAll(/`+/g)].map((match) => match[0].length));
  return "`".repeat(longest + 1);
};

/**
 * The machine-readable record, as an HTML comment so it renders invisibly.
 *
 * @param {{ result: string, pr: number|string, head: string, branch: string, integration: string, merge?: string|null }} record
 */
export const recordBlock = ({ result, pr, head, branch, integration, merge = null }) =>
  [
    `<!-- ${MARKER}`,
    `pr: ${pr}`,
    `result: ${result}`,
    `head: ${head}`,
    `integration: ${branch}@${integration}`,
    ...(merge ? [`merge: ${merge}`] : []),
    "-->",
  ].join("\n");

/**
 * The trailer the merge commit carries, so the verified integration SHA is on
 * the integration branch's own history, not only on the pull request.
 */
export const mergeTrailer = ({ branch, integration, head }) =>
  `Integration-Verified: ${branch}@${integration} (head ${head})`;

/**
 * The comment body for one outcome.
 *
 * @param {{
 *   outcome: { result: "pass"|"fail"|"conflict"|"untested", checks?: any[], conflicts?: string[] },
 *   pr: number|string, head: string, branch: string, integration: string, merge?: string|null,
 *   source?: string|null,
 * }} input
 */
export const formatComment = ({ outcome, pr, head, branch, integration, merge = null, source = null }) => {
  const short = (sha) => String(sha).slice(0, 7);
  const where = `\`${short(head)}\` merged into \`${branch}\` at \`${short(integration)}\``;
  const lines = [];
  if (outcome.result === "pass") {
    lines.push(`**Integration check passed** for ${where}.`);
    lines.push("");
    for (const check of outcome.checks ?? []) lines.push(`- ✓ ${check.name} — \`${check.command}\``);
    if (source) lines.push("", `Commands from ${source}.`);
  } else if (outcome.result === "untested") {
    lines.push(`**Integration check: merges cleanly, untested** — ${where}.`);
    lines.push("");
    lines.push(
      "No check command is configured (`integrationCheck.command` in `.rallypoint/config.json`, " +
        "or a `checks`-mode referee in `.rallypoint/swarm.json`), so only the merge itself was verified.",
    );
  } else {
    lines.push(`**Integration check failed — not merged.** ${where}.`);
    lines.push("");
    lines.push(
      "This pull request may be green at its own head, but combined with the current integration " +
        "branch it is not, so merging it would turn every later session's check red. It is handed " +
        "to the fixer: bring the branch up to date with the integration branch (merge it in, or " +
        "fix whatever the combination broke) and push. The review verdict is untouched.",
    );
    lines.push("");
    if (outcome.result === "conflict") {
      lines.push("The head does not merge cleanly. Conflicting paths:");
      lines.push("");
      for (const path of outcome.conflicts ?? []) lines.push(`- \`${path}\``);
    } else {
      for (const check of outcome.checks ?? []) {
        lines.push(`- ${check.passed ? "✓" : "✗"} ${check.name} — \`${check.command}\`${check.passed ? "" : ` (exit ${check.exitCode ?? "none"})`}`);
      }
      for (const check of (outcome.checks ?? []).filter((entry) => !entry.passed)) {
        const fenceText = fence(check.output);
        lines.push("", `<details><summary>${check.name}: last ${TAIL_LINES} lines</summary>`, "", fenceText, check.output, fenceText, "", "</details>");
      }
    }
    lines.push("");
    lines.push(
      "Fixer: once the fix is pushed, run `node .rallypoint/scripts/integration-check.mjs --pr " +
        `${pr} --clear-hand-off\` to return the pull request to the queue.`,
    );
  }
  lines.push("", recordBlock({ result: outcome.result, pr, head, branch, integration, merge }));
  return lines.join("\n");
};

/**
 * Reads every integration-check record out of issue comments, oldest first.
 *
 * @param {Array<{ body?: string|null, created_at?: string, createdAt?: string }>} comments
 */
export const parseRecords = (comments) =>
  (comments ?? []).flatMap((comment) => {
    const body = String(comment?.body ?? "");
    const match = new RegExp(`<!-- ${MARKER}\\n([\\s\\S]*?)\\n-->`).exec(body);
    if (!match) return [];
    const fields = Object.fromEntries(
      match[1].split("\n").map((line) => {
        const at = line.indexOf(": ");
        return at === -1 ? [line, ""] : [line.slice(0, at), line.slice(at + 2)];
      }),
    );
    const [branch, integration] = String(fields.integration ?? "").split("@");
    if (!fields.result || !fields.head) return [];
    return [{
      result: fields.result,
      head: fields.head,
      branch: branch || null,
      integration: integration || null,
      merge: fields.merge ?? null,
      createdAt: comment.created_at ?? comment.createdAt ?? null,
    }];
  });

/**
 * Whether the fixer may remove the hand-off's `status:changes-requested`.
 *
 * Only a label this module put there, and only once the branch has moved past
 * the head that failed. A label a *reviewer* is owed stays: if the newest
 * verdict on the pull request is a request-changes, it is that verdict's label
 * — `review.mjs record` clears it when a reviewer approves, not this.
 *
 * @param {{ records: ReturnType<typeof parseRecords>, verdicts: Array<{verdict: string}>, head: string, labelled: boolean }} input
 * @returns {{ clear: boolean, reason: string }}
 */
export const handOffCleared = ({ records, verdicts, head, labelled }) => {
  if (!labelled) return { clear: false, reason: "the pull request does not carry the changes-requested label" };
  const latest = records.at(-1);
  if (!latest || !["fail", "conflict"].includes(latest.result)) {
    return { clear: false, reason: "the newest integration-check record is not a hand-off, so the label is not this check's to clear" };
  }
  if (latest.head === head) {
    return { clear: false, reason: `the head is still ${head.slice(0, 7)}, the revision that failed; push the fix first` };
  }
  if (verdicts.at(-1)?.verdict === "request-changes") {
    return { clear: false, reason: "the newest review verdict is a request-changes; that label belongs to the review, not to this check" };
  }
  return { clear: true, reason: `the branch moved from ${latest.head.slice(0, 7)} to ${head.slice(0, 7)} since the hand-off` };
};

/**
 * Builds the merge of `head` into `integration` in a throwaway worktree and runs
 * `plan` on it. Pure apart from the injected `git` and `runCommand`.
 *
 * @param {{
 *   git: (args: string[], options?: { cwd?: string }) => string,
 *   runCommand: (command: string, options: { cwd: string, timeoutSeconds: number }) => { status: number|null, stdout: string, stderr: string, durationMs?: number },
 *   integration: string, head: string, plan: Plan | null, pr: number|string,
 *   makeTempDir?: () => string,
 * }} input
 * @returns {{ result: "pass"|"fail"|"conflict"|"untested"|"inconclusive", merge?: string, checks?: any[], conflicts?: string[], reason?: string }}
 */
export const buildAndCheck = ({ git, runCommand, integration, head, plan, pr, makeTempDir = () => mkdtempSync(join(tmpdir(), "rallypoint-integration-")) }) => {
  let worktree = null;
  try {
    try {
      worktree = makeTempDir();
      git(["worktree", "add", "--detach", "--force", worktree, integration]);
    } catch (error) {
      return { result: "inconclusive", reason: `could not create a worktree at ${integration}: ${firstLine(error)}` };
    }
    const identity = ["-c", "user.name=Rallypoint integration check", "-c", "user.email=integration-check@rallypoint.invalid", "-c", "commit.gpgsign=false"];
    try {
      git([...identity, "merge", "--no-ff", "--no-edit", "-m", `Integration check: #${pr} at ${head} into ${integration}`, head], { cwd: worktree });
    } catch (error) {
      let conflicts = [];
      try {
        conflicts = git(["diff", "--name-only", "--diff-filter=U"], { cwd: worktree }).split("\n").filter(Boolean);
      } catch {
        conflicts = [];
      }
      if (!conflicts.length) {
        return { result: "inconclusive", reason: `git merge failed without a conflict: ${firstLine(error)}` };
      }
      return { result: "conflict", conflicts };
    }
    const merge = git(["rev-parse", "HEAD"], { cwd: worktree });
    if (!plan) return { result: "untested", merge };

    if (plan.setup) {
      const setup = runCommand(plan.setup, { cwd: worktree, timeoutSeconds: plan.timeoutSeconds });
      if (setup.status !== 0) {
        return {
          result: "inconclusive",
          merge,
          reason: `setup \`${plan.setup}\` exited ${setup.status ?? "without a status"}:\n${tail(`${setup.stdout}\n${setup.stderr}`, 12)}`,
        };
      }
    }
    const checks = plan.checks.map((check) => {
      const run = runCommand(check.command, { cwd: worktree, timeoutSeconds: plan.timeoutSeconds });
      return {
        name: check.name,
        command: check.command,
        passed: run.status === 0,
        exitCode: run.status,
        durationMs: run.durationMs ?? null,
        output: run.status === 0 ? "" : tail(`${run.stdout ?? ""}\n${run.stderr ?? ""}`),
      };
    });
    return { result: checks.every((check) => check.passed) ? "pass" : "fail", merge, checks };
  } finally {
    if (worktree) {
      try {
        git(["worktree", "remove", "--force", worktree]);
      } catch {
        rmSync(worktree, { recursive: true, force: true });
        try {
          git(["worktree", "prune"]);
        } catch {
          // a stale worktree entry is harmless; `git worktree prune` clears it later
        }
      }
    }
  }
};

/**
 * The real check runner: a shell command in `cwd`, bounded by a timeout. The
 * hook-inherited `GIT_*` variables are stripped (see `lib/git.mjs`) so a check
 * that runs `git` operates on the worktree, and the Swarm's memory secret is
 * blanked, as the referee does, so a check cannot read it.
 *
 * @param {string} command
 * @param {{ cwd: string, timeoutSeconds: number }} options
 */
export const spawnCommand = (command, { cwd, timeoutSeconds }) => {
  const env = { ...process.env, RALLYPOINT_SWARM_SECRET: "" };
  for (const key of Object.keys(env)) if (key.startsWith("GIT_")) delete env[key];
  const started = Date.now();
  const run = spawnSync(command, {
    cwd,
    shell: true,
    encoding: "utf8",
    timeout: timeoutSeconds * 1000,
    maxBuffer: 64 * 1024 * 1024,
    env,
  });
  return { status: run.status, stdout: run.stdout ?? "", stderr: run.stderr ?? "", durationMs: Date.now() - started };
};

const firstLine = (error) => String(error?.stderr || error?.message || error).trim().split("\n")[0];

/**
 * Fetches `ref` from origin and returns the SHA it resolved to.
 * @param {(args: string[]) => string} git
 */
const fetchSha = (git, ref) => {
  git(["fetch", "--quiet", "--no-tags", "origin", ref]);
  return git(["rev-parse", "FETCH_HEAD^{commit}"]);
};

const parseArgs = (argv) => {
  const options = { pr: null, commands: [], merge: false, handOff: true, clear: false, json: false, error: null };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = () => {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith("--")) options.error = `${arg} needs a value`;
      index += 1;
      return value;
    };
    if (arg === "--pr") options.pr = next();
    else if (arg === "--command") options.commands.push(next());
    else if (arg === "--merge") options.merge = true;
    else if (arg === "--no-hand-off") options.handOff = false;
    else if (arg === "--clear-hand-off") options.clear = true;
    else if (arg === "--json") options.json = true;
    else options.error = `unknown argument ${arg}`;
  }
  if (!options.error && !/^[1-9][0-9]*$/.test(String(options.pr ?? ""))) options.error = "--pr <number> is required";
  if (!options.error && options.clear && (options.merge || options.commands.length)) {
    options.error = "--clear-hand-off takes no other options";
  }
  return options;
};

export const USAGE = [
  "usage: integration-check.mjs --pr <N> [--command \"<cmd>\"]... [--merge] [--no-hand-off] [--json]",
  "       integration-check.mjs --pr <N> --clear-hand-off",
].join("\n");

/**
 * The command. Returns an exit code from `EXIT` (or `CLEAR_EXIT` with
 * `--clear-hand-off`).
 *
 * @param {{
 *   argv: string[],
 *   gh: (...args: string[]) => string,
 *   git: (args: string[], options?: { cwd?: string }) => string,
 *   runCommand: (command: string, options: { cwd: string, timeoutSeconds: number }) => any,
 *   config: any,
 *   swarm?: any,
 *   log?: (line: string) => void,
 *   error?: (line: string) => void,
 *   makeTempDir?: () => string,
 * }} input
 */
export const integrationCheck = ({ argv, gh, git, runCommand, config, swarm = null, log = console.log, error = console.error, makeTempDir }) => {
  const options = parseArgs(argv);
  if (options.error) {
    error(`${options.error}\n${USAGE}`);
    return EXIT.usage;
  }
  const pr = Number(options.pr);
  const changes = config?.labels?.changesRequested ?? "status:changes-requested";

  let pull;
  try {
    pull = JSON.parse(gh("api", `repos/{owner}/{repo}/pulls/${pr}`));
  } catch (cause) {
    error(`Could not read pull request #${pr}: ${firstLine(cause)}`);
    return options.clear ? CLEAR_EXIT.inconclusive : EXIT.inconclusive;
  }
  if (pull?.state !== "open" || !pull?.head?.sha || !pull?.base?.ref) {
    error(`#${pr} is not an open pull request with a readable head and base.`);
    return options.clear ? CLEAR_EXIT.inconclusive : EXIT.inconclusive;
  }
  const head = pull.head.sha;
  const branch = pull.base.ref;
  const labelled = (pull.labels ?? []).some((label) => label.name === changes);
  const issue = branchIssue(pull.head.ref, config?.branchPrefix ?? "agent/");

  const setChanges = (present) => {
    const edit = present ? "--add-label" : "--remove-label";
    gh("pr", "edit", String(pr), edit, changes);
    if (issue) gh("issue", "edit", issue, edit, changes);
  };

  if (options.clear) {
    try {
      const comments = JSON.parse(gh("api", "--paginate", "--slurp", `repos/{owner}/{repo}/issues/${pr}/comments`)).flat();
      const reviews = JSON.parse(gh("api", "--paginate", "--slurp", `repos/{owner}/{repo}/pulls/${pr}/reviews`)).flat();
      const verdicts = parseVerdicts(reviews.map((review) => ({ body: review.body, commitId: review.commit_id, submittedAt: review.submitted_at })));
      const decision = handOffCleared({ records: parseRecords(comments), verdicts, head, labelled });
      if (!decision.clear) {
        log(`Left \`${changes}\` on #${pr}: ${decision.reason}.`);
        return CLEAR_EXIT.kept;
      }
      setChanges(false);
      log(`Removed \`${changes}\` from #${pr}${issue ? ` and #${issue}` : ""}: ${decision.reason}. It returns to the queue.`);
      return CLEAR_EXIT.cleared;
    } catch (cause) {
      error(`Could not clear the hand-off on #${pr}: ${firstLine(cause)}`);
      return CLEAR_EXIT.inconclusive;
    }
  }

  // The integration tip as origin has it now, and the pull request head as the
  // API reports it, fetched so the merge is built from exactly those objects.
  let integration;
  try {
    integration = fetchSha(git, `refs/heads/${branch}`);
    let fetchedHead = null;
    try {
      fetchedHead = fetchSha(git, `refs/pull/${pr}/head`);
    } catch {
      fetchedHead = fetchSha(git, `refs/heads/${pull.head.ref}`);
    }
    if (fetchedHead !== head) {
      error(`#${pr} head moved while checking (API ${head}, fetched ${fetchedHead}). Re-run.`);
      return EXIT.moved;
    }
  } catch (cause) {
    error(`Could not fetch \`${branch}\` and the head of #${pr} from origin: ${firstLine(cause)}`);
    return EXIT.inconclusive;
  }

  const plan = resolvePlan({ overrides: options.commands, config, swarm });
  log(`Checking #${pr}: ${head.slice(0, 7)} merged into ${branch}@${integration.slice(0, 7)}${plan ? ` (${plan.source})` : " (no check command configured)"}.`);
  const outcome = buildAndCheck({ git, runCommand, integration, head, plan, pr, makeTempDir });
  const summary = { pr, head, branch, integration, merge: outcome.merge ?? null, result: outcome.result, checks: outcome.checks ?? [], conflicts: outcome.conflicts ?? [] };
  const report = (code, line) => {
    if (options.json) log(JSON.stringify({ ...summary, exitCode: code }));
    else log(line);
    return code;
  };

  if (outcome.result === "inconclusive") {
    error(`Integration check for #${pr} was inconclusive: ${outcome.reason}`);
    return report(EXIT.inconclusive, "Nothing handed off and nothing merged; report it.");
  }

  const comment = (body) =>
    gh("api", "--method", "POST", `repos/{owner}/{repo}/issues/${pr}/comments`, "-f", `body=${body}`);
  const body = formatComment({ outcome, pr, head, branch, integration, merge: outcome.merge ?? null, source: plan?.source ?? null });

  if (outcome.result === "fail" || outcome.result === "conflict") {
    for (const check of outcome.checks ?? []) {
      if (!check.passed) error(`✗ ${check.name} (exit ${check.exitCode ?? "none"})\n${check.output}`);
    }
    if (outcome.result === "conflict") error(`Conflicts: ${outcome.conflicts.join(", ")}`);
    if (options.handOff) {
      try {
        comment(body);
        setChanges(true);
      } catch (cause) {
        error(`The hand-off for #${pr} did not complete: ${firstLine(cause)}`);
        return report(EXIT.inconclusive, "Not merged. The hand-off failed; report it.");
      }
    }
    const code = outcome.result === "conflict" ? EXIT.conflict : EXIT.failed;
    return report(
      code,
      `Not merged: #${pr} ${outcome.result === "conflict" ? "does not merge cleanly into" : "fails when combined with"} ${branch}@${integration.slice(0, 7)}.` +
        (options.handOff ? ` Handed to the fixer with \`${changes}\`.` : " (--no-hand-off: nothing labelled)."),
    );
  }

  const code = outcome.result === "pass" ? EXIT.ok : EXIT.untested;
  const verdictLine = outcome.result === "pass"
    ? `Passed: #${pr} at ${head.slice(0, 7)} combined with ${branch}@${integration.slice(0, 7)} is green.`
    : `Merges cleanly, untested: no check command is configured for #${pr}.`;
  if (!options.merge) return report(code, verdictLine);

  // Merge only what was verified: the head is pinned by --match-head-commit,
  // and the integration tip is re-read so a merge that landed meanwhile sends
  // this back round rather than merging an unverified combination.
  try {
    const now = JSON.parse(gh("api", `repos/{owner}/{repo}/git/ref/heads/${branch}`))?.object?.sha;
    if (now !== integration) {
      error(`${branch} moved from ${integration.slice(0, 7)} to ${String(now).slice(0, 7)} while checking. Re-run; nothing merged.`);
      return report(EXIT.moved, verdictLine);
    }
    comment(body);
    gh("pr", "merge", String(pr), "--merge", "--match-head-commit", head, "--body", mergeTrailer({ branch, integration, head }));
  } catch (cause) {
    error(`Merging #${pr} failed: ${firstLine(cause)}`);
    return report(EXIT.inconclusive, verdictLine);
  }
  return report(code, `${verdictLine} Merged.\n${mergeTrailer({ branch, integration, head })}`);
};
