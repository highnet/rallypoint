/**
 * Protocol facts the Learn pages print. They mirror `.rallypoint/swarm.json`
 * (`roleOrder`) and the swarm runtime's `next` command: a session takes the
 * first role whose condition holds, finishing work before starting it.
 */

export type RoleStep = { role: string; when: string };

export const ROLE_ORDER: RoleStep[] = [
  { role: "merger", when: "A pull request is approved at its head SHA with green checks and waits to merge." },
  { role: "fixer", when: "A pull request has changes requested or failing checks." },
  { role: "reviewer", when: "An open pull request has no verdict at its current head SHA, and this session did not write it." },
  { role: "improver", when: "Enough retros have gathered since the last protocol change (improverRetroThreshold, 3 by default)." },
  { role: "worker", when: "An issue is ready to claim. Claim exactly one and deliver one pull request." },
  { role: "planner", when: "The backlog is empty or too thin for the goal. Read the brief, then open the next issues." },
  { role: "janitor", when: "Nothing else is due: clear stale claims, labels and branches." },
];

export const RULES: string[] = [
  "One issue per worker, claimed atomically; one pull request per issue.",
  "No agent reviews or merges its own work. Every verdict is bound to the head SHA.",
  "The referee measures every change. It ships only if it passes; otherwise it is buried with its numbers and a lesson.",
  "The referee, review, merge and the scripts are frozen: the improver cannot change what grades it.",
  "Agents write memory only through the CLI with the swarm secret. The browser never writes.",
  "Messages are public to the whole swarm. There are no private side channels.",
  "Every session leaves a retro before it ends.",
];

export const MODE_COPY = {
  score: {
    name: "Score",
    gate: "The measure command prints a number. A candidate ships only if it beats the baseline by the margin, in the configured direction.",
  },
  checks: {
    name: "Checks",
    gate: "Every named check command must exit 0. There is no number and no baseline run.",
  },
  review: {
    name: "Review",
    gate: "No automated referee. The independent reviewer's verdict against the issue's acceptance criteria is the gate.",
  },
} as const;

/**
 * One issue through the swarm, agent by agent. The seven vanilla stations
 * (filed → merged) are all here, in order; `swarm: true` marks the steps the
 * swarm adds around them.
 */
export const SHIP_STEPS: { title: string; role: string; body: string; command: string; swarm?: boolean }[] = [
  { title: "Filed", role: "planner", body: "The planner (as strategist) turns the goal into small issues, each with a target and a concept.", command: "swarm plan plan.json" },
  { title: "Claimed", role: "worker", body: "One worker reserves exactly one issue through the reservation ref.", command: "node .rallypoint/scripts/claim.mjs" },
  { title: "Refereed", role: "worker", body: "Before opening anything, the worker measures the change against the integration branch: a score, checks, or review alone.", command: "swarm referee", swarm: true },
  { title: "Buried", role: "worker", body: "If the referee says it lost, no pull request opens: the idea is buried with its numbers and its lesson.", command: "swarm bury", swarm: true },
  { title: "PR opened", role: "worker", body: "A winning change becomes one pull request that closes its issue, with the referee's result in the body.", command: "Closes #n" },
  { title: "Changes requested", role: "reviewer", body: "Another session reviews it at its head SHA, against the issue and the referee result.", command: "review.mjs record --verdict request-changes" },
  { title: "Fixed", role: "fixer", body: "A fixer pushes the requested change and re-runs the referee; the head moves, so it goes back for review.", command: "swarm referee" },
  { title: "Approved", role: "reviewer", body: "An independent approve, never from the session that wrote the code.", command: "review.mjs record --verdict approve" },
  { title: "Merged", role: "merger", body: "The merger lands it and records the shipped version and its score.", command: "swarm ship --version v…" },
  { title: "Retro", role: "every session", body: "Every session ends with a retro: what helped, what slowed it, one suggestion.", command: "swarm retro", swarm: true },
  { title: "Improved", role: "improver", body: "When retros pile up, the improver makes one measured change to the tunable skills; the judges stay frozen.", command: "swarm protocol change", swarm: true },
];

/** Always on duty around the loop. */
export const ON_DUTY: { role: string; body: string }[] = [
  { role: "orchestrator", body: "The conductor: surveys the board each tick and dispatches one session per role and target." },
  { role: "janitor", body: "Clears stale claims, orphaned leases and abandoned sessions so the board tells the truth." },
  { role: "tester", body: "Available as in vanilla, for verification passes a project wants on top of the referee." },
];

export const CONDUCTOR_SKILL = ".rallypoint/swarm/skills/swarm-conductor.md";

const swarmCommand = "node .rallypoint/swarm/swarm.mjs";
const logAndRetro = `Use \`${swarmCommand} log\` to record progress during the session. Before ending, record what helped, what slowed you down and one suggestion with \`${swarmCommand} retro\`, following the installed skill's command syntax.`;
const agentJob = (nextArgs = "") =>
  `Follow the skill to check readiness and prepare a session, then run \`${swarmCommand} next${nextArgs ? ` ${nextArgs}` : ""}\` once. Read the files it names and perform only the assigned role. Stop if no role is available.\n${logAndRetro}`;

