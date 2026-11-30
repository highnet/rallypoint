import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const playwright = process.env.PLAYWRIGHT_MODULE;
if (!playwright) throw new Error('Set PLAYWRIGHT_MODULE to Seekreel’s playwright-core entry point');
const { chromium } = await import(pathToFileURL(resolve(playwright)).href);
const output = resolve(process.argv[2]);
const shots = join(output, 'shots');
await mkdir(shots, { recursive: true });

const arena = 'https://swarm-arena-race.vercel.app';
const wizard = 'https://rallypoint.tools/swarm/wizard';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium' });
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, locale: 'en-US', colorScheme: 'dark' });

const redactVisibleAddresses = (page) => page.evaluate(() => {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.parentElement?.closest('script,style')) continue;
    const masked = node.textContent.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email hidden]');
    if (masked !== node.textContent) node.textContent = masked;
  }
});

try {
  const page = await context.newPage();
  const visit = async (url) => {
    const response = await page.goto(url, { waitUntil: 'domcontentloaded' });
    if (!response?.ok()) throw new Error(`Cannot capture ${url}: HTTP ${response?.status()}`);
    await page.evaluate(() => document.fonts.ready);
    await page.locator('main').first().waitFor();
  };
  const shot = async (id) => {
    await redactVisibleAddresses(page);
    await page.screenshot({ path: join(shots, `${id}.jpg`), type: 'jpeg', quality: 92, animations: 'disabled' });
    console.log(id);
  };
  const show = (locator, offset = 135) => locator.evaluate((element, top) =>
    window.scrollBy(0, element.getBoundingClientRect().top - top), offset);
  await visit(`${arena}/engines/chess`);
  const match = page.getByRole('row').filter({ hasText: /v0\.12.*v0\.11.*62/ }).first();
  await match.waitFor();
  await show(page.getByRole('heading', { name: 'Matches', exact: true }).first());
  await shot('chess-match');
  await show(page.getByRole('heading', { name: 'The climb', exact: true }).first());
  await shot('chess-climb');
  await show(page.getByRole('heading', { name: 'Versions', exact: true }).first());
  await shot('chess-versions');
  const game = await match.getByRole('link').first().getAttribute('href').catch(() => null);
  await visit(new URL(game || '/matches/run-001-chess-mwxjkeay', arena).href);
  const replay = page.locator('a[href^="/games/"]').first();
  await replay.waitFor();
  const replayPath = await replay.getAttribute('href');
  await visit(new URL(replayPath, arena).href);
  await shot('chess-game');
  const next = page.getByRole('button', { name: /next move|next ply|step forward|^next$/i }).first();
  if (await next.count()) {
    for (let frame = 1; frame <= 16 && await next.isEnabled(); frame += 1) {
      await next.click();
      await shot(`move-${frame}`);
    }
  }

  await visit(wizard);
  const example = page.getByRole('button', { name: 'Use this example' });
  const pitch = page.getByRole('textbox', { name: 'Your pitch' });
  for (let attempt = 0; attempt < 5 && !(await pitch.inputValue()); attempt += 1) {
    await example.click();
    await page.waitForFunction(() => Boolean(document.querySelector('textarea')?.value), undefined, { timeout: 1500 }).catch(() => null);
  }
  if (!(await pitch.inputValue())) throw new Error('Wizard example did not populate the pitch');
  await show(page.getByText(/Step 1 of 7/).first());
  await shot('wizard-1');
  for (let step = 2; step <= 7; step += 1) {
    await page.getByRole('button', { name: /^Next:/ }).click();
    const stepLabel = page.getByText(new RegExp(`Step ${step} of 7`)).first();
    await stepLabel.waitFor();
    await show(stepLabel);
    await shot(`wizard-${step}`);
  }

  for (const [label, headline] of [
    ['wizard-genesis', 'Let an agent do the whole setup'],
    ['wizard-launch', 'Prompts to keep it running'],
  ]) {
    await show(page.getByRole('heading', { name: headline, exact: true }));
    await shot(label);
  }

  const routes = [
    ['progress', '/'], ['news', '/news'], ['engines', '/engines'], ['go', '/engines/go9'],
    ['othello', '/engines/othello'], ['hex', '/engines/hex'], ['games', '/games'],
    ['versions', '/versions'], ['graveyard', '/graveyard'], ['fleet', '/fleet'],
    ['sessions', '/sessions'], ['rallypoint', '/rallypoint'], ['board', '/board'],
    ['messages', '/messages'], ['how', '/how-it-works'], ['protocol', '/protocol'],
    ['concepts', '/concepts'], ['skills', '/skills'],
  ];
  await Promise.all(Array.from({ length: 4 }, async () => {
    const detail = await context.newPage();
    while (routes.length) {
      const [id, path] = routes.shift();
      const response = await detail.goto(arena + path, { waitUntil: 'domcontentloaded' });
      if (!response?.ok()) throw new Error(`Cannot capture ${path}: HTTP ${response?.status()}`);
      await detail.locator('main').first().waitFor();
      await detail.evaluate(() => document.fonts.ready);
      if (id === 'fleet') await show(detail.getByRole('button', { name: 'Replay last 24 h' }), 135);
      await redactVisibleAddresses(detail);
      await detail.screenshot({ path: join(shots, `${id}.jpg`), type: 'jpeg', quality: 92, animations: 'disabled' });
      console.log(id);
    }
    await detail.close();
  }));
} finally {
  await browser.close();
}
