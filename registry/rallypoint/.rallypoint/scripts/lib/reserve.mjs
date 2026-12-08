// Ordered-identifier reservations, with every call to `gh` injected.
//
// Several workers on one board each adding a database migration each pick
// "the next version" from what they can see, and what they can see is the same
// integration branch. They choose the same value, and the clash only surfaces
// once every pull request is open — then each needs a rename, a re-review, and
// a re-merge. A downstream adopter lost an hour of a four-slot swarm to exactly
// that in one afternoon.
//
// `reserve.mjs` hands the value out instead, the way `claim.mjs` hands out an
// issue: a deterministic ref per value, `rallypoint-reservations/<kind>/<value>`,
// created with `POST /git/refs`, which refuses a second creation. Exactly one
// caller wins a value; the loser re-lists and takes the next one. The value is
// chosen above
//
//   - the highest value on the integration branch,
//   - every value in an open pull request's files, and
//   - every value already reserved,
//
// so it never sorts below landed work and never repeats work in flight.
//
// The ref points at a commit whose trailers name the kind, value, issue, and
// agent (see `reservationMessage`), so a reservation is released with its
// issue's claim — `release-claim.mjs` and `cleanup.mjs` call
// `releaseIssueReservations` — and `--sweep` reclaims one whose claim is gone,
// whose issue closed, or whose value has since landed.
//
// The rule from `lease.mjs` and `release-claim.mjs` holds throughout: a lookup
// that failed is **unknown**, never "free". A value is never handed out on a
// listing that could not be established, and a reservation that cannot be read
// is never swept.

import { SAFE_AGENT_ID } from "../provenance.mjs";
import {
  matchingRefs,
  openPullRequests,
  reservationPresence,
} from "./release-claim.mjs";
import {
  highest,
  nextFreeValue,
  parseReservationMessage,
  parseReservationRefName,
  reservationMessage,
  reservationRefName,
  reservationRefPrefix,
  reservationSpecs,
  splitGlob,
  valueOfPath,
} from "./reservation-spec.mjs";

// Exit codes are a public interface in this loop. Keep them in sync with the
// table in docs/AGENT_LOOP.md.
export const EXIT = {
  ok: 0,
  usage: 1,
  notClaimed: 2, // the issue holds no claim to reserve under
  inconclusive: 3, // a lookup could not be established; nothing was written
  writeFailed: 4, // a ref or commit could not be written or deleted
  exhausted: 5, // every attempt lost its race; nothing was reserved
};

/** How many successive values one run tries before giving up. */
export const MAX_ATTEMPTS = 20;

/** Pages of pull request files read; GitHub serves at most 3000 files. */
const FILE_PAGES = 30;

/**
 * @param {unknown} error
 */
const describeError = (error) => {
  const detail = /** @type {{ stderr?: unknown, message?: unknown }} */ (
    error ?? {}
  );
  const text = String(detail.stderr ?? detail.message ?? error ?? "").trim();
  return (
    text
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line !== "")
      ?.slice(0, 200) ?? "no detail reported"
  );
};

/**
 * @template T
 * @typedef {{ ok: true, items: T[] } | { ok: false, reason: string }} Lookup
 */

/** @typedef {import("./reservation-spec.mjs").ReservationSpec} ReservationSpec */

/**
 * The integration branch tip.
 *
 * @param {(...args: string[]) => string} gh
 * @param {string} repository
 * @param {string} branch
 * @returns {{ ok: true, sha: string } | { ok: false, reason: string }}
 */
export const branchTip = (gh, repository, branch) => {
  try {
    const sha = JSON.parse(gh("api", `repos/${repository}/git/ref/heads/${branch}`))
      ?.object?.sha;
    return typeof sha === "string" && sha !== ""
      ? { ok: true, sha }
      : { ok: false, reason: `\`${branch}\` reported no SHA` };
  } catch (error) {
    return {
      ok: false,
      reason: `\`${branch}\` could not be read (${describeError(error)})`,
    };
  }
};

/**
 * Every value of one kind present at a revision, read by walking the tree to
 * the glob's directory one level at a time. A missing directory is an
 * established absence; a truncated or unreadable tree is not.
 *
 * @param {{ gh: (...args: string[]) => string, repository: string, sha: string, spec: ReservationSpec }} input
 * @returns {Lookup<string>}
 */
