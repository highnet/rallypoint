import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const shots = join(resolve(process.argv[2]), 'shots');
const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium' });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const board = (await readFile(join(shots, 'move-16.jpg'))).toString('base64');
  const hero = (await readFile(join(shots, 'progress.jpg'))).toString('base64');
  const cards = [
    ['result-card', board, `
      <div class="eyebrow">SWARM ARENA / CHESS ENGINE BENCHMARK</div>
      <h1>The new engine wins</h1>
      <p>Candidate v0.12 vs previous release v0.11 · 128 games</p>
      <div class="scores"><div><strong>62</strong>WINS</div><div><strong>45</strong>LOSSES</div><div><strong>21</strong>DRAWS</div></div>
      <p>v0.12 results · November 26, 2026</p>`],
    ['arena-handoff', hero, `
      <div class="eyebrow">RALLYPOINT SWARM</div>
      <h1>Swarm Arena</h1>
      <p>Existing live deployment</p>`],
    ['end-card', board, `
      <div class="eyebrow">BUILT WITH RALLYPOINT SWARM</div>
      <h1>Explore the live<br>Swarm Arena</h1>
      <p class="url">swarm-arena-race.vercel.app</p><p class="wizard">Start your own swarm · rallypoint.tools/swarm/wizard</p>`],
  ];
  for (const [name, background, content] of cards) {
    await page.setContent(`<!doctype html><html lang="en"><meta charset="utf-8"><style>
      *{box-sizing:border-box}body{margin:0;background:#121819;color:#fff1cd;font-family:Arial,sans-serif}
      .image{position:absolute;inset:0;background:linear-gradient(90deg,#121819 32%,rgba(18,24,25,.97) 51%,rgba(18,24,25,.51) 100%),url(data:image/jpeg;base64,${background}) center/cover}
      main{position:absolute;left:125px;top:205px}.eyebrow{font-family:monospace;letter-spacing:6px;font-size:29px;font-weight:bold;color:#e7c568}
      h1{font-size:118px;letter-spacing:-6px;line-height:.98;margin:48px 0 40px}
      .scores{display:flex;gap:49px;margin:32px 0;color:#e7c568}
      .scores div{border-top:2px solid #e7c568;width:190px;padding:9px 0 0;font:bold 24px monospace;letter-spacing:4px}
      strong{display:block;font:bold 102px Arial;color:#fff1cd;letter-spacing:-3px}
      .wizard{font-size:29px}p{font-size:34px;color:#e5dfcc;margin:27px 0}.url{color:#171b1b;background:#e7c568;width:max-content;padding:17px 25px;border-radius:5px;font-weight:bold}
      </style><div class="image"></div><main>${content}</main></html>`);
    await page.screenshot({ path: join(shots, `${name}.jpg`), quality: 96, type: 'jpeg' });
  }
} finally {
  await browser.close();
}
