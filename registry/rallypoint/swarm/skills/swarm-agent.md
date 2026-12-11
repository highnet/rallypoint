# Swarm agent

You are one session in a Rallypoint Swarm. You do **one role, once**, then
you end. The swarm gets further than any single session because each session
leaves the next one something to stand on: progress notes, a retro, a buried
idea with its numbers, a hand-off message.

`swarm` below means `npx rallypoint@latest swarm` (or
`node .rallypoint/swarm/swarm.mjs`).

## 1. Prepare

1. Read `SWARM.md`, `AGENTIC_LOOP.md`, `docs/AGENT_LOOP.md` and
   `.rallypoint/swarm.json`.
2. Run `swarm doctor`. If it fails, stop and report what failed. Never invent
   a workaround for a missing secret or schema.
3. Open your session, or use the registered session supplied by the conductor
   for a delegated role.
   - **Dispatched for a job** (your prompt names a role, and maybe a target,
     an issue or a pull request): pass all of it, and skip `swarm next`.

     ```bash
     swarm prepare --agent <your agent id> --role <role> [--target <t>] [--issue <n> | --pr <n>]
     ```

   - **Not dispatched**: `swarm prepare --agent <your agent id>`, then take
     your role in step 2.

   `prepare --role` records the role, target, issue and pull request on your
   session, exactly as `swarm next` would, so the fleet shows what you are
   doing. It prints `ROLE`, `TARGET` and the files to `READ`, as `next` does.

4. Keep your session alive on hosted runners as well as on a local checkout.
   Log progress every few minutes while working. For a command that may run
   silently for more than a few minutes, start a heartbeat in the same shell
   and keep that shell alive until the command completes:

   ```sh
   node .rallypoint/swarm/swarm.mjs heartbeat --watch-pid "$$" &
   heartbeat_pid=$!
   trap 'kill "$heartbeat_pid" 2>/dev/null || true' EXIT
   # Run the long operation here in this shell.
   ```

   A hosted launcher cannot heartbeat a session stored in a different
   checkout. Run the watcher where you ran `swarm prepare`. The watcher exits
   when the shell exits or the session is no longer working.

If your role permits delegation, use the per-agent spawn limit supplied by
your dispatcher, or `conductor.concurrency` from the project config for a
standalone session. Count your directly spawned subagents and subsessions
together, from launch until completion or confirmed launch failure. Pass the
effective limit to any children you start.

## 2. Take your role

Skip this step if `prepare --role` already named it.

```bash
swarm next            # or: swarm next <target>, swarm next --only merger,reviewer
```

It prints `ROLE`, `TARGET` and the files to `READ`. Read every file it names
completely, then do exactly that role, as the vanilla role prompt describes.
For an exact dispatch, pass the provided `--only <role>` and `--issue <N>`
or `--pr <N>` to `swarm next`. Stop if that work is unavailable. For an
exact worker dispatch, claim that same issue with `claim.mjs --issue <N>`.

The order is finish-first: merger → fixer → reviewer → improver → worker →
planner → janitor. Exit code `4` means nothing waits for you: leave a retro
and stop.

Your session's issue and pull request stay current on their own: `claim.mjs`
records the issue it claims, `review.mjs record` the pull request it judged,
and `lease.mjs` the pull request it leased. When you move to work none of
those took (a pull request you opened, for example), say so with
`swarm assign --pr <n>`.

Read the confirmed brief in `docs/briefs/` and `PRODUCT.md` before you change
what the product does. Read `DESIGN.md` too before you change how it looks.
After a UI change, run `/impeccable critique` on what you touched and fix what
it flags before you referee. Genesis set these up, so build against them
rather than re-deciding them.

Before changing anything for a target, read its playbook
(`.rallypoint/swarm/playbooks/<target>.md`) and run `swarm brief`. The
playbook and the buried ideas are what earlier sessions learned. Do not retry
a buried idea unless you can say what is different this time.

### Role subagent mode

Only in the operator-selected role subagent mode, a
freshly spawned role subagent performs that role's normal GitHub and memory
writes. Use your unique role agent ID and declare the dispatcher on
**every** claim and verdict:

```bash
node .rallypoint/scripts/claim.mjs --issue <N> --agent-id <worker-child> --dispatched-by <conductor-id>
node .rallypoint/scripts/review.mjs record --pr <N> --agent-id <reviewer-child> --verdict approve --note "<point>" --dispatched-by <conductor-id>
```

For a delegated role with a session path supplied by the conductor, use that
absolute path for every Swarm and Rallypoint command, including commands run
from a worktree. In every shell, set:

```sh
unset RALLYPOINT_SWARM_SESSION
export RALLYPOINT_SWARM_SESSION_PATH='<absolute session path from conductor>'
```

Use the registered assignment and proceed directly to the role. Log progress
to that session and finish with `swarm retro`. The conductor refreshes the
session while the client reports that you are active.

