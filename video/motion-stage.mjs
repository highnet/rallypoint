import { loadFootage, markReady, punchIn, time } from '/_seekreel/stage.js';

const cut = location.pathname.includes('short') ? 'short' : 'full';
const film = await loadFootage(`footage-${cut}`);
const screen = document.querySelector('#screen');
const slide = document.querySelector('#slide');
const pointer = document.querySelector('#pointer');
const halo = document.querySelector('#halo');
const heading = slide.querySelector('h1');
const steps = slide.querySelector('ol');
const address = document.querySelector('#wizard-address');
const routeNote = document.querySelector('#route-note');
const focus = {
  'swarm-home': [[470, 395], [1180, 490], 1.13],
  'chess-match': [[605, 402], [1410, 405], 1.21],
  'chess-climb': [[935, 425], [1400, 390], 1.19],
  'chess-versions': [[1055, 300], [1090, 550], 1.24],
  'wizard-1': [[655, 320], [650, 615], 1.27],
  'wizard-2': [[650, 335], [760, 440], 1.30],
  'wizard-3': [[600, 305], [650, 743], 1.22],
  'wizard-4': [[650, 350], [735, 655], 1.24],
  'wizard-5': [[635, 320], [720, 610], 1.23],
  'wizard-6': [[630, 306], [760, 565], 1.26],
  'wizard-7': [[650, 350], [730, 650], 1.21],
  'wizard-genesis': [[570, 255], [730, 580], 1.25],
  'wizard-launch': [[580, 220], [700, 490], 1.27],
  how: [[505, 277], [560, 475], 1.14],
  protocol: [[530, 275], [560, 600], 1.27],
  'fleet-replay': [[1060, 600], [1460, 510], 1.24],
  sessions: [[610, 288], [815, 410], 1.14],
  'session-detail': [[570, 250], [750, 580], 1.23],
  rallypoint: [[515, 270], [650, 664], 1.15],
  board: [[510, 275], [650, 654], 1.15],
  messages: [[600, 295], [715, 490], 1.18],
  'message-detail': [[515, 350], [600, 660], 1.18],
  progress: [[500, 401], [1150, 670], 1.10],
  news: [[510, 270], [660, 460], 1.21],
  engines: [[510, 300], [990, 520], 1.11],
  games: [[520, 290], [780, 540], 1.12],
  'chess-game': [[785, 460], [1200, 460], 1.12],
  'chess-play': [[645, 460], [960, 444], 1.19],
  versions: [[515, 275], [680, 688], 1.15],
  graveyard: [[522, 310], [725, 570], 1.14],
  concepts: [[610, 405], [900, 465], 1.17],
  skills: [[530, 320], [900, 540], 1.19],
};
const routeNotes = {
  sessions: ['Sessions', 'Filter the agent run history'],
  'session-detail': ['Session detail', 'Read the agent’s handoff'],
  rallypoint: ['Rallypoint', 'Track claims and reviews'],
  board: ['Board', 'See the work agents are tracking'],
  messages: ['Messages', 'Browse ongoing discussions'],
  'message-detail': ['Thread', 'Follow findings and handoffs'],
  progress: ['Progress', 'Compare all four engines'],
  news: ['News', 'See what changed and why'],
  engines: ['Engines', 'Open a game’s workbench'],
  'chess-climb': ['Chess', 'See how strength changed'],
  go: ['Go', 'Inspect the nine-by-nine engine'],
  othello: ['Othello', 'See versions and matches'],
  hex: ['Hex', 'Inspect the eleven-by-eleven engine'],
  games: ['Games', 'Find a recorded match'],
  'chess-game': ['Replay', 'Step through the recorded moves'],
  'chess-play': ['Play', 'Try the engine yourself'],
  versions: ['Versions', 'See what shipped'],
  graveyard: ['Graveyard', 'Find experiments that failed'],
  concepts: ['Concepts', 'See how the pieces fit'],
  skills: ['Skills', 'Read the instructions each role uses'],
};
const slides = {
  'arena-creation': { when: 0, until: 11, title: 'Rallypoint Swarm built the Arena', layout: 'details',
    revealAt: [1.85, 4.2, 6.15, 8.6], items: [
      'Wizard · Set one goal: stronger board-game engines',
      'Genesis · Prepared the repository in a pull request',
      'Conductor · Dispatches agents to the work',
      'Referee · Tests each proposed change',
    ],
  },
  'swarm-home': { when: 4.2, until: 9, title: 'One goal for the whole swarm', items: ['Pick a game', 'Build an engine together', 'Measure the result'] },
  protocol: { when: 0, until: cut === 'short' ? 4 : 4.5, title: 'What comes with Rallypoint Swarm', layout: 'features', items: ['Setup wizard and conductor', 'Referee and review protocol', 'Shared memory and starter dashboard'] },
  'wizard-6': { when: 4, until: 10, title: 'What you need', layout: 'details', items: [
    'GitHub repo · authenticated gh · Node.js 20+',
    'Your own Supabase project and a swarm secret',
    'Claude Code, Codex, Cursor, or another agent with shell and gh',
    'Unattended conductor · Claude Code with remote sessions',
  ] },
  'wizard-genesis': cut === 'short' ? { when: 1.45, until: 4.67, title: 'Install Swarm in your repo', layout: 'terminal', items: [
    'npx rallypoint@latest add swarm',
    'Start with the Rallypoint loop on GitHub',
    'Node.js 20+ · authenticated gh · Supabase project + swarm secret',
    'Claude Code · Codex · Cursor · other shell-capable agents',
  ] } : null,
  'wizard-launch': { when: 2.25, until: 6.42, title: 'Set up Swarm from your repo', layout: 'terminal', items: [
    'npx rallypoint@latest add loop', 'npx rallypoint@latest init',
    'npx rallypoint@latest add swarm', 'npx rallypoint@latest add swarm-ui   # optional for Next.js',
    'Apply the swarm SQL schema to your Supabase project',
    'npx rallypoint@latest swarm connect', 'npx rallypoint@latest swarm doctor',
  ] },
  graveyard: { when: 3.2, until: 6, title: 'Keep the evidence', items: ['Changes that passed', 'Experiments that failed', 'A record for the next agent'] },
};
const anyProject = { when: 0, until: 2.75, title: 'Build a swarm for your project', items: ['Set a shared goal', 'Choose how to test it', 'Let agents work together'] };
const clamp = (value) => Math.max(0, Math.min(1, value));
const ease = (value) => {
  const phase = clamp(value);
  return phase * phase * (3 - 2 * phase);
};
let currentImage;
let currentUrl;
let currentSlide;

