#!/usr/bin/env node

// `integration-check.mjs`: the merger's check of a pull request merged with the
// *current* integration tip. Real `git` against a throwaway origin, a real
// check command, and a fake `gh`. No network.
//
//   npm run cli:test        (builds the registry first, then runs this)

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const scripts = resolve(root, "registry/rallypoint/.rallypoint/scripts");
const load = async (path) => import(pathToFileURL(resolve(scripts, path)).href);
const {
  CLEAR_EXIT,
  EXIT,
  formatComment,
  handOffCleared,
  integrationCheck,
  mergeTrailer,
  parseRecords,
  resolvePlan,
  spawnCommand,
  validateIntegrationCheck,
} = await load("lib/integration-check.mjs");
const { validateConfig } = await load("lib/config.mjs");
const { classify } = await load("lib/report.mjs");
const { git: realGit } = await load("lib/git.mjs");

let passed = 0;
const test = (name, fn) => {
  try {
    fn();
    passed += 1;
  } catch (error) {
    console.error(`✗ ${name}`);
    throw error;
  }
};

const sha = (char) => char.repeat(40);

// ---------------------------------------------------------------- pure rules

test("resolvePlan: --command beats config, config beats the Swarm referee", () => {
  const config = { integrationCheck: { command: "npm test", setup: "npm ci", timeoutSeconds: 60 } };
  const swarm = { measure: { mode: "checks", setup: "pnpm i", checks: [{ name: "unit", command: "pnpm test" }] } };
  const override = resolvePlan({ overrides: ["make check"], config, swarm });
  assert.deepEqual(override.checks, [{ name: "command 1", command: "make check" }]);
  assert.equal(override.setup, "npm ci", "the configured setup still prepares the worktree");
  const configured = resolvePlan({ config, swarm });
  assert.deepEqual(configured.checks.map((check) => check.command), ["npm test"]);
  assert.equal(configured.timeoutSeconds, 60);
  const fromSwarm = resolvePlan({ config: {}, swarm });
  assert.deepEqual(fromSwarm.checks, [{ name: "unit", command: "pnpm test" }]);
  assert.equal(fromSwarm.setup, "pnpm i");
  assert.equal(resolvePlan({ config: { integrationCheck: { command: ["a", "b"] } } }).checks.length, 2);
});

test("resolvePlan: score and review referees, and nothing configured, are untested", () => {
  assert.equal(resolvePlan({ config: {}, swarm: { measure: { mode: "score", command: "elo" } } }), null);
  assert.equal(resolvePlan({ config: {}, swarm: { measure: { mode: "review" } } }), null);
  assert.equal(resolvePlan({ config: {} }), null);
});

test("validateIntegrationCheck and validateConfig accept absent, reject malformed", () => {
  assert.deepEqual(validateIntegrationCheck(undefined), []);
  assert.deepEqual(validateIntegrationCheck({ command: "npm test" }), []);
  assert.deepEqual(validateIntegrationCheck({ command: ["npm test", "npm run e2e"], setup: "npm ci", timeoutSeconds: 900 }), []);
  assert.equal(validateIntegrationCheck("npm test").length, 1);
  assert.equal(validateIntegrationCheck({ command: "" }).length, 1);
  assert.equal(validateIntegrationCheck({ command: [] }).length, 1);
  assert.equal(validateIntegrationCheck({ command: "x", setup: " ", timeoutSeconds: -1 }).length, 2);
  const base = JSON.parse(readFileSync(resolve(scripts, "../config.json"), "utf8"));
  assert.equal(validateConfig(base).ok, true);
  assert.equal(validateConfig({ ...base, integrationCheck: { command: "npm test" } }).ok, true);
  const bad = validateConfig({ ...base, integrationCheck: { command: 5 } });
  assert.equal(bad.ok, false);
  assert.match(bad.problems.join("\n"), /integrationCheck\.command/);
});

