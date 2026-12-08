# The Rallypoint Agent Loop

GitHub is the shared campaign board. Every participant follows the same loop:

```text
read repository state
  → claim one claimable issue
  → create one issue branch
  → implement and verify
  → open one pull request
  → independent review
  → merge, then reconcile the claim
```

## Prerequisites

Every script here reaches GitHub through one transport, chosen by
`.rallypoint/scripts/lib/gh.mjs`: the GitHub CLI by default, and the REST
transport in `lib/api.mjs` where `gh` is missing, in a Claude Code cloud session
(`CLAUDE_CODE_REMOTE`), where GitHub GraphQL is blocked and every `gh pr …` /
`gh issue …` fails with `HTTP 403`, or from the first `gh` call refused that way.
`RALLYPOINT_TRANSPORT=gh|rest` pins the choice. Where `gh` is the transport, a
missing or unauthenticated `gh` exits `69` — deliberately outside every exit
table below, so no caller can mistake an absent prerequisite for a real verdict.

```bash
gh auth login
```

Claims, leases, and reservations are git refs. A Claude Code cloud session's
proxy also refuses GitHub's git-data writes (`git/refs`, `git/commits`), so
there — or from the first such refusal anywhere — `lib/git-data.mjs` writes them
with `git push` instead, keeping a create atomic (`--force-with-lease`). Those
sessions cannot delete refs either: releasing a claim, lease, or reservation
moves it onto a `rallypoint: released` marker commit, which every read treats as
absent, and an agent branch's delete after a merge is refused. `.rallypoint/scripts/sweep-released.mjs`, run daily by
`.github/workflows/rallypoint-sweep.yml`, deletes both for good.
`RALLYPOINT_GIT_DATA=push|api` pins the choice.

Run `gh` commands of your own — the merger's `pr view` and `pr merge` — through
the same transport, so they work where the binary cannot:

```bash
node .rallypoint/scripts/gh.mjs pr view <N> --json mergeable,statusCheckRollup
node .rallypoint/scripts/gh.mjs --which    # which transport, and why
```

A checkout whose copy of the protocol is older than the integration branch's
exits `75`, also outside every table. Both codes mean "this could not run", not
"this is the answer".

## Coordination state

GitHub issues are the queue. Labels are state, and their names are configurable
in `.rallypoint/config.json` — the defaults are:

| Label | Config key | Meaning |
| --- | --- | --- |
| `status:claimed` | `claimed` | Reserved by one worker right now |
| `status:blocked` | `blocked` | Waiting on another **issue**, named in a `Blocked-By:` trailer |
| `status:deferred` | `deferred` | A deliberate hold that will not clear on its own |
| `needs:human` | `human` | Requires an owner decision or a protected action |
| `review:approved` | `approved` | Reviewer verdict on a pull request |
| `status:changes-requested` | `changesRequested` | A reviewer, or the merger's integration check, asked for changes and they are outstanding |
| `merged:unreviewed` | `mergedUnreviewed` | Merged without an approve verdict at its head |

Priority is a separate `prio:p<n>` label, `p0` through `p9`. `claim.mjs` orders
the claimable pool by that number and nothing else, so it is not decoration.

### There is no readiness label

**An open issue is claimable unless something holds it back.** The claimable
pool is every open issue that carries no assignee and none of `status:claimed`,
`status:blocked`, `status:deferred`, or `needs:human`.

This is the opposite of an opt-in queue, and the consequence is worth stating
plainly: **filing an issue makes it claimable.** A planner filing a stub to
flesh out later must apply `status:deferred` in the same breath, or a worker may
claim it within the hour. In exchange, there is no second label anybody can
forget to add, and no issue sits scoped-but-invisible because a step was missed.

Every hold label is therefore load-bearing. A missing `labels.deferred` in the
config does not narrow the pool — it silently widens it to include work somebody
deliberately postponed.

### Blocked means blocked on an issue

`status:blocked` is only for a dependency on another GitHub issue, and it must
be accompanied by one visible, flush-left trailer in the issue body:

```text
Blocked-By: #41, #57
```

