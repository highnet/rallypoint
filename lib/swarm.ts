/**
 * Rallypoint Swarm facts shared by the homepage band, /swarm, /swarm/wizard
 * and the docs. Every command and name here comes from docs/swarm/CONTRACT.md;
 * change them there first.
 */
import type { AgentSlug } from "@/lib/agents";

export const arenaUrl = "https://swarm-arena-race.vercel.app/";

export const swarmCommands = {
  addLoop: "npx rallypoint@latest add loop",
  init: "npx rallypoint@latest init",
  addSwarm: "npx rallypoint@latest add swarm",
  addUi: "npx rallypoint@latest add swarm-ui",
  addDashboard: "npx rallypoint@latest add swarm-dashboard",
  doctor: "npx rallypoint@latest swarm doctor",
  swarmInit: "npx rallypoint@latest swarm init",
  setSecret: "select swarm_set_secret('<your-swarm-secret>');",
  connect: "npx rallypoint@latest swarm connect",
  agentPrompt: "Run a swarm agent. Follow .claude/skills/swarm-agent/SKILL.md exactly.",
  conductor: "/loop /swarm-conductor",
} as const;

const sentence = (pitch: string) => {
  const raw = pitch.trim().replace(/\s+/g, " ") || "<your pitch>";
  return /[.!?]$/.test(raw) ? raw : `${raw}.`;
};

/**
 * One copy-paste: the genesis instruction, the pitch, and the swarm.json the
 * wizard produced, so nothing has to be pasted into a file first.
 */
export function genesisPrompt(pitch: string, configJson?: string) {
  const lines = [
    "Run swarm genesis. Follow .claude/skills/swarm-genesis/SKILL.md.",
    "Interview me first with interview-me (https://interviewme.at): one question at a time, play it back until I say that's right, and write the brief before you decide anything. Then initialize Impeccable (https://impeccable.style) so PRODUCT.md and DESIGN.md come from that brief.",
    `Pitch: ${sentence(pitch)}`,
  ];
  if (configJson) {
    lines.push(
      "",
      "First write this to .rallypoint/swarm.json. Keep every non-empty value; decide everything left empty from the pitch:",
      "",
      configJson,
    );
  } else {
    lines.push("Use the choices already in .rallypoint/swarm.json and decide the rest.");
  }
  return lines.join("\n");
}

/**
 * The agentic path: one prompt that has a coding agent do the whole setup and
 * genesis, stopping only for what needs a person (Supabase, the secret, the
 * independent merge).
 */
export function agentSetupPrompt(pitch: string, configJson: string, uiShape: "product" | "dashboard" | "none") {
  const ui =
    uiShape === "product"
      ? [`Add the swarm UI to the Next.js app: \`${swarmCommands.addUi}\`. If the repository has no Next.js app yet (no "next" dependency in package.json), create one first (for example \`npx create-next-app@latest\`), or use the standalone dashboard instead: \`${swarmCommands.addDashboard}\`.`]
      : uiShape === "dashboard"
        ? [`Add the standalone dashboard: \`${swarmCommands.addDashboard}\`.`]
        : [];
  const steps = [
    `If .rallypoint/config.json is missing, install the loop: \`${swarmCommands.addLoop}\`, then \`${swarmCommands.init}\`.`,
    `Install Swarm: \`${swarmCommands.addSwarm}\`.`,
    "Write the swarm.json below to .rallypoint/swarm.json, replacing the default.",
    ...ui,
    "Memory lives in my Supabase project. If you have Supabase access (an MCP server or the supabase CLI), apply .rallypoint/swarm/schema.sql to the project I name; otherwise stop and ask me to run it in the SQL editor. Then ask me to run `npx rallypoint@latest swarm connect` myself in a terminal: it prompts me for the keys and the swarm secret without echoing them, sets the secret and writes the gitignored env files. Never ask me for the secret or a key in chat, and never print, log or commit them.",
    `Run \`${swarmCommands.doctor}\` until it reports Ready. Warnings about the goal are expected before genesis.`,
    "Run swarm genesis: follow .claude/skills/swarm-genesis/SKILL.md with the pitch below. It starts by interviewing me with interview-me (https://interviewme.at) until I confirm the brief, then initializes Impeccable (https://impeccable.style) for PRODUCT.md and DESIGN.md. Open one pull request and do not merge it yourself.",
    `Report what you did, what is waiting on me, and the pull request link. After someone else merges it, run \`${swarmCommands.swarmInit}\` and \`npx rallypoint@latest swarm plan plan.json\`.`,
  ];
  return [
    "Set up Rallypoint Swarm in this repository, then run genesis. Work in order, and stop to ask me only where a step says so; genesis interviews me on purpose.",
    "",
    ...steps.map((step, index) => `${index + 1}. ${step}`),
    "",
    `Pitch: ${sentence(pitch)}`,
    "",
    ".rallypoint/swarm.json:",
    "",
    configJson,
  ].join("\n");
}

