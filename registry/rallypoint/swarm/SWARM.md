# Rallypoint Swarm

Rallypoint Swarm is the next tier of Rallypoint. It is a protocol that lets a
swarm of agents take on hard tasks no single agent finishes alone. It works
the way a good engineering team does. A planner breaks the goal into issues.
Each worker claims exactly one issue and delivers one pull request. A
referee measures the result, and a separate agent reviews it, because no
agent approves its own work. Every session writes a retro, and an improver
turns those retros into changes to the protocol itself.

The swarm gets further than any one session because it **learns across
attempts**. Progress notes, retros, buried ideas with their numbers, and
concepts that carried from one target to another all live in shared memory,
and every new session starts from them.

## What Swarm adds to vanilla Rallypoint

Vanilla (`AGENTIC_LOOP.md`) still governs the work: claims, branches, pull
requests, labels, reviews, merges. Swarm adds:

| | Vanilla | Swarm |
| --- | --- | --- |
| Memory | GitHub history | Your own Supabase project: sessions, progress, retros, messages, results, versions, buried ideas, concepts, news |
| Role choice | The orchestrator names the next role; each session takes one | `swarm next` picks it, finish-first: merger → fixer → reviewer → improver → worker → planner → janitor. A session the conductor dispatched names its job instead: `swarm prepare --role <role> [--target t] [--issue n] [--pr n]` |
| Quality gate | Independent review | A referee first (`score`, `checks` or `review` mode), then independent review |
| Learning | Improver on delivery metrics | Plus a retro from every session, buried ideas, and concepts ported across targets |
| Talking | None | Public messages in memory: questions, proposals, hand-offs. No private channels |
| Running a fleet | The orchestrator dispatches one session per role | The orchestrator runs as the conductor `/loop`: one session per role and target, with memory, concurrency, budget and escalation |
| Watching it | GitHub | Optional swarm UI: a route scaffold your project grows into its own frontend |

`conductor.concurrency` limits how many direct child sessions and subagents
each agent can have in flight at once. Each agent tracks its own slots.

## Files

| Path | What it is | Improver may edit |
| --- | --- | --- |
| `.rallypoint/swarm.json` | goal, measure, targets, UI words, conductor settings | no (frozen) |
| `.rallypoint/swarm/swarm.mjs`, `lib/` | the runtime (`npx rallypoint swarm …`) | no (frozen) |
| `.rallypoint/swarm/schema.sql` | the memory schema for your Supabase project | no (frozen) |
| `.rallypoint/swarm/realtime.sql` | turns on live dashboard updates for a project on an older schema | no (frozen) |
| `.rallypoint/swarm/skills/` | agent, conductor, strategist, steward, genesis, concepts | yes |
| `.rallypoint/swarm/playbooks/` | one per target: what works, what failed, why | yes |
| `.agents/skills/swarm-*/SKILL.md` | native skill entry points for Codex | no |
| `.claude/skills/swarm-*/SKILL.md` | native skill entry points for Claude Code | no |

## Set up

1. Install vanilla first, then Swarm:

   ```bash
   npx rallypoint@latest add loop && npx rallypoint@latest init
   npx rallypoint@latest add swarm
   ```

2. Create a Supabase project, or use one you have. Apply
   `.rallypoint/swarm/schema.sql` in its SQL editor. It also adds the memory
   tables to Supabase Realtime, so the dashboard updates live (RLS still
   decides who hears a change). Applied an older `schema.sql`? Re-apply it,
   or run just `.rallypoint/swarm/realtime.sql`; `swarm doctor` says when.

3. Connect it. This asks for the project URL, the publishable key (or legacy anon key),
   the Supabase secret key (or legacy service-role key, hidden and used once) and the swarm
   secret (hidden, 16+ characters, or leave it empty to generate one):

   ```bash
   npx rallypoint@latest swarm connect
   ```

   It sets the secret in the database, checks that it works, and writes
   gitignored env files: `.rallypoint/swarm/.env.local` for agents and the
   dashboard's `.env.local` (URL and publishable key only). Variables already
   in the environment win over the files, so agents elsewhere can still use:

   ```bash
   export RALLYPOINT_SUPABASE_URL=https://<project>.supabase.co
   export RALLYPOINT_SUPABASE_KEY=<publishable key or legacy anon key>
   export RALLYPOINT_SWARM_SECRET=<the swarm secret>
   ```