export const valuesAt = ({ gh, repository, sha, spec }) => {
  const { segments, directory } = splitGlob(spec.glob);
  let tree = sha;
  /** @type {{ path?: string, type?: string, sha?: string }[]} */
  let entries = [];

  for (let depth = 0; ; depth += 1) {
    let body;
    try {
      body = JSON.parse(gh("api", `repos/${repository}/git/trees/${tree}`));
    } catch (error) {
      return {
        ok: false,
        reason: `the tree at \`${segments.slice(0, depth).join("/") || "/"}\` could not be read (${describeError(error)})`,
      };
    }

    if (!Array.isArray(body?.tree) || body.truncated === true) {
      return {
        ok: false,
        reason: `the tree at \`${segments.slice(0, depth).join("/") || "/"}\` was ${body?.truncated ? "truncated" : "not a tree listing"}`,
      };
    }

    entries = body.tree;
    if (depth === segments.length) break;

    const next = entries.find(
      (entry) => entry.path === segments[depth] && entry.type === "tree",
    );
    if (!next?.sha) return { ok: true, items: [] };
    tree = next.sha;
  }

  return {
    ok: true,
    items: entries.flatMap((entry) => {
      if (entry.type !== "blob" || typeof entry.path !== "string") return [];
      const value = valueOfPath(
        spec,
        directory === "" ? entry.path : `${directory}/${entry.path}`,
      );
      return value === null ? [] : [value];
    }),
  };
};

/**
 * Every value of one kind in an open pull request's files: work in flight that
 * has not landed and may never have reserved anything.
 *
 * @param {{ gh: (...args: string[]) => string, repository: string, pulls: { number: number }[], spec: ReservationSpec }} input
 * @returns {Lookup<string>}
 */
export const valuesInPullRequests = ({ gh, repository, pulls, spec }) => {
  /** @type {string[]} */
  const items = [];

  for (const pull of pulls) {
    for (let page = 1; ; page += 1) {
      let files;
      try {
        files = JSON.parse(
          gh(
            "api",
            `repos/${repository}/pulls/${pull.number}/files?per_page=100&page=${page}`,
          ),
        );
      } catch (error) {
        return {
          ok: false,
          reason: `the files of #${pull.number} could not be read (${describeError(error)})`,
        };
      }

      if (!Array.isArray(files)) {
        return {
          ok: false,
          reason: `the files of #${pull.number} were not a JSON array`,
        };
      }

      for (const file of files) {
        if (file?.status === "removed" || typeof file?.filename !== "string") continue;
        const value = valueOfPath(spec, file.filename);
        if (value !== null) items.push(value);
      }

      if (files.length < 100) break;
      if (page >= FILE_PAGES) {
        return {
          ok: false,
          reason: `#${pull.number} lists more files than GitHub serves, so its values may be incomplete`,
        };
      }
    }
  }

  return { ok: true, items };
};

/**
 * The values of one kind that are already reserved, read from ref names alone.
 *
 * @param {{ gh: (...args: string[]) => string, repository: string, prefix: string, name: string }} input
 * @returns {Lookup<string>}
 */
export const reservedValues = ({ gh, repository, prefix, name }) => {
  const refs = matchingRefs(gh, repository, `${prefix}${name}/`);
  if (!refs.ok) return refs;
  return {
    ok: true,
    items: refs.items.flatMap((ref) => {
      const parsed = parseReservationRefName(ref.ref, prefix);
      return parsed && parsed.name === name ? [parsed.value] : [];
    }),
  };
};

/**
 * Everything one kind has already taken, and the next free value above it.
 *
 * The three sources are read in the order a value moves through them, and
 * that order is what makes the answer safe while other work lands:
 *
 *   reserved (a ref) → in flight (an open pull request) → landed (the tip)
 *
 * A value only ever leaves one source after it has entered the next: a pull
 * request merges onto the integration branch before it closes, and
 * `close-referenced-issues.mjs` releases a reservation only after that merge.
 * Reading reservations first, then pull requests, then the tip therefore sees
 * every value in at least one place. Read the other way round, a merge plus
 * release that lands between the tip read and the reservation listing makes
 * the value vanish from all three, and it is handed out again.
 *
 * @param {{
 *   gh: (...args: string[]) => string,
 *   repository: string,
 *   branch: string,
 *   prefix: string,
 *   spec: ReservationSpec,
 * }} input
 * @returns {{ ok: true, next: string, integrationMax: string | null, taken: string[], tipSha: string } | { ok: false, reason: string }}
 */
