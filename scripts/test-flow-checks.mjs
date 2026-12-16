import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { runGit } from '../registry/rallypoint/.rallypoint/scripts/lib/gh.mjs';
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
  { fullOn: ['package.json', 'package-lock.json', 'scripts/**'] },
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
  for (const file of ['package.json', 'package-lock.json', 'scripts/build.js']) {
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

// ---- Review follow-up: line breaks, gate scripts, separators, deletes, case ----

test('wildcards match paths that contain line breaks', () => {
  for (const br of ['\n', '\r', '\u2028', '\u2029']) {
    assert.ok(matchesGlob('app/**', 'app/we' + br + 'ird.tsx'), JSON.stringify(br));
    assert.ok(matchesGlob('**', 'a' + br + 'b'), JSON.stringify(br));
    assert.ok(matchesGlob('app/**/x', 'app/a' + br + 'b/x'), JSON.stringify(br));
  }
  // "*" and "?" still do not cross "/" or a line break.
  assert.ok(!matchesGlob('app/*', 'app/we\nird.tsx'));
  assert.ok(!matchesGlob('a?b', 'a\nb'));
});

test('a changed path with a line break or control character runs every check, fullOn included', () => {
  for (const odd of ['app/we\nird.tsx', 'docs/a\rb.md', 'x\u2028y', 'tab\there.txt', 'del\u007f.txt']) {
    const s = selectChecks(project.checks, ['lib/**'], ['docs/a.md', odd]);
    assert.deepEqual(skipped(s), [], JSON.stringify(odd));
    assert.match(s[0].reason, /line break or control character/);
  }
});

test('changes to Flow scripts and its config always run every check', () => {
  for (const file of [
    '.rallypoint/scripts/flow.mjs',
    '.rallypoint/scripts/lib/flow-checks.mjs',
    '.rallypoint/config.json',
    '.rallypoint/flow.json',
  ]) {
    const s = selectChecks(project.checks, [], ['docs/a.md', file]);
    assert.deepEqual(skipped(s), [], file);
  }
  assert.match(selectChecks(project.checks, [], ['.rallypoint/scripts/flow.mjs'])[0].reason, /a Flow script changed/);
  // Neighbouring paths are not the gate.
  assert.deepEqual(skipped(selectChecks(project.checks, [], ['.rallypoint/roles/worker.md'])), ['sql', 'browser', 'npm run check:compliance']);
});

test('globs with backslashes are refused with a clear error, and matching is case-sensitive', () => {
  assert.throws(() => matchesGlob('app\\**', 'app/a.tsx'), /contains a backslash/);
  assert.throws(() => config([{ run: 'x', paths: ['app\\**'] }]), /contains a backslash/);
  assert.throws(() => config(['x'], { fullOn: ['app\\**'] }), /contains a backslash/);
  assert.ok(matchesGlob('app/**', 'app/other.tsx'));
  assert.ok(!matchesGlob('app/**', 'App/other.tsx'));
  assert.ok(!matchesGlob('App/**', 'app/other.tsx'));
  // A case variant is a different path: it does not select the check.
  assert.deepEqual(skipped(select('App/other.tsx')), ['sql', 'browser', 'npm run check:compliance']);
});

test('deleted files count as changed, including deletions under Flow scripts', () => {
  const root = mkdtempSync(join(tmpdir(), 'rp-flow-delete-'));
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
    for (const path of ['app/gone.tsx', 'Other/Case.tsx', 'docs/keep.md', '.rallypoint/scripts/flow.mjs']) write(path, 'x');
    run(work, 'add', '.');
    run(work, 'commit', '-m', 'base');
    run(work, 'push', 'origin', 'main');
    const git = (args) => run(work, ...args);

    run(work, 'checkout', '-b', 'deleted');
    run(work, 'rm', '-q', 'app/gone.tsx');
    run(work, 'commit', '-m', 'delete ui file');
    let diff = changedFiles(git, 'main');
    assert.deepEqual(diff.files, ['app/gone.tsx']);
    let s = selectChecks(project.checks, project.fullOn, diff.files);
    assert.deepEqual(names(s), ['npm run lint', 'browser', 'npm run check:compliance']);

    run(work, 'checkout', '-q', 'main');
    // Windows cannot hold a line break in a file name, and Git for Windows refuses such an
    // index entry too ("Ignoring path"), so this step only runs elsewhere. The unit tests
    // above cover line breaks in paths on every platform.
    if (process.platform === 'win32') {
      console.log('Skipping the real-repository line-break step on win32: Git for Windows cannot store a path containing a line break.');
    } else {
      run(work, 'checkout', '-b', 'newline');
      // Windows cannot hold a line break in a file name, so this entry is built through
      // git's index and never written to disk (hash-object, then update-index --index-info -z).
      const blob = execFileSync('git', ['hash-object', '-w', '--stdin'], { cwd: work, input: 'x', encoding: 'utf8' }).trim();
      execFileSync('git', ['update-index', '--add', '-z', '--index-info'], {
        cwd: work,
        input: '100644 ' + blob + '\tapp/we\nird.tsx\0',
      });
      write('docs/only.md', 'x');
      run(work, 'add', 'docs/only.md');
      run(work, 'commit', '-m', 'newline in path');
      diff = changedFiles(git, 'main');
      assert.ok(diff.files.includes('app/we\nird.tsx'), 'git reports the path with its line break');
      s = selectChecks(project.checks, project.fullOn, diff.files);
      assert.deepEqual(skipped(s), []);
      assert.match(s[0].reason, /line break or control character/);
    }

    run(work, 'checkout', '-q', 'main');
    run(work, 'checkout', '-b', 'gate');
    run(work, 'rm', '-q', '.rallypoint/scripts/flow.mjs');
    run(work, 'commit', '-m', 'delete flow script');
    diff = changedFiles(git, 'main');
    assert.deepEqual(diff.files, ['.rallypoint/scripts/flow.mjs']);
    assert.deepEqual(skipped(selectChecks(project.checks, project.fullOn, diff.files)), []);

    run(work, 'checkout', '-q', 'main');
    run(work, 'checkout', '-b', 'case');
    run(work, 'rm', '-q', 'Other/Case.tsx');
    run(work, 'commit', '-m', 'delete case variant');
    diff = changedFiles(git, 'main');
    assert.deepEqual(diff.files, ['Other/Case.tsx']);
    assert.deepEqual(skipped(selectChecks(project.checks, project.fullOn, diff.files)), ['sql', 'browser', 'npm run check:compliance']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('globs that can never match a file are refused', () => {
  assert.throws(() => matchesGlob('./app/**', 'app/a.tsx'), /must not start with "\.\/"/);
  assert.throws(() => matchesGlob('app/', 'app/a.tsx'), /must not end with "\/"/);
  assert.throws(() => config([{ run: 'x', paths: ['./app/**'] }]), /must not start with "\.\/"/);
  assert.throws(() => config([{ run: 'x', paths: ['app/'] }]), /must not end with "\/"/);
});

test('a NUL-separated diff that does not end in NUL runs every check', () => {
  const diff = changedFiles((args) => {
    if (args[0] === 'merge-base') return 'a'.repeat(40);
    if (args[0] === 'diff') return 'app/page.tsx';
    return '';
  }, 'main');
  assert.match(diff.error, /does not end in NUL/);
  assert.deepEqual(
    skipped(selectChecks(project.checks, project.fullOn, diff.error ? null : diff.files, diff.error)),
    [],
  );
});

test('a leading-tab path through the real git runner runs every check', () => {
  if (process.platform === 'win32') {
    // Git for Windows prints "Ignoring path" and drops a leading tab, so the
    // fixture cannot be committed there. The selection rule is still checked.
    const selected = selectChecks(project.checks, project.fullOn, ['\tleading.tsx']);
    assert.deepEqual(skipped(selected), []);
    console.log('Skipping the real-repository leading-tab step on win32: Git for Windows ignores a path that starts with a tab.');
    return;
  }
  const root = mkdtempSync(join(tmpdir(), 'rp-flow-tab-'));
  try {
    const origin = join(root, 'origin.git');
    const work = join(root, 'work');
    const run = (cwd, ...args) =>
      execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', ...args], {
        cwd,
        encoding: 'utf8',
      });
    mkdirSync(origin);
    run(origin, 'init', '--bare', '-b', 'main');
    mkdirSync(work);
    run(work, 'init', '-b', 'main');
    run(work, 'remote', 'add', 'origin', origin);
    writeFileSync(join(work, 'docs-keep.md'), 'x');
    run(work, 'add', '.');
    run(work, 'commit', '-m', 'base');
    run(work, 'push', 'origin', 'main');
    run(work, 'checkout', '-b', 'tabbed');
    const blob = execFileSync('git', ['hash-object', '-w', '--stdin'], {
      cwd: work,
      input: 'x',
      encoding: 'utf8',
    }).trim();
    execFileSync('git', ['update-index', '--add', '-z', '--index-info'], {
      cwd: work,
      input: `100644 ${blob}\t\tleading.tsx\0`,
    });
    run(work, 'commit', '-m', 'leading tab');
    const diff = changedFiles((args) => runGit(args, { cwd: work }), 'main');
    assert.equal(diff.error, undefined);
    assert.ok(diff.files.includes('\tleading.tsx'), 'the leading tab survived the real git runner');
    const selected = selectChecks(project.checks, project.fullOn, diff.files);
    assert.deepEqual(skipped(selected), []);
    assert.match(selected[0].reason, /control character/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
