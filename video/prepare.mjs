import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';

const out = resolve(process.argv[2]);
const moves = Array.from({ length: 16 }, (_, index) => `move-${index + 1}`);
const script = await readFile(new URL('./script.md', import.meta.url), 'utf8');
const shortLines = [...script.matchAll(/^\| \d\d:\d\d–\d\d:\d\d \| .*? \| (.*?) \|$/gm)].map((match) => match[1]);
const fullLines = [];
for (const line of script.split('\n').slice(script.split('\n').findIndex((line) => line === '## Full cut'))) {
  const match = line.match(/“(.*?)”/);
  if (match) fullLines.push(match[1]);
}
const scene = (seconds, shots) => ({ seconds, shots });
const short = [
  scene(9, ['chess-match']),
  scene(8, ['chess-climb', ...moves]),
  scene(14, ['wizard-1', 'wizard-2', 'wizard-3', 'wizard-4', 'wizard-genesis']),
  scene(13, ['protocol', 'fleet']),
  scene(10, ['sessions', 'versions', 'graveyard']),
  scene(6, ['progress']),
];
const full = [
  scene(35, ['chess-match', 'chess-versions', 'chess-climb', ...moves]),
  scene(14, ['wizard-1']), scene(13, ['wizard-2']), scene(14, ['wizard-3']),
  scene(13, ['wizard-4']), scene(12, ['wizard-5']), scene(13, ['wizard-6']),
  scene(16, ['wizard-7', 'wizard-genesis', 'wizard-launch', 'progress']),
  scene(14, ['progress', 'news']), scene(21, ['engines', 'chess-climb', 'go', 'othello', 'hex']),
  scene(14, ['games', 'chess-game']), scene(16, ['versions', 'graveyard']),
  scene(18, ['fleet']), scene(15, ['sessions']), scene(18, ['rallypoint', 'board']),
  scene(14, ['messages']), scene(16, ['how', 'protocol']), scene(17, ['concepts', 'skills']),
  scene(15, ['progress']),
];

const fps = 12;
const stamp = (seconds) => {
  const ms = Math.round(seconds * 1000);
  return `${String(Math.floor(ms / 3600000)).padStart(2, '0')}:${String(Math.floor(ms / 60000) % 60).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
};

for (const [name, plan, lines] of [['short', short, shortLines], ['full', full, fullLines]]) {
  if (plan.length !== lines.length) throw new Error(`Narration and ${name} shot plan differ: ${plan.length} vs ${lines.length}`);
  const clips = [];
  const subtitles = [];
  const narration = [];
  let frames = 0;
  for (const [{ seconds, shots }, text] of plan.map((entry, index) => [entry, lines[index]])) {
    const sceneFrames = seconds * fps;
    const motion = shots.filter((id) => id.startsWith('move-')).length;
    const stillFrames = sceneFrames - motion * 3;
    const stills = shots.length - motion;
    let stillNumber = 0;
    narration.push({ start: frames / fps, duration: seconds, text });
    const chunks = text.match(/(?:\S+\s*){1,9}/g) ?? [];
    let offset = 0;
    for (const chunk of chunks) {
      const length = chunk.length * seconds / text.length;
      subtitles.push(`${subtitles.length + 1}\n${stamp(frames / fps + offset)} --> ${stamp(frames / fps + offset + length)}\n${chunk.trim()}\n`);
      offset += length;
    }
    for (const shot of shots) {
      const duration = shot.startsWith('move-') ? .25 : (
        Math.round((stillNumber + 1) * stillFrames / stills) - Math.round(stillNumber++ * stillFrames / stills)
      ) / fps;
      clips.push({ label: shot, still: `shots/${shot}.jpg`, duration });
    }
    frames += sceneFrames;
  }
  await mkdir(out, { recursive: true });
  await writeFile(join(out, `${name}.srt`), subtitles.join('\n'));
  await writeFile(join(out, `${name}-narration.json`), JSON.stringify(narration, null, 2));
  await writeFile(join(out, `${name}.seekreel.json`), JSON.stringify({
    name, stage: `stage-${name}.html`, duration: 'footage', fps, width: 1920, height: 1080,
    footage: { out: `footage-${name}`, fit: 'contain', clips }, variants: [{ name: '' }],
  }, null, 2));
  await writeFile(join(out, `stage-${name}.html`), `<!doctype html><html lang="en"><meta charset="utf-8"><style>body{margin:0;background:#111}img{width:100vw;height:100vh;object-fit:contain}</style><script type="module">
import { time, loadFootage, markReady } from '/_seekreel/stage.js';
const movie = await loadFootage('footage-${name}');
document.body.append(await movie.image(time()));
markReady();
</script></html>`);
}
