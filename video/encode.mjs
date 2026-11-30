import { execFileSync } from 'node:child_process';
import { access, copyFile, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2]);
const cut = process.argv[3];
const draft = process.argv[4] === '--draft';
if (!['short', 'full'].includes(cut)) throw new Error('Pass the footage directory and short or full');
const { fps, duration, clips } = JSON.parse(await readFile(join(root, `footage-${cut}`, 'footage.json'), 'utf8'));
const captionFile = `${cut}${draft ? '' : '-aligned'}.srt`;
await access(join(root, captionFile));
if (!draft) {
  await access(join(root, `${cut}-voice.wav`));
  await access(join(root, 'bossa.wav'));
}
const output = `swarm-arena-${cut}${draft ? '-picture-edit' : ''}.mp4`;
const section = (text, firstLabel, lastLabel = firstLabel) => {
  const first = clips.find((clip) => clip.label === firstLabel);
  const last = clips.findLast((clip) => clip.label === lastLabel);
  return `drawtext=font='DejaVu Sans':text='${text}':fontsize=27:fontcolor=0xF8D782:box=1:boxcolor=0x101619@0.90:boxborderw=12:x=w-tw-42:y=83:enable='gte(t,${first.start})*lt(t,${last.end})'`;
};
const filters = [
  'fps=24',
  section('Match replay  /  sped up', 'move-1', 'move-16'),
  section('Rallypoint Swarm wizard', 'wizard-1', cut === 'short' ? 'wizard-genesis' : 'wizard-launch'),
  section('Rallypoint Swarm protocol', 'protocol'),
  section('Fleet  /  swarm graph', 'fleet', cut === 'short' ? 'fleet-swarm' : 'fleet-replay'),
  `subtitles=${captionFile}:force_style='FontName=DejaVu Sans,FontSize=13,PrimaryColour=&H00FFFFFF,OutlineColour=&H00101216,BorderStyle=3,Outline=3,Shadow=0,MarginL=65,MarginR=65,MarginV=21'`,
].join(',');
const mix = [
  '[1:a]aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-16:TP=-2:LRA=8,asplit=2[voice][key]',
  `[2:a]loudnorm=I=-27:TP=-5:LRA=8,afade=t=in:d=0.4,afade=t=out:st=${duration - 2.5}:d=2.5[bed]`,
  '[bed][key]sidechaincompress=threshold=0.07:ratio=3:attack=18:release=380[music]',
  '[voice][music]amix=inputs=2:normalize=0,alimiter=limit=0.88:level=false,aresample=48000[audio]',
].join(';');
execFileSync('ffmpeg', [
  '-hide_banner', '-loglevel', 'error', '-y', '-framerate', String(fps), '-start_number', '0',
  '-i', `footage-${cut}/frames/%05d.jpg`,
  ...(!draft ? ['-i', `${cut}-voice.wav`, '-stream_loop', '-1', '-i', 'bossa.wav', '-filter_complex', mix, '-map', '0:v:0', '-map', '[audio]'] : []),
  '-vf', filters, '-c:v', 'libx264', '-threads', '4', '-preset', 'veryfast', '-crf', '19',
  '-pix_fmt', 'yuv420p', ...(!draft ? ['-c:a', 'aac', '-b:a', '192k'] : []),
  '-t', String(duration), '-movflags', '+faststart', output,
], { cwd: root, stdio: 'inherit' });
if (cut === 'short') {
  await copyFile(join(root, 'shots/result-card.jpg'), join(root, 'swarm-arena-poster.jpg'));
}
console.log(join(root, output));
