#!/usr/bin/env python3
"""make_tunes.py - THE SITE'S OWN SONGS AS ONE LINE OF NOTES, for a buzzer (row 2.859, 2026-12-29).

  python firmware/tools/make_tunes.py        writes firmware/nimrod_tilegames/src/Tunes.h from web/client/rhythm_tracks.js
  python firmware/tools/make_tunes.py FILE   from this copy of rhythm_tracks.js, on a branch that has none

The songs were written for Nimrod, as notes, and each one's tune is already a single line with the chords and drums kept
apart (rhythm_tracks.js), so nothing is left out of a tune here. Run it again when a song there is added or changed. It stops,
and writes nothing, at anything it does not understand.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FROM, TO = ROOT / 'web/client/rhythm_tracks.js', ROOT / 'firmware/nimrod_tilegames/src/Tunes.h'
NAMES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
LOWEST, STEPS = 60, 8     # the letter A is middle C; a bar is eight steps, half a beat each
# An octave up (Rule 1, argued). FOR as written: the notes are then the site's own, 330 to 988 Hz. AGAINST, and it decides it: a
# buzzer this small is weak that low, and the games' own sounds are mostly from 440 up. Heard by nobody yet: change it here.
OCTAVES = 1


def letter(step):
    if step in '.-':
        return step
    m = re.fullmatch(r'([A-G])([#b]?)(\d)', step)
    if not m:
        sys.exit(f'not a note: {step!r}')
    midi = NAMES[m[1]] + {'#': 1, 'b': -1, '': 0}[m[2]] + (int(m[3]) + 1) * 12
    if not 0 <= midi - LOWEST < 26:
        sys.exit(f'outside the letters A to Z: {step}')
    return chr(ord('A') + midi - LOWEST)


def songs(text):
    text = text[text.index('const TUNES = ['):]
    for song in re.split(r'\n  \{ id: ', text[:text.index('\n];')])[1:]:
        title, bpm = re.search(r"title: '([^']+)'", song)[1], int(re.search(r'bpm: (\d+)', song)[1])
        parts = {}
        for m in re.finditer(r"\n      (\w+): \{.*?tune: \[(.*?)\]", song):
            bars = [b.split(' ') for b in re.findall(r"'([^']*)'", m[2])]
            if not bars or any(len(b) != STEPS for b in bars) or bars[0][0] == '-':
                sys.exit(f'{title}, {m[1]}: not bars of {STEPS} steps that begin with a note or a rest')
            parts[m[1]] = ''.join(letter(s) for b in bars for s in b)
        order = re.findall(r"'(\w+)'", re.search(r'order: \[(.*?)\]', song)[1])
        if not order or set(order) != set(parts):
            sys.exit(f'{title}: the parts and their order do not agree')
        yield title, bpm, parts, order


def main():
    found = list(songs(Path(sys.argv[1] if len(sys.argv) > 1 else FROM).read_text(encoding='utf-8')))
    if not found:
        sys.exit('no songs')
    out = ['// Tunes.h - THE SITE\'S OWN SONGS, ONE LINE OF NOTES EACH, for Music.h. MADE BY firmware/tools/make_tunes.py from',
           '// web/client/rhythm_tracks.js, where they are written: change them there, and run it again.',
           '// A letter is a note (A is middle C, and each letter after it half a step up), - goes on with the note before, and . is a',
           '// rest; eight to a bar, half a beat each. `order`: the parts as they are played, by number.',
           '#pragma once', '#include <stdint.h>', '', 'namespace tilegames {', '',
           'struct Song { const char *title; uint8_t bpm; const char *parts[6]; const char *order; uint16_t notes; };', '',
           f'const int SONG_COUNT = {len(found)};', 'const Song SONGS[SONG_COUNT] = {']
    for title, bpm, parts, order in found:
        names = list(parts)
        if len(names) > 6:
            sys.exit(f'{title}: more than six parts')
        notes = sum(c.isalpha() for p in order for c in parts[p])
        out.append(f'  {{"{title}", {bpm}, {{' + ', '.join(f'"{parts[n]}"' for n in names) + '},')
        out.append(f'   "{"".join(str(names.index(p)) for p in order)}", {notes}}},')
    hz = [round(440 * 2 ** ((LOWEST + n - 69) / 12 + OCTAVES)) for n in range(26)]
    out += ['};', f'// The letters\' notes, {OCTAVES} octave up (make_tunes.py says why).', 'const uint16_t LETTER_HZ[26] = {' + ', '.join(map(str, hz)) + '};',
            '', '}  // namespace tilegames', '']
    TO.write_text('\n'.join(out), encoding='utf-8', newline='\n')
    print(f'{len(found)} songs, {sum(len(p) for _, _, parts, _ in found for p in parts.values())} steps')


main()
