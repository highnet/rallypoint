# Rallypoint

A portable, GitHub-native operating protocol for coordinating coding agents.

Rallypoint turns a repository into the shared coordination surface for planners,
workers, reviewers, testers, fixers, janitors, an improver, and an orchestrator
that dispatches them. It adds explicit role prompts, an atomic issue-claim
protocol, branch and pull-request rules, and stale-state cleanup without
requiring a backend or agent-specific runtime. The improver closes the loop on
the protocol itself: it measures how delivery went, proposes one change to one
role prompt, and keeps or reverts it on equal before/after samples, with the
reviewer's and merger's prompts and every script frozen to it.

## Choose a workflow

| Mode | Installation | Delivery |
| --- | --- | --- |
| Classic | `rallypoint add loop` | Specialist roles with explicit handoffs |
| Flow | `rallypoint add flow` | One owner, concurrent local checks and independent review, automatic merge |
| Swarm | `rallypoint add swarm` after Classic or Flow | Shared Supabase memory, a referee and a conductor |

## Rallypoint Flow

Flow is the recommended starting point. Run `npx rallypoint@latest add flow` and, on a fresh repository,
`npx rallypoint@latest init`. Set trusted local commands in
`.rallypoint/flow.json` (defaults to `npm test`). Flow needs GitHub and
two independent sessions. No Actions runner, Supabase or conductor is required.

- Start an independent reviewer in a separate checkout with `rallypoint flow next`.
- The owner claims an issue, pushes and opens the PR, then runs
  `rallypoint flow watch --pr 42`. Keep the watcher running. It polls every
  15 seconds for up to an hour after validation. The owner handles feedback
  and restarts it after a push. An approval at the current SHA, successful
  local checks and a clean GitHub merge state trigger a head-pinned merge.
- Scope checks to what changed: give a check `paths` (and the config a `fullOn`
  list) in `.rallypoint/flow.json`. Skipped checks are reported as skipped, and
  anything unclear runs every check. See *Scoped checks* in
  [FLOW.md](registry/rallypoint/flow/FLOW.md).
- Follow [FLOW.md](registry/rallypoint/flow/FLOW.md) for check-ins, exceptions
  and cleanup. Status comments inform other agents and expire from the graph
  after ten minutes of silence. They never authorize a merge.

Run `rallypoint mode` to inspect the active mode. Installing Flow or Swarm
for the first time selects it. Finish work and stop watchers before switching.
Use `rallypoint mode classic`, `rallypoint mode flow` or `rallypoint mode swarm`
to switch installed modes. Commit `.rallypoint/mode` to share the choice.
Switching preserves configuration, roles and memory. Older installations
also get a mode-selection block in AGENTIC_LOOP.md on first selection.

### Shared Next.js components

Install `rallypoint add flow-ui` in an App Router project, then mount
`DeliveryDashboard` from `app/_rallypoint/dashboard` inside the host's
authorized server page, under Suspense. Configure `RALLYPOINT_GITHUB_REPO`
and a server-only `RALLYPOINT_GITHUB_TOKEN` for private repos. Swarm UI ships
the same files. `githubFleet` updates the existing graph's work items and
`activeAgents` maps `readSignals` check-ins to its agent nodes.

## Install Classic

Inspect the first-party registry item:

```bash
npx rallypoint@latest view loop
```

Install it:

```bash
npx rallypoint@latest add loop
```

The zero-dependency CLI ships with Rallypoint’s own registry manifest. It
verifies file checksums, refuses conflicting writes, supports `--dry-run`, and
does not require this source repository to be public.

Then bring the GitHub side of the repository up to date with the installed
protocol — requires the GitHub CLI (`gh`) installed and authenticated:

```bash
npx rallypoint@latest init
```

`init` syncs the configured integration branch to the repository's actual
default branch, creates the `status:ready`/`prio:*`/etc. labels the loop reads
and writes, and reports (without changing) whether the default branch has
protection rules.

## Rallypoint Swarm

Swarm is the next tier, installed on top of the loop, for goals no single
agent finishes alone. GitHub still owns the work; a Supabase project you own
holds the shared memory (sessions, progress, retros, messages, referee
results, buried ideas, concepts). Sessions pick their own role, finishing
first; a referee gates every change (a score, pass/fail checks, or
independent review alone); and a conductor `/loop` keeps sessions running.

```bash
npx rallypoint@latest add swarm
npx rallypoint@latest swarm doctor
npx rallypoint@latest swarm init
```

Requirements, the full setup sequence and the goal wizard are at
[rallypoint.tools/swarm](https://rallypoint.tools/swarm). The shared names
(registry items, CLI commands, env vars, config) are defined in
[`docs/swarm/CONTRACT.md`](docs/swarm/CONTRACT.md). Live example:
[Swarm Arena](https://swarm-arena-race.vercel.app/).

## Website

The marketing and documentation site is a Next.js App Router project using
TypeScript, Tailwind CSS, customized shadcn-style primitives, Zustand, and
class-based light and dark themes.

```bash
npm install
npm run dev
```

## Registry development

Source files live under `registry/rallypoint/` and are declared in
`registry/manifest.json`.

```bash
npm run registry:build
```

This writes the distributable item to `public/registry/loop.json` and bundles
the same payload into `packages/cli/registry/`.

Test the unpublished CLI locally:

```bash
node packages/cli/bin/rallypoint.mjs view loop
node packages/cli/bin/rallypoint.mjs add loop --dry-run
```

## Releasing the CLI

The website package at the repository root is intentionally private and must
never be published. The CLI package (`packages/cli`, published as `rallypoint`)
releases via [release-please](https://github.com/googleapis/release-please) —
there's no manual version bump.

Commit messages must follow [Conventional Commits](https://www.conventionalcommits.org/)
(`fix:`, `feat:`, `feat!:`/`BREAKING CHANGE:`, `chore:`, etc.) — a Husky
`commit-msg` hook enforces this locally via commitlint. release-please reads
those messages to decide the next semver bump and keeps a standing "Release
packages/cli x.y.z" pull request up to date with the version bump (in both
`package.json` and the `VERSION` const in `bin/rallypoint.mjs`) and changelog.

Merging that release PR is the entire release process:
`.github/workflows/publish-cli.yml` runs release-please on every push to
`main`; when it detects the release PR was just merged, it runs
`npm run cli:test` and publishes the new version to npm. Authentication uses
npm's [Trusted Publisher](https://docs.npmjs.com/trusted-publishers) OIDC
flow, scoped to this exact repo and workflow filename — there's no
`NPM_TOKEN` secret to rotate or leak.

For a local dry run before merging a release PR:

```bash
npm ci
npm run cli:test
npm pack ./packages/cli --dry-run
```

The CLI package’s `prepublishOnly` hook rebuilds the checksummed registry before
npm creates the release tarball, in both the local and automated flows.

## Protocol origin

Rallypoint distills the autonomous agent loop used in
[`highnet/codewright`](https://github.com/highnet/codewright): GitHub-backed
coordination, atomic issue reservations, one-issue branches, independent
review, focused fixer passes, and maintenance of stale coordination state.
