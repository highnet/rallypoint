#!/usr/bin/env node

// `reserve.mjs`'s ordered-identifier reservations, against a fake `gh`. No
// network.
//
//   npm run cli:test        (builds the registry first, then runs this)

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const scripts = resolve(root, "registry/rallypoint/.rallypoint/scripts");
const load = (path) => import(pathToFileURL(resolve(scripts, path)).href);

const spec = await load("lib/reservation-spec.mjs");
const { EXIT, MAX_ATTEMPTS, releaseIssueReservations, reserve } = await load("lib/reserve.mjs");
const { validateConfig } = await load("lib/config.mjs");
const { coordinationRefs } = await load("lib/git-data.mjs");
const { cleanup } = await load("lib/cleanup.mjs");
const { releaseClaim } = await load("lib/release-claim.mjs");
const { janitorPass } = await load("janitor-pass.mjs");

const template = JSON.parse(
  await readFile(resolve(root, "registry/rallypoint/.rallypoint/config.json"), "utf8"),
);

const REPO = "acme/app";
const MIGRATION = { name: "migration", glob: "db/migrations/*.sql", pattern: "^(\\d{14})_" };
const config = {
  ...template,
  sharedIdentity: "rallypoint-bot",
  reservations: [MIGRATION, { name: "seq", glob: "seq/*.txt", pattern: "^(\\d+)-", initial: "0001" }],
};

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

const quiet = { stdout: () => {}, stderr: () => {} };
const capture = () => {
  const out = [];
  const err = [];
  return { out, err, stdout: (line) => out.push(line), stderr: (line) => err.push(line) };
};
const valueOf = (lines, key) =>
  lines.find((line) => line.startsWith(`${key}=`))?.slice(key.length + 1);

/**
 * A fake board: the integration branch's files, open pull requests with their
 * files, issue states, and every ref. Refs are shared state, so two `reserve`
 * runs against the same board race the way two sessions would.
 */
