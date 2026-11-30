import { execFileSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const playwright = process.env.PLAYWRIGHT_MODULE;
if (!playwright) throw new Error('Set PLAYWRIGHT_MODULE to Seekreel’s playwright-core entry point');
const { chromium } = await import(pathToFileURL(resolve(playwright)).href);
const output = resolve(process.argv[2]);
const shots = join(output, 'shots');
const only = process.argv[3];
await mkdir(shots, { recursive: true });

const arena = 'https://swarm-arena-race.vercel.app';
const swarm = 'https://rallypoint.tools/swarm';
const wizard = `${swarm}/wizard`;
const scrollTargets = {
  protocol: 'Move it forward',
  rallypoint: 'Waiting on a verdict',
  board: 'Every record',
  games: 'Recent games',
  versions: 'Chess',
};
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
    window.scrollBy({ top: element.getBoundingClientRect().top - top, behavior: 'instant' }), offset);
  if (!only || only === '--swarm-home') {
    await visit(swarm);
    await page.getByRole('heading', { level: 1 }).first().waitFor();
    await shot('swarm-home');
  }
  if (!only || only === '--replay-only') {
    await visit(`${arena}/engines/chess`);
    const match = page.getByRole('row').filter({ hasText: /v0\.12.*v0\.11.*62/ }).first();
    await match.waitFor();
    await show(page.getByRole('heading', { name: 'The climb', exact: true }).first());
    await shot('chess-climb');
    await show(page.getByRole('heading', { name: 'Versions', exact: true }).first());
    await shot('chess-versions');
    const game = await match.getByRole('link').first().getAttribute('href').catch(() => null);
    await visit(new URL(game || '/matches/run-001-chess-mwxjkeay', arena).href);
    await show(page.getByRole('heading', { name: 'The score', exact: true }).first(), 160);
    await shot('chess-match');
    const replay = page.locator('a[href^="/games/"]').first();
    await replay.waitFor();
    const replayPath = await replay.getAttribute('href');
    await visit(new URL(replayPath, arena).href);
    await page.locator('main').first().evaluate((main) => { main.style.zoom = '0.75'; });
    const replayHeading = page.getByRole('heading', { name: 'Replay', exact: true });
    const slider = page.getByRole('slider').first();
    await slider.press('Home');
    await show(replayHeading, 125);
    await shot('chess-game');
    for (let frame = 1; frame <= 16; frame += 1) {
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await show(replayHeading, 125);
      await shot(`move-${frame}`);
    }
  }

  if (!only) {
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

  }

  const routes = [
    ['progress', '/'], ['news', '/news'], ['engines', '/engines'], ['go', '/engines/go9'],
    ['othello', '/engines/othello'], ['hex', '/engines/hex'], ['games', '/games'],
    ['versions', '/versions'], ['graveyard', '/graveyard'], ['fleet', '/fleet'],
    ['sessions', '/sessions'], ['rallypoint', '/rallypoint'], ['board', '/board'],
    ['messages', '/messages'], ['how', '/how-it-works'], ['protocol', '/protocol'],
    ['concepts', '/concepts'], ['skills', '/skills'], ['chess-play', '/engines/chess/play'],
  ];
  if (only) {
    const selected = only.slice(2);
    for (let index = routes.length - 1; index >= 0; index -= 1) {
      const label = routes[index][0];
      if (selected === 'scroll-routes' ? !scrollTargets[label] : label !== selected) routes.splice(index, 1);
    }
  }
  await Promise.all(Array.from({ length: Math.min(routes.length, 4) }, async () => {
    const detail = await context.newPage();
    while (routes.length) {
      const [id, path] = routes.shift();
      const response = await detail.goto(arena + path, { waitUntil: 'domcontentloaded' });
      if (!response?.ok()) throw new Error(`Cannot capture ${path}: HTTP ${response?.status()}`);
      await detail.locator('main').first().waitFor();
      await detail.evaluate(() => document.fonts.ready);
      const capture = async (label) => {
        await redactVisibleAddresses(detail);
        await detail.screenshot({ path: join(shots, `${label}.jpg`), type: 'jpeg', quality: 92, animations: 'disabled' });
        console.log(label);
      };
      const heading = {
        progress: 'The engines', news: 'The latest', engines: 'The four',
        games: 'By engine', graveyard: 'Chess', sessions: 'The session log',
        messages: 'Every thread', concepts: 'Concept × game', skills: 'Roles',
      }[id];
      if (heading) {
        const target = detail.getByRole('heading', { name: heading, exact: true }).first();
        await target.waitFor();
        await show(target, 140);
      }
      if (id === 'fleet') {
        await detail.getByRole('button', { name: 'What\'s happening', exact: true }).waitFor();
        await show(detail.getByRole('button', { name: 'Replay last 24 h' }), 135);
      }
      if (id === 'chess-play') {
        await detail.getByRole('heading', { level: 1 }).first().waitFor();
        await detail.locator('main').first().evaluate((main) => { main.style.zoom = '0.80'; });
      }
      if (only !== '--scroll-routes') await capture(id);
      if (scrollTargets[id]) {
        const target = detail.getByRole('heading', { name: scrollTargets[id], exact: true }).first();
        await target.waitFor();
        const start = await detail.evaluate(() => window.scrollY);
        const end = await target.evaluate((element) => window.scrollY + element.getBoundingClientRect().top - 165);
        const frames = join(output, `scroll-${id}-frames`);
        await mkdir(frames, { recursive: true });
        for (let frame = 0; frame < 24; frame += 1) {
          const t = Math.min(1, Math.max(0, (frame - 4) / 14));
          const position = start + (end - start) * t * t * (3 - 2 * t);
          await detail.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), position);
          await redactVisibleAddresses(detail);
          await detail.screenshot({
            path: join(frames, `${String(frame).padStart(2, '0')}.jpg`),
            type: 'jpeg', quality: 91, animations: 'disabled',
          });
        }
        const lead = id === 'protocol' ? 4.5 : 0;
        execFileSync('ffmpeg', [
          '-hide_banner', '-loglevel', 'error', '-y', '-framerate', '12',
          '-i', join(frames, '%02d.jpg'), '-vf', `tpad=start_mode=clone:start_duration=${lead}`,
          '-c:v', 'libx264', '-threads', '2', '-pix_fmt', 'yuv420p', join(shots, `scroll-${id}.mp4`),
        ]);
        console.log(`scroll-${id}`);
      }
      if (id === 'fleet') {
        const replayFrames = join(output, 'fleet-replay-frames');
        await mkdir(replayFrames, { recursive: true });
        await detail.getByRole('button', { name: 'The swarm', exact: true }).click();
        await detail.getByRole('button', { name: 'Replay last 24 h' }).click();
        await detail.getByRole('slider', { name: 'Replay timeline' }).waitFor();
        await detail.mouse.move(1865, 60);
        await redactVisibleAddresses(detail);
        const started = performance.now();
        for (let frame = 0; frame < 144; frame += 1) {
          const delay = started + frame * 1000 / 12 - performance.now();
          if (delay > 0) await new Promise((done) => setTimeout(done, delay));
          await detail.screenshot({
            path: join(replayFrames, `${String(frame).padStart(3, '0')}.jpg`),
            type: 'jpeg', quality: 88,
          });
        }
        execFileSync('ffmpeg', [
          '-hide_banner', '-loglevel', 'error', '-y', '-framerate', '12',
          '-i', join(replayFrames, '%03d.jpg'), '-frames:v', '144',
          '-c:v', 'libx264', '-threads', '2', '-pix_fmt', 'yuv420p', join(shots, 'fleet-replay.mp4'),
        ]);
        console.log('fleet-replay video');
      }
      if (id === 'sessions') {
        const log = detail.locator('details').filter({ hasText: 'The whole log' }).first();
        if (await log.getAttribute('open') === null) await log.locator('summary').click();
        await detail.getByRole('button', { name: 'Chess', exact: true }).first().click();
        const retro = detail.getByRole('link', { name: /^msg#\d+/ }).first();
        await show(retro, 325);
        await capture('session-detail');
      }
      if (id === 'messages') {
        const thread = detail.locator('main a[href="/messages/52"]');
        const href = await thread.first().getAttribute('href');
        await detail.goto(new URL(href, arena).href, { waitUntil: 'domcontentloaded' });
        const title = detail.locator('main h1').first();
        await title.waitFor();
        await show(title, 175);
        await capture('message-detail');
      }
    }
    await detail.close();
  }));
} finally {
  await browser.close();
}
