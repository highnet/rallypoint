import { execFileSync } from 'node:child_process';
import { access, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2]);
const cut = process.argv[3];
const draft = process.argv[4] === '--draft';
if (!['short', 'full'].includes(cut)) throw new Error('Pass the footage directory and short or full');
const { fps, duration } = JSON.parse(await readFile(join(root, `footage-${cut}`, 'footage.json'), 'utf8'));
const captionFile = `${cut}${draft ? '' : '-aligned'}.srt`;
await access(join(root, captionFile));
if (!draft) await access(join(root, `${cut}-voice.wav`));
const output = `swarm-arena-${cut}${draft ? '-picture-edit' : ''}.mp4`;
const endCard = cut === 'short' ? 54 : 293;
const proof = cut === 'short' ? 9 : 10;
const matchHighlight = 'drawbox=x=400:y=166:w=1344:h=55:color=0xDEB85C@0.90:t=3';
const filters = [
  'fps=24',
  `${matchHighlight}:enable='lt(t,${proof})'`,
  `drawbox=x=385:y=715:w=1150:h=130:color=0x111315@0.92:t=fill:enable='gte(t,${endCard})'`,
  `drawtext=font='DejaVu Sans':text='Explore Swarm Arena':fontsize=48:fontcolor=0xFFF1C7:x=(w-tw)/2:y=734:enable='gte(t,${endCard})'`,
  `drawtext=font='DejaVu Sans':text='swarm-arena-race.vercel.app':fontsize=29:fontcolor=white:x=(w-tw)/2:y=794:enable='gte(t,${endCard})'`,
  `subtitles=${captionFile}:force_style='FontName=DejaVu Sans,FontSize=15,PrimaryColour=&H00FFFFFF,OutlineColour=&H00101216,BorderStyle=3,Outline=3,Shadow=0,MarginL=65,MarginR=65,MarginV=23'`,
].join(',');
execFileSync('ffmpeg', [
  '-hide_banner', '-loglevel', 'error', '-y', '-framerate', String(fps), '-start_number', '0',
  '-i', `footage-${cut}/frames/%05d.jpg`,
  ...(!draft ? ['-i', `${cut}-voice.wav`] : []),
  '-vf', filters, '-c:v', 'libx264', '-threads', '4', '-preset', 'veryfast', '-crf', '19',
  '-pix_fmt', 'yuv420p', ...(!draft ? ['-c:a', 'aac', '-b:a', '192k'] : []),
  '-t', String(duration), '-movflags', '+faststart', output,
], { cwd: root, stdio: 'inherit' });
if (cut === 'short') {
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', 'shots/chess-match.jpg', '-vf', matchHighlight, '-frames:v', '1', 'swarm-arena-poster.jpg'], { cwd: root });
}
console.log(join(root, output));