That trailer is the only thing that brings the issue back automatically.
`close-referenced-issues.mjs` removes the label when the last named issue
closes, `unblock-dependents.mjs --issue <N>` does the same whenever `#N` closes
(the merger runs it, and so does the `rallypoint-sweep` workflow on
`issues: closed`, with a daily `--all` catch-up), and `janitor-pass.mjs`
backstops anything those miss.
The rule is all-or-nothing: an issue behind two dependencies is not queued the
moment the first lands. `needs:human` vetoes the automatic removal — that is a
judgement no automated writer may overrule — but the comment is still posted,
because an operator wanting to know the trailer cleared is exactly who the veto
is holding the issue for.

For anything that is *not* an issue dependency — an operator action, an external
condition, an indefinite scheduling decision — do **not** use `status:blocked`
and do not invent a `Blocked-By:` issue. Use `needs:human`, `status:deferred`,
or both.

## Roles

Every session adopts exactly one role. The orchestrator decides which role a new
session should adopt by reading repository state; every other role then works
within its own boundary alone.

| Role | Claims issues? | Reviews? | Responsibility |
| --- | --- | --- | --- |
| Orchestrator | No | No | Reads repository state and recommends what to run next. |
| Planner | No | No | Keeps an ordered, well-scoped backlog. |
| Worker | Exactly one | Never own work | Ships one issue as one pull request. |
| Reviewer | No | Yes | Judges the current revision against the issue and repository rules. |
| Tester | Its own filed gap | No | Finds the weakest coverage area and closes one gap. |
| Fixer | No | No | Addresses review feedback on an existing pull request branch. |
| Janitor | No | No | Repairs GitHub coordination state: stale claims, orphaned refs, leases. |
| Merger | No | No | Verifies CI, the verdict, and the merge with the current integration tip; merges, and reconciles the claim. |
| Improver | Its own filed change | Never own work | Proposes one measured change to a tunable role prompt, then keeps or reverts it on the evidence. |

## Atomic claims

Several agent sessions may share one GitHub identity, so assignment is not a
lock. Rallypoint creates `refs/heads/rallypoint-claims/issue-<N>` as an atomic
reservation **before** changing any issue state. Only one caller can create the
ref, and that ordering is the whole atomicity guarantee.

```bash
node .rallypoint/scripts/claim.mjs \
  --agent-id "<unique-session-id>" \
  --plan "first step" \
  --plan "second step"
```

The script takes the highest-priority claimable issue. Pass `--issue <N>` only
when an operator names a specific one — and pass it as a flag, never as a bare
number, which is refused outright rather than silently claiming something else.
A designated role subagent in Swarm's operator-selected role subagent mode
also passes `--dispatched-by <conductor-id>`; the claim comment retains that
lineage. Ordinary workers omit it.

`claim.mjs` also publishes the branch it prescribes (`CLAIM_BRANCH`) to the
remote, pointing at the integration branch tip, so the claim is visible to a
janitor on any host from its first minute. Check that branch out rather than
inventing a name.

### Reserving ordered identifiers

Some files carry an identifier whose order matters — a database migration
version is the usual one. Parallel workers each choosing "the next version" from
the same integration branch choose the same one, and the clash only surfaces
once every pull request is open. Declare such identifiers in
`.rallypoint/config.json` and reserve them instead of inventing them:

```json
"reservations": [
  { "name": "migration", "glob": "supabase/migrations/*.sql", "pattern": "^(\\d{14})_" }
]
```

`glob` selects the files (wildcards in the last segment only); `pattern` is
matched against each file's basename and its first capture group, all digits,
is the value. `initial` (digits, optional) is handed out when nothing carries a
value yet.

```bash
node .rallypoint/scripts/reserve.mjs --issue <N> --kind migration --agent-id <your-id>
```

It prints `RESERVED_VALUE`: one above the highest value on the integration
branch, in any open pull request's files, and among existing reservations. The
reservation is the ref `refs/heads/rallypoint-reservations/<kind>/<value>`
(`reservationRefPrefix`), created atomically like a claim, so two workers
reserving at once get distinct values. It is only made under a live claim, and
it is released with that claim — by `release-claim.mjs`, `cleanup.mjs`, and
`close-referenced-issues.mjs` — or by `reserve.mjs --release --issue <N>`.
`reserve.mjs --sweep` (part of `janitor-pass.mjs`) reclaims one whose claim is
gone, whose issue closed, or whose value has landed. `reserve.mjs --next --kind
<name>` prints the next free value without reserving it, for a CI check that
wants to name it in its error.

