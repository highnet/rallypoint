import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, rm } from "node:fs/promises";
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
const sourceText = "# Fixture skill\n\nFollow the installed role.";
const mock = createServer((request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  response.setHeader("content-type", "application/json");
  if (pathname === "/repos/fixture/project") {
    response.end(JSON.stringify({ default_branch: "trunk" }));
  } else if (pathname.endsWith("/swarm_settings")) {
    response.end(JSON.stringify([{ key: "visibility", value: "public" }]));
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
  await page.getByRole("heading", { name: "Start a session" }).waitFor();
  const buttons = page.getByRole("button", { name: /^Copy prompt:/ });
  assert.equal(await buttons.count(), 6);
  const seen = new Set();
  for (const button of await buttons.all()) {
    const card = button.locator("xpath=ancestor::li[1]");
    const displayed = await card.locator("pre").textContent();
    const role = displayed.match(/Read and follow `.rallypoint\/swarm\/skills\/swarm-(\w+)\.md`/)?.[1];
    assert.ok(Object.hasOwn(roleCommands, role));
    const target = displayed.includes("Target: main");
    seen.add(target ? "agent/main" : role);
    assert.match(displayed, /^Repository: fixture\/project\nDefault branch: trunk\n/);
    assert.ok(displayed.includes(`swarm.mjs ${roleCommands[role]}${target ? " main" : ""}`));
    assert.match(displayed, /progress/i);
    assert.match(displayed, /retro/i);
    await button.press("Enter");
    await card.getByRole("status").filter({ hasText: "Copied to the clipboard." }).waitFor({ state: "attached" });
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), displayed);
  }
  assert.deepEqual(seen, new Set([...Object.keys(roleCommands), "agent/main"]));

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
  const violations = await page.evaluate(async () => (
    (await window.axe.run()).violations
      .filter(({ impact }) => impact === "critical" || impact === "serious")
      .map(({ id }) => id)
  ));
  assert.deepEqual(violations, []);
  console.log("Verified all six Skills prompts, raw source, keyboard, denied clipboard and mobile accessibility.");
} finally {
  await browser?.close();
  if (server?.exitCode === null && !server.signalCode) {
    server.kill();
    await once(server, "exit");
  }
  mock.close();
  await rm(fixture, { recursive: true, force: true });
}
