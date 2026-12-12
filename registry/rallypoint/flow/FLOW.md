# Rallypoint Flow

Use two independent sessions in separate checkouts. Start a reviewer alongside
the owner. Keep both available across revisions. No conductor, hosted runner or
database is required. GitHub holds issues, PRs and reviews.

## Owner

1. Read the hard rules in AGENTIC_LOOP.md and the repository's contribution
   guide. Follow the worker's claim, reservation, branch, push and preflight
   rules. In Flow the local checks below replace the Swarm referee and the
   Classic handoff. Confirm the trusted commands in .rallypoint/flow.json fit
   this project before starting. Never execute an untrusted PR's commands.
2. Push a clean issue branch, open a ready PR with the issue reference and
   targeted test results, then immediately run
   `node .rallypoint/scripts/flow.mjs watch --pr N`. Stay in this session.
   Local checks run while the independent reviewer works. The watcher posts
   check state for visibility. It only trusts its own run and verifies the
   independent verdict and GitHub checks before merging the exact head.
3. On exit 3 read the findings, fix and push, then watch again. On exit 2
   inspect the failure or changed state and resolve it here. On exit 4 resume
   watching or escalate a stalled review. Never override a hold or protection.
4. After a confirmed merge follow the post-merge sections of
   .rallypoint/roles/merger.md in this session, including branch cleanup,
   claim reconciliation and the distinction between Closes and Refs.

## Independent reviewer

Run `node .rallypoint/scripts/flow.mjs next` to wait for a ready revision.
Follow .rallypoint/roles/reviewer.md, acquire the lease, verify the displayed
head before recording, and include actionable notes. Return to next after
each verdict. Never review your own work. A separate child session may review
its dispatcher's work in its own checkout and records its dispatcher for
provenance. Exit 4 means idle. Use --once for a single poll.

## Exceptions

Only involve an orchestrator for stalled, abandoned, conflicting or blocked
work. Preserve the claim and review history when resuming. Improvements,
promotions and dependency bots stay under their dedicated Classic gates.
Stop watchers before changing modes. Finish open work under its original gates.

## Agent check-ins

After claiming and at each meaningful step (at least every five minutes during
active work), update the same status comment. Keep notes short and public.
Use the claim ID for a worker and the review lease ID for a reviewer.
Read these comments before coordinating work. They are advisory only, never
a claim, approval or merge gate. Use the exact note `Stopped` when done.
The dashboard expires a silent check-in after ten minutes.

```sh
node .rallypoint/scripts/flow.mjs signal --issue N --agent-id ID --note "Implementing the change"
node .rallypoint/scripts/flow.mjs signal --pr N --role reviewer --agent-id ID --note "Checking acceptance criteria"
```
