#!/usr/bin/env node

// Builds the merge of a pull request's head and the *current* integration tip
// in a throwaway worktree, runs the adopter's check command on it, and either
// hands the pull request to the fixer (`status:changes-requested` plus the
// failing output) or, with `--merge`, merges it recording the verified
// integration SHA. The rules live in `lib/integration-check.mjs`; this file
// supplies argv, the config, real `git`, and `gh` (which falls back to the REST
// transport when the `gh` binary or GraphQL is absent).
//
//   node .rallypoint/scripts/integration-check.mjs --pr <N> [--command "<cmd>"]... [--merge] [--no-hand-off] [--json]
//   node .rallypoint/scripts/integration-check.mjs --pr <N> --clear-hand-off

import { existsSync, readFileSync } from "node:fs";
import process from "node:process";

import { gh, loadConfig } from "./lib/gh.mjs";
import { git } from "./lib/git.mjs";
import { integrationCheck, spawnCommand } from "./lib/integration-check.mjs";

// The Swarm referee's measure, when this checkout runs a Swarm: a `checks`-mode
// referee is the fallback check command. Unreadable is the same as absent.
const swarmUrl = new URL("../swarm.json", import.meta.url);
let swarm = null;
try {
  swarm = existsSync(swarmUrl) ? JSON.parse(readFileSync(swarmUrl, "utf8")) : null;
} catch {
  swarm = null;
}

process.exit(
  integrationCheck({
    argv: process.argv.slice(2),
    gh,
    git,
    runCommand: spawnCommand,
    config: loadConfig(),
    swarm,
  }),
);