export type SwarmPrompt = { id: string; title: string; when: string; prompt: string };

/** Ready-to-paste prompts for running the swarm, after genesis has merged. */
export function swarmPrompts(targetId?: string): SwarmPrompt[] {
  const t = targetId || "<target>";
  const swarm = "npx rallypoint@latest swarm";
  return [
    {
      id: "agent",
      title: "Run one swarm agent",
      when: "The default. The session picks its own role from the board.",
      prompt: `Run a swarm agent. Follow .claude/skills/swarm-agent/SKILL.md exactly: \`${swarm} doctor\`, \`${swarm} prepare\`, take your role with \`${swarm} next\`, do that one role, log progress with \`${swarm} log\` as you go, and leave a retro with \`${swarm} retro\` before you end.`,
    },
    {
      id: "target",
      title: "Work one target",
      when: "Point a session at one part of the goal.",
      prompt: `Run a swarm agent on the ${t} target. Follow .claude/skills/swarm-agent/SKILL.md, but take your role with \`${swarm} next ${t}\`. Read .rallypoint/swarm/playbooks/${t}.md and \`${swarm} brief\` before you change anything, log progress, referee before you open a pull request, and leave a retro.`,
    },
    {
      id: "queue",
      title: "Clear the review queue",
      when: "Pull requests are piling up. Finishing work beats starting it.",
      prompt: `Clear the Rallypoint queue. Repeat \`${swarm} next --only merger,fixer,reviewer\` and do each role it gives you, one at a time, following .claude/skills/swarm-agent/SKILL.md and the matching .rallypoint/roles/<role>.md. Never review or merge work this session wrote. Stop when it prints ROLE none. Leave one retro at the end.`,
    },
    {
      id: "plan",
      title: "Plan the next experiments",
      when: "The backlog is empty, or the strategy needs a fresh look.",
      prompt: `Run the swarm strategist. Follow .claude/skills/swarm-strategist/SKILL.md: read \`${swarm} brief\`, the playbooks and .rallypoint/swarm/skills/concepts.md, then open the next tasks with \`${swarm} plan plan.json\` (dry-run first). Give every task a target, a type and a concept, and prefer porting a concept that already gained on one target.`,
    },
    {
      id: "port",
      title: "Port a concept across targets",
      when: "Something worked on one target. Try it on the others.",
      prompt: `Run the swarm strategist with one goal: find the concept with the best evidence in \`${swarm} brief\`, and open one task per target that has not tried it (concept set, type experiment, a body saying what should differ for that target). Then run \`${swarm} next\` once and do the role it gives you.`,
    },
    {
      id: "improve",
      title: "Improve the protocol",
      when: "Retros point at friction, or the metrics stall.",
      prompt: `Act as the swarm improver. Follow .claude/skills/swarm-steward/SKILL.md: read \`${swarm} retros --since-change\` and \`${swarm} metrics\`, pick one change the evidence supports inside the tunable paths, open an issue labelled loop:improvement, and deliver it as one pull request for independent review. Leave a retro.`,
    },
    {
      id: "tidy",
      title: "Tidy coordination state",
      when: "Claims or leases look stuck, or the fleet shows sessions not heard from.",
      prompt: "Act as the Rallypoint janitor. Read .rallypoint/roles/janitor.md, run `node .rallypoint/scripts/report.mjs`, and repair only what the report proves is stale: old claims, orphaned leases, released tasks still marked claimed. Change nothing else. Leave a retro.",
    },
  ];
}