| Code | Meaning |
| --- | --- |
| `0` | Reserved (or released, swept, or printed) |
| `1` | Usage error, or a kind that is not configured |
| `2` | The issue holds no claim to reserve under |
| `3` | A listing could not be established, so nothing was reserved or swept |
| `4` | A commit or ref could not be written or deleted |
| `5` | Every value tried was taken while this ran; try again |

### Releasing a claim

A worker that cannot finish releases its own reservation immediately:

```bash
node .rallypoint/scripts/release-claim.mjs --issue <N> --agent-id <your-id>
```

Passing the same agent id that claimed proves this is your own claim, so it is
not gated on `staleClaimHours` the way a janitor's release is.

| Code | Meaning |
| --- | --- |
| `0` | Released |
| `1` | Usage error |
| `2` | Closed, or neither a live claim nor a stale assignee exists |
| `3` | Proven live: an open pull request, a recent push, or unpushed local work |
| `4` | The claim is younger than `staleClaimHours` |
| `5` | Eligibility could not be established, so nothing was done |
| `6` | The reservation was not confirmed gone; no issue mutation |
| `7` | Reservation gone, issue restore failed; still reads claimed |

**Unreadable is never abandoned.** Every lookup in this protocol distinguishes
an established answer from one that could not be established, and refuses on the
latter. A full page of results cannot prove absence; an error is not an empty
set.

## Review

GitHub rejects APPROVE and REQUEST_CHANGES from a pull request's own author, and
agent sessions sharing one identity are all "the author". Verdicts are therefore
recorded as COMMENTED reviews carrying a machine-readable block, and
`review.mjs` is the only thing that may apply or remove `review:approved`.

```bash
node .rallypoint/scripts/review.mjs record \
  --pr <N> --agent-id <your-session-id> \
  --verdict approve|request-changes \
  --note "<one actionable point>"
```

A verdict binds to the head SHA it was recorded against, so any push invalidates
it. A fresh reviewer subagent can record its own verdict even when dispatched
by the authoring worker. Include `--dispatched-by <dispatcher-id>` for lineage.
Before opening a pull request,
a worker runs `preflight.mjs` to confirm
`record` will be able to resolve an authoring session at all:

```bash
node .rallypoint/scripts/preflight.mjs --body "<prepared body>" --base "<base>"
```

| Code | Command | Meaning |
| --- | --- | --- |
| `0` | both | Success; for `check`, an independent approve at the current head |
| `1` | both | Usage error |
| `2` | record | No `Closes #<issue>` resolving an authoring session, or no claim comment on one |
| `3` | record | Refused: the reviewer claimed the linked issue |
| `4` | check | Stale `review:approved` left in place; rerun with `--strip-stale` |
| `5` | check | No approve verdict at the current head |
| `6` | check | The approve came from the branch author |
| `7` | check | Author unidentifiable, so independence cannot be established |
| `8` | check | Hand-recorded verdict at the head this script cannot read |
| `9` | record | The branch moved while the verdict was being written; nothing kept |
| `10` | check | Carried: no verdict at the head, but an approve carries forward |
| `11` | check | Carried: no verdict at the head, but a request-changes carries forward |
| `12` | record | Refused: an unsuperseded request-changes from a different reviewer sits at this head |
| `13` | check | Approved, but the winning approve explicitly superseded a dissent |

`lib/review-exit-codes.mjs` is the single authority for this table. Add a code
there and its assertion helpers will name every consumer and document still
owing it a decision.

### Carried verdicts

A verdict is bound to a head SHA on purpose: a new revision deserves a new
review. But a head also moves when the integration branch is merged in and the
branch's *own* contribution has not changed at all, and those two look identical
from the SHA alone. `carry-forward.mjs` answers the question the SHA cannot, and
`10` / `11` are the result — an earlier verdict that provably still applies.

