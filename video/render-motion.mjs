// Render the Seekreel stage in place for sequential frames. The stage is also
// compatible with Seekreel probe and its independent-frame renderer.
import { link, mkdir, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(process.argv[2]);
const cut = process.argv[3];
if (!['short', 'full'].includes(cut)) throw new Error('Pass the footage directory and short or full');
const seekreel = resolve(process.env.SEEKREEL_DIR);
const { serveDirectory } = await import(pathToFileURL(join(seekreel, 'src/serve.ts')));
const { chromium } = await import(pathToFileURL(join(seekreel, 'node_modules/playwright-core/index.mjs')));
const server = await serveDirectory(root, { '/_seekreel/stage.js': join(seekreel, 'src/stage/stage.js') });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium' });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto(`${server.origin}/stage-${cut}.html?t=0`);
  await page.waitForFunction(() => typeof window.renderFrame === 'function');
  await page.evaluate(() => document.fonts.ready);
  const footage = JSON.parse(await readFile(join(root, `footage-${cut}`, 'footage.json'), 'utf8'));
  const labels = process.argv.slice(4);
  const selected = labels.length ? footage.clips.filter((clip) => labels.includes(clip.label)) : [];
  if (labels.some((label) => !selected.some((clip) => clip.label === label))) {
    throw new Error(`Unknown shot in ${labels.join(', ')}`);
  }
  const ranges = labels.length ? selected : [{ start: 0, end: footage.duration }];
  const out = join(root, `motion-${cut}`);
  if (!labels.length) await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  let previousKey;
  let previousFile;
  for (const range of ranges) {
    previousKey = undefined;
    const start = Math.round(range.start * 24);
    const end = Math.round(range.end * 24);
    for (let index = start; index < end; index += 1) {
      const key = await page.evaluate((t) => window.renderFrame(t), index / 24);
      const file = join(out, `${String(index).padStart(5, '0')}.jpg`);
      if (labels.length) await rm(file, { force: true });
      if (key === previousKey) {
        await link(previousFile, file);
      } else {
        await page.screenshot({ path: file, type: 'jpeg', quality: 93 });
        previousKey = key;
        previousFile = file;
      }
      if (index % 600 === 0) console.log(`${cut} motion at ${index / 24}s`);
    }
  }
} finally {
  await browser?.close();
  server.close();
}