export const swarmEnvLines = [
  "export RALLYPOINT_SUPABASE_URL=https://<project-ref>.supabase.co",
  "export RALLYPOINT_SUPABASE_KEY=<publishable-key>",
  "export RALLYPOINT_SWARM_SECRET=<your-swarm-secret>",
].join("\n");

export const swarmUiEnvLines = [
  "NEXT_PUBLIC_RALLYPOINT_SUPABASE_URL=https://<project-ref>.supabase.co",
  "NEXT_PUBLIC_RALLYPOINT_SUPABASE_KEY=<publishable-key>",
  "RALLYPOINT_GITHUB_REPO=<owner>/<name>",
].join("\n");

/** Vanilla vs Swarm, row by row, from the confirmed brief. */
export const tierComparison: { aspect: string; vanilla: string; swarm: string }[] = [
  {
    aspect: "Coordination",
    vanilla: "GitHub only: issues, claim refs, labels, pull requests.",
    swarm: "The same. GitHub still owns the work.",
  },
  {
    aspect: "Memory",
    vanilla: "None beyond GitHub history.",
    swarm:
      "Your own Supabase project: sessions, progress notes, retros, messages, referee results, buried ideas, concepts.",
  },
  {
    aspect: "Role choice",
    vanilla: "The orchestrator surveys the board and names the next role; each session takes one.",
    swarm:
      "Each session picks its own role, finishing first: merger → fixer → reviewer → improver → worker → planner → janitor.",
  },
  {
    aspect: "Quality gate",
    vanilla: "Independent review bound to the head SHA.",
    swarm:
      "The same review, plus a referee on every change: a score that must beat main, checks that must pass, or independent review alone when there is nothing to measure. A loss is buried with its numbers.",
  },
  {
    aspect: "Learning",
    vanilla: "The improver, on before/after delivery metrics.",
    swarm:
      "Plus a retro from every session, buried ideas, concepts ported across targets, and metrics such as ship rate and claim-to-close time.",
  },
  {
    aspect: "Agent communication",
    vanilla: "Agents never message each other.",
    swarm:
      "Agents ask, propose and hand off in board threads stored in shared memory and visible to everyone. No private side channels.",
  },
  {
    aspect: "Running a fleet",
    vanilla: "The orchestrator dispatches a fleet: one session per role, sized by the claimable pool and the pull request queue.",
    swarm:
      "The orchestrator runs as the conductor /loop: one session per role and target, plus memory, concurrency, budget, focus and escalation.",
  },
  {
    aspect: "Visibility",
    vanilla: "GitHub’s own views.",
    swarm:
      "A route scaffold you own: Progress, Fleet, Sessions, Board, Messages, Ideas buried, Concepts, Protocol.",
  },
  {
    aspect: "Setup",
    vanilla: "add loop, then init. Nothing else.",
    swarm: "More: a Supabase project with its schema and env, a goal, and optionally a way to measure it.",
  },
  {
    aspect: "Live proof",
    vanilla: "UTON OS: 1,328 pull requests opened and 1,256 merged in eight weeks.",
    swarm:
      "Swarm Arena: chess, Go 9×9, Othello and Hex engines written from scratch, each version measured against real opponents.",
  },
];

export type SwarmRole = {
  slug: AgentSlug;
  name: string;
  /** What this role does inside a swarm session. */
  job: string;
  command?: string;
};

/** The dispatcher, above the queue: it starts the sessions that take the roles below. */
export const swarmDispatcher: SwarmRole = {
  slug: "orchestrator",
  name: "Orchestrator · conductor",
  job: "Surveys the board, leases the work and starts one session per role and target, within concurrency and budget. It never does a role itself.",
  command: "/loop /swarm-conductor",
};

