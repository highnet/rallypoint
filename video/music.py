"""Render an original bossa nova backing track using a General MIDI soundfont."""

import ctypes as c
import ctypes.util
import sys
import wave
from pathlib import Path

RATE = 48000
BEAT = 60 / 116
BARS = 16
OUT = Path(sys.argv[1])
SOUNDFONT = sys.argv[2] if len(sys.argv) > 2 else "/usr/share/sounds/sf2/TimGM6mb.sf2"

fluid = c.CDLL(ctypes.util.find_library("fluidsynth") or "libfluidsynth.so.3")


def bind(name, result, *args):
    function = getattr(fluid, name)
    function.restype = result
    function.argtypes = args
    return function


pointer = c.c_void_p
integer = c.c_int
settings = bind("new_fluid_settings", pointer)()
bind("fluid_settings_setnum", integer, pointer, c.c_char_p, c.c_double)(
    settings, b"synth.sample-rate", RATE
)
synth = bind("new_fluid_synth", pointer, pointer)(settings)
load = bind("fluid_synth_sfload", integer, pointer, c.c_char_p, integer)
select = bind("fluid_synth_program_select", integer, pointer, integer, integer, integer, integer)
note_on = bind("fluid_synth_noteon", integer, pointer, integer, integer, integer)
note_off = bind("fluid_synth_noteoff", integer, pointer, integer, integer)
render = bind("fluid_synth_write_s16", integer, pointer, integer, pointer, integer, integer, pointer, integer, integer)
soundfont = load(synth, SOUNDFONT.encode(), 1)
if soundfont < 0:
    raise RuntimeError("Unable to load the General MIDI soundfont")
for channel, bank, instrument in [(0, 0, 24), (1, 0, 32), (2, 0, 4), (9, 128, 0)]:
    if select(synth, channel, soundfont, bank, instrument):
        raise RuntimeError(f"Unable to select MIDI instrument for channel {channel}")

events = []


def note(beat, length, channel, pitch, velocity):
    events.append((round(beat * BEAT * RATE), channel, pitch, velocity))
    events.append((round((beat + length) * BEAT * RATE), channel, pitch, 0))


# Major ninths and ii–V changes, played as syncopated nylon guitar chords.
chords = [
    (45, (55, 59, 60, 64)), (38, (53, 57, 60, 64)),
    (43, (53, 57, 59, 64)), (36, (52, 55, 59, 62)),
    (41, (52, 55, 57, 60)), (42, (52, 57, 60, 63)),
    (47, (51, 57, 61, 66)), (40, (50, 56, 61, 65)),
    (45, (55, 59, 60, 64)), (38, (53, 57, 60, 64)),
    (43, (53, 57, 59, 64)), (36, (52, 55, 59, 62)),
    (41, (52, 55, 57, 60)), (38, (53, 57, 60, 64)),
    (47, (50, 53, 57, 62)), (40, (50, 56, 61, 65)),
]
melody = {
    0: [(1, 76), (2.5, 71)], 2: [(1.5, 74), (3, 72)],
    4: [(0.5, 69), (2, 67)], 7: [(1.5, 68), (3, 71)],
    8: [(1, 72), (2.5, 76)], 10: [(1.5, 77), (3, 74)],
    12: [(0.5, 72), (2, 69)], 15: [(1, 68), (2.5, 71)],
}
for bar, (root, chord) in enumerate(chords):
    start = bar * 4
    for beat, velocity in [(0, 69), (1.5, 63), (2.5, 65), (3.5, 59)]:
        for index, pitch in enumerate(chord):
            note(start + beat + index * .014, .34 if beat else .61, 0, pitch, velocity - index)
    for beat, pitch, length in [(0, root, 1.35), (2, root + 7, 1.25)]:
        note(start + beat, length, 1, pitch, 72)
    for eighth in range(8):
        note(start + eighth * .5, .12, 9, 42, 29 + 10 * (eighth % 2))
    for beat in ([1, 2.5] if bar % 2 == 0 else [.5, 2, 3.5]):
        note(start + beat, .12, 9, 37, 46)
    for beat, pitch in melody.get(bar, []):
        note(start + beat, .65, 2, pitch, 50)

end = round(BARS * 4 * BEAT * RATE)
events.sort()
offset = 0
with wave.open(str(OUT), "wb") as output:
    output.setparams((2, 2, RATE, 0, "NONE", "not compressed"))
    for cursor, channel, pitch, velocity in [*events, (end, 9, 0, 0)]:
        if cursor > offset:
            frames = cursor - offset
            samples = (c.c_int16 * (frames * 2))()
            render(synth, frames, samples, 0, 2, samples, 1, 2)
            output.writeframesraw(bytes(samples))
            offset = cursor
        if velocity:
            note_on(synth, channel, pitch, velocity)
        else:
            note_off(synth, channel, pitch)
