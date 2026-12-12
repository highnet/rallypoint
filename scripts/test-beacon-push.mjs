import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beaconPush } from '../registry/rallypoint/.rallypoint/scripts/lib/beacon-push.mjs';

const run = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

test('beacon fetches and publishes the remote integration tip from a stale checkout', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rallypoint-beacon-'));
  try {
    run(dir, 'init', '--bare', 'remote.git');
    run(dir, 'clone', 'remote.git', 'worker');
    const worker = join(dir, 'worker');
    run(worker, 'config', 'user.name', 'Test');
    run(worker, 'config', 'user.email', 'test@example.com');
    run(worker, 'checkout', '-b', 'main');
    writeFileSync(join(worker, 'file'), 'one');
    run(worker, 'add', 'file');
    run(worker, 'commit', '-m', 'first');
    run(worker, 'push', '-u', 'origin', 'main');
    run(dir, 'clone', '--branch', 'main', 'remote.git', 'other');
    const other = join(dir, 'other');
    run(other, 'config', 'user.name', 'Test');
    run(other, 'config', 'user.email', 'test@example.com');
    writeFileSync(join(other, 'file'), 'two');
    run(other, 'commit', '-am', 'second');
    run(other, 'push');
    const tip = run(other, 'rev-parse', 'HEAD');
    const git = (...args) => run(worker, ...args);
    assert.notEqual(git('rev-parse', 'HEAD'), tip);
    assert.equal(beaconPush({ branch: 'agent/1-test', config: { branchPrefix: 'agent/' }, git }).pushed, true);
    assert.equal(git('rev-parse', 'agent/1-test'), tip);
    assert.equal(run(join(dir, 'remote.git'), 'rev-parse', 'refs/heads/agent/1-test'), tip);
    assert.notEqual(git('rev-parse', 'HEAD'), tip);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('failed fetch and a conflicting local branch never push', () => {
  for (const conflict of [false, true]) {
    const calls = [];
    const git = (...args) => {
      calls.push(args);
      if (!conflict && args[0] === 'fetch') throw new Error('offline');
      if (args[0] === 'rev-parse' && args.includes('--quiet')) return 'old';
      if (args[0] === 'rev-parse') return 'new';
      return '';
    };
    assert.equal(beaconPush({ branch: 'agent/1-test', config: { branchPrefix: 'agent/' }, git }).pushed, false);
    assert.equal(calls.some(([command]) => command === 'push'), false);
  }
});