export const nextValue = ({ gh, repository, branch, prefix, spec }) => {
  const reserved = reservedValues({ gh, repository, prefix, name: spec.name });
  if (!reserved.ok) return reserved;

  const pulls = openPullRequests(gh);
  if (!pulls.ok) return pulls;

  const inFlight = valuesInPullRequests({ gh, repository, pulls: pulls.items, spec });
  if (!inFlight.ok) return inFlight;

  const tip = branchTip(gh, repository, branch);
  if (!tip.ok) return { ok: false, reason: `the integration branch tip ${tip.reason}` };

  const landed = valuesAt({ gh, repository, sha: tip.sha, spec });
  if (!landed.ok) return landed;

  const taken = [...landed.items, ...inFlight.items, ...reserved.items];

  return {
    ok: true,
    next: nextFreeValue({ spec, taken }),
    integrationMax: highest(landed.items),
    taken,
    tipSha: tip.sha,
  };
};

/**
 * @typedef {{
 *   readable: true,
 *   refName: string,
 *   refPath: string,
 *   name: string,
 *   value: string,
 *   issue: string,
 *   agent: string,
 * } | {
 *   readable: false,
 *   refName: string,
 *   refPath: string,
 *   reason: string,
 * }} ResolvedReservation
 */

/**
 * Resolves one reservation ref to its record. Unreadable is returned, never
 * dropped: a ref that exists but cannot be interpreted still holds its value.
 *
 * @param {(...args: string[]) => string} gh
 * @param {string} repository
 * @param {{ ref?: string, object?: { sha?: string } }} ref
 * @param {string} prefix
 * @returns {ResolvedReservation}
 */
