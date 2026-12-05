"""make_device_voice.py - THE WORDS A NIMROD CONTROLLER SAYS ALOUD ON ITS OWN, BUILT INTO ITS FIRMWARE (row 2.443).

Mike, 2026-12-04: the dual button should "do yes no with the buttons now. Even without the site. It would be good to have
a portable yes/no device for doctor visits and such." So a host with a speaker (the Core2) says the word itself, with no
Wi-Fi and no screen. The recordings are compiled into the firmware (firmware/nimrod_device/src/NimrodVoice.h): no
microSD card, nothing to copy, and they cannot go missing.

THE ONES IN THE FIRMWARE NOW (2026-12-04) are the communication board's own words, so the device and the board on a
screen speak in one voice:

  python firmware/tools/make_device_voice.py --from-wav web/client/aac/audio --note "The communication board's own words ..."

(Piper, en_US-libritts-high speaker 552, CC BY 4.0: ATTRIBUTIONS.md.) The first ones were made with Chatterbox, below,
before it was noticed that the board already had all three words.

Or made here, on this computer, with Chatterbox Turbo (Resemble AI, MIT; every sound carries its watermark) through the
site's own voice program (web/tts_service/tts_service.py ChatterboxEngine), in the model's own voice unless --reference
names a recording to speak in. Run it with Chatterbox's Python:

  E:\\chatterbox\\.venv\\Scripts\\python.exe firmware/tools/make_device_voice.py

and again only when the words or the voice change. ffmpeg trims the silence and makes each one 16 kHz, 16-bit, mono:
the Core2's speaker is a small one, and a word at 16 kHz is about 16 KB of the 16 MB of flash. (Rule 1: the rate is
argued here. Higher costs flash and sounds no different on that speaker; lower starts to blur the "s" of "Yes".)

--from-wav DIR makes the header from recordings already made (DIR/yes.wav ...), with no Chatterbox: so a person's own
recorded words can be put in instead.
"""
import argparse, os, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, 'firmware', 'nimrod_device', 'src', 'NimrodVoice.h')
RATE = 16000
# The words, as the device knows them (web/server/drive.py DEVICE_WORDS buttons), and what is said for each.
WORDS = [('yes', 'Yes.'), ('no', 'No.'), ('other', 'Other.'), ('problem', 'Problem.')]


def sound_span(wav):
    """(start, end) seconds of the sound in `wav`: ffmpeg's silencedetect at -45 dB. (A first try with silenceremove cut
    the quiet "s" off the end of "Yes"; this measures, then trims with room to spare.)"""
    import re
    r = subprocess.run(['ffmpeg', '-hide_banner', '-i', wav, '-af', 'silencedetect=n=-45dB:d=0.02', '-f', 'null', '-'],
                       capture_output=True, text=True)
    starts = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', r.stderr)]
    ends = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', r.stderr)]
    begin = ends[0] if starts and starts[0] < 0.01 and ends else 0.0
    finish = starts[-1] if starts and starts[-1] > begin else None
    return begin, finish


def to_raw(wav, raw):
    """Trim the quiet at both ends (30 ms kept before, 80 ms after: a word's tail is quieter than its start), then
    16 kHz 16-bit mono, little-endian, no header."""
    begin, finish = sound_span(wav)
    trim = f'atrim=start={max(0.0, begin - 0.03):.3f}' + (f':end={finish + 0.08:.3f}' if finish else '')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-af', trim, '-ac', '1', '-ar', str(RATE),
                    '-f', 's16le', raw], check=True)
    with open(raw, 'rb') as f:
        return f.read()


def header(clips, made_by):
    """clips: [(word, bytes)] -> the C++ header. Pure."""
    lines = ['// NimrodVoice.h - MADE BY firmware/tools/make_device_voice.py; do not edit by hand.',
             f'// {made_by}. 16-bit mono at {RATE} Hz, little-endian, silence trimmed.',
             '#pragma once', '#include <stdint.h>', '', 'namespace nimrod {', f'static const uint32_t VOICE_RATE = {RATE};']
    for word, data in clips:
        samples = [int.from_bytes(data[i:i + 2], 'little', signed=True) for i in range(0, len(data) - 1, 2)]
        lines.append(f'static const int16_t VOICE_{word.upper()}[{len(samples)}] = {{')
        for i in range(0, len(samples), 16):
            lines.append('  ' + ','.join(str(s) for s in samples[i:i + 16]) + ',')
        lines.append('};')
    lines.append('struct VoiceClip { const char *word; const int16_t *data; uint32_t samples; };')
    lines.append('static const VoiceClip VOICE_CLIPS[] = {')
    for word, data in clips:
        lines.append(f'  {{ "{word}", VOICE_{word.upper()}, {len(data) // 2} }},')
    lines.append('};')
    lines.append(f'static const int VOICE_COUNT = {len(clips)};')
    lines.append('}  // namespace nimrod')
    return '\n'.join(lines) + '\n'


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--reference', default='', help='a short recording of the voice to speak in (none: the model\u2019s own)')
    ap.add_argument('--from-wav', default='', help='a folder of yes.wav, no.wav, other.wav to use instead of Chatterbox')
    ap.add_argument('--keep', default='', help='a folder to keep the .wav recordings in')
    ap.add_argument('--note', default='', help='with --from-wav: where the recordings came from, for the header')
    a = ap.parse_args(argv)
    if not shutil.which('ffmpeg'):
        raise SystemExit('ffmpeg is not on PATH')
    tmp = tempfile.mkdtemp(prefix='nimrod_voice_')
    try:
        wavs = {}
        if a.from_wav:
            for word, _ in WORDS:
                wavs[word] = os.path.join(a.from_wav, f'{word}.wav')
            made_by = a.note or f'From recordings in a folder ({", ".join(w for w, _ in WORDS)})'
        else:
            sys.path.insert(0, os.path.join(ROOT, 'web', 'tts_service'))
            import tts_service as T
            engine = T.ChatterboxEngine(reference=a.reference or None)
            for word, said in WORDS:
                p = os.path.join(tmp, f'{word}.wav')
                with open(p, 'wb') as f:
                    f.write(engine.synthesize(said))
                wavs[word] = p
                print('said', said, flush=True)
            made_by = 'Chatterbox Turbo (Resemble AI, MIT; watermarked), ' + ('a reference voice' if a.reference else 'its own voice')
        clips = []
        for word, _ in WORDS:
            data = to_raw(wavs[word], os.path.join(tmp, f'{word}.raw'))
            clips.append((word, data))
            print(word, len(data), 'bytes', round(len(data) / 2 / RATE, 2), 's', flush=True)
            if a.keep:
                os.makedirs(a.keep, exist_ok=True)
                shutil.copy(wavs[word], os.path.join(a.keep, f'{word}.wav'))
        with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
            f.write(header(clips, made_by))
        print('wrote', OUT)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == '__main__':
    sys.exit(main())