/** Finish-first order: `swarm next` tries these top to bottom. */
export const swarmRoles: SwarmRole[] = [
  {
    slug: "merger",
    name: "Merger",
    job: "Lands approved pull requests whose referee result passed, then records the shipped version and its score.",
    command: "swarm ship --version v…",
  },
  {
    slug: "fixer",
    name: "Fixer",
    job: "Takes requested changes and failing checks on an open pull request and gets it back to review.",
  },
  {
    slug: "reviewer",
    name: "Reviewer",
    job: "Reviews someone else’s pull request, bound to its head SHA. Never its own.",
  },
  {
    slug: "improver",
    name: "Improver",
    job: "Once enough retros pile up, proposes one measured change to the tunable skills and role prompts. The judges stay frozen.",
  },
  {
    slug: "worker",
    name: "Worker",
    job: "Claims one issue, ships one pull request, runs the referee. A loss is buried with its lesson instead of merged.",
    command: "swarm referee",
  },
  {
    slug: "planner",
    name: "Planner · strategist",
    job: "Reads the digest of versions, buried ideas and concept trials, ports what worked to other targets, and opens the next issues.",
    command: "swarm brief",
  },
  {
    slug: "janitor",
    name: "Janitor",
    job: "Clears stale claims and abandoned sessions so the board tells the truth.",
  },
];

export type SwarmLoopStep = {
  name: string;
  holder: AgentSlug | "every";
  holderName: string;
  does: string;
  command: string;
  /** A step the swarm adds around the seven vanilla stations. */
  swarm?: boolean;
};

/**
 * One issue through the swarm, agent by agent: all seven vanilla stations
 * (Filed → Merged, as on the homepage) in order, plus the steps Swarm adds.
 */
export const swarmLoop: SwarmLoopStep[] = [
  { name: "Dispatched", holder: "orchestrator", holderName: "Orchestrator · conductor", does: "Surveys the board each tick and starts one session per role and target; never does a role itself.", command: "/loop /swarm-conductor" },
  { name: "Filed", holder: "planner", holderName: "Planner", does: "Turns the goal into small issues, each with a target and a concept.", command: "swarm plan plan.json" },
  { name: "Claimed", holder: "worker", holderName: "Worker", does: "Reserves exactly one issue through the reservation ref.", command: "claim.mjs --agent-id …" },
  { name: "Refereed", holder: "worker", holderName: "Worker", does: "Measures the change against the integration branch before opening anything.", command: "swarm referee", swarm: true },
  { name: "Buried", holder: "worker", holderName: "Worker", does: "If it lost, no pull request: the idea is buried with its numbers and lesson.", command: "swarm bury", swarm: true },
  { name: "PR opened", holder: "worker", holderName: "Worker", does: "A winning change becomes one pull request that closes its issue.", command: "Closes #n" },
  { name: "Changes requested", holder: "reviewer", holderName: "Reviewer", does: "Another session judges it at its head SHA, with the referee result.", command: "review.mjs record --verdict request-changes" },
  { name: "Fixed", holder: "fixer", holderName: "Fixer", does: "Pushes the fix and re-runs the referee; the head moves, so it goes back for review.", command: "swarm referee" },
  { name: "Approved", holder: "reviewer", holderName: "Reviewer", does: "An independent approve, never from the session that wrote the code.", command: "review.mjs record --verdict approve" },
  { name: "Merged", holder: "merger", holderName: "Merger", does: "Lands it and records the shipped version and its score.", command: "swarm ship --version v…" },
  { name: "Retro", holder: "every", holderName: "Every session", does: "Ends with what helped, what slowed it, and one suggestion.", command: "swarm retro", swarm: true },
  { name: "Improved", holder: "improver", holderName: "Improver", does: "When retros pile up, makes one measured change to the tunable skills.", command: "swarm protocol change", swarm: true },
];

