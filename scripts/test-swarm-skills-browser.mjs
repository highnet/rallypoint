import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const source = fileURLToPath(new URL("../registry/rallypoint/swarm-ui/", import.meta.url));
const fixture = await mkdtemp(join(tmpdir(), "rallypoint-skills-browser-"));
const roleCommands = {
  agent: "next",
  conductor: "status",
  strategist: "next --only planner",
  steward: "next --only improver",
  genesis: "doctor",
};
const skillPath = (role) => `.rallypoint/swarm/skills/swarm-${role}.md`;
const projectSkillDir = ".agents/skills/project-checks";
const projectSkillPath = `${projectSkillDir}/SKILL.md`;
const projectSkillText = "# Project checks";
const sourceText = "# Fixture skill\n\nFollow the installed role.";
let conceptState = "recorded";
let privateMode = false;
let resultsState = "recorded";
let operationsState = "recorded";
const now = Date.now();
const ago = (minutes) => new Date(now - minutes * 60_000).toISOString();
const activeSession = {
  id: "active", agent: "fixture-worker", role: "worker", target: "main", issue: 45, pr: null,
  status: "working", summary: null, started_at: ago(7), last_seen_at: ago(1), ended_at: null,
};
const silentSession = { ...activeSession, id: "silent", agent: "fixture-silent", started_at: ago(30), last_seen_at: ago(20) };
const records = [
  { id: 21, thread_id: null, session_id: "active", author: "fixture-worker", kind: "question", ref: "#45", topic: "Which checks should run?", body: "Please confirm the affected checks.", created_at: ago(5) },
  { id: 22, thread_id: null, session_id: "silent", author: "fixture-silent", kind: "note", ref: null, topic: "Notes on the queue", body: "The queue is ready.", created_at: ago(4) },
  { id: 23, thread_id: 22, session_id: "active", author: "fixture-worker", kind: "answer", ref: null, topic: null, body: "Acknowledged.", created_at: ago(3) },
];
const version = {
  id: 11, target: "main", version: "v1.2.3", score: 9, pr: 43,
  commit_sha: "23456789", notes: "Consolidated the checks.", created_at: "2026-05-03T00:00:00Z",
};
const story = {
  id: 13, target: "main", version: "v1.2.3", milestone: "record", score: 9, pr: 43,
  headline: "The checks run in one pass and the score reaches 9",
  dek: "Consolidating the checks gave the best score yet.",
  body: "## What happened\n\nThe checks now run **once**.\n\n## The evidence\n\n- score 9 on #43",
  created_at: "2026-05-05T00:00:00Z",
};
const burial = {
  id: 12, target: "main", idea: "Precompute on every request", issue: 44, pr: null,
  concept: "reuse-work", reason: "Extra work per request", lesson: "Cache between requests.",
  numbers: { checks: "3 of 4" }, created_at: "2026-05-04T00:00:00Z",
};
const mock = createServer((request, response) => {
  const { pathname, searchParams } = new URL(request.url, "http://localhost");
  response.setHeader("content-type", "application/json");
  if (pathname === "/repos/fixture/project") {
    response.end(JSON.stringify({ default_branch: "trunk" }));
  } else if (pathname === "/repos/fixture/project/issues") {
    response.end(JSON.stringify([{
      number: 45, title: "Check the fixture task", html_url: "https://example.com/issue/45",
      state: "open", labels: [{ name: "target:main", color: "1d76db" }],
      updated_at: ago(2), created_at: ago(25), closed_at: null,
    }]));
  } else if (pathname.endsWith("/swarm_settings")) {
    response.end(JSON.stringify([{ key: "visibility", value: privateMode ? "private" : "public" }]));
  } else if (pathname.endsWith("/swarm_concepts")) {
    if (conceptState === "unavailable") {
      response.statusCode = 503;
      response.end(JSON.stringify({ message: "Fixture outage" }));
      return;
    }
    if (conceptState === "empty") {
      response.end("[]");
      return;
    }
    response.end(JSON.stringify([
      { id: "reuse-work", name: "Reuse work", description: "Cache an intermediate result between steps.", created_at: "2026-05-01T00:00:00Z" },
      { id: "try-a-smaller-change", name: "Try a smaller change", description: null, created_at: "2026-05-01T00:00:00Z" },
    ]));
  } else if (pathname.endsWith("/swarm_concept_trials")) {
    response.end(JSON.stringify([
      { id: 1, concept_id: "reuse-work", target: "main", outcome: "gained", delta: 4, ref: "#42", created_at: "2026-05-02T00:00:00Z" },
    ]));
  } else if (pathname.endsWith("/swarm_news")) {
    if (resultsState === "unavailable") {
      response.statusCode = 503;
      response.end(JSON.stringify({ message: "Fixture results outage" }));
    } else {
      response.end(JSON.stringify(resultsState === "empty" ? [] : [story]));
    }
  } else if (pathname.endsWith("/swarm_versions") || pathname.endsWith("/swarm_buried")) {
    if (resultsState === "unavailable") {
      response.statusCode = 503;
      response.end(JSON.stringify({ message: "Fixture results outage" }));
    } else {
      response.end(JSON.stringify(resultsState === "empty" ? [] : [
        pathname.endsWith("/swarm_versions") ? version : burial,
      ]));
    }
  } else if (pathname.endsWith("/swarm_fleet")) {
    if (resultsState === "unavailable" || operationsState === "unavailable") {
      response.statusCode = 503;
      response.end(JSON.stringify({ message: "Fixture fleet outage" }));
    } else {
      response.end(JSON.stringify(operationsState === "empty" ? [] : [
        { ...activeSession, latest_note: "Checking the generated app.", latest_note_at: ago(1) },
      ]));
    }
  } else if (pathname.endsWith("/swarm_sessions")) {
    const candidates = searchParams.has("last_seen_at") ? [silentSession] : [activeSession, silentSession];
    response.setHeader("content-range", "0-1/2");
    response.end(JSON.stringify(operationsState === "empty" ? [] : candidates));
  } else if (pathname.endsWith("/swarm_progress")) {
    response.end(JSON.stringify([{ id: 1, session_id: "active", note: "Checking the generated app.", created_at: ago(1) }]));
  } else if (pathname.endsWith("/swarm_retros")) {
    response.end(JSON.stringify([{ id: 1, session_id: "active", went_well: "Checks were clear.", friction: "None", suggestion: "Keep the fixture.", created_at: ago(1) }]));
  } else if (pathname.endsWith("/swarm_messages")) {
    if (operationsState === "unavailable") {
      response.statusCode = 503;
      response.end(JSON.stringify({ message: "Fixture messages outage" }));
    } else {
      const messageId = searchParams.get("id");
      const parents = searchParams.get("thread_id")?.match(/\d+/g);
      response.end(JSON.stringify(operationsState === "empty" ? [] : records.filter((row) =>
        (!messageId || messageId === `eq.${row.id}`) && (!parents || parents.includes(String(row.thread_id)))
      )));
    }
  } else if (pathname === "/repos/fixture/project/contents/.agents/skills") {
    response.end(JSON.stringify([
      { name: "project-checks", path: projectSkillDir, type: "dir" },
      { name: "swarm-agent", path: ".agents/skills/swarm-agent", type: "dir" },
    ]));
  } else if (pathname.endsWith(`/${projectSkillDir}`)) {
    response.end(JSON.stringify([
      { name: "SKILL.md", path: projectSkillPath, type: "file", html_url: "https://example.com/project-checks" },
    ]));
  } else if (pathname.endsWith(`/${projectSkillPath}`)) {
    response.end(projectSkillText);
  } else if (pathname.endsWith("/swarm/skills")) {
    response.end(JSON.stringify(Object.keys(roleCommands).map((role) => ({
      name: `swarm-${role}.md`,
      path: skillPath(role),
      type: "file",
      html_url: `https://example.com/${role}`,
    }))));
  } else if (pathname.endsWith(skillPath("agent"))) {
    response.end(sourceText);
  } else {
    response.end("[]");
  }
});