test("a record round-trips through its comment, whatever the output contains", () => {
  const outcome = {
    result: "fail",
    checks: [
      { name: "unit", command: "npm test", passed: false, exitCode: 1, output: "```\nSyntaxError: missing export `helper`\n````" },
      { name: "lint", command: "npm run lint", passed: true, exitCode: 0, output: "" },
    ],
  };
  const body = formatComment({ outcome, pr: 7, head: sha("1"), branch: "main", integration: sha("2"), merge: sha("3") });
  assert.match(body, /Integration check failed — not merged/);
  assert.match(body, /`````\n```\nSyntaxError/, "the fence outgrows the output's longest backtick run");
  assert.match(body, /--pr 7 --clear-hand-off/);
  const [record] = parseRecords([{ body, created_at: "2026-12-08T00:00:00Z" }, { body: "unrelated" }]);
  assert.deepEqual(record, { result: "fail", head: sha("1"), branch: "main", integration: sha("2"), merge: sha("3"), createdAt: "2026-12-08T00:00:00Z" });
  const pass = formatComment({ outcome: { result: "pass", checks: [outcome.checks[1]] }, pr: 7, head: sha("1"), branch: "main", integration: sha("2") });
  assert.equal(parseRecords([{ body: pass }])[0].result, "pass");
  assert.equal(mergeTrailer({ branch: "main", integration: sha("2"), head: sha("1") }), `Integration-Verified: main@${sha("2")} (head ${sha("1")})`);
});

test("handOffCleared: only this check's label, only once the branch has moved", () => {
  const failed = [{ result: "fail", head: sha("1") }];
  assert.equal(handOffCleared({ records: failed, verdicts: [], head: sha("1"), labelled: true }).clear, false, "nothing pushed yet");
  assert.equal(handOffCleared({ records: failed, verdicts: [], head: sha("4"), labelled: true }).clear, true);
  assert.equal(handOffCleared({ records: [{ result: "conflict", head: sha("1") }], verdicts: [{ verdict: "approve" }], head: sha("4"), labelled: true }).clear, true);
  assert.equal(handOffCleared({ records: failed, verdicts: [{ verdict: "request-changes" }], head: sha("4"), labelled: true }).clear, false, "a reviewer's request-changes keeps its label");
  assert.equal(handOffCleared({ records: [...failed, { result: "pass", head: sha("4") }], verdicts: [], head: sha("5"), labelled: true }).clear, false, "newest record is not a hand-off");
  assert.equal(handOffCleared({ records: [], verdicts: [], head: sha("4"), labelled: true }).clear, false, "a reviewer's label, not this check's");
  assert.equal(handOffCleared({ records: failed, verdicts: [], head: sha("4"), labelled: false }).clear, false);
});

// ------------------------------------------------- against a real repository

const base = mkdtempSync(join(tmpdir(), "rallypoint-integration-test-"));
const originDir = join(base, "origin.git");
const seed = join(base, "seed");
const work = join(base, "work");
const run = (cwd, ...args) => realGit(args, { cwd });
const commit = (cwd, files, message) => {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(cwd, path, ".."), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
  run(cwd, "add", "-A");
  run(cwd, "commit", "--quiet", "-m", message);
  return run(cwd, "rev-parse", "HEAD");
};

execFileSync("git", ["init", "--quiet", "--bare", "--initial-branch=main", originDir]);
execFileSync("git", ["init", "--quiet", "--initial-branch=main", seed]);
for (const [key, value] of [["user.name", "Fixture"], ["user.email", "fixture@example.invalid"], ["commit.gpgsign", "false"]]) {
  run(seed, "config", key, value);
}
run(seed, "remote", "add", "origin", originDir);

// `node check.mjs` imports every module under src/, so an import of a missing
// export fails the check — the shape of the relaunch-vienna incident.
const check = 'import { readdirSync } from "node:fs";\nfor (const file of readdirSync("src")) await import(`./src/${file}`);\nconsole.log("ok");\n';
const fork = commit(seed, {
  "check.mjs": check,
  "src/lib.mjs": "export const helper = () => 1;\n",
  "README.md": "line one\n",
}, "base");

