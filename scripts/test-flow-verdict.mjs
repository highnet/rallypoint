import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { flowVerdict, isFlowApproval } from '../registry/rallypoint/.rallypoint/scripts/lib/flow-verdict.mjs';
import { checkPullRequest } from '../registry/rallypoint/.rallypoint/scripts/lib/gh.mjs';
import { EXIT } from '../registry/rallypoint/.rallypoint/scripts/lib/review-exit-codes.mjs';

test('Flow recognises only review-verified carried verdicts', () => {
  assert.deepEqual(
    flowVerdict(null, () => ({ code: EXIT.carriedApprove })),
    {
      verdict: 'approve',
    },
  );
  assert.deepEqual(
    flowVerdict(null, () => ({ code: EXIT.carriedRequestChanges, output: 'Fix the issue' })),
    {
      verdict: 'request-changes',
      note: 'Fix the issue',
    },
  );
  assert.equal(
    flowVerdict(null, () => ({ code: EXIT.noVerdict })),
    null,
  );
  // An unreadable or failed check must not invite a fresh review that might
  // accidentally supersede dissent; reconcile it before proceeding.
  for (const code of [null, 0, 1, 2, 4, 6, 7, 8, 13])
    assert.equal(flowVerdict(null, () => ({ code })).verdict, 'hold');
});

test('the final merge gate accepts only independently verified approvals', () => {
  for (const code of [0, EXIT.carriedApprove, EXIT.contestedApprove])
    assert.equal(isFlowApproval(code), true);
  for (const code of [null, 4, 5, 6, 7, 8, EXIT.carriedRequestChanges])
    assert.equal(isFlowApproval(code), false);
});

test('an exact-head verdict takes precedence over any older verdict', () => {
  for (const verdict of ['approve', 'request-changes']) {
    const exact = { verdict, issued: 'current' };
    assert.equal(
      flowVerdict(exact, () => assert.fail('must not inspect an older review')),
      exact,
    );
  }
});

test('a stale approval label cannot hide a carried request for changes from Flow', () => {
  const dir = mkdtempSync(join(tmpdir(), 'flow-dissent-'));
  const saved = {
    script: process.env.RALLYPOINT_GH_SCRIPT,
    transport: process.env.RALLYPOINT_TRANSPORT,
    fixture: process.env.FLOW_TEST_FIXTURE,
  };
  const git = (...args) =>
    execFileSync('git', args, {
      cwd: dir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  try {
    git('init', '-b', 'main');
    git('config', 'user.name', 'Flow test');
    git('config', 'user.email', 'flow@example.test');
    writeFileSync(join(dir, 'base'), 'base\n');
    git('add', 'base');
    git('commit', '-m', 'base');
    git('switch', '-c', 'agent/123-example');
    writeFileSync(join(dir, 'feature'), 'reviewed\n');
    git('add', 'feature');
    git('commit', '-m', 'feature');
    const reviewed = git('rev-parse', 'HEAD');
    git('switch', 'main');
    writeFileSync(join(dir, 'unrelated'), 'main advanced\n');
    git('add', 'unrelated');
    git('commit', '-m', 'advance main');
    git('switch', 'agent/123-example');
    git('merge', '--no-edit', 'main');
    const head = git('rev-parse', 'HEAD');
    const body = `<!-- rallypoint-review\nverdict: request-changes\nhead: ${reviewed}\nreviewer: reviewer\nissued: test-verdict\n-->`;
    const fixture = {
      pull: {
        number: 123,
        headRefOid: head,
        headRefName: 'agent/123-example',
        baseRefName: 'main',
        body: 'Closes #123',
        labels: [{ name: 'review:approved' }],
        author: { login: 'author' },
      },
      reviews: [{ body, commit_id: reviewed, submitted_at: '2026-01-01T00:00:00Z' }],
    };
    const fake = join(dir, 'fake-gh.cjs');
    writeFileSync(
      fake,
      `const f = JSON.parse(process.env.FLOW_TEST_FIXTURE);\nconst a = process.argv.slice(2);\nif (a[0] === '--version') console.log('gh version 2');\nelse if (a[0] === 'pr' && a[1] === 'view') console.log(JSON.stringify(f.pull));\nelse if (a[0] === 'repo') console.log(JSON.stringify({nameWithOwner:'test/repo'}));\nelse if (a[0] === 'api') console.log(JSON.stringify(f.reviews));\nelse if (a[0] === 'issue') console.log(JSON.stringify({comments:[{body:'Claimed by Rallypoint agent \\\`author\\\`.'}]}));\nelse process.exit(1);\n`,
    );
    process.env.RALLYPOINT_GH_SCRIPT = fake;
    process.env.RALLYPOINT_TRANSPORT = 'gh';
    process.env.FLOW_TEST_FIXTURE = JSON.stringify(fixture);
    const checked = checkPullRequest(123, { cwd: dir });
    assert.equal(checked.code, EXIT.staleLabel);
    assert.match(checked.output, /request-changes/);
    const verdict = flowVerdict(null, () => checked);
    assert.equal(verdict.verdict, 'hold');
    assert.equal(isFlowApproval(checked.code), false);
  } finally {
    for (const [name, value] of Object.entries({
      RALLYPOINT_GH_SCRIPT: saved.script,
      RALLYPOINT_TRANSPORT: saved.transport,
      FLOW_TEST_FIXTURE: saved.fixture,
    })) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    rmSync(dir, { recursive: true, force: true });
  }
});