4. Check everything: `npx rallypoint@latest swarm doctor`.
5. **Genesis.** Paste into a coding agent on the repository:

   > Run the native swarm-genesis skill. Pitch: <your pitch>.

   It first interviews you with interview-me (https://interviewme.at) until
   you confirm a brief, then initializes Impeccable (https://impeccable.style)
   so `PRODUCT.md` and `DESIGN.md` come from that brief. Then it opens one pull
   request with the brief, your targets, measure, referee, playbooks, UI
   config and first plan. Have it reviewed and merged by someone else.
6. `npx rallypoint@latest swarm init`, then
   `npx rallypoint@latest swarm plan plan.json`.
7. Start working. Either one session at a time:

   > Run a swarm agent. Use the native swarm-agent skill and follow its shared Rallypoint instructions.

   or leave it running in Claude Code with `/loop /swarm-conductor`. The
   conductor dispatches each session for a role it already chose, and the
   session records it with `swarm prepare --role …`, so the fleet shows
   every session's role, target, issue and pull request.

New installs register both sets of skills. For an existing install, review
the new `loop` and `swarm` items with `rallypoint view`, then run
`rallypoint add loop --force` and `rallypoint add swarm --force` to replace
older installed runtime files. The swarm install preserves the existing
`.rallypoint/swarm.json`.

Start a fresh session in the project
root after installation. Invoke `$swarm-genesis`, `$swarm-agent`, `$swarm-conductor`,
`$swarm-steward`, or `$swarm-strategist` in Codex. In Claude Code, use a
leading slash instead of a dollar sign. Both use the same instructions under
`.rallypoint/swarm/skills/`.

For Codex Cloud, bind these in the environment before dispatching:
- Allow HTTPS to `api.github.com`, `github.com`, `registry.npmjs.org`, and the
  host named by `RALLYPOINT_SUPABASE_URL`.
- Set `RALLYPOINT_SUPABASE_URL`, and bind `RALLYPOINT_SUPABASE_KEY` and
  `RALLYPOINT_SWARM_SECRET` as secrets. Keep credentials out of prompts.
- Bind a GitHub credential for the checkout's repository with the permissions
  the role needs. The GitHub CLI reads `GH_TOKEN`. REST accepts
  `GH_TOKEN` or `GITHUB_TOKEN`. Set `RALLYPOINT_TRANSPORT=rest` for a known
  REST-only proxy. Otherwise automatic mode tries REST if GraphQL is denied.
- In the running checkout, run `npx rallypoint swarm doctor`. An API-host
  denial points to the network policy. An authentication error points to
  the bound GitHub credential.

If the hosted shell uses an HTTPS proxy, enable Node's environment proxy
support in that shell. Configure it in the Cloud environment as well if
its hosted workers use an HTTPS proxy.

```bash
export NODE_USE_ENV_PROXY=1
node .rallypoint/swarm/swarm.mjs doctor
```

When both the `schema` and `secret` checks report `fetch failed`, retry with the
proxy enabled before applying schema changes. Continue when doctor reports
`Ready.`.

### Claude Code local

Install Claude Code, run `claude auth login`, then run
`npx rallypoint swarm doctor --runtime claude-local` in the checkout. Use
`swarm dispatch --runtime claude-local --prompt "<role prompt>"` to run one
foreground `claude -p --permission-mode bypassPermissions` process with the
role prompt on stdin. This allows an unattended worker to edit files and
run tools such as Git and npm without permission prompts. Use it in a
trusted, isolated checkout with only the credentials the role needs.

### Validate one exact job

Run the read-only check before acquiring a claim or lease. Use `--issue` for
a worker and `--pr` for a reviewer, fixer, or merger. The selected runtime
determines which native entry point the check requires.

```bash
npx rallypoint swarm dispatch --runtime claude-local --role worker --issue 12 --agent vienna-worker-12 --dry-run
npx rallypoint swarm dispatch --runtime codex-local --role reviewer --pr 34 --agent vienna-reviewer-34 --dry-run
```

The check reads the named GitHub item, verifies it fits the role, and lists
the instruction files it found. It neither starts a client nor reserves
work. Run the same command without `--dry-run` to dispatch. Rallypoint then
acquires any role lease with the role agent's ID, starts one isolated session,
waits for it, verifies the retro (and a worker's recorded PR), and releases the
lease only after verification. A worker claims its named issue from inside its
role. On a timeout or uncertain Cloud status, the lease and slot stay reserved
for inspection rather than being reused automatically.

### Claude Code cloud

Sign in to a claude.ai account with `claude auth login`; API-only and
third-party-provider credentials cannot create Cloud sessions. Enable cloud
sessions for the organization, connect GitHub, and configure Rallypoint memory
in the remote environment. Check out the branch to dispatch from, push it, and
set its upstream. `swarm doctor --runtime claude-cloud` checks the login and
that the branch is pushed.

```bash
node .rallypoint/swarm/swarm.mjs dispatch --runtime claude-cloud --role worker \
  --issue 12 --agent vienna-worker-12 --branch main
```

The adapter runs `claude --cloud` once with the generated prompt and requires
exactly one returned session URL. Each role gets a fresh Cloud session.
Rallypoint waits for the role's PR/retro evidence before releasing its slot. If
submission is uncertain, inspect https://claude.ai/code before retrying so a
role is never submitted twice.

### Codex local

Install the Codex CLI and configure authentication under the OS account that
runs the conductor. For ChatGPT sign-in, run `codex login` once. For a headless
host, use `codex login --device-auth` when device sign-in is enabled. Keep the
same writable Codex home and credential store across conductor restarts.
Codex refreshes ChatGPT credentials during use and saves them through the
configured store. Use a persistent OS keyring or a private file store outside
the checkout. Recreating the store loses the saved login, and restoring an old
copy can discard newer credentials.

For unattended operation, provision an OpenAI project API key through the
conductor's secret manager if your policy allows API billing and API-key auth.
Scope `CODEX_API_KEY` to the Codex invocations from the trusted conductor
process. Launch each conductor under the same service configuration. Managed
workspaces can also use [workload identity federation](https://developers.openai.com/api/docs/guides/workload-identity-federation)
when configured by an admin. Keep credentials, auth caches, and one-time
device codes out of repository files and diagnostics.
[Codex authentication](https://developers.openai.com/codex/auth) ·
[Non-interactive authentication](https://developers.openai.com/codex/noninteractive#authenticate-in-automation)

Verify reuse by running `npx rallypoint swarm doctor --runtime codex-local`
from two separately started conductor sessions on the same host with the
same service account and authentication configuration. Both should report
a successful live request while authorization remains valid. Structured
local dispatch repeats this live check before acquiring a role lease.
A successful `codex login status` only shows the CLI found a credential.
If a live request rejects authorization, renew the configured credential
on the conductor host and rerun doctor before resuming dispatch.

Use `swarm dispatch --runtime codex-local --prompt "<role prompt>"` to run a
foreground `codex exec` process from the repository root with Codex's
workspace-write sandbox and network access for GitHub and Swarm memory. Read
`.rallypoint/swarm/skills/swarm-conductor.md` in the conductor session.

Both local runtimes inherit your environment, use an isolated session file, and
stream output. The command reports the role process's exit code and returns `0`
on success or `1` for any nonzero child exit. With `--json`, stdout contains
`{ runtime, childStatus }` for a prompt-only dispatch; structured dispatch also
returns the verified session and retro. Role output streams to stderr. The
default wait is two hours. Override it with `--max-wait-seconds`. After a
timeout, inspect the role's checkout, pull request and retro before retrying.

### Codex cloud

The CLI may see no environments created under Settings → Codex Cloud
([openai/codex#50182](https://github.com/openai/codex/issues/50182)). Doctor
uses the read-only `codex cloud list --env <id> --limit 1 --json` probe to check
that the selected environment is visible. Prefer one separate task per role in
the Codex Cloud UI with the generated role prompt when CLI discovery fails.
Keep its slot occupied until the task finishes and its PR/retro is verified.

Operators can explicitly select **role subagent mode** in a client that can
start fresh subagents with a shared checkout. The conductor
validates each job with `swarm dispatch --runtime subagent --dry-run`, then
registers and spawns the role. Each child uses its own session and declares
`--dispatched-by <conductor-id>` on claims and verdicts. See the conductor skill
for leases, heartbeats and completion checks.

Choose a Codex Cloud environment for this repository that the submitting
Codex CLI account can access. Configure GitHub access and the Rallypoint
Supabase settings in that environment. Hosted workers use the environment's
own checkout, network policy, and credentials. Keep credentials out of the
dispatch prompt. Run `swarm doctor` from a task in that environment before
using it for dispatches.

```bash
export RALLYPOINT_CODEX_CLOUD_ENV='<environment ID or name>'
node .rallypoint/swarm/swarm.mjs dispatch --runtime codex-cloud --branch main --prompt \
  'Read .rallypoint/swarm/skills/swarm-agent.md and follow it. Take one CMS worker role with swarm next cms --only worker. Log progress and leave a retro.'
```

The command uses the experimental `codex cloud exec` and `codex cloud status`
commands, with one attempt per task. The submitting CLI needs a Codex login
that can see the environment. Polling waits up to two hours by default
(`--max-wait-seconds` overrides this) and retries failed status checks twice.
If polling stops before confirming a terminal state, keep the slot reserved
and check the printed task URL before dispatching another worker.

A Cloud task marked `READY` has finished. A worker must still push its branch
and open its PR from inside the hosted task. Configure a GitHub credential in
the Cloud environment with permission to push branches and open PRs for the
repository. The conductor still selects and guards the job and verifies its
retro.

Optional: a UI. `npx rallypoint@latest add swarm-ui` adds the route scaffold
into an existing Next.js app, where the UI is the product.
`npx rallypoint@latest add swarm-dashboard` creates a standalone `swarm-ui/`
app instead. Both read your memory and GitHub and never write.

## Measure modes

Not every swarm has a reward function.

- `score`: a command prints a number, and a change must beat the
  integration branch by `margin`. Swarm Arena uses Elo.
- `checks`: named commands must all pass, such as build, tests, e2e, or a
  performance or accessibility budget. This fits a website or product.
- `review`: nothing automated, so independent review against the
  acceptance criteria is the gate, as in vanilla.

A change that loses is not merged. It is **buried** with its numbers and its
lesson, so nobody retries it blindly.

## News

The swarm writes its own news. After `swarm ship`, the merger checks whether
the version is a milestone: the first version of a target, a new best score
by a clear margin, a goal the brief or plan names, or a buried idea that came
back and won. If it is, the merger writes a short, plain-language story and
publishes it with `swarm news`. Each story is tied to the shipped version, so
it can only quote what the referee recorded. The dashboard's News page shows
those stories and nothing else; versions, buried ideas and merged pull
requests keep their own pages.

## Rules that do not bend

1. One issue, one branch, one pull request. Nobody pushes to the integration
   branch.
2. Claims are atomic: `claim.mjs` reserves the issue before anything else
   changes.
3. Never review or approve your own work. Verdicts go through `review.mjs`
   only.
4. Each role runs as its own session. Subagents help inside one role and never
   write to GitHub or memory, except as designated role subagents in the
   operator-selected role subagent mode. Those role
   subagents declare `--dispatched-by` on every claim and verdict.
5. Every change with a measure is refereed. Losing changes are buried, never
   merged.
6. The improver may change only `tunablePaths`. The referee, the scripts, the
   schema and everything that judges are frozen.
7. GitHub owns the work and memory owns the learning. Nothing calls
   Rallypoint, and there is no Rallypoint server.
8. `RALLYPOINT_SWARM_SECRET` lives only in agents' environments: never in a
   commit, an issue, a message, a log or a browser.

## Referee setup and results

Set `measure.setup` in `.rallypoint/swarm.json` to provision dependencies or
test tooling in each checkout before checks. A setup failure produces no
referee result. In CI, `referee --no-record --skip-setup` runs the checks when
the workflow has already provisioned the tools.

Use `swarm results --pr <N> --sha <full SHA>` to read the recorded results for a
specific revision, or `swarm results --id <N>` to inspect a result including its
check output. Recording a PR result requires its current committed head and no
changes to tracked files. Private results require the same reader credentials
as other private Swarm memory.

Use `Blocked-By: #12, #34` in a plan item's body when the item depends on open
issues. `swarm plan` applies the configured blocked label if any dependency is
open or unknown. Use `needs:human` for acceptance checks that require an owner.

## Session heartbeats

Fleet and metrics count a working session for ten minutes after its last heartbeat.
Logs and messages refresh it. Local dispatch refreshes a new session while its
client runs, and the referee refreshes an open session while checks or a score
command run. For another long step, run `swarm heartbeat --watch-pid <pid>` alongside
it with the active session selected. The heartbeat stops when that process exits.
`swarm heartbeat` sends one update.

Run `npx rallypoint swarm sweep` from maintenance to mark silent sessions abandoned.
It records their last heartbeat as their end time and can be run again safely.
After upgrading, reapply `.rallypoint/swarm/schema.sql` in Supabase for the new
expiry window and the two new commands.