export const resolveReservation = (gh, repository, ref, prefix) => {
  const refName = String(ref.ref ?? "").replace(/^refs\/heads\//, "");
  const refPath = `refs/heads/${refName}`;
  /** @param {string} reason */
  const unreadable = (reason) => ({
    readable: /** @type {false} */ (false),
    refName,
    refPath,
    reason,
  });

  const named = parseReservationRefName(refName, prefix);
  if (!named) {
    return unreadable(`\`${refName}\` is under the reservation namespace but names no kind and value`);
  }

  const sha = ref.object?.sha;
  if (!sha) return unreadable(`\`${refName}\` was listed without a SHA`);

  let commit;
  try {
    commit = JSON.parse(gh("api", `repos/${repository}/git/commits/${sha}`));
    // Written through the git-push emulation, a reservation may sit behind a
    // `rallypoint: reserve` wrapper whose only parent is the real record.
    if (String(commit?.message ?? "").startsWith("rallypoint: reserve ")) {
      const inner = commit?.parents?.at(0)?.sha;
      if (inner) commit = JSON.parse(gh("api", `repos/${repository}/git/commits/${inner}`));
    }
  } catch (error) {
    return unreadable(`the commit behind \`${refName}\` could not be read (${describeError(error)})`);
  }

  const record = parseReservationMessage(commit?.message);
  if (!record) {
    return unreadable(`the commit behind \`${refName}\` carries no readable reservation record`);
  }

  if (record.name !== named.name || record.value !== named.value) {
    return unreadable(
      `\`${refName}\` and its commit disagree (commit says ${record.name}/${record.value})`,
    );
  }

  return { readable: true, refName, refPath, ...record };
};

/**
 * Every reservation of every kind.
 *
 * @param {(...args: string[]) => string} gh
 * @param {string} repository
 * @param {string} prefix
 * @returns {Lookup<ResolvedReservation>}
 */
export const readReservations = (gh, repository, prefix) => {
  const refs = matchingRefs(gh, repository, prefix);
  if (!refs.ok) return refs;
  return {
    ok: true,
    items: refs.items.map((ref) => resolveReservation(gh, repository, ref, prefix)),
  };
};

/**
 * Deletes every reservation held for one issue. Called when the issue's claim
 * is released, so a value does not outlive the work it was reserved for.
 *
 * Best-effort by design, like the beacon push after a claim: a reservation
 * left behind is a gap in an ordered sequence, never a collision, and
 * `--sweep` reclaims it once the claim is gone.
 *
 * @param {{
 *   gh: (...args: string[]) => string,
 *   repository: string,
 *   config: { reservationRefPrefix?: string },
 *   issue: string,
 *   dryRun?: boolean,
 *   stdout?: (line: string) => void,
 *   stderr?: (line: string) => void,
 * }} input
 * @returns {{ released: string[], failed: number, unknown: number }}
 */
export const releaseIssueReservations = ({
  gh,
  repository,
  config,
  issue,
  dryRun = false,
  stdout = console.log,
  stderr = console.error,
}) => {
  const prefix = reservationRefPrefix(config);
  const all = readReservations(gh, repository, prefix);

  if (!all.ok) {
    stderr(
      `The reservations of #${issue} could not be listed (${all.reason}); \`reserve.mjs --sweep\` reclaims them once the claim is gone.`,
    );
    return { released: [], failed: 0, unknown: 1 };
  }

  /** @type {string[]} */
  const released = [];
  let failed = 0;

  for (const item of all.items) {
    if (!item.readable || item.issue !== String(issue)) continue;

    if (dryRun) {
      stdout(`Would release ${item.refPath} (${item.name} ${item.value}).`);
      released.push(item.refPath);
      continue;
    }

    try {
      gh("api", "--method", "DELETE", `repos/${repository}/git/${item.refPath}`);
      released.push(item.refPath);
      stdout(`RELEASED_RESERVATION=${item.refPath}`);
    } catch (error) {
      failed += 1;
      stderr(`\`${item.refPath}\` could not be deleted (${describeError(error)}).`);
    }
  }

  return { released, failed, unknown: 0 };
};

/**
 * Writes the reservation commit and creates the ref at it.
 *
 * @param {{
 *   gh: (...args: string[]) => string,
 *   repository: string,
 *   tree: string,
 *   baseSha: string,
 *   refName: string,
 *   message: string,
 * }} input
 * @returns {{ ok: true, sha: string } | { ok: false, stage: "commit" | "ref", reason: string }}
 */
const writeReservation = ({ gh, repository, tree, baseSha, refName, message }) => {
  let sha;
  try {
    sha = JSON.parse(
      gh(
        "api",
        "--method",
        "POST",
        `repos/${repository}/git/commits`,
        "-f",
        `message=${message}`,
        "-f",
        `tree=${tree}`,
        "-f",
        `parents[]=${baseSha}`,
      ),
    )?.sha;
  } catch (error) {
    return { ok: false, stage: "commit", reason: `the reservation commit could not be written (${describeError(error)})` };
  }

  if (typeof sha !== "string" || sha === "") {
    return { ok: false, stage: "commit", reason: "the reservation commit was written without a SHA" };
  }

  try {
    gh(
      "api",
      "--method",
      "POST",
      `repos/${repository}/git/refs`,
      "-f",
      `ref=refs/heads/${refName}`,
      "-f",
      `sha=${sha}`,
    );
  } catch (error) {
    return { ok: false, stage: "ref", reason: describeError(error) };
  }

  return { ok: true, sha };
};

const USAGE = [
  "Usage:",
  "  reserve.mjs --issue <N> --kind <name> --agent-id <id> [--dry-run]",
  "  reserve.mjs --next --kind <name>",
  "  reserve.mjs --release --issue <N> [--dry-run]",
  "  reserve.mjs --sweep [--dry-run]",
].join("\n");

/** @param {string[]} argv */
export const parseArgs = (argv) => {
  /** @param {string} flag */
  const value = (flag) => {
    const index = argv.indexOf(flag);
    return index === -1 ? undefined : argv[index + 1];
  };

  return {
    issue: value("--issue"),
    kind: value("--kind"),
    agentId: value("--agent-id"),
    next: argv.includes("--next"),
    release: argv.includes("--release"),
    sweep: argv.includes("--sweep"),
    dryRun: argv.includes("--dry-run"),
  };
};

/**
 * @param {ReturnType<typeof parseArgs>} args
 * @param {ReservationSpec[]} specs
 * @returns {string | null}
 */
export const usageProblem = (args, specs) => {
  const modes = [args.next, args.release, args.sweep].filter(Boolean).length;
  if (modes > 1) return "Pass at most one of --next, --release, and --sweep.";

  if (args.sweep) {
    return args.issue || args.kind || args.agentId
      ? "--sweep takes no other argument than --dry-run."
      : null;
  }

  if (args.release) {
    return args.issue && /^\d+$/.test(args.issue)
      ? null
      : "--release needs --issue <N>.";
  }

  const kinds = specs.map((spec) => spec.name);

  if (!args.kind) {
    return kinds.length === 0
      ? "No reservation kinds are configured: add `reservations` to .rallypoint/config.json."
      : `Missing --kind <name>; configured kinds: ${kinds.join(", ")}.`;
  }

  if (!kinds.includes(args.kind)) {
    return kinds.length === 0
      ? `--kind \`${args.kind}\` is not configured, and no reservation kinds are: add \`reservations\` to .rallypoint/config.json.`
      : `--kind \`${args.kind}\` is not configured; configured kinds: ${kinds.join(", ")}.`;
  }

  if (args.next) return null;

  if (!args.issue || !/^\d+$/.test(args.issue)) return "Missing required --issue <N>.";
  if (!args.agentId) return "Missing required --agent-id <unique-session-id>.";
  if (!SAFE_AGENT_ID.test(args.agentId)) {
    return `Agent id "${args.agentId}" must match ${SAFE_AGENT_ID}: letters, digits, dot, underscore, and hyphen only.`;
  }
  return null;
};

/**
 * @typedef {{
 *   integrationBranch?: string,
 *   claimRefPrefix: string,
 *   reservationRefPrefix?: string,
 *   reservations?: ReservationSpec[],
 * }} ReserveConfig
 */

/**
 * @param {{
 *   argv: string[],
 *   config: ReserveConfig,
 *   gh: (...args: string[]) => string,
 *   stdout?: (line: string) => void,
 *   stderr?: (line: string) => void,
 * }} input
 * @returns {number} Process exit code.
 */
export const reserve = ({
  argv,
  config,
  gh,
  stdout = console.log,
  stderr = console.error,
}) => {
  const args = parseArgs(argv);
  const specs = reservationSpecs(config);
  const problem = usageProblem(args, specs);

  if (problem) {
    stderr(problem);
    stderr(USAGE);
    return EXIT.usage;
  }

  const repositoryView = JSON.parse(
    gh("repo", "view", "--json", "nameWithOwner,defaultBranchRef"),
  );
  const repository = repositoryView.nameWithOwner;
  const branch =
    config.integrationBranch || repositoryView.defaultBranchRef?.name || "main";
  const prefix = reservationRefPrefix(config);

  if (args.sweep) {
    return sweep({ gh, repository, branch, config, specs, prefix, dryRun: args.dryRun, stdout, stderr });
  }

  if (args.release) {
    const issue = /** @type {string} */ (args.issue);
    const result = releaseIssueReservations({
      gh,
      repository,
      config,
      issue,
      dryRun: args.dryRun,
      stdout,
      stderr,
    });
    if (result.unknown > 0) return EXIT.inconclusive;
    if (result.failed > 0) return EXIT.writeFailed;
    if (result.released.length === 0) stdout(`No reservations held for #${issue}; already clear.`);
    if (args.dryRun) stdout("\n(dry run: nothing was deleted)");
    return EXIT.ok;
  }

  const spec = /** @type {ReservationSpec} */ (
    specs.find((candidate) => candidate.name === args.kind)
  );

  const computed = nextValue({ gh, repository, branch, prefix, spec });

  if (!computed.ok) {
    stderr(
      `Nothing was reserved: ${computed.reason}. A listing that could not be established is not evidence a value is free.`,
    );
    return EXIT.inconclusive;
  }

  if (args.next) {
    stdout(`NEXT_KIND=${spec.name}`);
    stdout(`NEXT_VALUE=${computed.next}`);
    if (computed.integrationMax !== null) {
      stdout(`INTEGRATION_MAX=${computed.integrationMax}`);
    }
    return EXIT.ok;
  }

  const issue = /** @type {string} */ (args.issue);
  const agentId = /** @type {string} */ (args.agentId);

  // A reservation outlives nothing it was made for: it is tied to the issue's
  // claim, released with it, and swept once it is gone. One made under no
  // claim would be swept on the next pass, so refuse it now instead.
  const claimRef = `${config.claimRefPrefix}${issue}`;
  const claimed = reservationPresence(gh, repository, claimRef);

  if (claimed.kind === "unknown") {
    stderr(
      `Nothing was reserved: whether #${issue} is claimed could not be established (${claimed.reason}).`,
    );
    return EXIT.inconclusive;
  }

  if (claimed.kind === "absent") {
    stderr(
      `Nothing was reserved: #${issue} holds no claim (\`refs/heads/${claimRef}\` is absent). Claim it with claim.mjs first.`,
    );
    return EXIT.notClaimed;
  }

  if (args.dryRun) {
    stdout(`Would reserve ${spec.name} ${computed.next} for #${issue} as \`refs/heads/${reservationRefName({ prefix, name: spec.name, value: computed.next })}\`.`);
    stdout("\n(dry run: no commit and no ref were written)");
    return EXIT.ok;
  }

  let tree;
  try {
    tree = JSON.parse(gh("api", `repos/${repository}/git/commits/${computed.tipSha}`))?.tree?.sha;
  } catch (error) {
    stderr(`Nothing was reserved: the integration tip could not be read (${describeError(error)}).`);
    return EXIT.inconclusive;
  }

  if (typeof tree !== "string" || tree === "") {
    stderr("Nothing was reserved: the integration tip reported no tree.");
    return EXIT.inconclusive;
  }

  let candidate = computed.next;
  const width = candidate.length;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const refName = reservationRefName({ prefix, name: spec.name, value: candidate });
    const written = writeReservation({
      gh,
      repository,
      tree,
      baseSha: computed.tipSha,
      refName,
      message: reservationMessage({ name: spec.name, value: candidate, issue, agentId }),
    });

    if (written.ok) {
      stdout(`RESERVED_KIND=${spec.name}`);
      stdout(`RESERVED_VALUE=${candidate}`);
      stdout(`RESERVED_REF=refs/heads/${refName}`);
      stdout(`RESERVED_ISSUE=${issue}`);
      return EXIT.ok;
    }

    if (written.stage === "commit") {
      stderr(`Nothing was reserved: ${written.reason}.`);
      return EXIT.writeFailed;
    }

    // A refused create is most likely a lost race. Which happened is
    // established by listing again, never by reading the failure itself.
    const after = reservedValues({ gh, repository, prefix, name: spec.name });

    if (!after.ok) {
      stderr(`Nothing was reserved: the create of \`${refName}\` failed (${written.reason}) and ${after.reason}.`);
      return EXIT.inconclusive;
    }

    if (!after.items.includes(candidate)) {
      stderr(`Nothing was reserved: \`refs/heads/${refName}\` could not be created (${written.reason}).`);
      return EXIT.writeFailed;
    }

    // Somebody else holds it now. Move above everything they could have taken.
    const top = highest([candidate, ...after.items]);
    candidate = (BigInt(/** @type {string} */ (top)) + 1n).toString().padStart(width, "0");
  }

  stderr(`Nothing was reserved: ${MAX_ATTEMPTS} successive values were taken while this ran. Try again.`);
  return EXIT.exhausted;
};