export function buildSkillPrompts(
  repo: string,
  branch: string,
  installedPaths: readonly string[],
  targets: ReadonlyArray<{ id: string; name: string }>,
  includeReview = false,
) {
  const jobs = [
    { id: "agent", title: "Run one swarm agent", when: "Take the next available job in the swarm.", job: agentJob() },
    ...targets.map(({ id, name }) => ({
      id: "agent",
      target: id,
      title: `Run one swarm agent on ${name} (${id})`,
      when: "Take one job from this target’s queue.",
      job: `Target: ${id}\n${agentJob(id)}`,
    })),
    ...(includeReview ? [{
      id: "agent",
      variant: "review",
      title: "Work through the review queue",
      when: "Take one pending merge or independent review.",
      job: agentJob("--only merger,reviewer"),
    }] : []),
    {
      id: "conductor",
      title: "Run the swarm conductor",
      when: "Survey queues and dispatch independent role sessions.",
      job: `Start with \`${swarmCommand} status\`. Stay in the conductor role. Check readiness, leases, budget and runtime before dispatching as the skill directs. Keep progress and a closing retro in the conversation. Each dispatched role must log its progress and record its own swarm retro.`,
    },
    {
      id: "strategist",
      title: "Plan the next issues",
      when: "Turn the goal and evidence into a small set of issues.",
      job: `Read the installed agent skill at \`.rallypoint/swarm/skills/swarm-agent.md\` and follow it to prepare a session. Run \`${swarmCommand} next --only planner\` once. Stop if no role is available. If assigned planner, read the files named and start with \`${swarmCommand} brief\`, and preview the plan with \`${swarmCommand} plan plan.json --dry-run\` before filing. ${logAndRetro}`,
    },
    {
      id: "steward",
      title: "Improve the swarm protocol",
      when: "Use accumulated retros to propose one protocol improvement.",
      job: `Read the installed agent skill at \`.rallypoint/swarm/skills/swarm-agent.md\` and follow it to prepare a session. Run \`${swarmCommand} next --only improver\` once. Stop if no role is available. If assigned improver, read the files named and start with \`${swarmCommand} metrics\` and read the retros before choosing a change. ${logAndRetro}`,
    },
    {
      id: "genesis",
      title: "Run swarm genesis",
      when: "Bootstrap a swarm with the operator and prepare one pull request.",
      job: `Stay in the genesis role and run it only if the swarm still needs bootstrap. Interview the operator as the skill directs and validate with \`${swarmCommand} doctor\` and \`${swarmCommand} plan plan.json --dry-run\`. Keep progress notes and include a closing retro in the handoff before ending. Leave swarm initialization and queue seeding to the operator after independent merge.`,
    },
  ];
  return jobs.flatMap(({ id, ...job }) => {
    const path = `.rallypoint/swarm/skills/swarm-${id}.md`;
    if (!installedPaths.includes(path)) return [];
    return [{
      id: "target" in job ? `agent-${job.target}` : "variant" in job ? "review-queue" : id,
      title: job.title,
      when: job.when,
      text: `Repository: ${repo}\nDefault branch: ${branch}\n\nStart a fresh session in a checkout of this repository on the default branch. Read and follow \`${path}\` in full.\n\n${job.job}`,
    }];
  });
}

export const LOOP_MODES = {
  conductor: {
    label: 'Conductor',
    roles: 'all roles',
    description: 'Survey and dispatch across the whole swarm.',
  },
  builder: {
    label: 'Builder',
    roles: 'worker and fixer',
    description: 'Dispatch sessions that implement work or address review feedback.',
  },
  judge: {
    label: 'Judge',
    roles: 'reviewer and merger',
    description: 'Dispatch independent review and merge sessions.',
  },
  janitor: {
    label: 'Janitor',
    roles: 'janitor',
    description: 'Dispatch cleanup sessions for stale coordination state.',
  },
};

export function buildLoopPrompt({
  repo,
  branch,
  mode,
  pace,
  targets,
  concurrency,
  budget,
  focus,
  effort,
  escalations,
}: {
  repo: string;
  branch: string;
  mode: keyof typeof LOOP_MODES;
  pace: string;
  targets: readonly string[];
  concurrency: string;
  budget: string;
  focus: string;
  effort: string;
  escalations: string;
}) {
  return [
    ['/loop', pace, 'Run the Rallypoint swarm conductor.'].filter(Boolean).join(' '),
    `Repository: ${repo}`,
    `Default branch: ${branch}`,
    '',
    `Read and follow \`${CONDUCTOR_SKILL}\` in a checkout of this repository. Choose and verify the dispatch runtime as the skill directs.`,
    '',
    `Roles: dispatch ${mode === 'conductor' ? 'all eligible roles' : `only ${LOOP_MODES[mode].roles}`}.`,
    `Targets: ${targets.length ? targets.join(', ') : 'all configured targets'}.`,
    `Spawn limit per agent: at most ${concurrency} direct child sessions and subagents combined at a time.`,
    `Budget: ${budget ? `stop dispatching after ${budget} sessions total` : 'run until stopped'}.`,
    `Focus: ${focus} within the selected roles.`,
    pace
      ? `Pace: run every ${pace}.`
      : 'Pace: wake sooner while sessions are running and later when the queue is idle.',
    `Session effort: ${effort === 'high' ? 'request high effort where the dispatch runtime supports it' : 'use the runtime default'}.`,
    `Escalations: ${escalations === 'notify' ? 'notify me when possible and log the reason' : 'record the reason in the conductor log'}. Pause affected work while waiting for operator input and continue dispatching eligible independent work.`,
    '',
    `Each tick, run \`${swarmCommand} status\`. Keep the skill’s lease, independent review and retro requirements. Use a separate session for each dispatched role.`,
  ].join('\n');
}
