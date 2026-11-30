# Swarm Arena film

[Script and shot list](script.md). Capture uses the public Rallypoint Swarm homepage, wizard, and Arena. Both cuts start with Joaquin’s board-game-engine example, then show the verified chess result and explain what Rallypoint Swarm includes. The Fleet segment uses a recording of the Arena’s built-in 24-hour replay. The walkthrough goes through all seven wizard steps, shows the generated launch instructions, and cuts to the existing Arena deployment. A new swarm is not launched during capture.

## Build the cuts

Use Node 22.18 or later, Chromium, Python 3, FluidSynth with a General MIDI soundfont, and ffmpeg (H.264, libass and drawtext), plus [Seekreel](https://github.com/highnet/seekreel). These scripts were prepared with Seekreel commit `8bdbfc6e21715fc43cc008bd22d266d2c6686174`.

Set `SEEKREEL_DIR` to the Seekreel checkout, install its runtime dependencies, and set `CHROMIUM` if Chromium is installed somewhere other than `/usr/bin/chromium`. Keep recordings and rendered media outside this repository.

```sh
out=/absolute/path/to/film-work
export PLAYWRIGHT_MODULE="$SEEKREEL_DIR/node_modules/playwright-core/index.mjs"
node video/capture.mjs "$out"
node video/cards.mjs "$out"
python3 video/music.py "$out/bossa.wav"
node video/prepare.mjs "$out"
for cut in short full; do
  node "$SEEKREEL_DIR/bin/seekreel.ts" footage -c "$out/$cut.seekreel.json"
  SEEKREEL_DIR="$SEEKREEL_DIR" node video/render-motion.mjs "$out" "$cut"
  node video/encode.mjs "$out" "$cut" --draft
done
```

The capture walks the public UI and advances moves in a replay from the cited chess match. Seekreel places the recordings on a timeline, including recorded scrolls to the working areas of the Protocol, Rallypoint, Board, Games, and Versions pages. Its browser stage adds animated slides, camera moves, route callouts, and a simulated cursor. Use Seekreel’s `probe` command to inspect specific timestamps before rendering. The draft uses script-timed captions for review. The score card is also exported as a poster. Pass a General MIDI soundfont path as the second argument to the music script if TimGM6mb is installed elsewhere.

## Narrate and publish

Provide `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `MUX_TOKEN_ID`, and `MUX_TOKEN_SECRET` through the execution environment. Set the voice ID to `QXtd0bjtxZ6dnoj8ycgQ` for Joaqun. The narration script uses Eleven v4 and retains its timestamp alignment for the burned-in captions. The final mix ducks the original bossa nova instrumental under the narration. The publish script waits for Mux encoding and prints the playback URL.

```sh
for cut in short full; do
  node video/narrate.mjs "$out" "$cut"
  node video/encode.mjs "$out" "$cut"
  node video/publish.mjs "$out/swarm-arena-$cut.mp4"
done
```