const fakeBoard = ({
  mainFiles = [],
  pulls = {},
  issues = { 7: "OPEN", 8: "OPEN" },
  refs = {},
  failOn = () => false,
  beforeCreate = () => {},
  onCall = () => {},
} = {}) => {
  const board = { refs: { "refs/heads/main": "main-sha", ...refs }, commits: {}, calls: [], deleted: [] };
  // The files at each integration tip; `onCall` may land a merge by adding one.
  board.files = { "main-sha": mainFiles };
  let counter = 0;

  // Trees, built from `mainFiles` one directory level at a time.
  const treeOf = (tip, dir) => {
    const prefix = dir === "" ? "" : `${dir}/`;
    const names = new Map();
    for (const path of board.files[tip]) {
      if (!path.startsWith(prefix)) continue;
      const rest = path.slice(prefix.length);
      const [head, ...tail] = rest.split("/");
      names.set(head, tail.length > 0 ? "tree" : "blob");
    }
    return {
      truncated: false,
      tree: [...names].map(([path, type]) => ({ path, type, sha: `tree:${tip}:${prefix}${path}` })),
    };
  };

  board.gh = (...args) => {
    board.calls.push(args);
    onCall(args, board);
    if (failOn(args)) throw Object.assign(new Error("boom"), { stderr: "gh: HTTP 502 boom" });
    const [noun, verb] = args;

    if (noun === "repo" && verb === "view") {
      return JSON.stringify({ nameWithOwner: REPO, defaultBranchRef: { name: "main" } });
    }
    if (noun === "pr" && verb === "list") {
      return JSON.stringify(
        Object.keys(pulls).map((number) => ({
          number: Number(number),
          headRefName: `agent/${number}-x`,
          headRefOid: "h",
          body: "",
          updatedAt: "2026-12-01T00:00:00Z",
        })),
      );
    }
    if (noun === "issue" && verb === "view") {
      const [, , number, , fields] = args;
      if (fields === "state") return JSON.stringify({ state: issues[number] ?? "OPEN" });
      return JSON.stringify({
        state: issues[number] ?? "OPEN",
        labels: [],
        assignees: [{ login: "rallypoint-bot" }],
        comments: [],
      });
    }
    if (noun === "issue" && (verb === "edit" || verb === "comment")) return "";

    if (noun !== "api") throw new Error(`unexpected gh ${args.join(" ")}`);

    const methodAt = args.indexOf("--method");
    const method = methodAt === -1 ? "GET" : args[methodAt + 1];
    const path = args.find((entry, index) => index > 0 && entry.startsWith("repos/"));
    const field = (key) =>
      args.filter((_, index) => args[index - 1] === "-f").find((pair) => pair.startsWith(`${key}=`))?.slice(key.length + 1);
    const rest = path.slice(`repos/${REPO}/`.length);

    if (method === "GET" && rest.startsWith("git/ref/heads/")) {
      const ref = `refs/heads/${rest.slice("git/ref/heads/".length)}`;
      if (!board.refs[ref]) throw Object.assign(new Error("Not Found"), { stderr: "gh: Not Found (HTTP 404)" });
      return JSON.stringify({ ref, object: { sha: board.refs[ref] } });
    }
    if (method === "GET" && rest.startsWith("git/matching-refs/heads/")) {
      const prefix = `refs/heads/${rest.slice("git/matching-refs/heads/".length).split("?")[0]}`;
      return JSON.stringify(
        Object.entries(board.refs)
          .filter(([ref]) => ref.startsWith(prefix))
          .map(([ref, sha]) => ({ ref, object: { sha } })),
      );
    }
    if (method === "GET" && rest.startsWith("git/trees/")) {
      const sha = rest.slice("git/trees/".length);
      if (board.files[sha]) return JSON.stringify(treeOf(sha, ""));
      const [, tip, ...dir] = sha.split(":");
      return JSON.stringify(treeOf(tip, dir.join(":")));
    }
    if (method === "GET" && rest.startsWith("git/commits/")) {
      const sha = rest.slice("git/commits/".length);
      if (board.files[sha]) return JSON.stringify({ sha, tree: { sha: `${sha}-tree` }, message: "main" });
      if (!board.commits[sha]) throw Object.assign(new Error("Not Found"), { stderr: "gh: Not Found (HTTP 404)" });
      return JSON.stringify({ sha, ...board.commits[sha] });
    }
    if (method === "GET" && /^pulls\/\d+\/files/.test(rest)) {
      const number = rest.split("/")[1];
      const page = Number(/page=(\d+)/.exec(rest)?.[1] ?? 1);
      return JSON.stringify(page === 1 ? (pulls[number] ?? []).map((filename) => ({ filename, status: "added" })) : []);
    }
    if (method === "POST" && rest === "git/commits") {
      counter += 1;
      const sha = `c${counter}`;
      board.commits[sha] = { message: field("message"), tree: { sha: field("tree") }, parents: [{ sha: field("parents[]") }] };
      return JSON.stringify({ sha });
    }
    if (method === "POST" && rest === "git/refs") {
      const ref = field("ref");
      beforeCreate(ref, board);
      if (board.refs[ref]) throw Object.assign(new Error("exists"), { stderr: "gh: Reference already exists (HTTP 422)" });
      board.refs[ref] = field("sha");
      return JSON.stringify({ ref });
    }
    if (method === "DELETE" && rest.startsWith("git/refs/")) {
      const ref = rest.slice("git/".length);
      delete board.refs[ref];
      board.deleted.push(ref);
      return "";
    }
    throw new Error(`unexpected gh ${args.join(" ")}`);
  };

  /** Seeds a reservation the way `reserve.mjs` writes one. */
  board.seed = ({ name = "migration", value, issue, agentId = "other" }) => {
    counter += 1;
    const sha = `seed${counter}`;
    board.commits[sha] = {
      message: spec.reservationMessage({ name, value, issue: String(issue), agentId }),
      parents: [{ sha: "main-sha" }],
    };
    board.refs[`refs/heads/rallypoint-reservations/${name}/${value}`] = sha;
  };

  return board;
};

const claimed = (...issues) =>
  Object.fromEntries(issues.map((issue) => [`refs/heads/rallypoint-claims/issue-${issue}`, "main-sha"]));
const reserveArgs = (issue, agentId = `agent-${issue}`, kind = "migration") =>
  ["--issue", String(issue), "--kind", kind, "--agent-id", agentId];