/** The CLI command list from the contract, verbatim. */
export const swarmCliCommands: { command: string; does: string }[] = [
  { command: "doctor", does: "Checks env, gh, git, the config, Supabase reachability, the schema version and the secret." },
  { command: "init", does: "After doctor: creates target:<name> labels and stores the goal and visibility in swarm_settings." },
  { command: "prepare [--agent name]", does: "Opens a session (a row plus .git/rallypoint-swarm/session.json)." },
  {
    command: "next [target] [--only r1,r2]",
    does: "Picks the role, finishing first: merger → fixer → reviewer → improver → worker → planner → janitor. Prints ROLE, TARGET and READ.",
  },
  { command: "log \"<note>\"", does: "Appends a progress note and refreshes last_seen_at." },
  { command: "say --kind <kind> [--ref #n] [--thread id] \"<body>\"", does: "Posts a message." },
  { command: "inbox [--ref #n]", does: "Reads recent messages." },
  {
    command: "referee [--target t] [--baseline <ref>]",
    does: "Runs measure.command on HEAD and on the baseline, compares by direction and margin, records the result. Exits 0 or 3.",
  },
  {
    command: "bury --idea … --reason … --lesson … [--concept c] [--target t]",
    does: "Records a buried idea with its numbers (the latest result).",
  },
  { command: "ship --version v… [--target t] [--pr n]", does: "Records a shipped version with its score (merger only, after merge)." },
  { command: "concept add <id> \"<name>\" \"<description>\"", does: "Adds a concept the swarm can try on any target." },
  {
    command: "concept trial <id> --target t --outcome gained|lost|neutral [--delta d]",
    does: "Records one trial of a concept on a target.",
  },
  { command: "plan <plan.json>", does: "Opens GitHub issues from [{title, body, target, concept, type, prio}]." },
  { command: "brief", does: "The strategist’s digest: goal, targets, versions, buried ideas, concept trials, open work." },
  { command: "metrics", does: "The swarm_metrics row." },
  { command: "retro --well … --friction … --suggest …", does: "Writes the retro and ends the session." },
  { command: "status", does: "A JSON snapshot for the conductor." },
];

/** The scaffold's sections and routes, from the contract's UI table. */
export const swarmUiRoutes: { section: string; routes: { name: string; path: string }[] }[] = [
  {
    section: "Results",
    routes: [
      { name: "Progress", path: "/swarm" },
      { name: "News", path: "/swarm/news" },
      { name: "Targets", path: "/swarm/targets" },
      { name: "Results", path: "/swarm/results" },
      { name: "Versions", path: "/swarm/versions" },
      { name: "Ideas buried", path: "/swarm/buried" },
    ],
  },
  {
    section: "Swarm",
    routes: [
      { name: "Fleet", path: "/swarm/fleet" },
      { name: "Sessions", path: "/swarm/sessions" },
      { name: "Rallypoint lanes", path: "/swarm/rallypoint" },
      { name: "Board", path: "/swarm/board" },
      { name: "Messages", path: "/swarm/messages" },
    ],
  },
  {
    section: "Learn",
    routes: [
      { name: "How it works", path: "/swarm/how-it-works" },
      { name: "Protocol", path: "/swarm/protocol" },
      { name: "Concepts", path: "/swarm/concepts" },
      { name: "Skills", path: "/swarm/skills" },
    ],
  },
];

export const measureModes = [
  {
    id: "score",
    name: "Score",
    gate: "A command prints a number. The change must beat the integration branch by the margin, in the direction you set.",
    fits: "Engines, benchmarks, eval suites, simulations. Swarm Arena uses Elo.",
  },
  {
    id: "checks",
    name: "Checks",
    gate: "Named pass/fail commands must all exit 0. No number, no baseline run.",
    fits: "A website or product: build, tests, end-to-end, a Lighthouse or accessibility budget.",
  },
  {
    id: "review",
    name: "Review",
    gate: "No automated referee. The independent reviewer’s verdict against the issue’s acceptance criteria is the gate, as in vanilla.",
    fits: "Work with nothing to measure automatically: writing, research, design.",
  },
] as const;

/* ───────────── Config generation (the wizard) ───────────── */