// PR #7: uses `helper`. Green at its own head.
run(seed, "checkout", "--quiet", "-b", "agent/5-uses-helper");
const head7 = commit(seed, { "src/feature.mjs": 'import { helper } from "./lib.mjs";\nhelper();\n' }, "use helper");
// PR #8: unrelated, and will be behind main.
run(seed, "checkout", "--quiet", "-b", "agent/6-unrelated", fork);
const head8 = commit(seed, { "src/other.mjs": "export const other = 2;\n" }, "unrelated");
// PR #9: edits the README line main also edits.
run(seed, "checkout", "--quiet", "-b", "agent/7-readme", fork);
const head9 = commit(seed, { "README.md": "line one, edited on the branch\n" }, "readme");
// main moves on: renames `helper`, which nothing on main uses — green alone.
run(seed, "checkout", "--quiet", "main");
const tip = commit(seed, {
  "src/lib.mjs": "export const renamedHelper = () => 1;\n",
  "README.md": "line one, edited on main\n",
}, "rename helper");

run(seed, "push", "--quiet", "origin", "main", "agent/5-uses-helper", "agent/6-unrelated", "agent/7-readme");
run(seed, "push", "--quiet", "origin", `${head7}:refs/pull/7/head`, `${head8}:refs/pull/8/head`, `${head9}:refs/pull/9/head`);
execFileSync("git", ["clone", "--quiet", originDir, work]);

const heads = { 7: [head7, "agent/5-uses-helper"], 8: [head8, "agent/6-unrelated"], 9: [head9, "agent/7-readme"] };
const config = {
  integrationBranch: "main",
  branchPrefix: "agent/",
  labels: { changesRequested: "status:changes-requested", approved: "review:approved" },
  integrationCheck: { command: "node check.mjs", timeoutSeconds: 120 },
};

/** A fake `gh` over a tiny board. `apiHead` and `apiTip` let a test move things under the check. */
const fakeGh = ({ apiHead = {}, apiTip = null, labels = {}, comments = {}, reviews = {} } = {}) => {
  const calls = [];
  const gh = (...args) => {
    calls.push(args);
    const [noun, ...rest] = args;
    const path = rest.find((arg) => arg.startsWith("repos/"));
    let match;
    if (noun === "api" && rest.includes("POST") && (match = /issues\/(\d+)\/comments$/.exec(path))) {
      const body = rest.find((arg) => arg.startsWith("body=")).slice(5);
      (comments[match[1]] ??= []).push({ body, created_at: new Date().toISOString() });
      return "{}";
    }
    if (noun === "api" && (match = /issues\/(\d+)\/comments$/.exec(path))) return JSON.stringify([comments[match[1]] ?? []]);
    if (noun === "api" && (match = /pulls\/(\d+)\/reviews$/.exec(path))) return JSON.stringify([reviews[match[1]] ?? []]);
    if (noun === "api" && (match = /pulls\/(\d+)$/.exec(path))) {
      const [headSha, ref] = heads[match[1]];
      return JSON.stringify({
        number: Number(match[1]),
        state: "open",
        head: { sha: apiHead[match[1]] ?? headSha, ref },
        base: { ref: "main" },
        labels: (labels[match[1]] ?? []).map((name) => ({ name })),
      });
    }
    if (noun === "api" && /git\/ref\/heads\/main$/.test(path)) return JSON.stringify({ object: { sha: apiTip ?? tip } });
    if ((noun === "pr" || noun === "issue") && rest[0] === "edit") return "";
    if (noun === "pr" && rest[0] === "merge") return "";
    throw new Error(`unexpected gh ${args.join(" ")}`);
  };
  return { gh, calls, comments };
};

const git = (args, { cwd } = {}) => realGit(args, { cwd: cwd ?? work });
const quiet = { log: () => {}, error: () => {} };
const invoke = (argv, gh, overrides = {}) =>
  integrationCheck({ argv, gh, git, runCommand: spawnCommand, config, ...quiet, ...overrides });
const edits = (calls) => calls.filter(([, verb]) => verb === "edit").map((args) => args.join(" "));
const merges = (calls) => calls.filter(([noun, verb]) => noun === "pr" && verb === "merge");

