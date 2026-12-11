#!/usr/bin/env node

// Reserves the next free value of an adopter-configured ordered identifier —
// a database migration version, say — for one claimed issue, so parallel pull
// requests cannot choose the same one.
//
//   reserve.mjs --issue <N> --kind <name> --agent-id <id> [--dry-run]
//   reserve.mjs --next --kind <name>              read-only, e.g. for CI
//   reserve.mjs --release --issue <N> [--dry-run]
//   reserve.mjs --sweep [--dry-run]
//
// The kinds live under `reservations` in `.rallypoint/config.json`. Every rule
// — how the next value is chosen, the atomic ref, what a sweep reclaims —
// lives in `lib/reserve.mjs`; this file supplies argv, the parsed config, and
// a transport.

import process from "node:process";

import { loadConfig, resolveTransport } from "./lib/gh.mjs";
import { reserve } from "./lib/reserve.mjs";

process.exit(
  reserve({ argv: process.argv.slice(2), config: loadConfig(), gh: resolveTransport() }),
);
