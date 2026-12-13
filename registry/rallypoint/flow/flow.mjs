#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { gh, git, loadConfig, checkPullRequest } from "./lib/gh.mjs";
import { parseVerdicts } from "./verdicts.mjs";
import { flowVerdict, isFlowApproval } from "./lib/flow-verdict.mjs";
import { changedFiles, parseFlowConfig, selectChecks, summarize } from "./lib/flow-checks.mjs";

const args = process.argv.slice(2);
const path = name => fileURLToPath(new URL(name, import.meta.url));
const read = name => readFileSync(path(name), "utf8").trim();
const json = (...params) => JSON.parse(gh(...params));
const requireFlow = () => {
  if (read("../mode") !== "flow") throw Error("Flow inactive. Run rallypoint mode flow.");
};
const fields = "number,headRefName,headRefOid,baseRefName,state,isDraft,labels";
const view = pr => json("pr", "view", pr, "--json", fields + ",mergeable,mergeStateStatus,statusCheckRollup");
const currentVerdict = (repo, pull) => {
  const reviews = json("api", "--paginate", `repos/${repo}/pulls/${pull.number}/reviews`).flat();
  const exact = parseVerdicts(reviews.map(r => ({
    body: r.body, submittedAt: r.submitted_at, commitId: r.commit_id,
  }))).filter(v => v.sha === pull.headRefOid).at(-1);
  const verdict = flowVerdict(exact, () => checkPullRequest(Number(pull.number)));
  return { verdict, note: exact ? reviews.find(r => r.body?.includes(exact.issued))?.body : verdict?.note };
};

function eligible(pull, config) {
  const labels = config.labels;
  return pull.state === "OPEN" && !pull.isDraft &&
    pull.baseRefName === config.integrationBranch &&
    pull.headRefName.startsWith(config.branchPrefix) &&
    /^\d+-/.test(pull.headRefName.slice(config.branchPrefix.length)) &&
    !pull.labels.some(l => [labels.human, labels.blocked, labels.deferred, labels.improvement].includes(l.name));
}

function assertHead(pr, config, head) {
  requireFlow();
  const pull = view(pr);
  if (!eligible(pull, config) || pull.headRefOid !== head ||
      git("branch", "--show-current") !== pull.headRefName || git("rev-parse", "HEAD") !== head ||
      git("status", "--porcelain", "--untracked-files=no")) {
    throw Error("PR, branch, hold or checkout changed. Verify the pushed revision and restart.");
  }
  return pull;
}

function green(pull) {
  if (pull.mergeable === "CONFLICTING") throw Error("Resolve the merge conflict and push again.");
  for (const check of pull.statusCheckRollup) {
    const status = check.context ? check.state : check.status === "COMPLETED" ? check.conclusion : check.status;
    if (["QUEUED", "IN_PROGRESS", "PENDING", "WAITING", "REQUESTED"].includes(status)) return false;
    if (!["SUCCESS", "NEUTRAL", "SKIPPED"].includes(status)) {
      throw Error(`${check.name ?? check.context}: ${status}. Inspect before retrying.`);
    }
  }
  return pull.mergeable === "MERGEABLE" && pull.mergeStateStatus === "CLEAN";
}

const option = name => args.includes(name) ? args[args.indexOf(name) + 1] : undefined;

function signal(repo, kind, ref, agent, role, activity) {
  if (!/^[1-9]\d*$/.test(ref) || !agent || !/^[\w.-]{1,100}$/.test(agent) ||
      !["worker", "reviewer"].includes(role) || !activity || /[\r\n]/.test(activity) || activity.length > 180)
    throw Error("Use signal --issue N or --pr N --agent-id ID --role worker|reviewer --note TEXT");
  const marker = `<!-- rallypoint-flow ${role} ${agent} ${kind} -->`;
  const route = `repos/${repo}/issues`;
  const login = json("api", "user").login;
  const comments = json("api", "--paginate", `${route}/${ref}/comments`).flat();
  const prior = comments.find(c => login && c.user?.login === login && c.body?.startsWith(marker + "\n"));
  const body = `${marker}\n${activity}\n\nFlow · ${role} · ${agent} · ${new Date().toISOString()}`;
  gh("api", "--method", prior ? "PATCH" : "POST",
    prior ? `${route}/comments/${prior.id}` : `${route}/${ref}/comments`, "-f", `body=${body}`);
}