`11` matters as much as `10`: it says the feedback was seen and never addressed,
which is a different thing from "nobody has reviewed this" (`5`).

### Contested verdicts

Two reviewers can legitimately disagree at the same head. If `record` exits `12`,
an unsuperseded request-changes from a *different* reviewer is already there.
Read that dissent first. If it still applies, leave your own request-changes. If
you have concrete reason it no longer does, record over it explicitly:

```bash
node .rallypoint/scripts/review.mjs record --pr <N> --agent-id <id> \
  --verdict approve --supersedes <issued-nonce> --note "<why>"
```

That is what `13` reports afterwards: approved, over a dissent, on the record.

### Reviewer leases

An orchestrator surveying an unchanged board twice recommends the same session
twice, because a pull request awaiting a verdict looks identical to one already
being reviewed. Leases close that interval:

```bash
node .rallypoint/scripts/lease.mjs --role reviewer --pr <N> --agent-id <id>
node .rallypoint/scripts/lease.mjs --release --role reviewer --pr <N> --agent-id <id>
```

They are exclusive, head-bound, and TTL-bounded. Exit `2` means somebody else
holds it: stand down rather than reviewing alongside them.

### Recovering an unreviewable pull request

If `record` exits `2` because the linked issue has no claim comment — a pull
request opened outside the claim flow — do not hand-edit issue state:

```bash
node .rallypoint/scripts/reconcile.mjs --issue <N> --agent-id <authoring-id>
```

It refuses if the issue already has a claim comment, or if more than one open
pull request references it. `--pull <n>` resolves the issue for you when the
issue number is exactly what is missing.

## Integration check before merging

A verdict and a referee result both describe the pull request **at its own
head**. That head was cut from an integration tip that may be several merges old
by the time a merger reaches it, and two changes that are each green alone can
be red together. So the merger does not merge the head it reviewed; it merges
what will actually land — the head merged into the **current** integration tip —
and only once that combination passes:

```bash
node .rallypoint/scripts/integration-check.mjs --pr <N> --merge
```

It fetches the tip and the head, builds their merge in a throwaway worktree,
runs the check command on it, and then:

| Code | Meaning | What happened |
| --- | --- | --- |
| `0` | The combination passed | With `--merge`: merged with `--match-head-commit <head>`, the verified SHA recorded |
| `1` | Usage error | Nothing |
| `2` | The head does not merge cleanly into the tip | Not merged; handed to the fixer |
| `3` | The combination fails the check | Not merged; handed to the fixer |
| `4` | Inconclusive (fetch, worktree, setup, or GitHub failed) | Nothing; report it |
| `5` | The head or the tip moved while checking | Nothing; re-run |
| `6` | Merges cleanly, but no check command is configured | With `--merge`: merged, recorded as untested |

**The check command** is, in order: `--command "<cmd>"` (repeatable), then
`integrationCheck` in `.rallypoint/config.json`, then a `checks`-mode Swarm
referee in `.rallypoint/swarm.json` — the same commands every worker's referee
runs. Nothing is guessed:

```json
"integrationCheck": {
  "setup": "npm ci",
  "command": ["npm test"],
  "timeoutSeconds": 1800
}
```

`setup` runs first in the fresh worktree (it has no `node_modules`, no build
output). `command` is one command or a list; each must exit `0`.

**Behind is not stale.** A pull request that is merely behind the integration
branch, merges cleanly, and passes combined is merged as it is — no rebase, no
re-review round. The approve stays bound to the head SHA it was recorded
against, and `--match-head-commit` makes that exact head the one that merges.
Updating the branch first would move the head and invalidate the verdict for no
gain: the combination it would produce is the one this check already proved.

**A refusal is a hand-off, not a verdict.** On `2` or `3` the pull request and
its authoring issue get `status:changes-requested`, and a comment carries the
failing output and the two SHAs. `review:approved` is left alone —
`review.mjs` is its only writer — so a merger seeing both labels knows the
approve stands but the combination does not; the Swarm's queues send that pull
request to the fixer, not back to a merger. The fixer brings the branch up to
date, pushes, and returns it to the queue:

