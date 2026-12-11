#!/usr/bin/env node

// `unblock-dependents.mjs`'s lookup and sweep, against a fake `gh`. No network.
//
//   npm run cli:test        (builds the registry first, then runs this)

import assert from "node:assert/strict";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const lib = resolve(root, "registry/rallypoint/.rallypoint/scripts/lib/blocked-by.mjs");
const { EXIT, findDependents, unblockDependents } = await import(pathToFileURL(lib).href);

const config = { labels: { blocked: "status:blocked", human: "needs:human" } };
const label = (name) => ({ name });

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

/** A fake board: `blocked` is what `issue list` returns, `states` every issue's state. */
const fakeGh = ({ blocked, states }) => {
  const calls = [];
  const gh = (...args) => {
    calls.push(args);
    const [noun, verb, target] = args;
    if (noun === "issue" && verb === "list") return JSON.stringify(blocked);
    if (noun === "issue" && verb === "view") {
      return JSON.stringify({ state: states[target] ?? "OPEN", closedByPullRequestsReferences: [] });
    }
    if (noun === "issue" && (verb === "edit" || verb === "comment")) return "";
    throw new Error(`unexpected gh ${args.join(" ")}`);
  };
  return { gh, calls };
};

const edits = (calls) =>
  calls.filter(([, verb]) => verb === "edit").map(([, , issue]) => issue).sort();

const board = [
  { number: 10, labels: [label("status:blocked")], body: "Work.\n\nBlocked-By: #5", comments: [] },
  { number: 11, labels: [label("status:blocked")], body: "Blocked-By: #5, #6", comments: [] },
  { number: 12, labels: [label("status:blocked")], body: "Blocked-By: #7", comments: [] },
  { number: 13, labels: [label("status:blocked"), label("needs:human")], body: "Blocked-By: #5", comments: [] },
  { number: 14, labels: [label("status:blocked")], body: "No trailer here; mentions #5.", comments: [] },
];

test("findDependents returns only issues whose trailer names the closed issue", () => {
  assert.deepEqual(findDependents({ items: board, closedIssue: 5 }), ["10", "11", "13"]);
  assert.deepEqual(findDependents({ items: board, closedIssue: "#7" }), ["12"]);
  assert.deepEqual(findDependents({ items: board, closedIssue: 99 }), []);
});

test("--issue requeues cleared dependents only: all-or-nothing and needs:human hold", () => {
  const { gh, calls } = fakeGh({ blocked: board, states: { 5: "CLOSED", 6: "OPEN", 7: "CLOSED" } });
  const out = [];
  const code = unblockDependents({ argv: ["--issue", "5"], gh, config, stdout: (l) => out.push(l), stderr: () => {} });
  assert.equal(code, EXIT.ok);
  // #11 still waits on #6; #13 is vetoed; #12 names #7, which this run was not about.
  assert.deepEqual(edits(calls), ["10"]);
});

test("--issue requeues once the last blocker closes", () => {
  const { gh, calls } = fakeGh({ blocked: board, states: { 5: "CLOSED", 6: "CLOSED" } });
  unblockDependents({ argv: ["--issue", "6"], gh, config, stdout: () => {}, stderr: () => {} });
  assert.deepEqual(edits(calls), ["11"]);
});

test("--all catches up every cleared trailer on the board", () => {
  const { gh, calls } = fakeGh({ blocked: board, states: { 5: "CLOSED", 6: "OPEN", 7: "CLOSED" } });
  const code = unblockDependents({ argv: ["--all"], gh, config, stdout: () => {}, stderr: () => {} });
  assert.equal(code, EXIT.ok);
  assert.deepEqual(edits(calls), ["10", "12"]);
});

test("--dry-run edits nothing", () => {
  const { gh, calls } = fakeGh({ blocked: board, states: { 5: "CLOSED", 7: "CLOSED" } });
  unblockDependents({ argv: ["--all", "--dry-run"], gh, config, stdout: () => {}, stderr: () => {} });
  assert.deepEqual(edits(calls), []);
  assert.equal(calls.filter(([, verb]) => verb === "comment").length, 0);
});

test("missing or malformed arguments are a usage error", () => {
  const { gh } = fakeGh({ blocked: [], states: {} });
  const quiet = { gh, config, stdout: () => {}, stderr: () => {} };
  assert.equal(unblockDependents({ argv: [], ...quiet }), EXIT.usage);
  assert.equal(unblockDependents({ argv: ["--issue", "abc"], ...quiet }), EXIT.usage);
});

test("an edit failure is reported as exit 4", () => {
  const { gh: base } = fakeGh({ blocked: board, states: { 5: "CLOSED" } });
  const gh = (...args) => {
    if (args[1] === "edit") throw new Error("refused");
    return base(...args);
  };
  assert.equal(
    unblockDependents({ argv: ["--issue", "5"], gh, config, stdout: () => {}, stderr: () => {} }),
    EXIT.editFailed,
  );
});

console.log(`Blocked-By dependents tests passed: ${passed} cases.`);