const reserved = (board) =>
  Object.keys(board.refs).filter((ref) => ref.startsWith("refs/heads/rallypoint-reservations/")).sort();

// --- configuration -------------------------------------------------------

test("the shipped config template is valid and declares no kinds", () => {
  assert.deepEqual(validateConfig(template), { ok: true });
  assert.deepEqual(template.reservations, []);
  assert.equal(template.reservationRefPrefix, spec.DEFAULT_RESERVATION_REF_PREFIX);
});

test("a config without reservation keys still validates", () => {
  const { reservations, reservationRefPrefix, ...older } = template;
  void reservations;
  void reservationRefPrefix;
  assert.deepEqual(validateConfig(older), { ok: true });
});

test("malformed reservations are rejected with a reason each", () => {
  const problems = (reservations, extra = {}) => {
    const result = validateConfig({ ...template, reservations, ...extra });
    return result.ok ? [] : result.problems;
  };
  assert.deepEqual(problems([MIGRATION]), []);
  assert.match(problems("nope").join(), /must be an array/);
  assert.match(problems([{ ...MIGRATION, name: "Bad Name" }]).join(), /name must be/);
  assert.match(problems([MIGRATION, MIGRATION]).join(), /declared twice/);
  assert.match(problems([{ ...MIGRATION, glob: "db/*/x.sql" }]).join(), /only in its last segment/);
  assert.match(problems([{ ...MIGRATION, glob: "../x/*.sql" }]).join(), /relative path/);
  assert.match(problems([{ ...MIGRATION, pattern: "^\\d+_" }]).join(), /capture the value/);
  assert.match(problems([{ ...MIGRATION, pattern: "(" }]).join(), /not a valid regular expression/);
  assert.match(problems([{ ...MIGRATION, initial: "abc" }]).join(), /initial must be/);
  assert.match(
    problems([MIGRATION], { reservationRefPrefix: "rallypoint-claims/" }).join(),
    /must not be prefixes of one another/,
  );
});

test("reservation refs are coordination refs, so a cloud session can release them", () => {
  const isCoordination = coordinationRefs(template);
  assert.equal(isCoordination("refs/heads/rallypoint-reservations/migration/1"), true);
  assert.equal(coordinationRefs({})("refs/heads/rallypoint-reservations/migration/1"), true);
  assert.equal(isCoordination("refs/heads/agent/1-x"), false);
});

// --- matching and arithmetic ---------------------------------------------

test("valueOfPath matches the glob's directory and the pattern's first group", () => {
  assert.equal(spec.valueOfPath(MIGRATION, "db/migrations/20261208120000_init.sql"), "20261208120000");
  assert.equal(spec.valueOfPath(MIGRATION, "db/migrations/nested/20261208120000_init.sql"), null);
  assert.equal(spec.valueOfPath(MIGRATION, "db/migrations/20261208120000_init.ts"), null);
  assert.equal(spec.valueOfPath(MIGRATION, "db/migrations/README.sql"), null);
  assert.equal(spec.valueOfPath({ name: "x", glob: "*.sql", pattern: "^(\\d+)" }, "12_a.sql"), "12");
});

test("the next value is one above the highest, keeping fixed width", () => {
  assert.equal(spec.nextFreeValue({ spec: MIGRATION, taken: [] }), "1");
  assert.equal(spec.nextFreeValue({ spec: { ...MIGRATION, initial: "0001" }, taken: [] }), "0001");
  assert.equal(spec.nextFreeValue({ spec: MIGRATION, taken: ["0041", "0009"] }), "0042");
  assert.equal(spec.nextFreeValue({ spec: MIGRATION, taken: ["99", "100"] }), "101");
  assert.equal(
    spec.nextFreeValue({ spec: MIGRATION, taken: ["20261208120000", "20261208115959"] }),
    "20261208120001",
  );
  // Beyond Number.MAX_SAFE_INTEGER: compared as integers, not floats.
  assert.equal(spec.nextFreeValue({ spec: MIGRATION, taken: ["99999999999999999998"] }), "99999999999999999999");
});