let browser;
let server;
try {
  await cp(join(source, "standalone"), fixture, { recursive: true });
  await cp(join(source, "app/swarm"), join(fixture, "app/swarm"), { recursive: true });
  const registry = JSON.parse(await readFile(new URL("../registry/manifest.json", import.meta.url), "utf8"));
  const standalone = registry.items.find((item) => item.name === "swarm-dashboard");
  const shared = standalone.files.filter((file) => file.target.startsWith("swarm-ui/app/_rallypoint/"));
  await mkdir(join(fixture, "app/_rallypoint"), { recursive: true });
  for (const file of shared) {
    await cp(join(source, "..", file.source), join(fixture, file.target.slice("swarm-ui/".length)));
  }
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  execFileSync(npm, ["install", "--no-audit", "--no-fund"], {
    cwd: fixture,
    shell: process.platform === "win32",
    stdio: "inherit",
  });
  mock.listen(0, "127.0.0.1");
  await once(mock, "listening");
  const mockUrl = `http://127.0.0.1:${mock.address().port}`;
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--webpack", "--hostname", "127.0.0.1", "--port", "0"], {
    cwd: fixture,
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: "1",
      RALLYPOINT_GITHUB_TOKEN: "",
      RALLYPOINT_GITHUB_REPO: "fixture/project",
      RALLYPOINT_GITHUB_API_URL: mockUrl,
      NEXT_PUBLIC_RALLYPOINT_SUPABASE_URL: mockUrl,
      NEXT_PUBLIC_RALLYPOINT_SUPABASE_KEY: "sb_publishable_fixture",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const origin = await new Promise((resolve, reject) => {
    let output = "";
    server.stdout.on("data", (chunk) => {
      process.stdout.write(chunk);
      output += chunk;
      const match = output.match(/Local:\s+(http:\/\/127\.0\.0\.1:\d+)/);
      if (match) resolve(match[1]);
    });
    server.once("error", reject);
    server.once("exit", (code) => reject(new Error(`Next exited with code ${code}`)));
  });

  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
  const context = await browser.newContext({
    permissions: ["clipboard-read", "clipboard-write"],
    reducedMotion: "reduce",
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await page.goto(`${origin}/swarm/skills`);
  const projectSkill = page.getByRole("link", { name: "project-checks", exact: true });
  await projectSkill.waitFor();
  assert.equal(await page.getByRole("button", { name: /^Copy prompt:/ }).count(), 0);
  assert.equal(await page.getByRole("link", { name: /swarm-agent/ }).count(), 0);
  await projectSkill.click();
  const projectCopy = page.getByRole("button", { name: `Copy source: ${projectSkillPath}` });
  await projectCopy.press("Enter");
  await projectCopy.locator("xpath=..").getByRole("status").filter({ hasText: "Copied to the clipboard." }).waitFor({ state: "attached" });
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), projectSkillText);

  await page.goto(`${origin}/swarm/protocol`);
  await page.getByRole("heading", { name: "Start a session" }).waitFor();
  assert.equal(await projectSkill.count(), 0);
  const buttons = page.getByRole("button", { name: /^Copy prompt:/ });
  assert.equal(await buttons.count(), 7);
  const seen = new Set();
  for (const button of await buttons.all()) {
    const card = button.locator("xpath=ancestor::li[1]");
    const displayed = await card.locator("pre").textContent();
    const role = displayed.match(/Read and follow `.rallypoint\/swarm\/skills\/swarm-(\w+)\.md`/)?.[1];
    assert.ok(Object.hasOwn(roleCommands, role));
    const target = displayed.includes("Target: main");
    const review = displayed.includes("--only merger,reviewer");
    seen.add(target ? "agent/main" : review ? "review-queue" : role);
    assert.match(displayed, /^Repository: fixture\/project\nDefault branch: trunk\n/);
    assert.ok(displayed.includes(`swarm.mjs ${roleCommands[role]}${target ? " main" : ""}`));
    assert.match(displayed, /progress/i);
    assert.match(displayed, /retro/i);
    await button.press("Enter");
    await card.getByRole("status").filter({ hasText: "Copied to the clipboard." }).waitFor({ state: "attached" });
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), displayed);
  }
  assert.deepEqual(seen, new Set([...Object.keys(roleCommands), "agent/main", "review-queue"]));

  await page.getByRole("link", { name: "swarm-agent.md", exact: true }).click();
  const sourceButton = page.getByRole("button", { name: /^Copy source:/ });
  await sourceButton.click();
  await sourceButton.locator("xpath=..").getByRole("status").filter({ hasText: "Copied to the clipboard." }).waitFor({ state: "attached" });
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), sourceText);

  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, "writeText", { value: () => Promise.reject(new Error("Denied")) });
    document.execCommand = () => false;
  });
  const first = buttons.first();
  await first.press("Enter");
  const card = first.locator("xpath=ancestor::li[1]");
  await card.getByRole("status").filter({ hasText: "The clipboard is unavailable." }).waitFor({ state: "attached" });
  assert.equal(await page.evaluate(() => getSelection().toString()), await card.locator("pre").textContent());
  assert.equal(await first.evaluate((button) => document.activeElement === button), true);

  const require = createRequire(import.meta.url);
  await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
  const assertAccessible = async () => {
    const violations = await page.evaluate(async () => (
      (await window.axe.run()).violations
        .filter(({ impact }) => impact === "critical" || impact === "serious")
        .map(({ id }) => id)
    ));
    assert.deepEqual(violations, []);
  };
  await assertAccessible();
  console.log("Verified repository skill source, all seven Protocol prompts, raw source, keyboard, denied clipboard and mobile accessibility.");

  for (const route of ["how-it-works", "protocol", "concepts", "skills"]) {
    await page.goto(`${origin}/swarm/${route}`);
    const contents = page.getByRole("navigation", { name: "On this page" });
    await contents.waitFor();
    for (const link of await contents.getByRole("link").all()) {
      const fragment = await link.getAttribute("href");
      assert.equal(await page.locator(fragment).count(), 1, `${route} renders the ${fragment} anchor`);
    }
    await contents.getByRole("link").first().press("Enter");
    await page.waitForURL(`${origin}/swarm/${route}#*`);
    await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
    await assertAccessible();

    if (route === "how-it-works") {
      await page.getByRole("heading", { name: "Filed", exact: true }).waitFor();
      assert.equal(await page.getByRole("link", { name: "Start an agent" }).getAttribute("href"), "/swarm/protocol#prompts");
    } else if (route === "protocol") {
      const conductor = page.getByRole("button", { name: "Copy prompt: Run the swarm conductor" });
      await conductor.press("Enter");
      await conductor.locator("xpath=..").getByRole("status").filter({ hasText: "Copied to the clipboard." }).waitFor({ state: "attached" });
      assert.match(await page.evaluate(() => navigator.clipboard.readText()), /Repository: fixture\/project[\s\S]*swarm-conductor\.md/);
      await page.getByText("No protocol changes yet.", { exact: false }).waitFor();
      const builder = page.getByRole("region", { name: "Leave it running" });
      await builder.getByLabel("Loop", { exact: true }).selectOption("builder");
      await builder.getByLabel("Pace").selectOption("10m");
      await builder.getByLabel("Session budget").selectOption("12");
      const loop = builder.getByRole("button", { name: "Copy the loop prompt" });
      await loop.press("Enter");
      await builder.getByRole("status").filter({ hasText: "Copied to the clipboard." }).waitFor({ state: "attached" });
      const loopPrompt = await builder.locator("pre").textContent();
      assert.match(loopPrompt, /^\/loop 10m[^\n]*\nRepository: fixture\/project\nDefault branch: trunk/);
      assert.match(loopPrompt, /dispatch only worker and fixer/);
      assert.match(loopPrompt, /stop dispatching after 12 sessions total/);
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), loopPrompt);
    } else if (route === "concepts") {
      await page.getByRole("link", { name: "Reuse work", exact: true }).press("Enter");
      await page.waitForURL(`${origin}/swarm/concepts#concept-evidence-reuse-work`);
      await page.locator("summary").filter({ hasText: "1 trial" }).press("Enter");
      assert.match(await page.getByRole("link", { name: "#42", exact: true }).getAttribute("href"), /issues\/42$/);
      await page.getByText("No trial evidence recorded yet.").waitFor();
      await assertAccessible();
    }
  }
  conceptState = "empty";
  await page.goto(`${origin}/swarm/concepts`);
  await page.getByText("No concepts yet.", { exact: false }).waitFor();
  conceptState = "unavailable";
  await page.reload();
  await page.getByRole("heading", { name: "Some memory could not be read" }).waitFor();
  await page.getByText("Concepts are unavailable.", { exact: true }).waitFor();
  for (const [route, heading] of [
    ["", "Run summary"],
    ["/news", "News"],
    ["/versions", "Release history"],
    ["/buried", "What the swarm learned"],
  ]) {
    await page.goto(`${origin}/swarm${route}`);
    await page.getByRole("heading", { name: heading, exact: true }).waitFor();
    await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
    await assertAccessible();
  }
  await page.goto(`${origin}/swarm/news`);
  await page.getByRole("link", { name: story.headline, exact: true }).first().press("Enter");
  await page.waitForURL(`${origin}/swarm/news/${story.id}`);
  await page.getByRole("heading", { name: "The evidence", level: 2 }).waitFor();
  await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
  await assertAccessible();
  await page.getByRole("link", { name: "v1.2.3", exact: true }).press("Enter");
  await page.waitForURL(`${origin}/swarm/versions`);
  await page.locator("#version-11").getByRole("link", { name: "#43", exact: true }).waitFor();
  await page.goto(`${origin}/swarm/buried#buried-12`);
  await page.locator("#buried-12 summary").press("Enter");
  await page.getByText("3 of 4", { exact: true }).waitFor();
  await page.getByText("Cache between requests.", { exact: true }).waitFor();

  resultsState = "empty";
  await page.goto(`${origin}/swarm/news`);
  await page.getByText(/^No stories yet\./).waitFor();
  await page.goto(`${origin}/swarm/versions`);
  await page.getByText("Nothing shipped yet.", { exact: false }).waitFor();
  resultsState = "unavailable";
  await page.reload();
  await page.getByText("The release history is unavailable.", { exact: true }).waitFor();
  await page.goto(`${origin}/swarm`);
  await page.getByText("Live session status is unavailable.", { exact: true }).waitFor();
  console.log("Verified Results history, filters, evidence, mobile accessibility, and empty and unavailable states.");

  resultsState = "recorded";
  for (const [route, heading] of [
    ["fleet", "At work now"],
    ["sessions", "Session history"],
    ["rallypoint", "Rallypoint"],
    ["board", "Activity records"],
    ["messages", "Threads"],
  ]) {
    await page.goto(`${origin}/swarm/${route}`);
    await page.getByRole("heading", { name: heading, exact: true }).waitFor();
    await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
    await assertAccessible();
  }
  await page.goto(`${origin}/swarm/fleet`);
  const graph = page.locator(".rp-fg-canvas svg[role=group]");
  await graph.locator("[role=button]").first().waitFor();
  await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
  await assertAccessible();
  await page.locator("table").getByText("Checking the generated app.", { exact: false }).waitFor();
  const motion = page.getByRole("group", { name: "Motion" });
  await motion.getByRole("button", { name: "Off", pressed: true }).waitFor();
  assert.equal(await motion.getByRole("button", { name: "Calm" }).isDisabled(), true);
  await page.getByRole("link", { name: "fixture-silent", exact: true }).press("Enter");
  await page.waitForURL(`${origin}/swarm/sessions?status=silent#session-silent`);
  await page.locator("#session-silent").getByText("Silent since", { exact: false }).waitFor();
  await page.goto(`${origin}/swarm/sessions#session-active`);
  await page.locator("#session-active summary").press("Enter");
  await page.getByText("Keep the fixture.", { exact: true }).waitFor();
  await page.goto(`${origin}/swarm/rallypoint#lane-backlog`);
  await page.locator("#lane-backlog").getByRole("link", { name: "Check the fixture task" }).waitFor();
  await page.goto(`${origin}/swarm/board`);
  await page.getByRole("link", { name: "Threads waiting for a reply" }).press("Enter");
  await page.waitForURL(`${origin}/swarm/messages?state=waiting`);
  assert.equal(await page.getByRole("link", { name: "Notes on the queue", exact: true }).count(), 0);
  await page.getByRole("link", { name: "Which checks should run?", exact: true }).press("Enter");
  await page.getByRole("button", { name: "Copy reply command", exact: true }).press("Enter");
  await page.getByText("Copied to the clipboard.", { exact: true }).waitFor({ state: "attached" });
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /--thread 21 --ref "#45"/);

  operationsState = "empty";
  await page.goto(`${origin}/swarm/messages`);
  await page.getByText("No messages yet.", { exact: false }).waitFor();
  operationsState = "unavailable";
  await page.reload();
  await page.getByText("Threads are unavailable.", { exact: true }).waitFor();
  await page.goto(`${origin}/swarm/fleet`);
  await page.getByText("Live sessions are unavailable.", { exact: true }).waitFor();
  console.log("Verified Swarm operations routes, live and silent sessions, delivery links, waiting threads, reply copy and mobile accessibility.");

  privateMode = true;
  for (const route of ["how-it-works", "protocol", "concepts", "skills"]) {
    await page.goto(`${origin}/swarm/${route}`);
    await page.getByRole("link", { name: "Sign in", exact: true }).first().waitFor();
    assert.equal(await page.getByRole("navigation", { name: "On this page" }).count(), 0);
  }
  console.log("Verified Learn navigation, protocol prompts, concept trial evidence and mobile accessibility.");
  await page.setViewportSize({ width: 1440, height: 900 });
  privateMode = false;
  resultsState = "recorded";
  operationsState = "recorded";
  for (const route of ["fleet", "news", "skills"]) {
    await page.goto(`${origin}/swarm/${route}`);
    await page.locator("main h1").waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${route} fits desktop`);
  }
  execFileSync(process.execPath, ["node_modules/typescript/bin/tsc", "--noEmit"], { cwd: fixture, stdio: "inherit" });
} finally {
  await browser?.close();
  if (server?.exitCode === null && !server.signalCode) {
    server.kill();
    await once(server, "exit");
  }
  mock.close();
  await rm(fixture, { recursive: true, force: true });
}