async function renderFrame(t) {
  const clip = film.clip(t + 0.001);
  const elapsed = t - clip.start;
  const length = clip.end - clip.start;
  const cue = focus[clip.label];
  const example = (cut === 'short' && clip.label === 'chess-climb') ||
    (cut === 'full' && clip.label === 'progress' && clip.start < 30);
  const panel = example ? anyProject : slides[clip.label];
  const panelTime = panel ? elapsed - panel.when : -1;
  const panelVisible = panel && panelTime >= 0 && elapsed < panel.until;
  const sourceTime = clip.kind === 'video' ? Math.floor((t + 0.001) * film.fps) / film.fps : clip.start;
  const imageUrl = film.url(sourceTime);
  if (currentUrl !== imageUrl) {
    const image = await film.image(sourceTime);
    currentImage?.remove();
    screen.prepend(image);
    currentImage = image;
    currentUrl = imageUrl;
  }

  address.hidden = clip.label !== 'wizard-1' || panelVisible;
  routeNote.hidden = true;
  if (panelVisible) {
    if (currentSlide !== panel) {
      heading.textContent = panel.title;
      slide.dataset.layout = panel.layout ?? 'flow';
      steps.replaceChildren(...panel.items.map((text) => {
        const item = document.createElement('li');
        item.dataset.command = String(text.startsWith('npx '));
        item.textContent = text;
        return item;
      }));
      currentSlide = panel;
    }
    slide.hidden = false;
    const entrance = ease(panelTime / 0.36);
    slide.style.clipPath = `inset(0 ${(1 - entrance) * 100}% 0 0)`;
    const revealAt = panel.revealAt ?? panel.items.map((_, index) => 0.28 + index * 0.24);
    for (const [index, item] of [...steps.children].entries()) {
      const shown = ease((panelTime - revealAt[index]) / 0.45);
      item.style.opacity = shown;
      item.style.transform = `translateX(${(1 - shown) * -34}px)`;
    }
    const settledAt = revealAt.at(-1) + 0.45;
    return `slide:${clip.label}:${Math.min(panelTime, settledAt).toFixed(3)}:${entrance === 1 ? '' : imageUrl}`;
  }
  slide.hidden = true;

  const displayStart = panel?.when === 0 ? panel.until : 0;
  const cameraTime = elapsed - displayStart;
  const available = length - displayStart;
  const [first, second, scale] = cue ?? [[480, 520], [490, 520], 1.045];
  const [anchorX, anchorY] = clip.label === 'fleet-replay' ? [1120, 860] : first;
  const zoom = punchIn([{ t: 0.78, x: anchorX, y: anchorY }], {
    t: cameraTime, scale, lead: 0.64, hold: Math.max(0.2, available - 1.42), ease: 0.65,
  });
  screen.style.transform = zoom;

  const visible = Boolean(cue) && cameraTime >= 0.18 && cameraTime < available - 0.15;
  pointer.toggleAttribute('hidden', !visible);
  halo.hidden = !visible;
  let cursorState = '';
  if (visible) {
    const move = ease((cameraTime - 0.18) / 0.76);
    const follow = ease((cameraTime - Math.max(1.65, available * 0.44)) / 0.85);
    const x = Math.round(first[0] + (1 - move) * 170 + follow * (second[0] - first[0]));
    const y = Math.round(first[1] + (1 - move) * 115 + follow * (second[1] - first[1]));
    const opacity = Math.min(ease((cameraTime - 0.18) / 0.24), ease((available - 0.15 - cameraTime) / 0.3));
    const secondPulse = clip.label === 'fleet-replay' ? Math.max(1.65, available * 0.44) + 0.92 : Infinity;
    const pulse = clamp(1 - Math.min(Math.abs(cameraTime - 1.12), Math.abs(cameraTime - secondPulse)) / 0.24) * 0.65;
    pointer.style.transform = `translate(${x}px,${y}px)`;
    pointer.style.opacity = opacity;
    halo.style.transform = `translate(${x - 23}px,${y - 23}px) scale(${1 + (1 - pulse) * 0.35})`;
    halo.style.opacity = pulse;
    cursorState = `${x}:${y}:${opacity.toFixed(3)}:${pulse.toFixed(3)}`;
  }
  const note = routeNotes[clip.label];
  const noteOpacity = note && ease((cameraTime - 0.3) / 0.38) * ease((available - cameraTime - 0.15) / 0.32);
  let noteState = '';
  if (noteOpacity > 0) {
    routeNote.hidden = false;
    routeNote.querySelector('strong').textContent = note[0];
    routeNote.querySelector('span').textContent = note[1];
    routeNote.style.opacity = noteOpacity;
    routeNote.style.transform = `translateY(${(1 - noteOpacity) * -17}px)`;
    noteState = noteOpacity.toFixed(3);
  }
  return `${imageUrl}:${zoom}:${cursorState}:${noteState}`;
}

window.renderFrame = renderFrame;
await renderFrame(time());
markReady();