test("ref names and commit messages round-trip", () => {
  const prefix = spec.DEFAULT_RESERVATION_REF_PREFIX;
  const name = spec.reservationRefName({ prefix, name: "migration", value: "0042" });
  assert.equal(name, "rallypoint-reservations/migration/0042");
  assert.deepEqual(spec.parseReservationRefName(`refs/heads/${name}`, prefix), { name: "migration", value: "0042" });
  assert.equal(spec.parseReservationRefName("rallypoint-reservations/migration/x", prefix), null);
  assert.deepEqual(
    spec.parseReservationMessage(spec.reservationMessage({ name: "migration", value: "0042", issue: "7", agentId: "a.b" })),
    { name: "migration", value: "0042", issue: "7", agent: "a.b" },
  );
  assert.equal(spec.parseReservationMessage("no trailers"), null);
});

// --- reserving -----------------------------------------------------------

const MAIN = ["db/migrations/20261201000000_a.sql", "db/migrations/20261201000005_b.sql", "README.md"];

test("reserves above the integration branch's highest value", () => {
  const board = fakeBoard({ mainFiles: MAIN, refs: claimed(7) });
  const io = capture();
  assert.equal(reserve({ argv: reserveArgs(7), config, gh: board.gh, ...io }), EXIT.ok);
  assert.equal(valueOf(io.out, "RESERVED_VALUE"), "20261201000006");
  assert.equal(valueOf(io.out, "RESERVED_REF"), "refs/heads/rallypoint-reservations/migration/20261201000006");
  const sha = board.refs["refs/heads/rallypoint-reservations/migration/20261201000006"];
  assert.deepEqual(spec.parseReservationMessage(board.commits[sha].message), {
    name: "migration",
    value: "20261201000006",
    issue: "7",
    agent: "agent-7",
  });
});

test("reserves above every open pull request's files and every existing reservation", () => {
  const board = fakeBoard({
    mainFiles: MAIN,
    pulls: { 41: ["db/migrations/20261201000009_c.sql", "src/x.ts"], 42: ["db/migrations/20261201000007_d.sql"] },
    refs: claimed(7, 8),
  });
  board.seed({ value: "20261201000011", issue: 8 });
  const io = capture();
  assert.equal(reserve({ argv: reserveArgs(7), config, gh: board.gh, ...io }), EXIT.ok);
  assert.equal(valueOf(io.out, "RESERVED_VALUE"), "20261201000012");
});

test("never below the integration branch, whatever a reservation says", () => {
  const board = fakeBoard({ mainFiles: MAIN, refs: claimed(7, 8) });
  board.seed({ value: "20261201000002", issue: 8 });
  const io = capture();
  reserve({ argv: reserveArgs(7), config, gh: board.gh, ...io });
  assert.equal(valueOf(io.out, "RESERVED_VALUE"), "20261201000006");
});

test("two workers reserving in sequence get distinct values", () => {
  const board = fakeBoard({ mainFiles: MAIN, refs: claimed(7, 8) });
  const first = capture();
  const second = capture();
  reserve({ argv: reserveArgs(7), config, gh: board.gh, ...first });
  reserve({ argv: reserveArgs(8), config, gh: board.gh, ...second });
  assert.equal(valueOf(first.out, "RESERVED_VALUE"), "20261201000006");
  assert.equal(valueOf(second.out, "RESERVED_VALUE"), "20261201000007");
});

test("two workers racing for the same value get distinct values", () => {
  // Worker 8 computes the same next value as worker 7, and worker 7's create
  // lands between worker 8's listing and its own create.
  let raced = false;
  const board = fakeBoard({
    mainFiles: MAIN,
    refs: claimed(7, 8),
    beforeCreate: (ref, current) => {
      if (raced) return;
      raced = true;
      const inner = capture();
      raced = true;
      const rival = reserve({ argv: reserveArgs(7), config, gh: current.gh, ...inner });
      assert.equal(rival, EXIT.ok);
      assert.equal(valueOf(inner.out, "RESERVED_VALUE"), ref.split("/").at(-1));
    },
  });
  const io = capture();
  assert.equal(reserve({ argv: reserveArgs(8), config, gh: board.gh, ...io }), EXIT.ok);
  assert.equal(valueOf(io.out, "RESERVED_VALUE"), "20261201000007");
  assert.deepEqual(reserved(board), [
    "refs/heads/rallypoint-reservations/migration/20261201000006",
    "refs/heads/rallypoint-reservations/migration/20261201000007",
  ]);
});