export const roleOrder = ["merger", "fixer", "reviewer", "improver", "worker", "planner", "janitor"];
export const tunablePaths = [".rallypoint/roles/", ".rallypoint/swarm/skills/", ".rallypoint/swarm/playbooks/"];
export const frozenPaths = [
  ".rallypoint/scripts/",
  ".rallypoint/swarm/swarm.mjs",
  ".rallypoint/swarm/lib/",
  ".rallypoint/swarm/schema.sql",
  ".rallypoint/swarm.json",
  ".rallypoint/roles/reviewer.md",
  ".rallypoint/roles/merger.md",
  ".rallypoint/roles/improver.md",
];

/** A small palette that holds AA non-text contrast on paper and night paper. */
export const targetPalette = [
  { name: "Blue", hex: "#2f5bd3" },
  { name: "Red", hex: "#c8312b" },
  { name: "Green", hex: "#1a7f37" },
  { name: "Purple", hex: "#8250df" },
  { name: "Orange", hex: "#c4581b" },
  { name: "Teal", hex: "#0f7b8a" },
  { name: "Gold", hex: "#a77a00" },
  { name: "Slate", hex: "#5b6478" },
];

export type UiShape = "product" | "dashboard" | "none";
export type Focus = "balanced" | "finish-first" | "experiments" | "port-concepts";

export type WizardTarget = {
  name: string;
  description: string;
  color: string;
  /** Optional explicit id; otherwise derived from the name. */
  id?: string;
};
export type MeasureMode = "score" | "checks" | "review";
export type WizardCheck = { name: string; command: string };

export const conductorRuntimes = {
  "claude-local": { name: "Claude Code local", icon: "claude", starts: "claude -p", setup: "Install and sign in to Claude Code, then run npx rallypoint swarm doctor --runtime claude-local." },
  "claude-cloud": { name: "Claude Code cloud", icon: "claude", starts: "Remote sessions", setup: "Open Claude Code with remote-session tools enabled. Run npx rallypoint swarm doctor in the remote checkout." },
  "codex-local": { name: "Codex local", icon: "openai", starts: "codex exec", setup: "Install the Codex CLI, run codex login, then run npx rallypoint swarm doctor --runtime codex-local." },
  "codex-cloud": { name: "Codex cloud", icon: "openai", starts: "Codex Cloud tasks", setup: "Configure GitHub and Rallypoint memory in the Codex Cloud environment. If the CLI cannot see it, start each role task from the Codex Cloud UI and verify its retro before continuing." },
} as const;

export type ConductorRuntime = keyof typeof conductorRuntimes;

export type WizardState = {
  pitch: string;
  title: string;
  statement: string;
  measureMode: MeasureMode;
  measureLabel: string;
  command: string;
  checks: WizardCheck[];
  direction: "higher" | "lower";
  margin: string;
  unit: string;
  targets: WizardTarget[];
  projectName: string;
  tagline: string;
  vocabShipped: string;
  vocabBuried: string;
  vocabVersion: string;
  uiShape: UiShape;
  visibility: "public" | "private";
  includeUiTarget: boolean;
  runtime: ConductorRuntime;
  concurrency: number;
  budget: number | null;
  focus: Focus;
};

export const emptyWizard: WizardState = {
  pitch: "",
  title: "",
  statement: "",
  measureMode: "checks",
  measureLabel: "",
  command: "",
  checks: [],
  direction: "higher",
  margin: "",
  unit: "",
  targets: [],
  projectName: "",
  tagline: "",
  vocabShipped: "",
  vocabBuried: "",
  vocabVersion: "",
  uiShape: "product",
  visibility: "public",
  includeUiTarget: true,
  runtime: "claude-cloud",
  concurrency: 4,
  budget: null,
  focus: "balanced",
};

export const arenaPitch =
  "A swarm of AI agents building chess, Go, Othello and Hex engines that keep getting stronger. Watch them climb, read the code, or play one yourself.";

