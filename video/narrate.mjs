import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2]);
const cut = process.argv[3];
if (!['short', 'full'].includes(cut)) throw new Error('Pass the footage directory and short or full');
const secretDir = join(homedir(), '.config', 'rallypoint-film');
const key = process.env.ELEVENLABS_API_KEY ??
  (await readFile(join(secretDir, 'ELEVENLABS_API_KEY'), 'utf8').catch(() => '')).trim();
if (!key) throw new Error('ElevenLabs credentials are unavailable');
const voiceName = 'Joaqun';
const model = 'eleven_v4';
const api = 'https://api.elevenlabs.io/v1';
const headers = { 'xi-api-key': key };
let voiceId = process.env.ELEVENLABS_VOICE_ID;
if (!voiceId) {
  const response = await fetch(`https://api.elevenlabs.io/v2/voices?search=${encodeURIComponent(voiceName)}`, { headers });
  if (!response.ok) throw new Error(`ElevenLabs voice lookup failed (HTTP ${response.status})`);
  const voices = (await response.json()).voices.filter((voice) => voice.name.toLowerCase() === voiceName.toLowerCase());
  if (voices.length !== 1) throw new Error(`Expected exactly one ElevenLabs voice named ${voiceName}; found ${voices.length}`);
  voiceId = voices[0].voice_id;
}

const work = join(root, `audio-${cut}`);
await mkdir(work, { recursive: true });
const scenes = JSON.parse(await readFile(join(root, `${cut}-narration.json`), 'utf8'));
const captions = [];
const audio = [];
const ffmpeg = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
const stamp = (seconds) => new Date(Math.round(seconds * 1000)).toISOString().slice(11, 23).replace('.', ',');

for (const [index, scene] of scenes.entries()) {
  const cacheId = createHash('sha256').update(JSON.stringify([voiceId, model, scene.text])).digest('hex').slice(0, 16);
  const raw = join(work, `${index}-${cacheId}.mp3`);
  const timing = join(work, `${index}-${cacheId}.json`);
  const wav = join(work, `${index}.wav`);
  if (!(await access(raw).then(() => true, () => false) && await access(timing).then(() => true, () => false))) {
    const response = await fetch(`${api}/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: scene.text, model_id: model, language_code: 'en' }),
    });
    if (!response.ok) throw new Error(`ElevenLabs v4 could not render scene ${index + 1} (HTTP ${response.status})`);
    const result = await response.json();
    if (!result.audio_base64 || !result.alignment) throw new Error(`ElevenLabs returned no audio alignment for scene ${index + 1}`);
    await writeFile(raw, Buffer.from(result.audio_base64, 'base64'));
    await writeFile(timing, JSON.stringify(result.alignment));
  }
  const alignment = JSON.parse(await readFile(timing, 'utf8'));
  const duration = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', raw], { encoding: 'utf8' }));
  const pace = Math.max(1, duration / (scene.duration - 0.15));
  if (pace > 1.35) throw new Error(`Scene ${index + 1} needs a longer cut to fit its narration naturally`);
  ffmpeg(['-i', raw, '-af', `atempo=${pace},apad`, '-t', String(scene.duration), '-ar', '48000', '-ac', '1', wav]);
  audio.push(`file '${index}.wav'`);
  const words = [...alignment.characters.join('').matchAll(/(?:\S+\s*){1,7}/g)];
  for (const { 0: text, index: start } of words) {
    const from = alignment.character_start_times_seconds[start] / pace;
    const to = alignment.character_end_times_seconds[start + text.trimEnd().length - 1] / pace;
    captions.push(`${captions.length + 1}\n${stamp(scene.start + from)} --> ${stamp(scene.start + to)}\n${text.trim()}\n`);
  }
  console.log(`${cut} narration ${index + 1}/${scenes.length}`);
}
await writeFile(join(work, 'concat.txt'), audio.join('\n'));
ffmpeg(['-f', 'concat', '-safe', '1', '-i', join(work, 'concat.txt'), '-c', 'copy', join(root, `${cut}-voice.wav`)]);
await writeFile(join(root, `${cut}-aligned.srt`), captions.join('\n'));
