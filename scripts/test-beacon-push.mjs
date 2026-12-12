import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { beaconPush } from '../registry/rallypoint/.rallypoint/scripts/lib/beacon-push.mjs';
import { git as realGit } from '../registry/rallypoint/.rallypoint/scripts/lib/git.mjs';

const run = (cwd, ...args) => realGit(args, { cwd });
const fixture = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'rallypoint-beacon-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const origin = join(dir, 'origin.git');
  const writer = join(dir, 'writer');
  const worker = join(dir, 'worker');
  execFileSync('git', ['init', '--bare', '--initial-branch=main', origin], { stdio: 'ignore' });
  execFileSync('git', ['clone', origin, writer], { stdio: 'ignore' });
  run(writer, 'config', 'user.name', 'Test');
  run(writer, 'config', 'user.email', 'test@example.test');
  writeFileSync(join(writer, 'file'), 'first');
  run(writer, 'add', 'file');
  run(writer, 'commit', '-m', 'first');
  run(writer, 'push', 'origin', 'main');
  execFileSync('git', ['clone', origin, worker], { stdio: 'ignore' });
  const old = run(worker, 'rev-parse', 'HEAD');
  writeFileSync(join(writer, 'file'), 'second');
  run(writer, 'commit', '-am', 'second');
  run(writer, 'push', 'origin', 'main');
  const tip = run(writer, 'rev-parse', 'HEAD');
  return { origin, worker, old, tip };
};

test('a claim branch starts at the freshly fetched integration tip, even with a stale checkout', (t) => {
  const { origin, worker, old, tip } = fixture(t);
  assert.equal(run(worker, 'rev-parse', 'origin/main'), old);
  const result = beaconPush({
    branch: 'agent/123-example',
    config: { integrationBranch: 'main', branchPrefix: 'agent/' },
    git: (...args) => run(worker, ...args),
  });
  assert.equal(result.pushed, true);
  assert.equal(run(worker, 'rev-parse', 'HEAD'), old, 'the current checkout is untouched');
  assert.equal(run(worker, 'rev-parse', 'refs/heads/agent/123-example'), tip);
  assert.equal(run(origin, 'rev-parse', 'refs/heads/agent/123-example'), tip);
  assert.equal(run(worker, 'for-each-ref', '--format=%(refname)', 'refs/rallypoint/beacon/'), '');
});

test('a concurrent change to the shared tracking ref cannot change the fetched tip', (t) => {
  const { origin, worker, old, tip } = fixture(t);
  const git = (...args) => {
    const result = run(worker, ...args);
    if (args[0] === 'fetch') run(worker, 'update-ref', 'refs/remotes/origin/main', old);
    return result;
  };
  const result = beaconPush({
    branch: 'agent/123-example',
    config: { integrationBranch: 'main', branchPrefix: 'agent/' },
    git,
  });
  assert.equal(result.pushed, true);
  assert.equal(run(worker, 'rev-parse', 'origin/main'), old);
  assert.equal(run(worker, 'rev-parse', 'refs/heads/agent/123-example'), tip);
  assert.equal(run(origin, 'rev-parse', 'refs/heads/agent/123-example'), tip);
  assert.equal(run(worker, 'for-each-ref', '--format=%(refname)', 'refs/rallypoint/beacon/'), '');
});

test('an existing local branch at a different commit is preserved and never published', (t) => {
  const { origin, worker, old } = fixture(t);
  run(worker, 'branch', 'agent/123-example', old);
  const result = beaconPush({
    branch: 'agent/123-example',
    config: { integrationBranch: 'main', branchPrefix: 'agent/' },
    git: (...args) => run(worker, ...args),
  });
  assert.equal(result.pushed, false);
  assert.equal(run(worker, 'rev-parse', 'refs/heads/agent/123-example'), old);
  assert.throws(() => run(origin, 'rev-parse', '--verify', 'refs/heads/agent/123-example'));
});

test('a failed fetch does not create or publish a branch', (t) => {
  const { origin, worker } = fixture(t);
  run(worker, 'remote', 'set-url', 'origin', join(worker, 'missing'));
  const result = beaconPush({
    branch: 'agent/123-example',
    config: { integrationBranch: 'main', branchPrefix: 'agent/' },
    git: (...args) => run(worker, ...args),
  });
  assert.equal(result.pushed, false);
  assert.throws(() => run(worker, 'rev-parse', '--verify', 'refs/heads/agent/123-example'));
  assert.throws(() => run(origin, 'rev-parse', '--verify', 'refs/heads/agent/123-example'));
  assert.equal(run(worker, 'for-each-ref', '--format=%(refname)', 'refs/rallypoint/beacon/'), '');
});

test('an existing remote branch is not moved, even if it is an ancestor', (t) => {
  const { origin, worker, old } = fixture(t);
  run(worker, 'push', 'origin', `${old}:refs/heads/agent/123-example`);
  const result = beaconPush({
    branch: 'agent/123-example',
    config: { integrationBranch: 'main', branchPrefix: 'agent/' },
    git: (...args) => run(worker, ...args),
  });
  assert.equal(result.pushed, false);
  assert.equal(run(origin, 'rev-parse', 'refs/heads/agent/123-example'), old);
});