test("a merge and release landing mid-listing cannot hand the merged value out again", () => {
  // Worker 8's PR carries ...0006 under a reservation. While worker 7 is
  // computing its value, that PR merges and close-referenced-issues releases
  // the reservation. Whichever listing the merge falls between, ...0006 must
  // still be seen in one of the three places.
  for (const after of ["matching-refs", "pr list", "pulls/"]) {
    let merged = false;
    const board = fakeBoard({
      mainFiles: MAIN,
      pulls: { 50: ["db/migrations/20261201000006_e.sql"] },
      refs: claimed(7, 8),
      onCall: (args, current) => {
        if (merged || !args.join(" ").includes(after)) return;
        if (after === "matching-refs" && !args.join(" ").includes("rallypoint-reservations")) return;
        merged = true;
        current.files["main-sha-2"] = [...MAIN, "db/migrations/20261201000006_e.sql"];
        current.refs["refs/heads/main"] = "main-sha-2";
        current.pullsMerged = true;
        delete current.refs["refs/heads/rallypoint-reservations/migration/20261201000006"];
      },
    });
    board.seed({ value: "20261201000006", issue: 8 });
    const listPulls = board.gh;
    board.gh = (...args) => {
      const out = listPulls(...args);
      if (board.pullsMerged && args[0] === "pr" && args[1] === "list") return "[]";
      return out;
    };
    const io = capture();
    assert.equal(reserve({ argv: reserveArgs(7), config, gh: board.gh, ...io }), EXIT.ok, after);
    assert.equal(merged, true, after);
    assert.equal(valueOf(io.out, "RESERVED_VALUE"), "20261201000007", after);
  }
});

test("a run that loses every race gives up with exit 5", () => {
  const board = fakeBoard({
    mainFiles: MAIN,
    refs: claimed(7),
    beforeCreate: (ref, current) => {
      current.refs[ref] = "someone-else";
    },
  });
  assert.equal(reserve({ argv: reserveArgs(7), config, gh: board.gh, ...quiet }), EXIT.exhausted);
  assert.equal(reserved(board).length, MAX_ATTEMPTS);
});

test("a first value comes from `initial` and keeps its width", () => {
  const board = fakeBoard({ refs: claimed(7) });
  const io = capture();
  reserve({ argv: reserveArgs(7, "agent-7", "seq"), config, gh: board.gh, ...io });
  assert.equal(valueOf(io.out, "RESERVED_VALUE"), "0001");
  const again = capture();
  reserve({ argv: reserveArgs(7, "agent-7", "seq"), config, gh: board.gh, ...again });
  assert.equal(valueOf(again.out, "RESERVED_VALUE"), "0002");
});

test("refuses to reserve under no claim, and writes nothing", () => {
  const board = fakeBoard({ mainFiles: MAIN });
  assert.equal(reserve({ argv: reserveArgs(7), config, gh: board.gh, ...quiet }), EXIT.notClaimed);
  assert.deepEqual(reserved(board), []);
});

test("an unreadable listing reserves nothing (exit 3)", () => {
  for (const failOn of [
    (args) => args.some((arg) => /pulls\/\d+\/files/.test(arg)),
    (args) => args.some((arg) => /git\/trees/.test(arg)),
    (args) => args.some((arg) => /matching-refs\/heads\/rallypoint-reservations/.test(arg)),
    (args) => args[0] === "pr",
  ]) {
    const board = fakeBoard({ mainFiles: MAIN, pulls: { 41: [] }, refs: claimed(7), failOn });
    assert.equal(reserve({ argv: reserveArgs(7), config, gh: board.gh, ...quiet }), EXIT.inconclusive);
    assert.deepEqual(reserved(board), []);
  }
});

test("a truncated tree is not evidence of absence", () => {
  const board = fakeBoard({ mainFiles: MAIN, refs: claimed(7) });
  const base = board.gh;
  board.gh = (...args) =>
    args.some((arg) => /git\/trees\/main-sha/.test(arg)) ? JSON.stringify({ truncated: true, tree: [] }) : base(...args);
  assert.equal(reserve({ argv: reserveArgs(7), config, gh: board.gh, ...quiet }), EXIT.inconclusive);
});