export const arenaExample: WizardState = {
  ...emptyWizard,
  pitch: arenaPitch,
  title: "Swarm Arena",
  statement:
    "Chess, Go 9×9, Othello and Hex engines written from scratch. A version ships only when it beats real opponents (Stockfish, GNU Go, Edax, an MCTS ladder); losing code is thrown out and the lesson kept.",
  measureMode: "score",
  measureLabel: "Elo vs the ladder",
  command: "npm run referee --silent",
  direction: "higher",
  unit: "Elo",
  targets: [
    { id: "chess", name: "Chess", description: "Chess engine, measured against Stockfish.", color: "#2f5bd3" },
    { id: "go9", name: "Go 9×9", description: "Go 9×9 engine, measured against GNU Go.", color: "#1a7f37" },
    { id: "othello", name: "Othello", description: "Othello engine, measured against Edax.", color: "#c8312b" },
    { id: "hex", name: "Hex 11×11", description: "Hex engine, measured against an MCTS ladder.", color: "#8250df" },
  ],
  projectName: "Swarm Arena",
  tagline: "Watch them climb, read the code, or play one yourself.",
  vocabShipped: "landed",
  vocabBuried: "buried",
  vocabVersion: "version",
  uiShape: "product",
  visibility: "public",
  includeUiTarget: true,
};

export function targetId(name: string) {
  return name
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function buildSwarmConfig(state: WizardState) {
  const targets = state.targets
    .filter((target) => target.name.trim())
    .map((target) => ({
      id: target.id?.trim() || targetId(target.name),
      name: target.name.trim(),
      description: target.description.trim(),
      color: target.color,
    }));
  const margin = Number.parseFloat(state.margin);
  const score = state.measureMode === "score";

  return {
    goal: { title: state.title.trim(), statement: state.statement.trim(), pitch: state.pitch.trim() },
    measure: {
      mode: state.measureMode,
      label: state.measureLabel.trim(),
      command: score ? state.command.trim() : "",
      direction: state.direction,
      margin: score && Number.isFinite(margin) ? margin : 0,
      unit: score ? state.unit.trim() : "",
      checks:
        state.measureMode === "checks"
          ? state.checks
              .filter((check) => check.name.trim() || check.command.trim())
              .map((check) => ({ name: check.name.trim(), command: check.command.trim() }))
          : [],
      timeoutSeconds: 1800,
    },
    targets: targets.map(({ id, name, description }) => ({ id, name, description })),
    ui: {
      project: { name: state.projectName.trim(), tagline: state.tagline.trim() },
      targets: Object.fromEntries(targets.map(({ id, color }) => [id, { color }])),
      vocabulary: {
        shipped: state.vocabShipped.trim() || "shipped",
        buried: state.vocabBuried.trim() || "buried",
        version: state.vocabVersion.trim() || "version",
      },
      includeUiTarget: state.uiShape !== "none" && state.includeUiTarget,
    },
    visibility: state.visibility,
    protocolVersion: "p1",
    roleOrder,
    improverRetroThreshold: 3,
    conductor: { concurrency: state.concurrency, budget: state.budget, focus: state.focus, pace: "self" },
    tunablePaths,
    frozenPaths,
  };
}

export const conductorPrompt = (state: WizardState) => {
  const names = state.targets.map((t) => t.id?.trim() || targetId(t.name)).filter(Boolean);
  return [
    state.runtime.startsWith("claude") ? swarmCommands.conductor : "Read .rallypoint/swarm/skills/swarm-conductor.md and run the conductor.",
    state.runtime === "claude-cloud"
      ? "Start each role with Claude Code remote-session tools."
      : `Start each role with npx rallypoint swarm dispatch --runtime ${state.runtime}.`,
    `Spawn limit per agent: at most ${state.concurrency} direct child sessions and subagents combined at a time.`,
    `Targets: ${names.length ? names.join(", ") : "every target in .rallypoint/swarm.json"}.`,
    `Budget: ${state.budget === null ? "unbounded; keep going until I stop you" : `${state.budget} sessions, then stop and report`}.`,
    `Focus: ${state.focus}.`,
    "Give each role a unique agent ID. Wait for the role to finish and verify its retro.",
    "Escalate needs:human to me; never work around them.",
  ].join("\n");
};
