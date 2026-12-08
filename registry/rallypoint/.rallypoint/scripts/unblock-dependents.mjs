#!/usr/bin/env node

// Requeues the dependents of a closed issue: every open `status:blocked` issue
// whose `Blocked-By:` trailer names it and has now cleared. `--all` is the
// catch-up pass over the whole blocked board. The rules live in
// `lib/blocked-by.mjs`; this file supplies argv, the config, and `gh` (which
// falls back to the REST transport when the `gh` binary or GraphQL is absent).
//
//   node .rallypoint/scripts/unblock-dependents.mjs --issue <N> [--issue <M>] [--dry-run]
//   node .rallypoint/scripts/unblock-dependents.mjs --all [--dry-run]

import { readFileSync } from "node:fs";
import process from "node:process";

import { unblockDependents } from "./lib/blocked-by.mjs";
import { gh } from "./lib/gh.mjs";

const config = JSON.parse(
  readFileSync(new URL("../config.json", import.meta.url), "utf8"),
);

process.exit(unblockDependents({ argv: process.argv.slice(2), gh, config }));