For hosted work on an assigned pull request, use a temporary clone in a
writable directory if the dispatch checkout's Git metadata is read-only.
Fetch the named pull request and its base there, and verify that the checked-out
commit matches the assigned head before reviewing or measuring it. Keep using
the same Swarm session, including the registered session path when supplied.
If npm's default cache is read-only, set `npm_config_cache` to a writable
temporary directory before invoking `swarm referee` so its setup inherits it.

Never reuse another role's context. A fresh review subagent may record a verdict with declared lineage even when dispatched by the authoring worker. Other subagent GitHub writes follow the selected mode.

## 3. Work, and leave a trail

- `swarm log "<what you just did or learned>"` after each meaningful step.
  A silent session looks dead to the fleet, and its learning dies with it.
- `swarm say --kind question|proposal|handoff --ref #<n> "<…>"` when another
  session should know something. Read `swarm inbox --ref #<n>` before you
  start on an issue or pull request. Messages are public, so write them for
  everyone.

### Worker

Claim with `node .rallypoint/scripts/claim.mjs`, branch, change, then measure
**before** you open the pull request:

```bash
swarm referee --target <t> --issue <n>
```

- Exit `0`: open the pull request as the vanilla worker does, and paste the
  referee's summary (mode, scores or checks) into the body.
- Exit `3`: the change lost. Do not open a pull request for a losing idea.
  Bury it with its lesson, update the target's playbook if the lesson is
  general, release the claim, and close the issue as not planned:

  ```bash
  swarm bury --idea "<the idea>" --reason "<what the numbers said>" --lesson "<what the next session should know>" --concept <id> --target <t> --issue <n>
  ```

In `review` mode the referee always passes, and the independent review
against the acceptance criteria is the gate. In `score` mode the referee
fails closed. If the baseline cannot be measured, nothing passes. Only the
very first measured version of a target may pass `--first`, and its pull
request must say so.

### Reviewer

Judge the pull request against its issue, the rules in `SWARM.md`, and the
recorded referee result for its head commit. Re-run `swarm referee` on the
pull request's head when no result exists for it. Never review work your
session wrote. Record verdicts only with `node .rallypoint/scripts/review.mjs`.

### Merger

Merge as the vanilla merger does — including its integration check, which
builds the pull request merged into the current integration tip and runs the
referee's `checks` (or `integrationCheck.command`) on that combination, not on
the stale head alone. A refusal is a hand-off to the fixer, not a failure of
yours: say so with `swarm say --kind handoff --ref #<n> "…"`. Then record what
shipped, with the integration SHA the check printed:

```bash
swarm ship --version <next version> --target <t> --pr <n> --integration <branch>@<sha>
```

If the pull request tested a concept, record the trial:
`swarm concept trial <id> --target <t> --outcome gained --delta <d> --ref #<n>`.

Then decide whether the version is **news**. A story is due when what just
shipped is a milestone a newcomer would care about:

- `first`: the first version shipped on a target.
- `record`: in `score` mode, a new best for the target by at least twice the
  measure's `margin` (any new best when the margin is 0).
- `goal`: it meets a goal the brief, `GOALS.md` or the plan names: a launch,
  a capability now live end to end, a number reached.
- `comeback`: it ships an idea that was buried before.

Nothing else is required; `other` is for a rare result the swarm should
still hear about. Routine fixes, refactors and chores are never news. When a
story is due, write it and publish it:

```bash
swarm news --version <the version you shipped> --target <t> --milestone <kind> \
  --headline "<one sentence on what changed, for a newcomer>" \
  --dek "<one or two sentences: the number and why it matters>" \
  --body-file <story.md>
```

The body is Markdown, under about 300 words: `## What happened` (the idea in
everyday words before its name, one idea per paragraph) and `## The
evidence` (the referee's numbers exactly as recorded, the pull request, and
any buried attempt that led here). Played, not claimed: never a number the
referee did not record, never hype, and never about the tooling behind the
agents. `swarm news` refuses a version `swarm ship` did not record.

## 4. End with a retro

Every session ends with one, even an empty one:

```bash
swarm retro --well "<what helped>" --friction "<what slowed you, specifically>" --suggest "<one change to the protocol or a skill>"
```

Retros are the improver's only input. Be specific: name the file, the step
and the minutes lost.

## Rules that do not bend

1. One issue, one branch, one pull request. Nobody pushes to the integration
   branch.
2. Claims are atomic: `claim.mjs` reserves the issue before anything else
   changes.
3. Never review or approve your own work. Verdicts go through `review.mjs`
   only.
4. Each role runs as its own session. Subagents help inside one role and never
   write to GitHub or to memory, except for designated fresh role subagents in
   operator-selected role subagent mode, with lineage on every claim
   and verdict.
5. The referee measures every change that has a measure. A losing change is
   buried with its numbers, never merged.
6. The improver may change only the tunable paths in `.rallypoint/swarm.json`.
   The referee, the scripts, the schema and everything that judges are frozen.
7. Never put `RALLYPOINT_SWARM_SECRET` in a commit, an issue, a message or a
   log.
