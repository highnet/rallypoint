import { createReadStream } from 'node:fs';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';

const file = resolve(process.argv[2]);
const secret = async (name) => process.env[name] ??
  (await readFile(join(homedir(), '.config', 'rallypoint-film', name), 'utf8').catch(() => '')).trim();
const [id, token] = await Promise.all([secret('MUX_TOKEN_ID'), secret('MUX_TOKEN_SECRET')]);
if (!id || !token) throw new Error('Mux credentials are unavailable');
const auth = { Authorization: `Basic ${Buffer.from(`${id}:${token}`).toString('base64')}` };
const request = async (path, options = {}) => {
  const response = await fetch(`https://api.mux.com/video/v1${path}`, {
    ...options, headers: { ...auth, ...options.headers },
  });
  if (!response.ok) throw new Error(`Mux request failed (HTTP ${response.status})`);
  return (await response.json()).data;
};
const filename = `${file}.mux-upload.json`;
const previous = await readFile(filename, 'utf8').then(JSON.parse, () => null);
const upload = previous ? await request(`/uploads/${previous.id}`) : await request('/uploads', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    cors_origin: '*',
    new_asset_settings: { playback_policies: ['public'], video_quality: 'plus' },
  }),
});
if (!previous) await writeFile(filename, JSON.stringify({ id: upload.id }));
if (upload.status === 'waiting') {
  const sent = await fetch(upload.url, {
    method: 'PUT', body: createReadStream(file), duplex: 'half',
    headers: { 'Content-Type': 'video/mp4', 'Content-Length': String((await stat(file)).size) },
  });
  if (!sent.ok) throw new Error(`Mux upload failed (HTTP ${sent.status})`);
}
for (let i = 0; i < 180; i += 1) {
  const current = await request(`/uploads/${upload.id}`);
  if (['errored', 'cancelled', 'timed_out'].includes(current.status)) throw new Error(`Mux upload is ${current.status}`);
  if (current.asset_id) {
    const asset = await request(`/assets/${current.asset_id}`);
    if (asset.status === 'errored') throw new Error('Mux asset encoding failed');
    if (asset.status === 'ready') {
      const playback = asset.playback_ids.find((entry) => entry.policy === 'public');
      if (!playback) throw new Error('Mux asset has no public playback ID');
      console.log(`https://player.mux.com/${playback.id}`);
      break;
    }
  }
  if (i === 179) throw new Error('Mux is still processing; rerun to resume polling');
  await setTimeout(5000);
}