test("--next prints the next free value and writes nothing", () => {
  const board = fakeBoard({ mainFiles: MAIN });
  const io = capture();
  assert.equal(reserve({ argv: ["--next", "--kind", "migration"], config, gh: board.gh, ...io }), EXIT.ok);
  assert.equal(valueOf(io.out, "NEXT_VALUE"), "20261201000006");
  assert.equal(valueOf(io.out, "INTEGRATION_MAX"), "20261201000005");
  assert.equal(board.calls.some((args) => args.includes("POST")), false);
});

test("--dry-run writes nothing", () => {
  const board = fakeBoard({ mainFiles: MAIN, refs: claimed(7) });
  assert.equal(reserve({ argv: [...reserveArgs(7), "--dry-run"], config, gh: board.gh, ...quiet }), EXIT.ok);
  assert.deepEqual(reserved(board), []);
});

test("usage errors name what is wrong", () => {
  const board = fakeBoard();
  const code = (argv, cfg = config) => {
    const io = capture();
    return [reserve({ argv, config: cfg, gh: board.gh, ...io }), io.err.join("\n")];
  };
  assert.deepEqual(code(["--issue", "7", "--agent-id", "a"])[0], EXIT.usage);
  assert.match(code(["--issue", "7", "--kind", "nope", "--agent-id", "a"])[1], /configured kinds: migration, seq/);
  assert.match(code(["--kind", "migration", "--issue", "7"])[1], /--agent-id/);
  assert.match(code(["--kind", "migration", "--issue", "7", "--agent-id", "bad id"])[1], /must match/);
  assert.match(code(["--kind", "migration", "--issue", "7", "--agent-id", "a"], template)[1], /not configured, and no reservation kinds are/);
  assert.match(code(["--sweep", "--issue", "7"])[1], /--sweep takes no other argument/);
  assert.match(code(["--release"])[1], /--release needs --issue/);
  assert.match(code(["--release", "--sweep"])[1], /at most one/);
});

// --- releasing with the claim --------------------------------------------

test("releaseIssueReservations deletes only that issue's reservations", () => {
  const board = fakeBoard();
  board.seed({ value: "1", issue: 7 });
  board.seed({ value: "2", issue: 8 });
  board.seed({ name: "seq", value: "3", issue: 7 });
  const result = releaseIssueReservations({ gh: board.gh, repository: REPO, config, issue: "7", ...quiet });
  assert.deepEqual(result.released.sort(), [
    "refs/heads/rallypoint-reservations/migration/1",
    "refs/heads/rallypoint-reservations/seq/3",
  ]);
  assert.deepEqual(reserved(board), ["refs/heads/rallypoint-reservations/migration/2"]);
});

test("reserve.mjs --release frees an issue's reservations", () => {
  const board = fakeBoard();
  board.seed({ value: "1", issue: 7 });
  assert.equal(reserve({ argv: ["--release", "--issue", "7"], config, gh: board.gh, ...quiet }), EXIT.ok);
  assert.deepEqual(reserved(board), []);
});

test("cleanup.mjs releases a closed issue's reservations with its claim", () => {
  const board = fakeBoard({ issues: { 7: "CLOSED" }, refs: claimed(7) });
  board.seed({ value: "1", issue: 7 });
  const hooked = [];
  const code = cleanup({
    argv: ["--issue", "7"],
    config,
    gh: board.gh,
    ...quiet,
    afterRelease: ({ issue, repository }) => {
      hooked.push(issue);
      releaseIssueReservations({ gh: board.gh, repository, config, issue, ...quiet });
    },
  });
  assert.equal(code, 0);
  assert.deepEqual(hooked, ["7"]);
  assert.deepEqual(reserved(board), []);
});

test("cleanup.mjs leaves an open issue's reservations alone", () => {
  const board = fakeBoard({ refs: claimed(7) });
  const hooked = [];
  cleanup({ argv: ["--issue", "7"], config, gh: board.gh, ...quiet, afterRelease: () => hooked.push(1) });
  assert.deepEqual(hooked, []);
});

