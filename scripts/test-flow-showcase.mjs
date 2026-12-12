import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import axe from 'axe-core';

// Run after `npm run build`. Use an ephemeral port and always stop the server.
const listener = createServer();
await new Promise((resolve, reject) => listener.once('error', reject).listen(0, '127.0.0.1', resolve));
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(port), '-H', '127.0.0.1'], { stdio: 'ignore' });
let browser;
try {
  const url = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error('Next server stopped before becoming ready');
    try { if ((await fetch(url)).ok) { ready = true; break; } } catch { /* starting */ }
    await delay(200);
  }
  if (!ready) throw new Error('Next server did not start');
  const systemChromium = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
  browser = await chromium.launch({ executablePath: systemChromium, headless: true });
  for (const route of ['/', '/docs']) {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(url + route);
      const example = page.locator('#flow-example');
      await example.locator('svg').first().waitFor();
      await example.getByRole('button', { name: /Recovery · merged/ }).focus();
      await page.keyboard.press('Enter');
      assert.equal(await example.getByText('Owner · checks passed').isVisible(), true);
      await example.getByRole('button', { name: /Needs attention/ }).click();
      assert.equal(await example.getByText('Changes requested', { exact: true }).isVisible(), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.addScriptTag({ content: axe.source });
      const result = await page.evaluate(async () => window.axe.run('#flow-example', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } }));
      assert.deepEqual(result.violations.map((violation) => violation.id), []);
      assert.deepEqual(errors, []);
      await page.close();
      console.log(`${route} at ${width}px: passed`);
    }
  }
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
