#!/usr/bin/env node

// Rallypoint Swarm runtime. Zero dependencies, Node >= 20.
//
//   node .rallypoint/swarm/swarm.mjs <command> [...]
//   npx rallypoint swarm <command> [...]        (forwards here)
//
// GitHub owns the work (issues, claims, pull requests, reviews, merges — all
// through the vanilla scripts in .rallypoint/scripts/). This runtime owns the
// memory: sessions, progress, retros, messages, referee results, shipped
// versions, buried ideas and concepts, in YOUR Supabase project.
//
// This file and lib/ are frozen to the improver: the swarm cannot edit the
// code that measures it.

import { execFileSync, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, statSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

import { allTargets, parseSwarmConfig } from "./lib/config.mjs";
import { dispatchClaudeCloud } from "./lib/claude-cloud.mjs";
import { DEFAULT_MAX_WAIT_MS, dispatchCodexCloud } from "./lib/codex-cloud.mjs";
import { dispatchLocal, doctorRuntime, probeCodexLocal } from "./lib/local-runtime.mjs";
import { MemoryError, memoryFromEnv } from "./lib/memory.mjs";
import { DEFAULT_ROLE_ORDER, ROLE_WHEN, computeQueues, pickRole, referencedIssues } from "./lib/roles.mjs";
import { referee } from "./lib/referee.mjs";
import { renderUiConfig } from "./lib/ui-config.mjs";

// Turns on live dashboard updates for a project that applied an older schema.
const REALTIME_SQL = ".rallypoint/swarm/realtime.sql";

export const EXIT = { OK: 0, ERROR: 1, MISUSE: 2, REFEREE_FAILED: 3, NOTHING: 4 };

// ---------------------------------------------------------------------------
// argv
// ---------------------------------------------------------------------------

const argv = process.argv.slice(2);
const command = argv[0];
const rest = argv.slice(1);

const flag = (name) => rest.includes(`--${name}`);
const option = (name) => {
  const index = rest.indexOf(`--${name}`);
  if (index < 0) return undefined;
  const value = rest[index + 1];
  return value === undefined || value.startsWith("--") ? undefined : value;
};
const selectedRuntime = (allowSubagent = false) => {
  const runtime = flag("runtime") ? option("runtime")
    : process.env.RALLYPOINT_CODEX_CLOUD_ENV ? "codex-cloud" : undefined;
  if (allowSubagent && runtime === "subagent") return runtime;
  if ((runtime !== undefined || flag("runtime")) && !["claude-local", "claude-cloud", "codex-local", "codex-cloud"].includes(runtime)) {
    throw new UsageError("--runtime must be claude-local, claude-cloud, codex-local or codex-cloud");
  }
  return runtime;
};
const positionals = () => {
  const out = [];
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i].startsWith("--")) {
      const next = rest[i + 1];
      if (next !== undefined && !next.startsWith("--") && !BOOLEAN_FLAGS.has(rest[i].slice(2))) i += 1;
      continue;
    }
    out.push(rest[i]);
  }
  return out;
};
const BOOLEAN_FLAGS = new Set(["json", "dry-run", "force", "no-record", "skip-setup", "help", "kept", "reverted", "abandon", "no-color", "since-change", "first", "if-open"]);

const asJson = flag("json");
const tty = process.stdout.isTTY && !flag("no-color") && !asJson;
const paint = (code, text) => (tty ? `\u001b[${code}m${text}\u001b[0m` : text);
const strong = (text) => paint("1", text);
const green = (text) => paint("32", text);
const amber = (text) => paint("33", text);
const muted = (text) => paint("2", text);

const out = (data, text) => {
  if (asJson) console.log(JSON.stringify(data, null, 2));
  else if (text !== undefined) console.log(text);
};

class UsageError extends Error {}

// ---------------------------------------------------------------------------
// repository context
// ---------------------------------------------------------------------------

const cwd = resolve(option("cwd") ?? process.cwd());
// `rallypoint swarm connect` writes this gitignored file. Variables already
// in the environment win: loadEnvFile never overwrites them.
const LOCAL_ENV = join(cwd, ".rallypoint/swarm/.env.local");
if (existsSync(LOCAL_ENV)) process.loadEnvFile(LOCAL_ENV);
const memory = memoryFromEnv(process.env);

const git = (...args) =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

// GitHub is reached through the loop's own transport (`.rallypoint/scripts/
// lib/gh.mjs`), not a `gh` of this file's own: the `gh` binary by default, the
// REST transport where `gh` is missing or GitHub GraphQL is blocked (a Claude
// Code cloud session), and the same `RALLYPOINT_GH_SCRIPT` test seam. Loaded on
// first use, so `help` and the memory commands still run before the loop is
// installed, and `doctor` can report it missing instead of crashing.
const LOOP_TRANSPORT = new URL("../scripts/lib/gh.mjs", import.meta.url);
let transportModule;
try {
  transportModule = await import(LOOP_TRANSPORT.href);
} catch (error) {
  transportModule = { error };
}
let transport;
const githubTransport = () => {
  if (transport) return transport;
  if (transportModule.error) {
    throw new Error(
      `the Rallypoint loop's GitHub transport is missing (${transportModule.error.message.split("\n")[0]}): run “npx rallypoint@latest add loop”`,
    );
  }
  transport = transportModule.resolveTransport({ cwd, exitOnMissingRepository: false });
  return transport;
};
const gh = (...args) => githubTransport()(...args);
const ghJson = (...args) => JSON.parse(gh(...args) || "null");
const githubDiagnostic = (error) => {
  const detail = String(error.stderr || error.message || error).trim();
  if (transportModule.isGitHubApiHostDenied?.(error)) {
    return `GitHub API host access denied; check api.github.com in the environment network settings: ${detail.split("\n")[0]}`;
  }
  if (error.status === 401 || /\b(?:HTTP 401|Bad credentials|not logged|gh auth login)\b/i.test(detail)) {
    return `GitHub authentication failed; check the configured GitHub credential: ${detail.split("\n")[0]}`;
  }
  return detail.split("\n")[0];
};

const readJsonFile = (path) => JSON.parse(readFileSync(path, "utf8"));

const loadSwarmConfig = () => {
  const path = join(cwd, ".rallypoint/swarm.json");
  if (!existsSync(path)) throw new Error("no .rallypoint/swarm.json here: run “npx rallypoint@latest add swarm” first");
  const { config, problems } = parseSwarmConfig(readFileSync(path, "utf8"));
  if (!config) throw new Error(problems.join("; "));
  return { config, problems };
};

const loadLoopConfig = () => {
  const path = join(cwd, ".rallypoint/config.json");
  return existsSync(path) ? readJsonFile(path) : null;
};

const sessionPath = () => {
  if (process.env.RALLYPOINT_SWARM_SESSION_PATH) return resolve(cwd, process.env.RALLYPOINT_SWARM_SESSION_PATH);
  let gitDir;
  try {
    gitDir = resolve(cwd, git("rev-parse", "--git-dir"));
  } catch {
    gitDir = join(cwd, ".git");
  }
  return join(gitDir, "rallypoint-swarm", "session.json");
};

const readSession = () => {
  if (process.env.RALLYPOINT_SWARM_SESSION) return { id: process.env.RALLYPOINT_SWARM_SESSION };
  const path = sessionPath();
  return existsSync(path) ? readJsonFile(path) : null;
};

// Reserve a writable file before any shared session mutation. Rename in the
// same directory so heartbeat readers never see a partially written pointer.
const withSessionWriter = async (update) => {
  const path = sessionPath();
  const pending = `${path}.${randomBytes(8).toString("hex")}.tmp`;
  try {
    mkdirSync(dirname(path), { recursive: true });
    if (existsSync(path) && !statSync(path).isFile()) throw new Error("path is not a file");
    writeFileSync(pending, "", { flag: "wx", mode: 0o600 });
  } catch (error) {
    throw new Error(`cannot write Swarm session pointer at ${path}: ${error.message}. Set RALLYPOINT_SWARM_SESSION_PATH to a writable file.`);
  }
  try {
    return await update((session) => {
      writeFileSync(pending, `${JSON.stringify(session, null, 2)}\n`);
      renameSync(pending, path);
    });
  } finally {
    rmSync(pending, { force: true });
  }
};

const writeSession = (session) => withSessionWriter((write) => write(session));

const clearSession = () => rmSync(sessionPath(), { force: true });

const requireSession = () => {
  const session = readSession();
  if (!session?.id) throw new UsageError("no open session: run “swarm prepare” first");
  return session;
};

const HEARTBEAT_INTERVAL_MS = 120_000;
const SESSION_LIVE_MS = 10 * 60_000;
const pulse = (id) => memory.heartbeat(id, AbortSignal.timeout(10_000));
const processAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const touch = async (session, patch = {}) =>
  memory.update("swarm_sessions", session.id, { last_seen_at: new Date().toISOString(), ...patch });