try {
  test("fixture sanity: each PR head is green alone, and so is main", () => {
    for (const ref of [head7, head8, tip]) {
      run(work, "checkout", "--quiet", "--detach", ref);
      assert.equal(spawnCommand("node check.mjs", { cwd: work, timeoutSeconds: 60 }).status, 0, ref);
    }
  });

  test("refuses a PR whose own head is green but whose combined result fails, and hands off", () => {
    const board = fakeGh();
    assert.equal(invoke(["--pr", "7", "--merge"], board.gh), EXIT.failed);
    assert.equal(merges(board.calls).length, 0, "nothing merged");
    assert.deepEqual(edits(board.calls), [
      "pr edit 7 --add-label status:changes-requested",
      "issue edit 5 --add-label status:changes-requested",
    ]);
    assert.ok(!edits(board.calls).some((line) => line.includes("review:approved")), "the approval label is review.mjs's alone");
    const [record] = parseRecords(board.comments[7]);
    assert.equal(record.result, "fail");
    assert.equal(record.head, head7);
    assert.equal(record.integration, tip, "the record names the integration SHA it checked");
    assert.match(board.comments[7][0].body, /renamedHelper|helper/, "the failing output is in the hand-off");
  });

  test("merges a behind-but-clean PR without a rebase, recording the verified integration SHA", () => {
    assert.notEqual(run(work, "merge-base", head8, tip), tip, "the fixture PR really is behind main");
    const board = fakeGh();
    const lines = [];
    assert.equal(invoke(["--pr", "8", "--merge"], board.gh, { log: (line) => lines.push(line) }), EXIT.ok);
    const [merge] = merges(board.calls);
    assert.deepEqual(merge, ["pr", "merge", "8", "--merge", "--match-head-commit", head8, "--body", `Integration-Verified: main@${tip} (head ${head8})`]);
    assert.equal(edits(board.calls).length, 0, "no labels touched: no re-review is asked for");
    assert.equal(parseRecords(board.comments[8])[0].integration, tip);
    assert.match(lines.at(-1), new RegExp(`Merged\\.\nIntegration-Verified: main@${tip} \\(head ${head8}\\)$`), "prints the line merger.md says to quote");
  });

  test("without --merge a pass merges nothing; --json reports the SHAs", () => {
    const board = fakeGh();
    const lines = [];
    assert.equal(invoke(["--pr", "8", "--json"], board.gh, { log: (line) => lines.push(line) }), EXIT.ok);
    assert.equal(merges(board.calls).length, 0);
    const result = JSON.parse(lines.at(-1));
    assert.equal(result.result, "pass");
    assert.equal(result.integration, tip);
    assert.equal(result.head, head8);
    assert.equal(result.exitCode, 0);
  });

  test("a conflict is refused and handed off, naming the conflicting paths", () => {
    const board = fakeGh();
    assert.equal(invoke(["--pr", "9", "--merge"], board.gh), EXIT.conflict);
    assert.equal(merges(board.calls).length, 0);
    assert.match(board.comments[9][0].body, /`README\.md`/);
    assert.equal(parseRecords(board.comments[9])[0].result, "conflict");
    assert.equal(edits(board.calls).length, 2);
  });

  test("--no-hand-off reports the failure and labels nothing", () => {
    const board = fakeGh();
    assert.equal(invoke(["--pr", "7", "--no-hand-off"], board.gh), EXIT.failed);
    assert.equal(board.calls.filter(([noun, verb]) => verb === "edit" || (noun === "api" && verb === "--method")).length, 0);
  });

  test("a head that moved under the check is a re-run, not a verdict", () => {
    const board = fakeGh({ apiHead: { 8: sha("e") } });
    assert.equal(invoke(["--pr", "8", "--merge"], board.gh), EXIT.moved);
    assert.equal(merges(board.calls).length, 0);
  });

  test("an integration tip that moved before the merge sends it back round", () => {
    const board = fakeGh({ apiTip: sha("f") });
    assert.equal(invoke(["--pr", "8", "--merge"], board.gh), EXIT.moved);
    assert.equal(merges(board.calls).length, 0, "an unverified combination is never merged");
  });

  test("no check command configured: merges cleanly is reported as untested", () => {
    const board = fakeGh();
    const untested = { ...config, integrationCheck: undefined };
    assert.equal(invoke(["--pr", "7"], board.gh, { config: untested }), EXIT.untested);
    assert.equal(invoke(["--pr", "9"], board.gh, { config: untested }), EXIT.conflict, "a conflict is still refused");
  });

  test("the Swarm referee's checks are the fallback command", () => {
    const board = fakeGh();
    const swarm = { measure: { mode: "checks", checks: [{ name: "imports", command: "node check.mjs" }] } };
    assert.equal(invoke(["--pr", "7", "--no-hand-off"], board.gh, { config: { ...config, integrationCheck: undefined }, swarm }), EXIT.failed);
  });

  test("a failing setup is inconclusive: nothing handed off, nothing merged", () => {
    const board = fakeGh();
    const broken = { ...config, integrationCheck: { command: "node check.mjs", setup: "node -e \"process.exit(9)\"" } };
    assert.equal(invoke(["--pr", "8", "--merge"], board.gh, { config: broken }), EXIT.inconclusive);
    assert.equal(merges(board.calls).length + edits(board.calls).length, 0);
  });

  test("the worktree is always removed", () => {
    const listed = run(work, "worktree", "list", "--porcelain").split("\n").filter((line) => line.startsWith("worktree "));
    assert.equal(listed.length, 1, listed.join("\n"));
  });

  test("--clear-hand-off removes the label only after the fixer pushed", () => {
    const board = fakeGh({ labels: { 7: ["review:approved", "status:changes-requested"] } });
    assert.equal(invoke(["--pr", "7"], board.gh), EXIT.failed);
    board.calls.length = 0;
    assert.equal(invoke(["--pr", "7", "--clear-hand-off"], board.gh), CLEAR_EXIT.kept, "same head: still owed");
    assert.equal(edits(board.calls).length, 0);
    const moved = fakeGh({ apiHead: { 7: sha("d") }, labels: { 7: ["review:approved", "status:changes-requested"] }, comments: board.comments });
    assert.equal(invoke(["--pr", "7", "--clear-hand-off"], moved.gh), CLEAR_EXIT.cleared);
    assert.deepEqual(edits(moved.calls), [
      "pr edit 7 --remove-label status:changes-requested",
      "issue edit 5 --remove-label status:changes-requested",
    ]);
  });

  test("report.mjs sizes a fixer, not a merger, for a handed-off pull request", () => {
    const issue = { number: 5, title: "x", labels: [{ name: "status:claimed" }], assignees: [] };
    const survey = (labels) =>
      classify({
        config: { labels: { claimed: "status:claimed", approved: "review:approved", changesRequested: "status:changes-requested" }, branchPrefix: "agent/", staleClaimHours: 24 },
        now: Date.now(),
        refs: { ok: true, items: [{ ref: "refs/heads/claims/5", sha: sha("b"), issue: "5" }] },
        claimed: { ok: true, items: [issue] },
        openIssues: { ok: true, items: [issue] },
        prs: { ok: true, items: [{ number: 7, headRefName: "agent/5-x", headRefOid: sha("a"), body: "Closes #5", updatedAt: new Date().toISOString(), labels: labels.map((name) => ({ name })) }] },
        reviewsByPr: new Map([[7, { ok: true, items: [] }]]),
      }).disagreements.filter((entry) => entry.kind === "needsFixer");
    const handedOff = survey(["review:approved", "status:changes-requested"]);
    assert.equal(handedOff.length, 1);
    assert.match(handedOff[0].detail, /integration check handed it off/);
    assert.equal(survey(["review:approved"]).length, 0, "approved alone is the merger's");
  });

  test("usage errors", () => {
    const board = fakeGh();
    assert.equal(invoke([], board.gh), EXIT.usage);
    assert.equal(invoke(["--pr", "x"], board.gh), EXIT.usage);
    assert.equal(invoke(["--pr", "7", "--bogus"], board.gh), EXIT.usage);
    assert.equal(invoke(["--pr", "7", "--clear-hand-off", "--merge"], board.gh), EXIT.usage);
    assert.equal(board.calls.length, 0);
  });
} finally {
  rmSync(base, { recursive: true, force: true });
}

console.log(`integration-check: ${passed} passed`);
