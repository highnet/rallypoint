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
const introduction = scene(7, ['swarm-home']);
const short = [
  introduction,
  scene(7, ['result-card', 'chess-match']),
  scene(9, ['chess-climb', ...moves]),
  scene(14, ['wizard-1', 'wizard-3', 'wizard-genesis']),
  scene(12, ['arena-handoff', 'protocol']),
  scene(12, ['fleet', 'fleet-swarm', 'session-detail']),
  scene(6, ['end-card']),
];
const full = [
  introduction,
  scene(8, ['result-card', 'chess-match']),
  scene(8, ['progress']),
  scene(9, ['chess-climb', 'chess-versions']),
  scene(10, [...moves, 'wizard-1']),
  scene(10, ['wizard-1']), scene(11, ['wizard-2']), scene(12, ['wizard-3']),
  scene(11, ['wizard-4']), scene(11, ['wizard-5']), scene(10, ['wizard-6']),
  scene(16, ['wizard-7', 'wizard-genesis', 'wizard-launch']),
  scene(17, ['arena-handoff', 'how', 'protocol']),
  scene(15, ['fleet', 'fleet-swarm', 'fleet-replay']),
  scene(13, ['sessions', 'session-detail']),
  scene(14, ['rallypoint', 'board']),
  scene(10, ['messages', 'message-detail']),
  scene(10, ['progress', 'news']),
  scene(13, ['engines', 'chess-climb', 'go', 'othello', 'hex']),
  scene(11, ['games', 'chess-game', 'chess-play']),
  scene(12, ['versions', 'graveyard']),
  scene(13, ['concepts', 'skills']),
  scene(9, ['end-card']),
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
    const weights = shots.filter((id) => !id.startsWith('move-')).map((id) => {
      if (id === 'result-card') return 2;
      if (name === 'full') {
        return {
          'arena-handoff': 0.55, how: 0.55, protocol: 2.5,
          'wizard-7': 0.55, 'wizard-genesis': 1.15, 'wizard-launch': 1.15,
          fleet: 1.4, 'fleet-swarm': 0.45, 'fleet-replay': 1,
          sessions: 0.55, 'session-detail': 1,
        }[id] ?? 1;
      }
      if (id === 'arena-handoff') return 0.45;
      return 1;
    });
    const weightTotal = weights.reduce((total, weight) => total + weight, 0);
    let stillNumber = 0;
    let stillWeight = 0;
    narration.push({ start: frames / fps, duration: seconds, text });
    const chunks = text.match(/(?:\S+\s*){1,9}/g) ?? [];
    let offset = 0;
    for (const chunk of chunks) {
      const length = chunk.length * seconds / text.length;
      subtitles.push(`${subtitles.length + 1}\n${stamp(frames / fps + offset)} --> ${stamp(frames / fps + offset + length)}\n${chunk.trim()}\n`);
      offset += length;
    }
    for (const shot of shots) {
      let duration = 0.25;
      if (!shot.startsWith('move-')) {
        const before = Math.round(stillWeight * stillFrames / weightTotal);
        stillWeight += weights[stillNumber++];
        duration = (Math.round(stillWeight * stillFrames / weightTotal) - before) / fps;
      }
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