const intOrNull = (value) => {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(String(value).replace(/^#/, ""));
  return Number.isInteger(n) ? n : null;
};

const ago = (iso) => {
  if (!iso) return "never";
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`;
};

// ---------------------------------------------------------------------------
// commands
// ---------------------------------------------------------------------------

const commands = {};

commands.help = () => {
  console.log(`
${strong("Rallypoint Swarm")}

${strong("Setup")}
  doctor [--runtime <runtime>]   check env, gh, transport, git, config, memory, realtime, secret
  init [--dry-run]               target labels + goal/visibility into memory
  ui-config [--out <path>] [--force]
                                 generate the project's app/swarm/swarm.config.ts

${strong("A session")}
  prepare [--agent <name>] [--role r] [--target t] [--issue n] [--pr n]
                                 open a session; a dispatched session may name its role here
  next [target] [--only a,b] [--issue N | --pr N]
                                 take your role (merger → fixer → reviewer →
                                 improver → worker → planner → janitor)
  assign [--role r] [--target t] [--issue n] [--pr n] [--if-open]
                                 record what the open session is working on
                                 (claim.mjs, review.mjs and lease.mjs do this)
  heartbeat [--watch-pid <pid>]  refresh the session (repeat while that process lives)
  sweep                         mark stale sessions abandoned
  log "<note>"                   progress as you go
  say --kind question|proposal|handoff|answer|note [--ref #n] [--thread id] "<body>"
  inbox [--ref #n] [--limit n]   recent messages
  referee [--target t] [--issue n] [--pr n] [--baseline <ref>] [--first] [--no-record [--skip-setup]]
                                 measure HEAD (score, checks or review mode); score
                                 mode fails closed without a baseline unless --first
  results [--id N] [--pr N] [--sha <full SHA>] [--limit N]
                                 read recorded referee results, newest first
  bury --idea "…" --reason "…" [--lesson "…"] [--concept id] [--target t] [--issue n] [--pr n]
  ship --version v… [--target t] [--pr n] [--sha s] [--score n] [--notes "…"]
       [--integration <branch>@<sha>]
                                 --integration records the integration tip the
                                 merger's integration check verified
  news --version v… --milestone first|record|goal|comeback|other --headline "…" --dek "…"
       (--body "…" | --body-file <path>) [--target t]
                                 publish a story about a shipped milestone (no
                                 --headline: list recent stories)
  retro --well "…" --friction "…" --suggest "…"   ends the session

${strong("Planning and learning")}
  plan <plan.json> [--dry-run]   open issues: [{title, body, target, concept, type, prio}]
  brief                          the strategist's digest
  concept add <id> "<name>" ["<description>"]
  concept trial <id> --target t --outcome gained|lost|neutral [--delta d] [--ref #n]
  protocol change --summary "…" [--version p2] [--issue n] [--pr n]
  protocol verdict <id> --kept|--reverted
  retros [--since-change] [--role r] [--session id] [--limit n]
  metrics                        ship rate, claim → close, retros waiting
  status                         JSON snapshot for the conductor
  dispatch --runtime claude-local|claude-cloud|codex-local|codex-cloud --prompt "<prompt>"
           [--branch <branch>] [--env <environment>]
           [--max-wait-seconds <seconds>]
                                 start one role, stream local output, and wait
  dispatch --runtime <runtime> --role <role> [--issue N | --pr N]
           [--target <target>] [--agent <id>] [--dry-run]
                                 check or dispatch an exact role and GitHub item
  dispatch --runtime subagent --dry-run --role <role> --dispatched-by <conductor-id>
           [--issue N | --pr N] [--target <target>] [--agent <id>]
                                 validate a role for a client to spawn

Every command accepts --json. Exit codes: 0 ok · 1 error · 2 misuse ·
3 referee failed · 4 nothing to do.
`.trim());
};

commands.doctor = async () => {
  const checks = [];
  const add = (name, ok, detail, level = ok ? "ok" : "fail") => checks.push({ name, ok, level, detail });

  const runtime = selectedRuntime();
  if (runtime) {
    const { ok, detail } = runtime === "codex-local" ? probeCodexLocal({ cwd }) : doctorRuntime(runtime, { cwd });
    add(runtime, ok, detail);
    if (runtime === "codex-cloud") {
      const environment = option("env") ?? process.env.RALLYPOINT_CODEX_CLOUD_ENV;
      const configured = Boolean(environment);
      add("codex-cloud environment", configured, configured
        ? `environment ${environment} selected`
        : "pass --env or set RALLYPOINT_CODEX_CLOUD_ENV");
      if (configured) {
        const probe = spawnSync("codex", ["cloud", "list", "--env", environment, "--limit", "1", "--json"], {
          cwd, encoding: "utf8", timeout: 15_000, env: { ...process.env, NO_COLOR: "1" }, shell: false,
        });
        add("codex-cloud discovery", probe.status === 0, probe.status === 0
          ? "the Codex CLI can resolve this environment"
          : "the Codex CLI cannot resolve this environment; check the ID and openai/codex#50182, or use the operator-selected role subagent mode");
      }
    }
    if (runtime === "claude-cloud") {
      try {
        const branch = git("branch", "--show-current");
        const upstream = branch ? git("rev-parse", "--abbrev-ref", "@{upstream}") : "";
        const ahead = upstream ? Number(git("rev-list", "--count", "@{upstream}..HEAD")) : 0;
        const ready = Boolean(branch && upstream) && ahead === 0;
        add("claude-cloud checkout", ready, ready
          ? `${branch} is pushed; Claude Cloud will clone that branch`
          : "use a pushed branch with an upstream and no unpushed commits");
      } catch {
        add("claude-cloud checkout", false, "use a pushed branch with an upstream and no unpushed commits");
      }
    }
  }

  add("node", Number(process.versions.node.split(".")[0]) >= 20, `v${process.versions.node}`);
  try {
    git("rev-parse", "--is-inside-work-tree");
    add("git", true, "inside a work tree");
  } catch {
    add("git", false, "not inside a git work tree");
  }
  try {
    const login = gh("api", "user", "--jq", ".login");
    add("gh", true, `authenticated as ${login}`);
  } catch (error) {
    add("gh", false, `GitHub identity check failed: ${githubDiagnostic(error)}`);
  }
  // Every role starts with `swarm next`, which lists pull requests. Proving
  // the chosen transport can do that here turns a mid-role failure (a cloud
  // session's `HTTP 403: GitHub GraphQL is not available`) into one at
  // prepare time.
  try {
    gh("pr", "list", "--state", "open", "--limit", "1", "--json", "number");
    const { kind, reason, gitData } = githubTransport().describe();
    add("transport", true, `${kind}: can list pull requests (${reason}); claims and leases written ${gitData === "push" ? "with git push" : "through the API"}`);
  } catch (error) {
    let detail = "";
    try {
      const { kind, reason } = githubTransport().describe();
      detail = ` via ${kind} (${reason})`;
    } catch {
      // the transport itself could not be built; the error says why
    }
    add("transport", false, `cannot list pull requests${detail}: ${githubDiagnostic(error)}`);
  }
  add("loop", existsSync(join(cwd, ".rallypoint/config.json")), "vanilla Rallypoint installed (.rallypoint/config.json)");

  let config = null;
  try {
    const loaded = loadSwarmConfig();
    config = loaded.config;
    // Before genesis (no goal title yet) an unfinished measure is expected:
    // genesis decides whatever the wizard left empty.
    const preGenesis = !config.goal.title;
    add(
      "swarm.json",
      loaded.problems.length === 0,
      loaded.problems.length
        ? `${loaded.problems.join("; ")}${preGenesis ? " (genesis will decide)" : ""}`
        : `measure mode: ${config.measure.mode}`,
      loaded.problems.length === 0 ? "ok" : preGenesis ? "warn" : "fail",
    );
    if (preGenesis) {
      add("goal", false, "no goal yet: run the swarm-genesis skill in Codex or Claude Code", "warn");
    }
  } catch (error) {
    add("swarm.json", false, error.message);
  }

  add("RALLYPOINT_SUPABASE_URL", Boolean(process.env.RALLYPOINT_SUPABASE_URL), process.env.RALLYPOINT_SUPABASE_URL ?? "unset: run “npx rallypoint swarm connect”");
  add("RALLYPOINT_SUPABASE_KEY", Boolean(process.env.RALLYPOINT_SUPABASE_KEY), process.env.RALLYPOINT_SUPABASE_KEY ? "set" : "unset: run “npx rallypoint swarm connect”");
  add(
    "RALLYPOINT_SWARM_SECRET",
    Boolean(process.env.RALLYPOINT_SWARM_SECRET),
    process.env.RALLYPOINT_SWARM_SECRET ? "set (agents only)" : "unset: sessions can read but not write (run “npx rallypoint swarm connect”)",
    process.env.RALLYPOINT_SWARM_SECRET ? "ok" : "warn",
  );

  if (memory.configured()) {
    let schemaOk = false;
    try {
      const version = await memory.schemaVersion();
      schemaOk = version === 1;
      add("schema", schemaOk, `schema version ${version}`);
    } catch (error) {
      add("schema", false, `${error.message} (apply .rallypoint/swarm/schema.sql)`);
    }
    if (schemaOk) {
      const fix = "reapply .rallypoint/swarm/schema.sql in Supabase";
      try {
        const ready = (await memory.heartbeatReady()) === true;
        add("heartbeat", ready, ready ? "schema ready" : fix);
      } catch (error) {
        add("heartbeat", false, `${error.message} (${fix})`);
      }
    }
    // Live dashboard updates. Optional: without them the dashboard polls once
    // a minute, so this warns and never fails.
    if (schemaOk) {
      const fix = `run ${REALTIME_SQL} in the SQL editor`;
      try {
        const status = await memory.realtimeStatus();
        const missing = Array.isArray(status?.missing) ? status.missing : [];
        if (!status?.publication) {
          add("realtime", false, "no supabase_realtime publication: the dashboard refreshes once a minute instead", "warn");
        } else if (missing.length) {
          add("realtime", false, `not published: ${missing.join(", ")}; ${fix} (the dashboard polls until then)`, "warn");
        } else {
          add("realtime", true, "memory tables are in supabase_realtime: the dashboard updates live");
        }
      } catch (error) {
        add("realtime", false, `not set up (${error.message}); ${fix}`, "warn");
      }
    }
    if (memory.canWrite()) {
      try {
        await memory.check();
        add("secret", true, "the swarm secret is accepted");
      } catch (error) {
        add("secret", false, error.message);
      }
    }
  }

  const failed = checks.filter((check) => check.level === "fail");
  if (asJson) out({ ok: failed.length === 0, checks });
  else {
    console.log(strong("Swarm doctor\n"));
    for (const check of checks) {
      const mark = check.level === "ok" ? green("ok  ") : check.level === "warn" ? amber("warn") : amber("fail");
      console.log(`  ${mark}  ${check.name.padEnd(24)} ${muted(check.detail)}`);
    }
    console.log(failed.length ? `\n${amber(`${failed.length} problem(s) to fix.`)}` : `\n${green("Ready.")}`);
  }
  return failed.length ? EXIT.ERROR : EXIT.OK;
};

commands.init = async () => {
  const { config, problems } = loadSwarmConfig();
  if (problems.length) throw new Error(`fix .rallypoint/swarm.json first: ${problems.join("; ")}`);
  const dryRun = flag("dry-run");
  const targets = allTargets(config);
  const done = [];

  let existing = new Set();
  try {
    existing = new Set(ghJson("label", "list", "--json", "name", "--limit", "500").map((label) => label.name));
  } catch (error) {
    throw new Error(`could not list labels (is gh authenticated?): ${error.message.split("\n")[0]}`);
  }
  for (const target of targets) {
    const name = `target:${target.id}`;
    if (existing.has(name)) {
      done.push({ label: name, action: "same" });
      continue;
    }
    const color = (config.ui?.targets?.[target.id]?.color ?? "#6e7781").replace(/^#/, "");
    if (!dryRun) gh("label", "create", name, "--color", color, "--description", (target.description || target.name || target.id).slice(0, 100));
    done.push({ label: name, action: "add" });
  }

  // The vanilla improver's path guard reads `.rallypoint/config.json`. Widen
  // its tunable set to the swarm's tunable paths (skills, playbooks), so the
  // steward's pull requests pass `improvement.mjs check`. Vanilla's own frozen
  // list still wins over anything listed here.
  const loopConfigPath = join(cwd, ".rallypoint/config.json");
  const tunable = [];
  if (existsSync(loopConfigPath)) {
    const loop = readJsonFile(loopConfigPath);
    const current = loop.improvement?.tunablePaths ?? [".rallypoint/roles/"];
    const missing = config.tunablePaths.filter((path) => !current.includes(path));
    if (missing.length) {
      loop.improvement = { ...(loop.improvement ?? {}), tunablePaths: [...current, ...missing] };
      if (!dryRun) writeFileSync(loopConfigPath, `${JSON.stringify(loop, null, 2)}\n`);
    }
    tunable.push(...missing);
  }

  const settings = [];
  if (memory.canWrite()) {
    const values = {
      goal: { ...config.goal, measure: { mode: config.measure.mode, label: config.measure.label, unit: config.measure.unit, direction: config.measure.direction } },
      targets: targets.map(({ id, name, description }) => ({ id, name, description })),
      visibility: config.visibility,
      protocol_version: config.protocolVersion,
      ui: config.ui,
    };
    for (const [key, value] of Object.entries(values)) {
      if (!dryRun) await memory.setSetting(key, value);
      settings.push(key);
    }
  }

  out({ dryRun, labels: done, settings, tunable }, [
    strong(dryRun ? "Swarm init (dry run)\n" : "Swarm init\n"),
    ...done.map((item) => `  ${item.action === "add" ? green("add ") : muted("same")}  label ${item.label}`),
    ...tunable.map((path) => `  ${green("add ")}  improver tunable path ${path} (.rallypoint/config.json)`),
    ...(settings.length
      ? settings.map((key) => `  ${green("set ")}  memory setting ${key}`)
      : [`  ${amber("skip")}  memory settings (RALLYPOINT_SWARM_SECRET unset)`]),
    "",
    dryRun ? muted("no changes written") : green("Swarm initialised."),
  ].join("\n"));
  return EXIT.OK;
};

// What a session is working on: the same columns `swarm next` writes
// (role, target, issue, pr), read from flags and checked before anything is
// written. Only the flags given are returned, so a later call can add the
// issue a claim took without clearing the role.
const readAssignment = () => {
  const assignment = {};
  const valueOf = (name) => {
    if (!rest.includes(`--${name}`)) return undefined;
    const value = option(name);
    if (value === undefined || value.trim() === "") throw new UsageError(`--${name} needs a value`);
    return value.trim();
  };
  const role = valueOf("role");
  if (role !== undefined) {
    if (!DEFAULT_ROLE_ORDER.includes(role)) {
      throw new UsageError(`unknown role "${role}"; roles: ${DEFAULT_ROLE_ORDER.join(", ")}`);
    }
    assignment.role = role;
  }
  const target = valueOf("target");
  if (target !== undefined) {
    const { config } = loadSwarmConfig();
    if (!allTargets(config).some((t) => t.id === target)) {
      throw new UsageError(`unknown target "${target}"; targets: ${allTargets(config).map((t) => t.id).join(", ") || "(none)"}`);
    }
    assignment.target = target;
  }
  for (const name of ["issue", "pr"]) {
    const raw = valueOf(name);
    if (raw === undefined) continue;
    const number = intOrNull(raw);
    if (number === null || number < 1) throw new UsageError(`--${name} must be a positive number, not "${raw}"`);
    assignment[name] = number;
  }
  return assignment;
};

const describeAssignment = (assignment) => {
  const lines = [];
  if (assignment.role) lines.push(`ROLE ${assignment.role}`);
  const ref = assignment.pr ? `PR #${assignment.pr}` : assignment.issue ? `#${assignment.issue}` : null;
  if (ref || assignment.target) lines.push(`TARGET ${ref ?? "-"}${assignment.target ? ` ${muted(`(target ${assignment.target})`)}` : ""}`);
  if (assignment.role) lines.push(...roleFiles(assignment.role).map((file) => `READ ${file}`));
  return lines;
};

const sessionWith = (session, assignment) => ({
  ...session,
  ...(assignment.role ? { role: assignment.role } : {}),
  ...(assignment.target ? { target: assignment.target } : {}),
});

commands.prepare = async () => {
  const assignment = readAssignment();
  const assigned = Object.keys(assignment).length > 0;
  const read = assignment.role ? roleFiles(assignment.role) : [];
  const existing = readSession();
  if (existing?.id && !flag("force")) {
    const [stored] = await memory.select("swarm_sessions", { filters: { id: `eq.${existing.id}` }, limit: 1 });
    if (stored?.status === "working" && Date.parse(stored.last_seen_at) > Date.now() - SESSION_LIVE_MS) {
      if (!assigned) {
        out({ session: existing, reused: true }, `${muted("session already open:")} ${existing.id} ${muted("(use --force for a new one)")}`);
        return EXIT.OK;
      }
      // A dispatched session that already prepared: record the assignment on
      // the live session rather than opening a second one.
      const session = sessionWith(existing, assignment);
      await withSessionWriter(async (write) => {
        await touch(existing, assignment);
        write(session);
      });
      out(
        { session, reused: true, assignment, read },
        [`${muted("session already open:")} ${existing.id} ${muted("· assignment recorded")}`, ...describeAssignment(assignment)].join("\n"),
      );
      return EXIT.OK;
    }
  }
  if (process.env.RALLYPOINT_SWARM_SESSION) {
    throw new UsageError("unset RALLYPOINT_SWARM_SESSION before opening a new session");
  }
  const agent = option("agent") ?? process.env.RALLYPOINT_AGENT ?? `agent-${randomBytes(3).toString("hex")}`;
  const session = await withSessionWriter(async (write) => {
    const row = await memory.insert("swarm_sessions", { agent, ...assignment });
    const registered = sessionWith({ id: row.id, agent, startedAt: row.started_at }, assignment);
    try {
      write(registered);
    } catch (error) {
      try {
        const now = new Date().toISOString();
        await memory.update("swarm_sessions", row.id, { status: "abandoned", ended_at: now, last_seen_at: now });
      } catch {
        throw new Error(`Cannot save session ${row.id} or mark it abandoned: ${error.message}`);
      }
      throw error;
    }
    return registered;
  });
  out(
    { session, assignment, read },
    [
      `${green("session")} ${session.id} ${muted(`as ${agent}`)}`,
      ...(assignment.role
        ? describeAssignment(assignment)
        : [...describeAssignment(assignment), `Next: ${strong("swarm next")}`]),
    ].join("\n"),
  );
  return EXIT.OK;
};

commands.assign = async () => {
  const assignment = readAssignment();
  if (Object.keys(assignment).length === 0) throw new UsageError("assign needs --role, --target, --issue or --pr");
  const session = readSession();
  if (!session?.id) {
    // The loop's scripts call this after every claim, verdict and lease, in
    // repositories with and without a swarm session open.
    if (flag("if-open")) {
      out({ assigned: false, reason: "no open session" });
      return EXIT.OK;
    }
    throw new UsageError("no open session: run “swarm prepare” first");
  }
  await touch(session, assignment);
  const updated = sessionWith(session, assignment);
  await writeSession(updated);
  out({ assigned: true, session: updated, assignment }, [`${green("assigned")} ${session.id}`, ...describeAssignment(assignment)].join("\n"));
  return EXIT.OK;
};

commands.heartbeat = async () => {
  const id = requireSession().id;
  const owner = flag("watch-pid") ? Number(option("watch-pid")) : null;
  if (owner !== null && (!Number.isInteger(owner) || owner < 2 || owner > 2_147_483_647 || owner === process.pid)) {
    throw new UsageError("--watch-pid requires the PID of the process doing the work");
  }
  if (owner === null) {
    const working = await pulse(id);
    out({ working }, working ? "Session heartbeat recorded." : "The session is no longer working.");
    return working ? EXIT.OK : EXIT.NOTHING;
  }
  // Check the owner often, even though writes are only every two minutes.
  // That also bounds how long a killed referee's helper can stay around.
  let nextPulse = 0;
  while (processAlive(owner)) {
    if (Date.now() >= nextPulse) {
      try {
        if (!await pulse(id)) return EXIT.NOTHING;
      } catch (error) {
        if (error.code === "PGRST202" || [401, 403].includes(error.status)) throw error;
        console.error(`swarm heartbeat: ${error.message}`);
      }
      nextPulse = Date.now() + HEARTBEAT_INTERVAL_MS;
    }
    await delay(1000);
  }
  return EXIT.OK;
};

commands.sweep = async () => {
  const swept = await memory.sweep();
  out({ swept }, `Marked ${swept} stale session(s) abandoned.`);
  return EXIT.OK;
};

const roleFiles = (role) => {
  const files = [];
  if (role === "planner") files.push(".rallypoint/swarm/skills/swarm-strategist.md");
  if (role === "improver") files.push(".rallypoint/swarm/skills/swarm-steward.md");
  files.push(`.rallypoint/roles/${role}.md`);
  return files;
};

const requiredKind = (role) => {
  if (role === "worker") return "issue";
  if (["reviewer", "fixer", "merger"].includes(role)) return "pr";
  return null;
};

const dispatchRef = (role) => {
  if (!role || !Object.hasOwn(ROLE_WHEN, role)) {
    throw new UsageError(`--role must be one of: ${Object.keys(ROLE_WHEN).join(", ")}`);
  }
  const kind = requiredKind(role);
  const selected = flag("issue") ? "issue" : flag("pr") ? "pr" : null;
  if (selected !== kind || (flag("issue") && flag("pr"))) {
    throw new UsageError(kind ? `role ${role} requires exactly --${kind} <number>` : `role ${role} does not take an issue or PR number`);
  }
  if (!kind) return null;
  const value = option(kind) ?? "";
  const number = /^#?[1-9][0-9]*$/.test(value) ? intOrNull(value) : null;
  if (!Number.isSafeInteger(number) || number < 1) throw new UsageError(`--${kind} requires a positive GitHub number`);
  return { kind, number };
};

const exactQueue = async ({ role, ref, target, labels }) => {
  const endpoint = "repos/{owner}/{repo}";
  const item = ghJson("api", `${endpoint}/${ref.kind === "pr" ? "pulls" : "issues"}/${ref.number}`);
  if (item?.number !== ref.number || item.state !== "open" ||
      (ref.kind === "issue" && item.pull_request) || item.draft) {
    throw new UsageError(`${ref.kind} #${ref.number} is not an open ${ref.kind === "pr" ? "non-draft pull request" : "issue"}`);
  }
  const pulls = ref.kind === "pr" ? [{ ...item, isDraft: Boolean(item.draft) }] : [];
  if (pulls.length) {
    const changes = labels.changesRequested ?? "status:changes-requested";
    const approved = labels.approved ?? "review:approved";
    if (item.mergeable === false) {
      pulls[0].labels = [...item.labels.filter((label) => label.name !== approved), { name: changes }];
    } else if (item.head?.sha && item.labels.some((label) => label.name === changes)) {
      const { parseVerdicts } = await import(new URL("../scripts/verdicts.mjs", import.meta.url).href);
      const reviews = ghJson("api", "--paginate", `${endpoint}/pulls/${item.number}/reviews`);
      const latest = parseVerdicts(reviews.map((review) => ({
        body: review.body, commitId: review.commit_id, submittedAt: review.submitted_at,
      }))).at(-1);
      if (latest?.verdict === "request-changes" && latest.sha !== item.head.sha) {
        const check = transportModule.checkPullRequest(item.number, { cwd });
        if (check.code === 5) pulls[0].labels = item.labels.filter((label) => label.name !== changes);
      }
    }
  }
  const issues = ref.kind === "issue" ? [item] : [];
  if (ref.kind === "pr") {
    for (const issue of new Set(referencedIssues(item.body))) {
      const linked = ghJson("api", `${endpoint}/issues/${issue}`);
      if (linked && !linked.pull_request) issues.push(linked);
    }
  }
  const queues = computeQueues({ pulls, issues, target, labels });
  if (queues[role].next?.number !== ref.number) {
    throw new UsageError(`${ref.kind} #${ref.number} is not eligible for ${role}${target ? ` on ${target}` : ""}`);
  }
  return { item, queues };
};

const gatherBoard = async (config, loop, includeDisagreements = true) => {
  const pulls = ghJson("pr", "list", "--state", "open", "--json", "number,title,labels,isDraft,body,headRefName", "--limit", "200");
  const issues = ghJson("issue", "list", "--state", "open", "--json", "number,title,labels,assignees", "--limit", "500");
  const improvementLabel = loop?.labels?.improvement ?? "loop:improvement";
  const labelled = (item) => (item.labels ?? []).some((label) => label.name === improvementLabel);
  const improvementOpen = issues.some(labelled) || pulls.some(labelled);

  let retrosSinceChange = 0;
  let metrics = null;
  if (memory.configured()) {
    try {
      [metrics] = await memory.select("swarm_metrics");
      retrosSinceChange = Number(metrics?.retros_since_change ?? 0);
    } catch {
      metrics = null;
    }
  }

  let disagreements = [];
  const reportScript = join(cwd, ".rallypoint/scripts/report.mjs");
  if (includeDisagreements && existsSync(reportScript)) {
    const run = spawnSync(process.execPath, [reportScript, "--json", "--skip-pr-checks"], { cwd, encoding: "utf8" });
    try {
      disagreements = JSON.parse(run.stdout).disagreements ?? [];
    } catch {
      disagreements = [];
    }
  }
  return { pulls, issues, improvementOpen, retrosSinceChange, disagreements, metrics };
};

commands.next = async () => {
  const { config } = loadSwarmConfig();
  const loop = loadLoopConfig();
  const [target = null] = positionals();
  if (target && !allTargets(config).some((t) => t.id === target)) {
    throw new UsageError(`unknown target "${target}"; targets: ${allTargets(config).map((t) => t.id).join(", ") || "(none)"}`);
  }
  const only = option("only")?.split(",").map((role) => role.trim()).filter(Boolean) ?? null;
  const refRequested = flag("issue") || flag("pr");
  let queues;
  if (refRequested) {
    if (only?.length !== 1) throw new UsageError("an exact issue or PR requires --only <role>");
    const ref = dispatchRef(only[0]);
    ({ queues } = await exactQueue({ role: only[0], ref, target, labels: loop?.labels ?? {} }));
  } else {
    const board = await gatherBoard(config, loop, !only || only.includes("janitor"));
    queues = computeQueues({
      ...board,
      labels: loop?.labels ?? {},
      target,
      improverRetroThreshold: config.improverRetroThreshold,
    });
  }
  const picked = pickRole({ queues, order: config.roleOrder, only });
  const session = readSession();

  if (!picked) {
    out({ role: null, queues }, "ROLE none\nNothing waits for the roles you may take.");
    return EXIT.NOTHING;
  }
  const ref = picked.next ? `${picked.kind === "pr" ? "PR " : ""}#${picked.next.number}` : "-";
  if (session?.id && memory.canWrite()) {
    await touch(session, {
      role: picked.role,
      target,
      issue: picked.kind === "issue" ? picked.next?.number ?? null : null,
      pr: picked.kind === "pr" ? picked.next?.number ?? null : null,
    });
    await writeSession({ ...session, role: picked.role, target });
  }
  const files = roleFiles(picked.role);
  out(
    { role: picked.role, target, ref: picked.next?.number ?? null, kind: picked.kind, title: picked.next?.title ?? null, read: files, queues },
    [
      `ROLE ${picked.role}`,
      `TARGET ${ref}${picked.next?.title ? ` ${muted(picked.next.title)}` : ""}`,
      ...files.map((file) => `READ ${file}`),
      muted(`why: ${ROLE_WHEN[picked.role]} (${picked.count} waiting)${target ? ` · target ${target}` : ""}`),
      picked.role === "worker" ? muted(`claim with: node .rallypoint/scripts/claim.mjs${refRequested ? ` --issue ${picked.next.number}` : ""} --agent-id <your agent id>`) : "",
    ].filter(Boolean).join("\n"),
  );
  return EXIT.OK;
};

commands.log = async () => {
  const session = requireSession();
  const note = positionals().join(" ").trim();
  if (!note) throw new UsageError('usage: swarm log "<note>"');
  const row = await memory.insert("swarm_progress", { session_id: session.id, note });
  await touch(session);
  out({ progress: row }, `${green("logged")} ${muted(note)}`);
  return EXIT.OK;
};

commands.say = async () => {
  const session = readSession();
  const kind = option("kind") ?? "note";
  const body = positionals().join(" ").trim();
  if (!body) throw new UsageError('usage: swarm say --kind question|proposal|handoff|answer|note [--ref #n] "<body>"');
  const row = await memory.insert("swarm_messages", {
    session_id: session?.id ?? null,
    author: session?.agent ?? process.env.RALLYPOINT_AGENT ?? "operator",
    kind,
    ref: option("ref") ?? null,
    topic: option("topic") ?? null,
    thread_id: intOrNull(option("thread")),
    body,
  });
  if (session?.id) await touch(session);
  out({ message: row }, `${green("posted")} ${kind} #${row.id}`);
  return EXIT.OK;
};

commands.inbox = async () => {
  const filters = {};
  if (option("ref")) filters.ref = `eq.${option("ref")}`;
  const rows = await memory.select("swarm_messages", {
    order: "created_at.desc",
    limit: Number(option("limit") ?? 20),
    filters,
  });
  out({ messages: rows }, rows.length
    ? rows.reverse().map((m) => `${muted(`#${m.id} ${ago(m.created_at)}`)} ${strong(m.author)} ${m.kind}${m.ref ? ` ${m.ref}` : ""}${m.thread_id ? muted(` ↳ #${m.thread_id}`) : ""}\n  ${m.body}`).join("\n")
    : muted("no messages yet"));
  return EXIT.OK;
};

const runCommand = (commandLine, { cwd: dir, timeoutSeconds }) => {
  const started = Date.now();
  const run = spawnSync(commandLine, {
    cwd: dir,
    shell: true,
    encoding: "utf8",
    timeout: timeoutSeconds * 1000,
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, RALLYPOINT_SWARM_SECRET: "" },
  });
  return { status: run.status, stdout: run.stdout ?? "", stderr: run.stderr ?? "", durationMs: Date.now() - started };
};

commands.results = async () => {
  const filters = {};
  for (const field of ["id", "pr"]) {
    if (!flag(field)) continue;
    const value = option(field);
    if (!/^[1-9][0-9]*$/.test(value ?? "") || !Number.isSafeInteger(Number(value))) {
      throw new UsageError(`--${field} requires a positive integer`);
    }
    filters[field] = `eq.${value}`;
  }
  if (flag("sha")) {
    const sha = option("sha");
    if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(sha ?? "")) {
      throw new UsageError("--sha requires the full commit SHA");
    }
    filters.commit_sha = `eq.${sha.toLowerCase()}`;
  }
  const limit = flag("limit") ? Number(option("limit")) : 20;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new UsageError("--limit must be between 1 and 100");
  }
  const results = await memory.select("swarm_results", { filters, limit, order: "created_at.desc,id.desc" });
  out({ results }, results.length ? results.map((row) =>
    `#${row.id} ${row.passed ? "PASS" : "FAIL"} · ${row.commit_sha ?? "no SHA"} · PR ${row.pr ?? "—"} · ${row.details?.reason ?? row.mode}`,
  ).join("\n") : "No matching referee results.");
  return EXIT.OK;
};

commands.referee = async () => {
  const { config, problems } = loadSwarmConfig();
  if (problems.length) throw new Error(`fix .rallypoint/swarm.json first: ${problems.join("; ")}`);
  if (flag("skip-setup") && !flag("no-record")) throw new UsageError("--skip-setup requires --no-record");
  const loop = loadLoopConfig();
  const measure = config.measure;
  const session = readSession();
  const head = git("rev-parse", "HEAD");

  const pr = intOrNull(option("pr"));
  const verifyPrHead = pr && !flag("no-record") && memory.canWrite();
  const requireCleanHead = () => {
    if (git("rev-parse", "HEAD") !== head || git("status", "--porcelain", "--untracked-files=no")) {
      throw new Error("The referee requires the original committed PR head and a clean tracked working tree. No result recorded.");
    }
  };
  if (verifyPrHead) {
    requireCleanHead();
    const pull = ghJson("api", `repos/{owner}/{repo}/pulls/${pr}`);
    if (pull?.head?.sha !== head) {
      throw new Error(`Checkout HEAD ${head} does not match PR #${pr} head ${pull?.head?.sha ?? "unknown"}. No result recorded.`);
    }
  }

  let baselineCwd = null;
  let baselineSha = null;
  let worktree = null;
  if (measure.mode === "score") {
    const branch = loop?.integrationBranch ?? "main";
    const baselineRef = option("baseline") ?? `origin/${branch}`;
    try {
      if (!option("baseline")) git("fetch", "--quiet", "origin", branch);
      baselineSha = git("rev-parse", baselineRef);
      if (baselineSha === head) {
        // Measuring the baseline against itself: the candidate cannot beat it.
        baselineCwd = cwd;
      } else {
        worktree = mkdtempSync(join(tmpdir(), "rallypoint-baseline-"));
        git("worktree", "add", "--detach", "--force", worktree, baselineSha);
        baselineCwd = worktree;
      }
    } catch (error) {
      console.error(amber(`baseline unavailable: ${error.message.split("\n")[0]}`));
    }
  }

  const heartbeat = session?.id && memory.canWrite()
    ? spawn(process.execPath, [fileURLToPath(import.meta.url), "heartbeat", "--cwd", cwd, "--watch-pid", String(process.pid)], {
        cwd, env: { ...process.env, RALLYPOINT_SWARM_SESSION: session.id },
        stdio: ["ignore", "ignore", "inherit"],
      })
    : null;
  heartbeat?.on("error", (error) => console.error(`swarm heartbeat: ${error.message}`));
  let result;
  try {
    if (measure.setup && measure.mode !== "review" && !flag("skip-setup")) {
      for (const directory of new Set([cwd, baselineCwd].filter(Boolean))) {
        const setup = runCommand(measure.setup, { cwd: directory, timeoutSeconds: measure.timeoutSeconds });
        if (setup.status !== 0) {
          const tail = `${setup.stdout}\n${setup.stderr}`.trim().split("\n").slice(-12).join("\n");
          throw new Error(`Referee setup failed in ${directory}; no result recorded.\n${tail}`);
        }
      }
    }
    result = referee({ measure, runCommand, cwd, baselineCwd, requireBaseline: !flag("first") });
  } finally {
    heartbeat?.kill();
    if (worktree) {
      try {
        git("worktree", "remove", "--force", worktree);
      } catch {
        rmSync(worktree, { recursive: true, force: true });
      }
    }
  }

  if (verifyPrHead) requireCleanHead();
  const row = {
    session_id: session?.id ?? null,
    target: option("target") ?? session?.target ?? null,
    issue: intOrNull(option("issue")),
    pr,
    commit_sha: head,
    baseline_sha: baselineSha,
    mode: result.mode,
    candidate_score: result.candidate_score,
    baseline_score: result.baseline_score,
    delta: result.delta,
    direction: measure.mode === "score" ? measure.direction : null,
    margin: measure.mode === "score" ? Number(measure.margin ?? 0) : null,
    passed: result.passed,
    details: { ...result.details, reason: result.reason },
  };
  let stored = null;
  if (!flag("no-record") && memory.canWrite()) stored = await memory.insert("swarm_results", row);
  if (session?.id && memory.canWrite()) await touch(session);

  const lines = [
    `${result.passed ? green("PASS") : amber("FAIL")} ${muted(`${result.mode} mode`)} ${result.reason}`,
  ];
  if (result.mode === "score") {
    lines.push(muted(`candidate ${result.candidate_score ?? "—"} · baseline ${result.baseline_score ?? "—"}${measure.unit ? ` ${measure.unit}` : ""}`));
  }
  if (result.mode === "checks") {
    for (const check of result.details.checks) lines.push(`  ${check.passed ? green("ok  ") : amber("fail")} ${check.name} ${muted(`${check.durationMs} ms`)}`);
  }
  if (stored) lines.push(muted(`recorded as result #${stored.id}`));
  if (!result.passed) lines.push(`If the idea is dead, keep the lesson: ${strong('swarm bury --idea "…" --reason "…" --lesson "…"')}`);
  out({ result: stored ?? row }, lines.join("\n"));
  return result.passed ? EXIT.OK : EXIT.REFEREE_FAILED;
};

commands.bury = async () => {
  const session = readSession();
  const idea = option("idea");
  const reason = option("reason");
  if (!idea || !reason) throw new UsageError('usage: swarm bury --idea "…" --reason "…" [--lesson "…"] [--concept id]');
  let numbers = null;
  try {
    const [latest] = await memory.select("swarm_results", { order: "created_at.desc", limit: 1, filters: session?.id ? { session_id: `eq.${session.id}` } : {} });
    if (latest) {
      numbers = {
        result_id: latest.id,
        mode: latest.mode,
        candidate_score: latest.candidate_score,
        baseline_score: latest.baseline_score,
        delta: latest.delta,
        passed: latest.passed,
        checks: latest.details?.checks?.map(({ name, passed }) => ({ name, passed })) ?? null,
      };
    }
  } catch {
    numbers = null;
  }
  const row = await memory.insert("swarm_buried", {
    target: option("target") ?? session?.target ?? null,
    issue: intOrNull(option("issue")),
    pr: intOrNull(option("pr")),
    idea,
    concept: option("concept") ?? null,
    reason,
    lesson: option("lesson") ?? null,
    numbers,
  });
  if (row.concept) {
    try {
      await memory.insert("swarm_concept_trials", {
        concept_id: row.concept,
        target: row.target ?? "all",
        outcome: "lost",
        delta: numbers?.delta ?? null,
        ref: row.pr ? `#${row.pr}` : row.issue ? `#${row.issue}` : null,
      });
    } catch {
      // unknown concept ids are not fatal for a burial
    }
  }
  if (session?.id) await touch(session);
  out({ buried: row }, `${green("buried")} #${row.id} ${muted(idea)}`);
  return EXIT.OK;
};

commands.ship = async () => {
  const session = readSession();
  const version = option("version");
  if (!version) throw new UsageError("usage: swarm ship --version v… [--target t] [--pr n] [--score n] [--integration <branch>@<sha>]");
  // The integration tip `integration-check.mjs` verified this pull request
  // against, kept in the ship record's notes so "what shipped" also says what
  // it was proven to work with. Validated rather than stored as given: a
  // record that names no real SHA is worse than no record.
  const integration = option("integration");
  if (integration !== undefined && !/^[^\s@]+@[0-9a-f]{40}$/i.test(integration)) {
    throw new UsageError("--integration must be <branch>@<full 40-character SHA>, as integration-check.mjs prints it");
  }
  let score = option("score") !== undefined ? Number(option("score")) : null;
  const target = option("target") ?? session?.target ?? null;
  const pr = intOrNull(option("pr"));
  // The merge commit, not whatever this checkout's HEAD happens to be.
  let sha = option("sha") ?? null;
  if (!sha && pr) {
    try {
      sha = gh("pr", "view", String(pr), "--json", "mergeCommit", "--jq", ".mergeCommit.oid") || null;
    } catch {
      sha = null;
    }
  }
  if (!sha) {
    try {
      sha = git("rev-parse", "HEAD");
    } catch {
      sha = null;
    }
  }
  if (score === null) {
    try {
      const filters = { passed: "eq.true", mode: "eq.score" };
      if (pr) filters.pr = `eq.${pr}`;
      if (target) filters.target = `eq.${target}`;
      const [latest] = await memory.select("swarm_results", { order: "created_at.desc", limit: 1, filters });
      score = latest?.candidate_score ?? null;
    } catch {
      score = null;
    }
  }
  const row = await memory.insert("swarm_versions", {
    target,
    version,
    score,
    pr,
    commit_sha: sha,
    notes: [option("notes"), integration && `Integration-Verified: ${integration}`].filter(Boolean).join("\n") || null,
  });
  if (session?.id) await touch(session);
  out({ version: row }, `${green("shipped")} ${row.target ? `${row.target} ` : ""}${version}${score !== null ? muted(` · ${score}`) : ""}`);
  return EXIT.OK;
};

/** What a story can be about. Every one is tied to a version `swarm ship` recorded. */
const NEWS_MILESTONES = ["first", "record", "goal", "comeback", "other"];
const NEWS_MAX_WORDS = 400;

commands.news = async () => {
  const session = readSession();
  const headline = option("headline");
  if (!headline) {
    const rows = await memory.select("swarm_news", { order: "created_at.desc", limit: Number(option("limit") ?? 10) });
    out({ news: rows }, rows.length
      ? rows.map((n) => `${muted(`#${n.id} ${ago(n.created_at)}`)} ${n.target ? `${n.target} ` : ""}${n.version} ${muted(n.milestone)}\n  ${strong(n.headline)}`).join("\n")
      : muted("no stories yet"));
    return EXIT.OK;
  }
  const usage = 'usage: swarm news --version v… --milestone first|record|goal|comeback|other --headline "…" --dek "…" (--body "…" | --body-file <path>) [--target t]';
  const version = option("version");
  const milestone = option("milestone");
  const dek = option("dek");
  const bodyFile = option("body-file");
  const body = (bodyFile ? readFileSync(resolve(cwd, bodyFile), "utf8") : option("body") ?? "").trim();
  if (!version || !milestone || !dek || !body) throw new UsageError(usage);
  if (!NEWS_MILESTONES.includes(milestone)) throw new UsageError(`--milestone must be one of ${NEWS_MILESTONES.join(", ")}`);
  if (headline.length > 140) throw new UsageError("--headline must be one sentence of at most 140 characters");
  const words = body.split(/\s+/).filter(Boolean).length;
  if (words > NEWS_MAX_WORDS) throw new UsageError(`the story is ${words} words; keep it under ${NEWS_MAX_WORDS}`);
  const target = option("target") ?? session?.target ?? null;
  // Played, not claimed: a story is about a version the merger already recorded.
  const filters = { version: `eq.${version}` };
  if (target) filters.target = `eq.${target}`;
  const [shipped] = await memory.select("swarm_versions", { order: "created_at.desc", limit: 1, filters });
  if (!shipped) {
    throw new UsageError(`no shipped version ${version}${target ? ` on ${target}` : ""}: record it with swarm ship first`);
  }
  const row = await memory.insert("swarm_news", {
    target: shipped.target ?? target,
    version: shipped.version,
    milestone,
    headline,
    dek,
    body,
    score: shipped.score ?? null,
    pr: shipped.pr ?? null,
  });
  if (session?.id) await touch(session);
  out({ news: row }, `${green("published")} #${row.id} ${muted(headline)}`);
  return EXIT.OK;
};

commands.concept = async () => {
  const [sub, id, name, description] = positionals();
  if (sub === "add") {
    if (!id || !name) throw new UsageError('usage: swarm concept add <id> "<name>" ["<description>"]');
    const row = await memory.insert("swarm_concepts", { id, name, description: description ?? null });
    out({ concept: row }, `${green("concept")} ${row.id}`);
    return EXIT.OK;
  }
  if (sub === "trial") {
    const target = option("target");
    const outcome = option("outcome");
    if (!id || !target || !outcome) throw new UsageError("usage: swarm concept trial <id> --target t --outcome gained|lost|neutral [--delta d]");
    const row = await memory.insert("swarm_concept_trials", {
      concept_id: id,
      target,
      outcome,
      delta: option("delta") !== undefined ? Number(option("delta")) : null,
      ref: option("ref") ?? null,
    });
    out({ trial: row }, `${green("trial")} ${id} on ${target}: ${outcome}`);
    return EXIT.OK;
  }
  throw new UsageError("usage: swarm concept add|trial …");
};

commands.protocol = async () => {
  const [sub, id] = positionals();
  if (sub === "change") {
    const summary = option("summary");
    if (!summary) throw new UsageError('usage: swarm protocol change --summary "…" [--version p2] [--issue n] [--pr n]');
    let version = option("version");
    if (!version) {
      const [metrics] = await memory.select("swarm_metrics");
      const current = /^p(\d+)$/.exec(metrics?.protocol_version ?? "p1");
      version = current ? `p${Number(current[1]) + 1}` : "p2";
    }
    const row = await memory.insert("swarm_protocol_changes", { version, summary, issue: intOrNull(option("issue")), pr: intOrNull(option("pr")) });
    await memory.setSetting("protocol_version", version);
    out({ change: row }, `${green("protocol")} ${version} ${muted(summary)}`);
    return EXIT.OK;
  }
  if (sub === "verdict") {
    if (!id || (flag("kept") === flag("reverted"))) throw new UsageError("usage: swarm protocol verdict <id> --kept|--reverted");
    const row = await memory.update("swarm_protocol_changes", id, { kept: flag("kept") });
    out({ change: row }, `${green("verdict")} ${row.version}: ${row.kept ? "kept" : "reverted"}`);
    return EXIT.OK;
  }
  throw new UsageError("usage: swarm protocol change|verdict …");
};

const PRIORITIES = new Set(["p0", "p1", "p2", "p3"]);
const PRIORITY_LABELS = {
  p0: { color: "b60205", description: "Priority: highest" },
  p1: { color: "d93f0b", description: "Priority: high" },
  p2: { color: "fbca04", description: "Priority: normal" },
  p3: { color: "c2e0c6", description: "Priority: low" },
};

// Every label a plan needs must exist before the first issue is opened:
// `gh issue create --label x` fails on an unknown label, and a plan that dies
// at task 9 leaves 8 issues behind. Priority and target labels have a known
// shape, so plan creates them; any other label must already exist.
const planLabels = (config, tasks, existing) => {
  const wanted = new Map();
  for (const task of tasks) {
    const prio = task.prio ?? "p2";
    wanted.set(`prio:${prio}`, { kind: "prio", ...PRIORITY_LABELS[prio] });
    if (task.target) {
      const target = allTargets(config).find((t) => t.id === task.target);
      wanted.set(`target:${task.target}`, {
        kind: "target",
        color: (config.ui?.targets?.[task.target]?.color ?? "#6e7781").replace(/^#/, ""),
        description: (target?.description || target?.name || task.target).slice(0, 100),
      });
    }
    for (const label of task.labels ?? []) if (!wanted.has(label)) wanted.set(label, { kind: "custom" });
  }
  const create = [];
  const unknown = [];
  for (const [name, label] of wanted) {
    if (existing.has(name)) continue;
    if (label.kind === "custom") unknown.push(name);
    else create.push({ name, color: label.color, description: label.description });
  }
  return { create, unknown };
};

commands.plan = async () => {
  const [file] = positionals();
  if (!file) throw new UsageError("usage: swarm plan <plan.json> [--dry-run]");
  const { config } = loadSwarmConfig();
  const targetIds = new Set(allTargets(config).map((t) => t.id));
  const plan = readJsonFile(resolve(cwd, file));
  const tasks = Array.isArray(plan) ? plan : plan.tasks;
  if (!Array.isArray(tasks) || tasks.length === 0) throw new UsageError("plan.json must be an array of tasks (or {tasks: [...]})");

  const problems = [];
  const { parseBlockedBy, readBlockerStates } = await import(new URL("../scripts/lib/blocked-by.mjs", import.meta.url).href);
  const dependencies = tasks.map((task) => parseBlockedBy(task?.body));
  const blockedLabel = loadLoopConfig()?.labels?.blocked ?? "status:blocked";
  tasks.forEach((task, i) => {
    if (!task.title) problems.push(`task ${i}: title is required`);
    if (typeof task.body !== "string" || !task.body.trim()) problems.push(`task ${i}: body with acceptance criteria is required`);
    const dependency = dependencies[i];
    if (dependency.kind === "unparseable") problems.push(`task ${i}: ${dependency.reason}`);
    if (task.target && !targetIds.has(task.target)) problems.push(`task ${i}: unknown target "${task.target}"`);
    if (task.prio && !PRIORITIES.has(task.prio)) problems.push(`task ${i}: prio must be p0–p3`);
  });
  if (problems.length) throw new UsageError(problems.join("\n"));

  let existing;
  try {
    existing = new Set(ghJson("label", "list", "--json", "name", "--limit", "500").map((label) => label.name));
  } catch (error) {
    throw new Error(`could not list labels (is gh authenticated?): ${error.message.split("\n")[0]}`);
  }
  const blockers = [...new Set(dependencies.flatMap((dependency) => dependency.blockers ?? []))];
  const blockerStates = blockers.length ? readBlockerStates({ gh, blockers }) : new Map();
  const plannedTasks = tasks.map((task, index) => {
    if (!dependencies[index].blockers?.some((blocker) => blockerStates.get(blocker)?.state !== "CLOSED")) return task;
    return { ...task, labels: [...new Set([...(task.labels ?? []), blockedLabel])] };
  });
  const { create, unknown } = planLabels(config, plannedTasks, existing);
  if (unknown.length) {
    throw new UsageError(`these labels do not exist yet; create them first: ${unknown.join(", ")}`);
  }
  const labelLines = [];
  for (const label of create) {
    if (!flag("dry-run")) gh("label", "create", label.name, "--color", label.color, "--description", label.description);
    labelLines.push(`  ${green("add ")}  label ${label.name}`);
  }

  const created = [];
  for (const task of plannedTasks) {
    const trailer = [
      task.target ? `Target: ${task.target}` : null,
      task.concept ? `Concept: ${task.concept}` : null,
      task.type ? `Type: ${task.type}` : null,
    ].filter(Boolean);
    const body = `${task.body.trim()}${trailer.length ? `\n\n${trailer.join("\n")}` : ""}`;
    const labels = [`prio:${task.prio ?? "p2"}`, ...(task.target ? [`target:${task.target}`] : []), ...(task.labels ?? [])];
    if (flag("dry-run")) {
      created.push({ title: task.title, labels, url: null });
      continue;
    }
    const args = ["issue", "create", "--title", task.title, "--body", body];
    for (const label of labels) args.push("--label", label);
    const url = gh(...args);
    created.push({ title: task.title, labels, url });
  }
  out({ created, labels: create.map((label) => label.name), dryRun: flag("dry-run") }, [...labelLines, ...created.map((task) => `  ${flag("dry-run") ? muted("plan") : green("open")}  ${task.title} ${muted(task.labels.join(" "))}${task.url ? `\n        ${task.url}` : ""}`)].join("\n"));
  return EXIT.OK;
};

const safeSelect = async (table, query) => {
  try {
    return await memory.select(table, query);
  } catch {
    return [];
  }
};

commands.brief = async () => {
  const { config } = loadSwarmConfig();
  const targets = allTargets(config);
  const [versions, buried, trials, concepts, metricsRows, retros] = await Promise.all([
    safeSelect("swarm_versions", { order: "created_at.desc", limit: 200 }),
    safeSelect("swarm_buried", { order: "created_at.desc", limit: 15 }),
    safeSelect("swarm_concept_trials", { order: "created_at.desc", limit: 500 }),
    safeSelect("swarm_concepts", { order: "created_at.asc" }),
    safeSelect("swarm_metrics"),
    safeSelect("swarm_retros", { order: "created_at.desc", limit: 8 }),
  ]);
  let issues = [];
  try {
    issues = ghJson("issue", "list", "--state", "open", "--json", "number,title,labels", "--limit", "500");
  } catch {
    issues = [];
  }
  const perTarget = targets.map((target) => {
    const latest = versions.find((v) => v.target === target.id) ?? null;
    const open = issues.filter((issue) => issue.labels.some((label) => label.name === `target:${target.id}`)).length;
    return { id: target.id, name: target.name, latest, open };
  });
  const matrix = concepts.map((concept) => ({
    id: concept.id,
    name: concept.name,
    byTarget: Object.fromEntries(
      targets.map((target) => {
        const t = trials.filter((trial) => trial.concept_id === concept.id && trial.target === target.id);
        return [target.id, t.length ? t[0].outcome : null];
      }),
    ),
  }));
  const data = { goal: config.goal, measure: config.measure, targets: perTarget, buried, concepts: matrix, metrics: metricsRows[0] ?? null, recentRetros: retros, openIssues: issues.length };
  const unit = config.measure.unit ? ` ${config.measure.unit}` : "";
  out(data, [
    strong(config.goal.title || "Untitled swarm"),
    config.goal.pitch || config.goal.statement || muted("(no pitch yet: run swarm genesis)"),
    muted(`measure: ${config.measure.mode}${config.measure.label ? ` · ${config.measure.label}` : ""}`),
    "",
    strong("Targets"),
    ...(perTarget.length
      ? perTarget.map((t) => `  ${t.id.padEnd(14)} ${t.latest ? `${t.latest.version}${t.latest.score !== null ? ` · ${t.latest.score}${unit}` : ""}` : muted("nothing shipped")}  ${muted(`${t.open} open`)}`)
      : [muted("  (no targets)")]),
    "",
    strong("Concepts (target: + gained, − lost, = neutral, · untried)"),
    ...(matrix.length
      ? matrix.map((c) => `  ${c.id.padEnd(22)} ${targets.map((t) => `${t.id}:${({ gained: "+", lost: "−", neutral: "=" })[c.byTarget[t.id]] ?? "·"}`).join("  ")}`)
      : [muted("  (none yet)")]),
    "",
    strong("Recently buried"),
    ...(buried.length ? buried.map((b) => `  ${b.target ?? "—"} · ${b.idea} ${muted(`— ${b.reason}`)}${b.lesson ? `\n      lesson: ${b.lesson}` : ""}`) : [muted("  (none)")]),
    "",
    muted(`${issues.length} open issues · prefer porting a concept that gained in one target to the targets that have not tried it`),
  ].join("\n"));
  return EXIT.OK;
};

commands.retros = async () => {
  const filters = {};
  if (flag("since-change")) {
    const [last] = await safeSelect("swarm_protocol_changes", { order: "created_at.desc", limit: 1 });
    if (last) filters.created_at = `gt.${last.created_at}`;
  }
  if (option("role")) filters.role = `eq.${option("role")}`;
  if (option("session")) filters.session_id = `eq.${option("session")}`;
  const rows = await memory.select("swarm_retros", { order: "created_at.desc", limit: Number(option("limit") ?? 50), filters });
  out({ retros: rows }, rows.length
    ? rows.map((r) => `${muted(`#${r.id} ${ago(r.created_at)} ${r.role ?? "—"} ${r.protocol_version ?? ""}`)}${r.went_well ? `\n  + ${r.went_well}` : ""}${r.friction ? `\n  − ${r.friction}` : ""}${r.suggestion ? `\n  → ${r.suggestion}` : ""}`).join("\n")
    : muted("no retros"));
  return EXIT.OK;
};

commands.metrics = async () => {
  const [metrics] = await memory.select("swarm_metrics");
  out({ metrics }, metrics
    ? [
        `protocol version       ${metrics.protocol_version}`,
        `shipped / buried       ${metrics.shipped} / ${metrics.buried}`,
        `ship rate              ${metrics.ship_rate === null ? "—" : `${Math.round(metrics.ship_rate * 100)}%`}`,
        `claim → close (median) ${metrics.median_claim_to_close_minutes ?? "—"} min`,
        `progress notes/session ${metrics.progress_per_session ?? "—"}`,
        `retros since change    ${metrics.retros_since_change}`,
        `sessions working       ${metrics.sessions_working}`,
      ].join("\n")
    : muted("no metrics yet"));
  return EXIT.OK;
};

commands.retro = async () => {
  const session = requireSession();
  const { config } = loadSwarmConfig();
  const well = option("well");
  const friction = option("friction");
  const suggest = option("suggest");
  if (!well && !friction && !suggest) throw new UsageError('usage: swarm retro --well "…" --friction "…" --suggest "…"');
  let protocolVersion = config.protocolVersion;
  try {
    const [metrics] = await memory.select("swarm_metrics");
    protocolVersion = metrics?.protocol_version ?? protocolVersion;
  } catch {
    // keep the configured version
  }
  const row = await memory.insert("swarm_retros", {
    session_id: session.id,
    role: session.role ?? null,
    protocol_version: protocolVersion,
    went_well: well ?? null,
    friction: friction ?? null,
    suggestion: suggest ?? null,
  });
  const now = new Date().toISOString();
  await memory.update("swarm_sessions", session.id, { status: "ended", ended_at: now, last_seen_at: now, summary: option("summary") ?? null });
  clearSession();
  out({ retro: row }, `${green("retro")} #${row.id} · session ended`);
  return EXIT.OK;
};

commands.end = async () => {
  const session = requireSession();
  const now = new Date().toISOString();
  await memory.update("swarm_sessions", session.id, { status: flag("abandon") ? "abandoned" : "ended", ended_at: now, last_seen_at: now });
  clearSession();
  out({ ended: session.id }, `${muted("session ended without a retro")} ${amber("(leave one next time: swarm retro)")}`);
  return EXIT.OK;
};

commands.status = async () => {
  const { config } = loadSwarmConfig();
  const loop = loadLoopConfig();
  const board = await gatherBoard(config, loop);
  const fleet = await safeSelect("swarm_fleet");
  const perTarget = Object.fromEntries(
    [null, ...allTargets(config).map((t) => t.id)].map((target) => {
      const queues = computeQueues({ ...board, labels: loop?.labels ?? {}, target, improverRetroThreshold: config.improverRetroThreshold });
      return [target ?? "*", Object.fromEntries(Object.entries(queues).map(([role, q]) => [role, q.count]))];
    }),
  );
  const data = { session: readSession(), fleet, queues: perTarget, metrics: board.metrics, conductor: config.conductor };
  console.log(JSON.stringify(data, null, 2));
  return EXIT.OK;
};

const validateDispatch = async (runtime, repository, dispatcher) => {
  const role = option("role");
  const ref = dispatchRef(role);
  const { config, problems } = loadSwarmConfig();
  if (problems.length) throw new UsageError(`fix .rallypoint/swarm.json first: ${problems.join("; ")}`);
  const spawnLimit = flag("spawn-limit") ? Number(option("spawn-limit")) : config.conductor.concurrency;
  if (!Number.isSafeInteger(spawnLimit) || spawnLimit < 1) {
    throw new UsageError("--spawn-limit must be a positive integer");
  }
  if (!config.roleOrder.includes(role)) throw new UsageError(`role ${role} is disabled in .rallypoint/swarm.json`);
  const target = option("target") ?? null;
  if ((flag("target") && !target) || (target && !allTargets(config).some((entry) => entry.id === target))) {
    throw new UsageError(`unknown target "${target ?? ""}"`);
  }
  const agent = option("agent") ?? `agent-${randomBytes(5).toString("hex")}`;
  if ((flag("agent") && !option("agent")) || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(agent)) {
    throw new UsageError("--agent must be a short ID containing letters, numbers, dots, underscores or hyphens");
  }
  if (dispatcher === agent) throw new UsageError("the conductor and role agent must have different IDs");
  const claude = runtime === "claude-local" || runtime === "claude-cloud";
  const files = [
    `${claude ? ".claude" : ".agents"}/skills/swarm-agent/SKILL.md`,
    ".rallypoint/swarm/skills/swarm-agent.md",
    "AGENTS.md", "SWARM.md", "AGENTIC_LOOP.md", "docs/AGENT_LOOP.md",
    ".rallypoint/config.json", ".rallypoint/swarm.json",
    ...roleFiles(role),
  ];
  for (const file of files) {
    try {
      const path = resolve(repository, file);
      if (statSync(path).isFile() && readFileSync(path, "utf8").trim()) continue;
    } catch {
      // Missing or unreadable.
    }
    throw new UsageError(`required dispatch instruction is missing, empty or unreadable: ${file}`);
  }
  const loop = loadLoopConfig();
  let item = null;
  if (ref) {
    ({ item } = await exactQueue({ role, ref, target, labels: loop?.labels ?? {} }));
  } else {
    const board = await gatherBoard(config, loop, role === "janitor");
    const queues = computeQueues({
      ...board,
      labels: loop?.labels ?? {},
      target,
      improverRetroThreshold: config.improverRetroThreshold,
    });
    if (!queues[role]?.count) {
      throw new UsageError(`no eligible work for ${role}${target ? ` on ${target}` : ""}`);
    }
  }
  const cli = "node .rallypoint/swarm/swarm.mjs";
  const next = `${cli} next${target ? ` ${JSON.stringify(target)}` : ""} --only ${role}${ref ? ` --${ref.kind} ${ref.number}` : ""}`;
  const prompt = [
    dispatcher ? "" : `${claude ? "/" : "$"}swarm-agent`,
    "Run one role. Read the native swarm-agent skill and its shared Rallypoint instructions.",
    `Spawn limit per agent: at most ${spawnLimit} direct child sessions and subagents combined at a time.`,
    dispatcher
      ? `Use the conductor's registered session and exact assignment as agent ${agent}. Use its RALLYPOINT_SWARM_SESSION_PATH and do not run prepare or next.`
      : ref
        ? `Register directly with \`${cli} prepare --agent ${agent} --role ${role}${target ? ` --target ${JSON.stringify(target)}` : ""} --${ref.kind} ${ref.number}\`. The dispatcher already checked the exact assignment; skip swarm next.`
        : `Use \`${cli} prepare --agent ${agent}\` and then \`${next}\`.`,
    dispatcher ? `Declare --dispatched-by ${dispatcher} on every claim or recorded verdict.` : "",
    "The dispatcher owns any role lease and verifies your retro; do not acquire or release that lease yourself.",
    ref ? `Work only on ${ref.kind === "pr" ? "pull request" : "issue"} #${ref.number}. Stop if it is unavailable; never substitute another item.` : "",
    role === "worker" ? `Claim it with \`node .rallypoint/scripts/claim.mjs --issue ${ref.number} --agent-id ${agent}${dispatcher ? ` --dispatched-by ${dispatcher}` : ""}\`.` : "",
    "Log progress, leave one retro, and report the session ID.",
  ].filter(Boolean).join("\n");
  return { runtime, role, target, agent, ...(dispatcher ? { dispatchedBy: dispatcher } : {}), item: ref ? { ...ref, title: item.title, url: item.html_url } : null, files, prompt };
};

const LEASED_ROLES = new Set(["merger", "fixer", "reviewer", "planner", "janitor"]);

const acquireRoleLease = async (plan) => {
  if (!plan || !LEASED_ROLES.has(plan.role)) return null;
  const { lease } = await import(new URL("../scripts/lib/lease.mjs", import.meta.url).href);
  const config = transportModule.loadConfig();
  const target = plan.item?.kind === "pr" ? ["--pr", String(plan.item.number)] : [];
  const argv = ["--role", plan.role, ...target, "--agent-id", plan.agent];
  const code = lease({ argv, config, gh });
  if (code !== 0) throw new Error(`role lease was not acquired (lease exited ${code}); nothing was dispatched`);
  return { argv, config, lease };
};

const releaseRoleLease = (held) => {
  if (!held) return;
  const code = held.lease({ argv: ["--release", ...held.argv], config: held.config, gh });
  if (code !== 0) throw new Error(`role completed but its lease could not be released (lease exited ${code})`);
};

const awaitRoleRetro = async (plan, maxWaitMs) => {
  const { agent } = plan;
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    const [session] = await memory.select("swarm_sessions", {
      filters: { agent: `eq.${agent}` }, order: "started_at.desc", limit: 1,
    });
    if (session) {
      const [retro] = await memory.select("swarm_retros", {
        filters: { session_id: `eq.${session.id}` }, limit: 1,
      });
      if (retro) {
        if (plan.role === "worker" && !Number.isSafeInteger(session.pr)) {
          throw new Error(`${agent} recorded a retro without recording its pull request. Inspect the issue and session before retrying.`);
        }
        return { session, retro };
      }
      if (["ended", "abandoned"].includes(session.status)) {
        throw new Error(`${agent} ended without a retro. Inspect the session before releasing its slot or retrying.`);
      }
    }
    await delay(Math.min(15_000, Math.max(1, deadline - Date.now())));
  }
  throw new Error(`${agent} has not recorded a retro. Keep its slot reserved and inspect the role session before retrying.`);
};

commands.dispatch = async () => {
  const runtime = selectedRuntime(true);
  const dispatcher = option("dispatched-by");
  if (runtime === "subagent") {
    if (!flag("dry-run") || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(dispatcher ?? "")) {
      throw new UsageError("subagent dispatch requires --dry-run and --dispatched-by <conductor-id>; the client spawns the role");
    }
  } else if (flag("dispatched-by")) {
    throw new UsageError("--dispatched-by is only supported for subagent dispatch");
  }
  if (!runtime) throw new UsageError("dispatch requires --runtime (defaults to codex-cloud when RALLYPOINT_CODEX_CLOUD_ENV is set)");
  const structured = ["role", "issue", "pr", "target", "agent", "dry-run", "spawn-limit"].some(flag);
  if (structured && flag("prompt")) throw new UsageError("choose structured dispatch flags or --prompt");
  const root = git("rev-parse", "--show-toplevel");
  const plan = structured ? await validateDispatch(runtime, root, dispatcher) : null;
  const prompt = plan?.prompt ?? option("prompt");
  if (!prompt?.trim()) throw new UsageError("dispatch requires --prompt or --role");
  const maxWaitMs = flag("max-wait-seconds") ? Number(option("max-wait-seconds")) * 1000 : DEFAULT_MAX_WAIT_MS;
  if (!Number.isSafeInteger(maxWaitMs) || maxWaitMs <= 0 || maxWaitMs > 2_147_483_647) {
    throw new UsageError("--max-wait-seconds must specify a positive duration within the timer limit");
  }
  const environment = option("env") ?? process.env.RALLYPOINT_CODEX_CLOUD_ENV;
  const branch = option("branch");
  if (runtime === "codex-cloud" && (!environment?.trim() || !branch?.trim())) {
    throw new UsageError("codex-cloud dispatch requires --branch and --env (or RALLYPOINT_CODEX_CLOUD_ENV)");
  }
  if (flag("dry-run")) {
    out(plan, JSON.stringify(plan, null, 2));
    return EXIT.OK;
  }
  if (plan && !memory.canWrite()) {
    throw new UsageError("structured dispatch requires RALLYPOINT_SWARM_SECRET so Rallypoint can verify the role's retro");
  }
  if (runtime === "claude-cloud") {
    const current = git("branch", "--show-current");
    if (!current || (branch && branch !== current)) {
      throw new UsageError("claude-cloud uses the current branch; check out --branch before dispatching");
    }
    const upstream = git("rev-parse", "--abbrev-ref", "@{upstream}");
    if (!upstream || Number(git("rev-list", "--count", "@{upstream}..HEAD")) !== 0) {
      throw new UsageError("claude-cloud requires a pushed branch with an upstream and no unpushed commits");
    }
  }
  if (plan && runtime === "codex-local") {
    const probe = probeCodexLocal({ cwd: root });
    if (!probe.ok) throw new Error(probe.detail);
  }
  if (runtime !== "codex-cloud" && runtime !== "claude-cloud") {
    const childSessionDir = mkdtempSync(join(tmpdir(), "rallypoint-dispatch-"));
    const childSessionPath = join(childSessionDir, "session.json");
    const childEnv = { ...process.env, RALLYPOINT_SWARM_SESSION_PATH: childSessionPath };
    delete childEnv.RALLYPOINT_SWARM_SESSION;
    const heldLease = await acquireRoleLease(plan).catch((error) => {
      rmSync(childSessionDir, { recursive: true, force: true });
      throw error;
    });
    let beating = false;
    const timer = memory.canWrite() ? setInterval(async () => {
      if (beating) return;
      beating = true;
      try {
        const session = existsSync(childSessionPath) ? readJsonFile(childSessionPath) : null;
        if (session?.id) await pulse(session.id);
      } catch (error) {
        console.error(`swarm heartbeat: ${error.message}`);
      } finally {
        beating = false;
      }
    }, HEARTBEAT_INTERVAL_MS) : null;
    let childStatus;
    try {
      childStatus = await dispatchLocal({
        runtime, cwd: root, prompt, maxWaitMs, env: childEnv,
        stdout: asJson ? process.stderr : "inherit",
      });
    } finally {
      clearInterval(timer);
    }
    const completion = plan && childStatus === 0 ? await awaitRoleRetro(plan, maxWaitMs) : null;
    if (completion) releaseRoleLease(heldLease);
    if (completion || !plan) rmSync(childSessionDir, { recursive: true, force: true });
    out(
      plan
        ? { runtime, childStatus, sessionId: completion?.session.id ?? null, retro: completion?.retro ?? null }
        : { runtime, childStatus },
      completion
        ? `${runtime} exited with code ${childStatus}; verified retro #${completion.retro.id} for session ${completion.session.id}.`
        : `${runtime} exited with code ${childStatus}.`,
    );
    return childStatus === 0 ? EXIT.OK : EXIT.ERROR;
  }

  const heldLease = await acquireRoleLease(plan);
  if (runtime === "claude-cloud") {
    const result = await dispatchClaudeCloud({ cwd: root, prompt });
    console.error(`Claude Cloud session submitted: ${result.sessionUrl}`);
    const completion = plan ? await awaitRoleRetro(plan, maxWaitMs) : null;
    if (completion) releaseRoleLease(heldLease);
    out(
      { ...result, sessionId: completion?.session.id ?? null, retro: completion?.retro ?? null },
      completion
        ? `Claude Cloud session ${result.sessionUrl}; verified retro #${completion.retro.id} for session ${completion.session.id}.`
        : `Claude Cloud session ${result.status}: ${result.sessionUrl}`,
    );
    return EXIT.OK;
  }

  const result = await dispatchCodexCloud({
    cwd, environment, branch, prompt, maxWaitMs,
    onSubmitted: (url) => console.error(`Codex Cloud task submitted: ${url}`),
  });
  const completion = plan && result.status !== "error" ? await awaitRoleRetro(plan, maxWaitMs) : null;
  if (completion) releaseRoleLease(heldLease);
  out(
    { ...result, sessionId: completion?.session.id ?? null, retro: completion?.retro ?? null },
    completion
      ? `Codex Cloud task ${result.status}: ${result.taskUrl}; verified retro #${completion.retro.id} for session ${completion.session.id}.`
      : `Codex Cloud task ${result.status}: ${result.taskUrl}`,
  );
  return result.status === "error" ? EXIT.ERROR : EXIT.OK;
};

commands["ui-config"] = async () => {
  const { config } = loadSwarmConfig();
  const target = resolve(cwd, option("out") ?? (existsSync(join(cwd, "swarm-ui/app/swarm")) ? "swarm-ui/app/swarm/swarm.config.ts" : "app/swarm/swarm.config.ts"));
  if (existsSync(target) && !flag("force")) {
    out({ written: false, path: target }, `${muted("kept")} ${target} ${muted("(project-owned; pass --force to regenerate)")}`);
    return EXIT.OK;
  }
  let repository = process.env.RALLYPOINT_GITHUB_REPO ?? null;
  if (!repository) {
    try {
      repository = gh("repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner");
    } catch {
      repository = null;
    }
  }
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, renderUiConfig(config, { repository }));
  out({ written: true, path: target }, `${green("wrote")} ${target}`);
  return EXIT.OK;
};

// ---------------------------------------------------------------------------

const run = commands[command] ?? (command ? null : commands.help);
if (!run || flag("help")) {
  commands.help();
  process.exit(run || flag("help") ? EXIT.OK : EXIT.MISUSE);
}

try {
  const modeFile = join(cwd, ".rallypoint/mode");
  if (["next", "dispatch"].includes(command) && existsSync(modeFile) && readFileSync(modeFile, "utf8").trim() !== "swarm") {
    throw new UsageError("Swarm is inactive. Run rallypoint mode swarm before taking work.");
  }
  process.exitCode = (await run()) ?? EXIT.OK;
} catch (error) {
  const code = error instanceof UsageError ? EXIT.MISUSE : EXIT.ERROR;
  const prefix = error instanceof MemoryError ? "memory" : error instanceof UsageError ? "usage" : "error";
  if (asJson) console.log(JSON.stringify({ ok: false, error: error.message }));
  else console.error(`${amber(`swarm ${prefix}:`)} ${error.message}`);
  process.exitCode = code;
}