function validate(pr, head, config) {
  const flow = parseFlowConfig(JSON.parse(read("../flow.json")));
  // A plain list of commands behaves exactly as before: no diff, nothing skipped.
  let selection;
  if (!flow.scoped) selection = flow.checks.map(({ name, run }) => ({ name, run, selected: true, reason: "always runs" }));
  else {
    const diff = changedFiles(args => git(...args), config.integrationBranch);
    selection = selectChecks(flow.checks, flow.fullOn, diff.error ? null : diff.files, diff.error);
    console.log(diff.error
      ? "Flow could not compute the diff (" + diff.error + "). Every check will run."
      : "Flow diff: " + diff.files.length + " changed file(s) against merge-base " + diff.base.slice(0, 12) + ".");
  }
  selection.forEach((check, index) =>
    console.log("Flow check " + (index + 1) + "/" + selection.length + " " + (check.selected ? "RUN    " : "SKIPPED") + " " + check.name + " (" + check.reason + ")"));
  const results = new Map();
  const publish = (status, ended = false) => gh("issue", "comment", pr, "--body",
    "Rallypoint Flow · " + status + " · " + head + (flow.scoped ? "\n\n" + summarize(selection, results, ended) : ""));
  publish("Running");
  for (const check of selection.filter(check => check.selected)) {
    const result = spawnSync(check.run, { shell: true, stdio: "inherit", timeout: flow.timeoutSeconds * 1000 });
    if (result.status !== 0) {
      results.set(check.name, "FAILED");
      publish("Failed", true);
      throw Error("Local check failed: " + check.run + ". Fix it in this session.");
    }
    results.set(check.name, "passed");
  }
  publish("Passed", true);
  const skipped = selection.filter(check => !check.selected);
  console.log("Flow checks passed: " + [...results.keys()].join(", ") + ".");
  if (skipped.length) console.log("Flow checks SKIPPED (not run, not counted as passed): " + skipped.map(check => check.name).join(", ") + ".");
}

function integration(pr, head, config) {
  if (!config.integrationCheck) return;
  const output = execFileSync(process.execPath, [path("integration-check.mjs"), "--pr", pr, "--json", "--no-hand-off"], { encoding: "utf8" });
  const result = JSON.parse(output.trim().split("\n").at(-1));
  if (result.result !== "pass" || result.head !== head || result.branch !== config.integrationBranch)
    throw Error("Integration check did not verify this revision.");
  return result.integration;
}

async function run() {
  const [action] = args;
  const pr = args.includes("--pr") ? args[args.indexOf("--pr") + 1] : "";
  if (!["watch", "next", "signal"].includes(action) || (action === "watch" && !/^[1-9]\d*$/.test(pr))) {
    console.log("Usage: rallypoint flow next | rallypoint flow watch --pr N [--once] | signal --issue N --agent-id ID --note TEXT");
    return action === "--help" || action === "help" ? 0 : 1;
  }
  requireFlow();
  const config = loadConfig();
  const repo = json("repo", "view", "--json", "nameWithOwner").nameWithOwner;
  if (action === "signal") {
    signal(repo, pr ? "pr" : "issue", pr || option("--issue"), option("--agent-id"), option("--role") ?? "worker", option("--note"));
    return 0;
  }
  const head = git("rev-parse", "HEAD");
  if (action === "watch") {
    assertHead(pr, config, head);
    validate(pr, head, config);
  }
  const deadline = Date.now() + 3600000;
  do {
    requireFlow();
    if (action === "next") {
      const pulls = json("pr", "list", "--base", config.integrationBranch, "--state", "open", "--limit", "100", "--json", fields);
      for (const pull of pulls.reverse()) {
        if (eligible(pull, config) && !currentVerdict(repo, pull).verdict) {
          console.log(`Review PR #${pull.number} at ${pull.headRefOid}. Follow .rallypoint/roles/reviewer.md.`);
          return 0;
        }
      }
    } else {
      const pull = assertHead(pr, config, head);
      const { verdict, note } = currentVerdict(repo, pull);
      if (verdict?.verdict === "request-changes") {
        console.log(note);
        return 3;
      }
      if (verdict?.verdict === "hold") throw Error(note);
      if (green(pull) && verdict?.verdict === "approve") {
        const approve = () => {
          const result = checkPullRequest(Number(pr));
          if (!isFlowApproval(result.code)) throw Error(result.output || "Independent approval missing.");
        };
        approve();
        const tip = integration(pr, head, config);
        if (tip) approve();
        const final = assertHead(pr, config, head);
        if (!green(final) || final.labels.some(l => l.name === config.labels.changesRequested))
          throw Error("Gates changed. Recheck before retrying.");
        const merge = ["pr", "merge", pr, "--merge", "--match-head-commit", head];
        if (config.integrationCheck) {
          if (!tip || json("api", `repos/${repo}/git/ref/heads/${config.integrationBranch}`).object.sha !== tip)
            throw Error("Integration tip moved. Recheck the combination.");
          merge.push("--body", `Integration-Verified: ${config.integrationBranch}@${tip}`);
        }
        requireFlow();
        gh(...merge);
        if (view(pr).state !== "MERGED") throw Error("Merge requested but not confirmed. Inspect the PR.");
        console.log(`Merged #${pr} at ${head}. Run the post-merge cleanup in FLOW.md.`);
        return 0;
      }
    }
    if (args.includes("--once")) break;
    await sleep(15000);
  } while (Date.now() < deadline);
  console.log("Waiting for eligible work, independent review or checks.");
  return 4;
}

try { process.exitCode = await run(); }
catch (error) { console.error(error.message); process.exitCode = 2; }