test("release-claim.mjs runs its after-release hook only on a real release", () => {
  const run = (argv) => {
    const board = fakeBoard();
    const hooked = [];
    const code = releaseClaim({
      argv,
      config,
      gh: board.gh,
      git: () => "",
      ...quiet,
      afterRelease: ({ issue }) => hooked.push(issue),
    });
    return { code, hooked };
  };
  // An assigned issue with no claim ref: the stale-assignee release path.
  assert.deepEqual(run(["--issue", "7", "--agent-id", "janitor"]), { code: 0, hooked: ["7"] });
  assert.deepEqual(run(["--issue", "7", "--agent-id", "janitor", "--dry-run"]), { code: 0, hooked: [] });
  assert.deepEqual(run(["--issue", "7"]), { code: 1, hooked: [] });
});

test("a failing after-release hook does not change release-claim's exit code", () => {
  const board = fakeBoard();
  const io = capture();
  const code = releaseClaim({
    argv: ["--issue", "7", "--agent-id", "janitor"],
    config,
    gh: board.gh,
    git: () => "",
    ...io,
    afterRelease: () => {
      throw new Error("listing failed");
    },
  });
  assert.equal(code, 0);
  assert.match(io.err.join("\n"), /reserve\.mjs --sweep/);
});

// --- sweeping ------------------------------------------------------------

test("--sweep reclaims released, closed, and landed reservations and keeps live ones", () => {
  const board = fakeBoard({
    mainFiles: MAIN,
    issues: { 7: "OPEN", 8: "CLOSED", 9: "OPEN", 10: "OPEN" },
    refs: claimed(7, 8, 10),
  });
  board.seed({ value: "20261201000006", issue: 7 }); // live
  board.seed({ value: "20261201000007", issue: 8 }); // issue closed
  board.seed({ value: "20261201000008", issue: 9 }); // claim released
  board.seed({ value: "20261201000004", issue: 10 }); // value already landed
  const io = capture();
  assert.equal(reserve({ argv: ["--sweep"], config, gh: board.gh, ...io }), EXIT.ok);
  assert.deepEqual(reserved(board), ["refs/heads/rallypoint-reservations/migration/20261201000006"]);
  assert.equal(io.out.filter((line) => line.startsWith("SWEPT_RESERVATION=")).length, 3);
});

test("--sweep --dry-run deletes nothing", () => {
  const board = fakeBoard({ issues: { 8: "CLOSED" } });
  board.seed({ value: "1", issue: 8 });
  assert.equal(reserve({ argv: ["--sweep", "--dry-run"], config, gh: board.gh, ...quiet }), EXIT.ok);
  assert.equal(reserved(board).length, 1);
});

test("--sweep leaves what it cannot read or check (exit 3)", () => {
  const board = fakeBoard({
    failOn: (args) => args[0] === "issue" && args[2] === "8",
  });
  board.seed({ value: "1", issue: 8 });
  board.refs["refs/heads/rallypoint-reservations/migration/2"] = "missing-commit";
  const io = capture();
  assert.equal(reserve({ argv: ["--sweep"], config, gh: board.gh, ...io }), EXIT.inconclusive);
  assert.equal(reserved(board).length, 2);
});

test("--sweep with nothing reserved is a clean no-op", () => {
  const board = fakeBoard();
  const io = capture();
  assert.equal(reserve({ argv: ["--sweep"], config: template, gh: board.gh, ...io }), EXIT.ok);
  assert.match(io.out.join(), /nothing to sweep/);
});

test("janitor-pass.mjs runs the reservation sweep, passing --dry-run through", () => {
  const ran = [];
  janitorPass({
    argv: ["--agent-id", "janitor", "--dry-run"],
    run: (script, args) => {
      ran.push([script, ...args]);
      return { code: 0, stdout: script === "report.mjs" ? "{}" : "" };
    },
    ...quiet,
  });
  assert.deepEqual(
    ran.find(([script]) => script === "reserve.mjs"),
    ["reserve.mjs", "--sweep", "--dry-run"],
  );
});

console.log(`Reservation tests passed: ${passed} cases.`);