/**
 * Reclaims reservations nothing holds any more: the issue is closed, its claim
 * ref is gone, or the value has landed on the integration branch (so the next
 * value is above it whatever happens to the ref). A reservation that cannot be
 * read, or whose issue cannot be checked, is reported and left alone.
 *
 * @param {{
 *   gh: (...args: string[]) => string,
 *   repository: string,
 *   branch: string,
 *   config: ReserveConfig,
 *   specs: ReservationSpec[],
 *   prefix: string,
 *   dryRun: boolean,
 *   stdout: (line: string) => void,
 *   stderr: (line: string) => void,
 * }} input
 * @returns {number}
 */
export const sweep = ({ gh, repository, branch, config, specs, prefix, dryRun, stdout, stderr }) => {
  const all = readReservations(gh, repository, prefix);

  if (!all.ok) {
    stderr(`The reservation namespace could not be listed (${all.reason}). Nothing was swept.`);
    return EXIT.inconclusive;
  }

  if (all.items.length === 0) {
    stdout("No reservations exist; nothing to sweep.");
    return EXIT.ok;
  }

  /** @type {Map<string, { kind: "open" | "closed" } | { kind: "unknown", reason: string }>} */
  const issueStates = new Map();
  const issueState = (/** @type {string} */ issue) => {
    if (!issueStates.has(issue)) {
      try {
        const state = JSON.parse(gh("issue", "view", issue, "--json", "state"))?.state;
        issueStates.set(
          issue,
          state === "OPEN"
            ? { kind: "open" }
            : typeof state === "string"
              ? { kind: "closed" }
              : { kind: "unknown", reason: `#${issue} reported no state` },
        );
      } catch (error) {
        issueStates.set(issue, { kind: "unknown", reason: `#${issue} could not be read (${describeError(error)})` });
      }
    }
    return /** @type {{ kind: "open" | "closed" } | { kind: "unknown", reason: string }} */ (issueStates.get(issue));
  };

  /** @type {Map<string, ReturnType<typeof reservationPresence>>} */
  const claims = new Map();
  const claimOf = (/** @type {string} */ issue) => {
    if (!claims.has(issue)) {
      claims.set(issue, reservationPresence(gh, repository, `${config.claimRefPrefix}${issue}`));
    }
    return /** @type {ReturnType<typeof reservationPresence>} */ (claims.get(issue));
  };

  /** @type {Map<string, { ok: true, max: string | null } | { ok: false, reason: string }>} */
  const landedMax = new Map();
  /** @type {{ ok: true, sha: string } | { ok: false, reason: string } | undefined} */
  let tip;
  const landedOf = (/** @type {string} */ name) => {
    const spec = specs.find((candidate) => candidate.name === name);
    if (!spec) return /** @type {const} */ ({ ok: true, max: null });
    if (!landedMax.has(name)) {
      tip ??= branchTip(gh, repository, branch);
      if (!tip.ok) {
        landedMax.set(name, { ok: false, reason: tip.reason });
      } else {
        const values = valuesAt({ gh, repository, sha: tip.sha, spec });
        landedMax.set(name, values.ok ? { ok: true, max: highest(values.items) } : values);
      }
    }
    return /** @type {{ ok: true, max: string | null } | { ok: false, reason: string }} */ (landedMax.get(name));
  };

  let unreadable = 0;
  let failed = 0;
  let swept = 0;

  for (const item of all.items) {
    if (!item.readable) {
      unreadable += 1;
      stderr(`Leaving ${item.refPath} alone: ${item.reason}. An unreadable reservation is not an abandoned one.`);
      continue;
    }

    /** @type {string | null} */
    let why = null;
    /** @type {string | null} */
    let unknown = null;

    const state = issueState(item.issue);
    if (state.kind === "unknown") unknown = state.reason;
    else if (state.kind === "closed") why = `#${item.issue} is closed`;

    if (why === null && unknown === null) {
      const claim = claimOf(item.issue);
      if (claim.kind === "unknown") unknown = claim.reason;
      else if (claim.kind === "absent") why = `#${item.issue} no longer holds a claim`;
    }

    if (why === null && unknown === null) {
      const landed = landedOf(item.name);
      if (!landed.ok) unknown = landed.reason;
      else if (landed.max !== null && BigInt(item.value) <= BigInt(landed.max)) {
        why = `\`${branch}\` already carries ${item.name} ${landed.max}`;
      }
    }

    if (unknown !== null) {
      unreadable += 1;
      stderr(`Leaving ${item.refPath} alone: ${unknown}.`);
      continue;
    }

    if (why === null) {
      stdout(`${item.refPath}: live — ${item.name} ${item.value} for #${item.issue} (\`${item.agent}\`).`);
      continue;
    }

    if (dryRun) {
      stdout(`Would delete ${item.refPath} (${why}).`);
      swept += 1;
      continue;
    }

    try {
      gh("api", "--method", "DELETE", `repos/${repository}/git/${item.refPath}`);
    } catch (error) {
      failed += 1;
      stderr(`\`${item.refPath}\` could not be deleted (${describeError(error)}).`);
      continue;
    }

    swept += 1;
    stdout(`SWEPT_RESERVATION=${item.refPath} (${why})`);
  }

  stdout(
    `Swept ${swept} reservation(s)${dryRun ? " (dry run: nothing was deleted)" : ""}; ${unreadable} left unread, ${failed} delete(s) failed.`,
  );

  if (failed > 0) return EXIT.writeFailed;
  if (unreadable > 0) return EXIT.inconclusive;
  return EXIT.ok;
};

export default reserve;
