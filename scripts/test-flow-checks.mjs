import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import {
  changedFiles,
  matchesGlob,
  parseFlowConfig,
  selectChecks,
  summarize,
} from '../registry/rallypoint/.rallypoint/scripts/lib/flow-checks.mjs';

const config = (checks, extra = {}) => parseFlowConfig({ checks, timeoutSeconds: 60, ...extra });
const names = (selection) => selection.filter((c) => c.selected).map((c) => c.name);
const skipped = (selection) => selection.filter((c) => !c.selected).map((c) => c.name);

test('globs: ** crosses directories, * and ? do not, braces alternate', () => {
  const yes = [
    ['app/**', 'app/a/b/c.ts'],
    ['app/**', 'app/x.ts'],
    ['**/*.md', 'README.md'],
    ['**/*.md', 'docs/a/b.md'],
    ['*.md', 'README.md'],
    ['lib/**/db*', 'lib/x/y/db.ts'],
    ['next.config.*', 'next.config.ts'],
    ['{app,components}/**', 'components/button.tsx'],
    ['a?c', 'abc'],
    ['.rallypoint/**', '.rallypoint/scripts/flow.mjs'],
    ['package.json', 'package.json'],
  ];
  const no = [
    ['app/**', 'apple/a.ts'],
    ['app/**', 'lib/app/a.ts'],
    ['*.md', 'docs/a.md'],
    ['a?c', 'a/c'],
    ['package.json', 'sub/package.json'],
    ['next.config.*', 'next.config'],
    ['{app,components}/**', 'lib/a.ts'],
    ['a.b', 'axb'],
  ];
  for (const [glob, file] of yes) assert.ok(matchesGlob(glob, file), glob + ' should match ' + file);
  for (const [glob, file] of no) assert.ok(!matchesGlob(glob, file), glob + ' should not match ' + file);
});

test('globs must be repository-relative and well formed', () => {
  for (const bad of ['', '  ', '/abs/**', '../up/**', 'a/../b', '{a,b', 7])
    assert.throws(() => matchesGlob(bad, 'x'), undefined, String(bad));
});

test('a plain list of commands keeps working and is not scoped', () => {
  const parsed = config(['npm test', 'npm run lint']);
  assert.equal(parsed.scoped, false);
  assert.deepEqual(parsed.checks.map((c) => [c.name, c.run, c.paths]), [
    ['npm test', 'npm test', null],
    ['npm run lint', 'npm run lint', null],
  ]);
});

test('configuration errors are refused', () => {
  const bad = [
    {},
    { checks: [], timeoutSeconds: 5 },
    { checks: ['npm test'], timeoutSeconds: 0 },
    { checks: [''], timeoutSeconds: 5 },
    { checks: [{}], timeoutSeconds: 5 },
    { checks: [{ run: ' ' }], timeoutSeconds: 5 },
    { checks: [{ run: 'x', paths: [] }], timeoutSeconds: 5 },
    { checks: [{ run: 'x', paths: 'app/**' }], timeoutSeconds: 5 },
    { checks: [{ run: 'x', name: 3 }], timeoutSeconds: 5 },
    { checks: [{ run: 'x' }, { run: 'y', name: 'x' }], timeoutSeconds: 5 },
    { checks: ['x'], fullOn: [], timeoutSeconds: 5 },
    { checks: ['x'], fullOn: ['/etc/**'], timeoutSeconds: 5 },
    { checks: [['x']], timeoutSeconds: 5 },
  ];
  for (const value of bad) assert.throws(() => parseFlowConfig(value), undefined, JSON.stringify(value));
});

const project = config(
  [
    'npm run lint',
    { name: 'sql', run: 'npm run test:sql', paths: ['supabase/**', 'lib/**/db*'] },
    { name: 'browser', run: 'npm run test:browser', paths: ['app/**', 'components/**', 'public/**'] },
    { run: 'npm run check:compliance', paths: ['app/**', 'lib/**'] },
  ],
  { fullOn: ['package.json', 'package-lock.json', '.rallypoint/scripts/**'] },
);
const select = (...files) => selectChecks(project.checks, project.fullOn, files);

test('always-on checks run and path-scoped checks follow the changed files', () => {
  let s = select('docs/guide.md');
  assert.deepEqual(names(s), ['npm run lint']);
  assert.deepEqual(skipped(s), ['sql', 'browser', 'npm run check:compliance']);
  s = select('app/page.tsx');
  assert.deepEqual(names(s), ['npm run lint', 'browser', 'npm run check:compliance']);
  assert.deepEqual(skipped(s), ['sql']);
  s = select('supabase/migrations/1.sql', 'docs/a.md');
  assert.deepEqual(names(s), ['npm run lint', 'sql']);
});

