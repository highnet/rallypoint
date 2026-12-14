import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { dirname, join, resolve } from "node:path";

execFileSync(process.execPath, ["--test", resolve("scripts/test-flow-verdict.mjs")], { stdio: "inherit" });

const cwd = mkdtempSync(join(tmpdir(), "rp-flow-"));
const cli = resolve("packages/cli/bin/rallypoint.mjs");
const fake = join(cwd, "github.mjs");
const merged = join(cwd, "merged");
const run = (args, code = 0, scenario = "") => {
  const result = spawnSync(process.execPath, [cli, ...args.split(" ")], {
    cwd, encoding: "utf8", env: { ...process.env, RALLYPOINT_GH_SCRIPT: fake, RALLYPOINT_TRANSPORT: "gh", scenario },
  });
  assert.equal(result.status, code, args + ": " + result.stderr + result.stdout);
  return result.stdout;
};
const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

try {
  run("add flow --dry-run");
  assert(!existsSync(join(cwd, ".rallypoint")));
  run("add flow");
  // An older Loop installation does not yet have Flow's new helper.
  const verdictHelper = join(cwd, ".rallypoint/scripts/lib/flow-verdict.mjs");
  rmSync(verdictHelper);
  run("add flow");
  assert(existsSync(verdictHelper), "Flow installs its helper over an existing Loop");
  assert.match(run("mode"), /mode: flow/);
  run("mode swarm", 1);
  writeFileSync(join(cwd, "package.json"), JSON.stringify({ dependencies: { next: "16" } }));
  run("add flow-ui");
  const { signals } = await import(pathToFileURL(join(cwd, "app/_rallypoint/delivery.ts")).href);
  const marker = (verdict, reviewer, head, issued, extra = "") => ({
    commit_id: "abc",
    body: `<!-- rallypoint-review\nverdict: ${verdict}\nreviewer: ${reviewer}\nhead: ${head}\nissued: ${issued}\n${extra}-->`,
  });
  const status = (...reviews) => signals("abc", [], reviews, "github-user", ["worker"]).review;
  const approval = marker("approve", "independent", "abc", "approve-1");
  const dissent = marker("request-changes", "other", "abc", "change-1");
  assert.equal(status(approval), "Approved");
  assert.equal(status(marker("approve", "worker", "abc", "self")), "Awaiting review");
  assert.equal(status(marker("approve", "independent", "old", "stale")), "Awaiting review");
  assert.equal(status({ ...approval, body: approval.body + approval.body }), "Awaiting review");
  assert.equal(status(dissent, approval), "Changes requested");
  assert.equal(status(dissent, marker("approve", "independent", "abc", "ok", "supersedes: change-1\n")), "Approved");
  // A scoped result adds detail lines under the status line; the dashboard still reads the status.
  const scopedResult = (status) => ({ user: { login: "github-user" }, body: "Rallypoint Flow · " + status + " · abc\n\nScope: 1 of 2 checks selected." });
  assert.equal(signals("abc", [scopedResult("Passed")], [], "github-user", []).checks, "Passed");
  assert.equal(signals("abc", [{ ...scopedResult("Passed"), body: "Rallypoint Flow · Passed · abc" }, scopedResult("Failed")], [], "github-user", []).checks, "Failed");
  const dashboard = join(cwd, "app/_rallypoint/dashboard.tsx");
  const shared = readFileSync(dashboard, "utf8");
  run("mode classic --dry-run");
  assert.match(run("mode"), /mode: flow/);
  run("add swarm");
  run("add swarm-ui");
  assert.equal(readFileSync(dashboard, "utf8"), shared);
  assert.match(readFileSync(join(cwd, "app/swarm/page.tsx"), "utf8"), /FlowFleet/);
  assert.match(run("mode"), /mode: swarm/);
  const settings = join(cwd, ".rallypoint/swarm.json");
  const config = readFileSync(settings, "utf8") + "\n";
  writeFileSync(settings, config);
  run("mode classic");
  run("flow next --once", 2);
  run("mode flow");
  run("swarm next", 2);
  run("mode swarm");
  run("mode flow");
  assert.equal(readFileSync(settings, "utf8"), config);

  writeFileSync(fake, `
    import { existsSync, writeFileSync } from 'node:fs';
    import { execFileSync } from 'node:child_process';
    const a = process.argv.slice(2);
    const scenario = process.env.scenario;
    const cmd = a.slice(0,2).join(' ');
    const head = execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
    const pull = {number:2, headRefOid:head, headRefName:'agent/1-fix', baseRefName:'main',
      state:existsSync('merged')?'MERGED':'OPEN', labels:[], isDraft:false,
      mergeable:'MERGEABLE', mergeStateStatus:'CLEAN', body:'Closes #1',
      statusCheckRollup:scenario === 'pending' ? [{status:'IN_PROGRESS'}] : []};
    const print = x => console.log(JSON.stringify(x));
    if(a[0]==='--version') console.log('fake');
    else if(cmd==='repo view') print({nameWithOwner:'test/repo'});
    else if(cmd==='pr list') print([pull]);
    else if(cmd==='pr view') print(pull);
    else if(cmd==='issue view') print({comments:[{body:'Claimed by Rallypoint agent '+String.fromCharCode(96)+'owner'+String.fromCharCode(96)+'.'}]});
    else if(cmd==='issue comment') writeFileSync('last-report',a.at(-1));
    else if(a[0]==='api' && a.at(-1).endsWith('/reviews')){
      const sha=scenario==='stale'?'old':head;
      print([{commit_id:sha,body:['<!-- rallypoint-review','verdict: '+(scenario==='changes'?'request-changes':'approve'),
        'head: '+sha, 'reviewer: '+(scenario==='self'?'owner':'other'), 'issued: example','-->','fix this'].join('\\n')}]);
    } else if(cmd==='pr merge') writeFileSync('merged',JSON.stringify(a));
    else throw Error('unexpected command '+cmd);
  `);
  writeFileSync(join(cwd, ".rallypoint/flow.json"), JSON.stringify({
    checks: ['node -e "process.exit(process.env.scenario === \'failed\' ? 1 : 0)"'], timeoutSeconds: 30,
  }));
  git("init", "-b", "agent/1-fix");
  git("add", ".");
  git("-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-m", "fixture");
  const watch = "flow watch --pr 2 --once";
  assert.match(run("flow next --once", 0, "stale"), /Review PR #2/);
  run(watch, 4, "pending");
  run(watch, 4, "stale");
  run(watch, 2, "self");
  run(watch, 2, "failed");
  assert.match(run(watch, 3, "changes"), /fix this/);
  assert(!existsSync(merged));
  run(watch);
  assert.deepEqual(JSON.parse(readFileSync(merged, "utf8")), ["pr","merge","2","--merge","--match-head-commit",git("rev-parse","HEAD")]);

  // Change-scoped checks: only the checks the diff selects run, and the result names the skipped ones.
  rmSync(merged);
  const bare = join(cwd, "origin.git");
  git("init", "--bare", "-b", "main", bare);
  git("remote", "add", "origin", bare);
  const commit = (message, ...files) => {
    for (const file of files) {
      mkdirSync(dirname(join(cwd, file)), { recursive: true });
      if (file !== ".rallypoint/flow.json") writeFileSync(join(cwd, file), message);
    }
    git("add", ...files);
    git("-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-m", message);
  };
  const scoped = (checks) => {
    writeFileSync(join(cwd, ".rallypoint/flow.json"), JSON.stringify({ checks, fullOn: ["package.json"], timeoutSeconds: 30 }));
    commit("scoped checks", ".rallypoint/flow.json");
    git("push", "origin", "HEAD:main");
  };
  const failing = 'node -e "process.exit(1)"';
  scoped(["node -e 0", { name: "browser", run: failing, paths: ["app/**"] }]);
  commit("docs only", "docs/guide.md");
  const docsOnly = run(watch);
  assert.match(docsOnly, /RUN\s+node -e 0 \(always runs\)/);
  assert.match(docsOnly, /SKIPPED browser \(no changed file matches app\/\*\*\)/);
  assert.match(docsOnly, /Flow checks SKIPPED \(not run, not counted as passed\): browser\./);
  const recorded = readFileSync(join(cwd, "last-report"), "utf8");
  assert.match(recorded, /^Rallypoint Flow · Passed · [0-9a-f]{40}\n\nScope: 1 of 2 checks selected\./);
  assert.match(recorded, /- SKIPPED \(not run, not counted as passed\): browser/);
  assert(existsSync(merged), "a green scoped run still merges after independent review");
  rmSync(merged);
  commit("ui change", "app/page.tsx");
  run(watch, 2);
  assert.match(readFileSync(join(cwd, "last-report"), "utf8"), /^Rallypoint Flow · Failed · [0-9a-f]{40}\n\nScope: 2 of 2 checks selected\.[\s\S]*- FAILED: browser \(changed app\/page\.tsx\)/);
  assert(!existsSync(merged));
  commit("lockfile", "package.json");
  assert.match(readFileSync(join(cwd, ".rallypoint/flow.json"), "utf8"), /fullOn/);
  run(watch, 2);
  assert.match(readFileSync(join(cwd, "last-report"), "utf8"), /fullOn matched \(package\.json\)/);
  // No origin branch to diff against: every check runs.
  git("remote", "remove", "origin");
  commit("no origin", "docs/other.md");
  const blind = run(watch, 2);
  assert.match(blind, /could not compute the diff/);
  assert.match(readFileSync(join(cwd, "last-report"), "utf8"), /Scope: 2 of 2 checks selected\./);

  // A plain-string configuration posts exactly the old one-line comment, with no scope detail.
  writeFileSync(join(cwd, ".rallypoint/flow.json"), JSON.stringify({ checks: ["node -e 0"], timeoutSeconds: 30 }));
  commit("plain checks", ".rallypoint/flow.json", "docs/plain.md");
  run(watch, 0);
  assert.equal(readFileSync(join(cwd, "last-report"), "utf8"), "Rallypoint Flow · Passed · " + git("rev-parse", "HEAD"));
  writeFileSync(join(cwd, ".rallypoint/flow.json"), JSON.stringify({ checks: ['node -e "process.exit(1)"'], timeoutSeconds: 30 }));
  rmSync(merged, { force: true });
  commit("plain failing check", ".rallypoint/flow.json");
  run(watch, 2);
  assert.equal(readFileSync(join(cwd, "last-report"), "utf8"), "Rallypoint Flow · Failed · " + git("rev-parse", "HEAD"));
  console.log("Flow smoke tests passed.");
} finally {
  rmSync(cwd, { force: true, recursive: true });
}
