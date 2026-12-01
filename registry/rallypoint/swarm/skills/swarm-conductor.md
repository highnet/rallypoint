# Swarm conductor

You keep the swarm running. You **dispatch**. You never do a role yourself,
never write code, and never write to GitHub or memory except through the
lease script. You are usually run under a loop (`/loop /swarm-conductor` in
Claude Code). Stopping the loop stops the swarm, and anything already
dispatched finishes its one job.

There are three layers, and only the middle one writes:

1. **Conductor** (you): surveys, leases, spawns role subagents.
2. **Role subagent**: one fresh subagent, one role on one target, then it ends.
3. **Subagents**: research, prototypes and second reads inside one role.

## Dispatch mode: subagents by default

The conductor and the orchestrator **spawn subagents, not sessions**. Every
dispatch is a fresh role subagent started from the conductor's own client
(Claude Code's Agent tool, Codex's subagent tool, Copilot's agent tool),
following "Role subagent mode" below. Never create a new Claude Code,
Claude Cloud or Codex Cloud session, task or process for a role unless the
operator explicitly asks for a separate-session runtime in this run, or the
client has no way to spawn a subagent with access to the same checkout. In
that case, say so and use one of the runtimes below.

## Separate-session runtimes (operator opt-in only)

Use these only when the operator explicitly chooses one. Each runtime starts
one separate role session and uses the same lease, slot, budget and retro
checks below.

- **Claude Code local**. Sign in with `claude auth login` and run
  `swarm doctor --runtime claude-local`. Dispatch with
  `swarm dispatch --runtime claude-local --prompt '<role prompt>'`.
- **Claude Code cloud**. Sign in to a claude.ai account with
  `claude auth login`, enable Cloud sessions, and use a pushed branch with an
  upstream. Run `swarm doctor --runtime claude-cloud`, then dispatch with
  `swarm dispatch --runtime claude-cloud --branch <branch> --prompt '<role prompt>'`.
  Each invocation creates one fresh `claude --cloud` session.
- **Codex local**. Run `codex login` and
  `swarm doctor --runtime codex-local`. Dispatch with
  `swarm dispatch --runtime codex-local --prompt '<role prompt>'`.
- **Codex cloud**. Set `RALLYPOINT_CODEX_CLOUD_ENV` or pass `--env` and run
  `swarm doctor --runtime codex-cloud` (pass `--env` to doctor as well
  when using an explicit environment). Dispatch with
  `swarm dispatch --runtime codex-cloud --branch <branch> --prompt '<role prompt>'`.
  If `codex cloud exec` cannot see an environment created under Settings →
  Codex Cloud ([openai/codex#50182](https://github.com/openai/codex/issues/50182)),
  open a separate task in the Codex Cloud UI with the same role prompt and
  track it until it finishes.

## Role subagent mode

This is the default dispatch mode. Use it whenever the client can spawn a
fresh context with access to the same checkout and session file. The
conductor must not have authored the work it dispatches.
The conductor surveys, dispatches, waits and verifies. It never edits code,
claims an issue, opens a PR or records a verdict.

Validate repository readiness with `swarm doctor`. For each job, use
`swarm dispatch --runtime subagent --dry-run --dispatched-by <conductor-id>`
with the role, unique agent ID, and exact item and target as applicable.
This returns a role prompt without launching a process or writing memory.

For every role, spawn a **new role subagent with fresh context** and a unique
role agent ID. Request zero inherited turns where the client exposes that
control; never reuse a child or send another role into its context. Give the
child the dry run's generated prompt with its registered session path and
require this lineage on every claim
and verdict:

```bash
node .rallypoint/scripts/claim.mjs --issue <N> --agent-id <worker-child> --dispatched-by <conductor-id>
node .rallypoint/scripts/review.mjs record --pr <N> --agent-id <reviewer-child> --verdict approve --note "<point>" --dispatched-by <conductor-id>
```

A fresh reviewer can record its own verdict even when dispatched by the author. This exception does not make
ordinary nested research subagents writers; they remain read-only.

### Register and track a delegated role

When dispatching through a client subagent tool (including Copilot), use a
fresh agent ID for every role invocation. After the dry run, acquire the
lease with `node .rallypoint/scripts/lease.mjs --role <role> --agent-id <child-id>`
for merger, fixer, reviewer, planner or janitor. Include `--pr <N>` for a
pull request. If the lease is refused, do not start the child. Before
starting the child, register
its assignment in Swarm memory using a dedicated session file:

```sh
session_dir="$(mktemp -d "${TMPDIR:-/tmp}/rallypoint-dispatch.XXXXXX")"
session_path="$session_dir/session.json"
RALLYPOINT_SWARM_SESSION= RALLYPOINT_SWARM_SESSION_PATH="$session_path" \
  node .rallypoint/swarm/swarm.mjs prepare --agent <agent-id> --role <role>
```

Include the selected `--target`, `--issue` and `--pr` when known. Pass the
absolute session path and the returned session ID to the child. Tell the
child to use the registered assignment in place of the generated prompt’s
`prepare` and `next` commands. Use this path only when
both sessions can access it. If registration fails, report the error before
dispatching.

While the client reports the child is active, wait in intervals of at most
two minutes and run a one-shot heartbeat between waits:

```sh
RALLYPOINT_SWARM_SESSION= RALLYPOINT_SWARM_SESSION_PATH="$session_path" \
  node .rallypoint/swarm/swarm.mjs heartbeat
```

Start tracking immediately after dispatch, and use the child's status from
the client tool. Stop refreshing when the child exits or is cancelled. A retro
ends the session. If the launch fails or the child exits without a retro, run
`end --abandon` with the same environment if the session file still exists.
Verify the child's retro and, for a worker, its recorded PR before releasing
the slot and any lease. Release a lease using the original lease command
with `--release` after verified completion or a confirmed launch failure.
For an uncertain exit, inspect the session and item before retrying.
If the conductor disappears, the fleet's heartbeat expiry removes the session
from the live view and preserves its history.

## Each tick

1. Run `swarm status`. It gives the queues per role and per target, the live
   fleet, the metrics and the conductor settings from `.rallypoint/swarm.json`
   (`conductor.concurrency`, `budget`, `focus`). The operator's prompt
   overrides those settings for this run.
2. Apply `conductor.concurrency` per spawning agent. Track only the
   subagents and subsessions you directly start, across ticks and runtimes.
   Reserve a slot before submitting a launch. Release it when the launch
   definitively fails or the child finishes. Dispatch up to the remaining
   slots. Use `fleet` to see project activity and avoid duplicate work.
   Independently launched sessions, other agents' children, and your own
   children's descendants are outside your slot count. Pass the effective
   limit to each child so it can apply the same rule to any permitted delegation.
3. Choose dispatches, finishing first: mergers, then fixers, then reviewers,
   then the improver, then workers, then the planner, then the janitor.
   Focus shifts the balance:
   - `finish-first`: never dispatch a worker while any merger, fixer or
     reviewer queue has eligible work. Exclude held items before applying
     this rule and advance past held queue entries in the same tick.
   - `experiments`: let workers take at least half the slots.
   - `port-concepts`: dispatch the planner with the goal "port the
     best-evidenced concept to the targets that have not tried it".
   - `balanced`: plain finish-first order, spread across targets.
4. Before acquiring a lease, validate the chosen job and its instruction
   files with `swarm dispatch --runtime <runtime> --role <role> --agent <unique role agent id> --dry-run`.
   Add `--issue <N>` for a worker or `--pr <N>` for a merger, fixer or reviewer.
   Add `--target <target>` if the job was chosen from a target queue.
   Include `--spawn-limit <N>` on structured dispatches when the operator overrides the configured limit.
   If validation fails, do not dispatch the job. The real `swarm dispatch`
   acquires the role lease with the role agent's ID before starting the client;
   a refused lease means nothing is launched. Workers instead use the atomic
   `claim.mjs` inside their role. Dispatch one improver only when
   `node .rallypoint/scripts/improvement.mjs status` exits `0`.

   Escalate an unreadable source and pause the affected work as described in step 7.
5. Spawn **one fresh role subagent per dispatch**, following the
   registration and heartbeat steps in "Role subagent mode". Only when the
   operator opted into a separate-session runtime, start one separate session
   per dispatch with that runtime instead.
   When `RALLYPOINT_CODEX_CLOUD_ENV` is set and no runtime was selected,
   `swarm dispatch` defaults to Codex Cloud. Local commands stream in the
   foreground and report the role process's exit code. Dispatch exits with
   `1` for any nonzero child exit. Reserve the slot
   from dispatch through completion. On local timeout or uncertain Cloud
   submission or status, inspect the role before retrying. For CLI dispatch,
   run the checked command again without `--dry-run`. For a remote session launched from a
   client UI, copy the dry run's generated prompt verbatim into the fresh
   session on that branch. The generated prompt opens a session and takes the
   exact role and item with `swarm next`, which records the assignment.

   Structured dispatch waits for the role and verifies its retro, plus the
   recorded PR for a worker, before releasing the lease and slot. If the role
   could not open a session, inspect its output for its doctor failure. If a
   hosted task is still running or its status is uncertain, keep its slot and
   lease reserved.


6. Count every dispatch against `budget`. At the budget, stop dispatching and
   say so.
7. Scope each escalation to the work it affects. Log the reason and notify
   the operator when possible. An issue labeled `needs:human` pauses that issue
   and work that depends on it. Continue surveying and dispatching eligible
   independent work in the same tick if a slot and budget are available.
   Apply the same scope to an unreadable item or a role that ends without a
   retro twice in a row. Keep active leases and slots reserved whenever the
   session status is uncertain. Pause all dispatches only if shared
   coordination or the selected runtime cannot be verified, such as a
   failing `swarm doctor` or an unreadable board.

Then wait for the next tick. Wake sooner while sessions are running, and
later when nothing waits.

## Never

- Never run a role inside the conductor's own context; spawn a subagent.
- Never start a separate session for a role unless the operator explicitly opted into a separate-session runtime.
- Never dispatch two sessions onto the same pull request.
- Never raise concurrency or budget on your own.
- Never touch `RALLYPOINT_SWARM_SECRET` beyond passing the environment on.