```bash
node .rallypoint/scripts/integration-check.mjs --pr <N> --clear-hand-off
```

That removes only a label this check put there, and only once the head has
moved past the one that failed; a reviewer's request-changes keeps its label.
From there the ordinary rules apply: a push that only merged the integration
branch in carries the approve forward (`10`), anything else needs a fresh
review.

**What was verified is recorded twice:** in a PR comment (a machine-readable
`rallypoint:integration-check` block naming the head, `<branch>@<sha>` and the
merge result) and in the merge commit's body as an
`Integration-Verified: <branch>@<sha> (head <sha>)` trailer. A Swarm merger also
passes it to `swarm ship --integration <branch>@<sha>`.

The check never grants anything: it runs after `review.mjs check` has
established an independent approve, never records a verdict, and never touches
`review:approved`. A pass is necessary for a merge, never sufficient.

## Maintenance

A janitor runs one pass rather than remembering four commands:

```bash
node .rallypoint/scripts/janitor-pass.mjs --agent-id <id> [--dry-run]
```

It surveys, releases claims the evidence says are over, cleans closed-issue
reservations, clears stale status labels, sweeps orphaned ordered-identifier
reservations, and sweeps expired leases — reporting
each step's exit code so a partial pass cannot be mistaken for a clean one.

The read-only survey behind it stands alone, and mutates nothing:

```bash
node .rallypoint/scripts/report.mjs
```

**Local work outranks every GitHub signal.** A claim's age and the absence of a
pull request cannot see a worker that has committed locally and not pushed.
`report.mjs` and `release-claim.mjs` both ask `git` whether a worktree **on this
machine** holds unpushed commits for the issue, and refuse the release when one
does. That guard binds only on the host it runs from — which is why the beacon
push exists, and why the report says which answer it actually got.

### Closing and cleanup

After a merge:

```bash
node .rallypoint/scripts/close-referenced-issues.mjs <merge-sha>
```

It reads the closing keyword from the pull request body **and** the merged
commit's message, because GitHub does. `Closes #N` closes the issue and releases
the claim; `Refs #N` releases the claim and deliberately leaves the issue open.

For a closed issue's leftover reservation, and for a stale label on a closed
issue:

```bash
node .rallypoint/scripts/cleanup.mjs --issue <N>
node .rallypoint/scripts/clear-status-labels.mjs --issue <N> [--dry-run]
```

`cleanup.mjs` refuses to delete a reservation for an open issue by design.

### Deleting the branch after a merge

```bash
node .rallypoint/scripts/delete-merged-branch.mjs --pr <N>
```

Use this rather than `gh pr merge --delete-branch`, which couples the local and
remote deletes, attempts the local one first, and abandons the remote delete
when the authoring worktree is still checked out on the branch.

## Self-improvement

The role prompts are the loop's only tunable part, and until now they were
tuned by hand, from whatever incident an operator happened to notice. The
improver role closes that loop on evidence the loop already records: merged
and closed pull requests, and the verdicts `review.mjs` wrote on them.

```bash
node .rallypoint/scripts/improvement.mjs retro [--days <n>] [--json]
node .rallypoint/scripts/improvement.mjs status
node .rallypoint/scripts/improvement.mjs check --pr <N>
node .rallypoint/scripts/improvement.mjs evaluate --pr <N> [--record --agent-id <id>]
```

The cycle is one change at a time:

```text
retro → one issue → one prompt change, labelled loop:improvement
  → independent review → check → merge
  → evaluationSample measured pull requests later: evaluate
  → kept, or a revert carrying Reverts-Improvement: #N
```

### What is measured

Only agent pull requests are measured — heads under `branchPrefix`, excluding
improvements themselves, so the loop never grades its own tuning as delivery.

| Metric | Better | Meaning |
| --- | --- | --- |
| `firstPassApprovalRate` | up | Merged pull requests that never drew a request-changes verdict |
| `meanReviewRounds` | down | Request-changes verdicts per merged pull request |
| `abandonRate` | down | Closed pull requests that closed without merging |
| `escalationRate` | down | Closed pull requests carrying `needs:human` |
| `medianHoursToMerge` | down | Hours from opening to merge |
| `mergedUnreviewedRate` | down | Merged pull requests labelled `merged:unreviewed` |