test('every selection states a reason, and a skip names the globs it did not match', () => {
  const s = select('docs/guide.md', 'app/a.tsx');
  assert.ok(s.every((c) => c.reason.length > 0));
  assert.match(s.find((c) => c.name === 'sql').reason, /no changed file matches supabase\/\*\*, lib\/\*\*\/db\*/);
  assert.match(s.find((c) => c.name === 'browser').reason, /changed app\/a\.tsx/);
  assert.equal(s[0].reason, 'always runs');
});

test('fullOn escalates to every check', () => {
  for (const file of ['package.json', 'package-lock.json', '.rallypoint/scripts/flow.mjs']) {
    const s = select('docs/a.md', file);
    assert.deepEqual(skipped(s), [], file);
    assert.match(s[0].reason, new RegExp('fullOn matched \\(' + file.replace(/[.]/g, '\\.')));
  }
});

test('a change to the check configuration itself runs everything', () => {
  const s = selectChecks(project.checks, [], ['.rallypoint/flow.json']);
  assert.deepEqual(skipped(s), []);
  assert.match(s[0].reason, /the check configuration changed/);
});

test('an unknown or empty diff fails safe to every check', () => {
  let s = selectChecks(project.checks, project.fullOn, null, 'no merge-base');
  assert.deepEqual(skipped(s), []);
  assert.match(s[0].reason, /no merge-base/);
  s = selectChecks(project.checks, project.fullOn, []);
  assert.deepEqual(skipped(s), []);
  assert.match(s[0].reason, /no changed files/);
});

test('a diff that selects no check at all runs everything instead of passing vacuously', () => {
  const only = config([{ name: 'browser', run: 'b', paths: ['app/**'] }, { name: 'sql', run: 's', paths: ['supabase/**'] }]);
  const s = selectChecks(only.checks, only.fullOn, ['docs/a.md']);
  assert.deepEqual(names(s), ['browser', 'sql']);
  assert.match(s[0].reason, /selected no check/);
});

test('the recorded summary lists skipped checks explicitly and never calls them passed', () => {
  const s = select('app/page.tsx');
  const results = new Map([['npm run lint', 'passed'], ['browser', 'FAILED']]);
  const text = summarize(s, results, true);
  assert.match(text, /^Scope: 3 of 4 checks selected\./);
  assert.match(text, /- passed: npm run lint/);
  assert.match(text, /- FAILED: browser/);
  assert.match(text, /- not reached: npm run check:compliance/);
  assert.match(text, /- SKIPPED \(not run, not counted as passed\): sql \(no changed file matches/);
  assert.doesNotMatch(text, /passed: sql/);
  assert.match(summarize(s), /- selected: browser/);
});

test('changedFiles diffs the head against the merge-base with the integration branch', () => {
  const root = mkdtempSync(join(tmpdir(), 'rp-flow-checks-'));
  try {
    const origin = join(root, 'origin.git');
    const work = join(root, 'work');
    const run = (cwd, ...args) =>
      execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', ...args], { cwd, encoding: 'utf8' });
    const write = (path, text) => {
      mkdirSync(dirname(join(work, path)), { recursive: true });
      writeFileSync(join(work, path), text);
    };
    mkdirSync(origin);
    run(origin, 'init', '--bare', '-b', 'main');
    mkdirSync(work);
    run(work, 'init', '-b', 'main');
    run(work, 'remote', 'add', 'origin', origin);
    write('base.txt', 'base');
    write('old/name.txt', 'renamed');
    run(work, 'add', '.');
    run(work, 'commit', '-m', 'base');
    run(work, 'push', 'origin', 'main');
    run(work, 'checkout', '-b', 'agent/1-x');
    write('app/page.tsx', 'a');
    mkdirSync(join(work, 'new'));
    run(work, 'mv', 'old/name.txt', 'new/name.txt');
    run(work, 'add', '.');
    run(work, 'commit', '-m', 'work');
    // main moves on after the branch was cut: its change is not part of this diff.
    run(work, 'checkout', 'main');
    write('elsewhere.txt', 'x');
    run(work, 'add', '.');
    run(work, 'commit', '-m', 'main moved');
    run(work, 'push', 'origin', 'main');
    run(work, 'checkout', 'agent/1-x');

    const git = (args) => run(work, ...args);
    const { files, base, error } = changedFiles(git, 'main');
    assert.equal(error, undefined);
    assert.match(base, /^[0-9a-f]{40,64}$/);
    assert.deepEqual([...files].sort(), ['app/page.tsx', 'new/name.txt', 'old/name.txt']);

    const missing = changedFiles(git, 'no-such-branch');
    assert.ok(missing.error, 'an unknown integration branch cannot be diffed');
    assert.deepEqual(
      names(selectChecks(project.checks, project.fullOn, missing.error ? null : missing.files, missing.error)),
      ['npm run lint', 'sql', 'browser', 'npm run check:compliance'],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