`retro` also lists the request-changes notes that recurred across two or more
pull requests. A note reviewers keep writing is usually a rule the authoring
role's prompt does not state yet, which makes it the clearest thing to fix.

### The guardrails are code, not the improver's judgement

- **A proposal names its own audit.** The pull request body opens a line with a
  `rallypoint-improvement` block naming the `metric` it should move and a
  different `counter-metric` it could harm. `check` refuses a body without one.
- **Frozen paths need a person.** Every script, the config, `AGENTIC_LOOP.md`,
  `AGENTS.md`, this document, `.github/`, and the reviewer, merger and improver
  prompts are frozen whatever `improvement.tunablePaths` says, and frozen wins
  over tunable. An optimiser that can edit its own judge improves the score,
  not the work. `check` exits `3` on any such path.
- **One change at a time.** `check` exits `4` while the previous improvement is
  still being measured, due for evaluation, or evaluated as not kept and still
  unreverted. Two changes in flight cannot be told apart.
- **Equal samples, by count.** `evaluate` compares the `evaluationSample`
  measured pull requests that closed last before the change merged with the
  first that many after it, stopping at the next improvement's merge. Counting
  pull requests rather than days keeps a quiet week from being compared with a
  busy one.
- **Kept means better, with nothing broken.** The target must move in its
  better direction; the counter-metric may not worsen by more than
  `counterTolerance` (relative); `mergedUnreviewedRate` may not rise at all.
  "Same" is not kept — a change that buys nothing is only more prompt.
- **Unreadable is never empty.** Any history that cannot be read fully exits
  `5` and decides nothing.

The result is recorded on the improvement pull request as a comment opening
with a `rallypoint-evaluation` block, which is how `status` and `check` know
the change has been judged. Like verdicts, it is written by an agent identity
and is only as trustworthy as that identity; an owner overrules it by
reverting or restoring the change by hand.

| Code | `status` | `check` | `evaluate` |
| --- | --- | --- | --- |
| `0` | Ready to propose | Valid and tunable | Kept |
| `1` | Usage | Usage | Usage, or not a merged improvement |
| `2` | Evaluation or revert due | Invalid improvement block | Not kept: revert it |
| `3` | Still measuring | Touches a frozen or untunable path | Inconclusive |
| `4` | Improvement already open | An earlier change is still pending | — |
| `5` | Unknown | Unknown | Unknown |

The numbers are a gate, not a proof: ten pull requests is a small sample, and
the evaluation says only that the loop did measurably better or did not. What
"better" means — which metrics matter, and the tolerances — stays with the
repository's owners, in `.rallypoint/config.json`, which the improver cannot
edit.

## Two-tier repositories

`integrationBranch` is where agents merge. Set `promotionBranch` as well if that
branch later promotes into another, and `promotionSnapshotPrefix` for the
immutable snapshot branches a promotion is cut from. Both are optional; a
single-tier repository leaves them unset and nothing changes.

Promote a snapshot, never the integration branch itself. An integration branch
head moves on every agent merge, so a green CI run and an approved verdict can
both be stale by the time the merge happens, with nothing reporting it.

`promotionSnapshotPrefix` must not overlap `branchPrefix` in either direction —
the config validator rejects it — because a snapshot head is the one shape that
skips the self-review guard, and containment is what makes that unforgeable.

## Shared identity

Where several agent sessions authenticate as one GitHub account, set
`sharedIdentity` to that login. It is what lets a janitor tell a protocol-owned
assignment from a person's when clearing the assignee left behind by an ended
claim. Left unset, that repair declines rather than guessing.

## Working agreement

- One issue, one branch, one pull request.
- Branch from the configured integration branch.
- Push often enough that a janitor can distinguish live work from abandoned work.
- Keep changes scoped to the claimed issue.
- Tests accompany behavior changes.
- Never review or approve your own work directly. A fresh review subagent
  may record a verdict with its dispatcher declared.
- When product intent is genuinely ambiguous, comment the smallest reasonable
  interpretation, or apply the hold label that names the reason.
