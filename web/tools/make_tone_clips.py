"""make_tone_clips.py - the board's short phrases recorded ahead in each tone (note GU 2, step 4; tone.js).

Chatterbox Turbo can say a sentence happy, sad, urgent or whispered, but on a processor it takes about three times the
sentence's own length to make one (measured 2026-11-28 on an i5-10400). So the phrases a person says most are made ahead,
overnight, in every tone, and kept beside the lessons' recordings in the same clips.json (nimrod.clips.v1), one slot per
tone: 'tone-happy', 'tone-sad', 'tone-urgent', 'tone-whisper'. The voice program serves them with --clips, local_voice.js
plays one when a board word asks for that tone and it exists, and says the word live otherwise. Plain needs nothing here:
plain words have their shipped recordings already.

THE PHRASES: the Quick reactions strip's cards (aac_vocab.js REACTIONS), read from the site's own file, plus any --lines
file (one phrase a line). A phrase already recorded in a tone, in the same voice, is not made again.

Run with the Python that has Chatterbox installed (it needs torch):
  E:\\chatterbox\\.venv\\Scripts\\python.exe web/tools/make_tone_clips.py --out <the clips folder>
  options: --lines more.txt  --tone happy (repeatable; default all four)  --reference voice.wav  --dry-run
Needs: ffmpeg on PATH. Every recording carries Resemble AI's watermark (the model adds it).
"""
import argparse, datetime, os, re, shutil, subprocess, sys, tempfile, time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'tts_service'))
import make_lesson_clips as L  # noqa: E402

TONES = ('happy', 'sad', 'urgent', 'whisper')
MODEL = 'chatterbox-turbo'
VOCAB = os.path.join(os.path.dirname(HERE), 'client', 'aac_vocab.js')


def strip_phrases(path=VOCAB):
    """The Quick reactions strip's words, read from aac_vocab.js (the REACTIONS board). PURE apart from reading the file."""
    src = open(path, encoding='utf-8').read()
    m = re.search(r'export const REACTIONS = \{(.*?)\n\};', src, re.S)
    if not m:
        return []
    out = []
    for line in m.group(1).splitlines():
        w = re.search(r"word: '((?:[^'\\]|\\.)*)'", line)
        # A card with a job (the signal) is never spoken, so it is never recorded; nor is one shown on the screen only.
        if w and "act: 'signal'" not in line and "out: 'shown'" not in line:
            out.append(w.group(1).replace("\\'", "'"))
    return out


def slot_of(tone):
    return f'tone-{tone}'


def plan(m, tones, phrases, out, reference=''):
    """(the manifest, ready for this run; [(tone, phrase)] still to make). A tone whose voice changed starts again."""
    m.setdefault('lines', {})
    was = m.get('voices') if isinstance(m.get('voices'), dict) else {}
    voice = {'model': MODEL, 'speaker': os.path.basename(reference) if reference else None}
    todo = []
    for tone in tones:
        slot = slot_of(tone)
        if was.get(slot) != voice:
            m['lines'][slot] = {}
        m['lines'].setdefault(slot, {})
        was = {**was, slot: voice}
        for t in phrases:
            fname = L.clip_name(f'{MODEL}-{tone}', voice['speaker'], t)
            have = m['lines'][slot].get(t)
            if have and os.path.exists(os.path.join(out, have['file'])):
                continue
            if os.path.exists(os.path.join(out, fname)):
                m['lines'][slot][t] = {'file': fname, 'ms': L.clip_ms(os.path.join(out, fname))}
                continue
            todo.append((tone, t))
    m['voices'] = was
    return m, todo


def manifest_path(out):
    return os.path.join(out, 'clips.json')


def load(out, tones, phrases, reference=''):
    """The folder's manifest, planned for these tones and phrases: (manifest, [(tone, phrase)] still to make)."""
    os.makedirs(out, exist_ok=True)
    m = L.load_manifest(manifest_path(out)) or {'format': L.FORMAT, 'made': None, 'lines': {}}
    return plan(m, tones, phrases, out, reference)


def make_one(engine, out, m, tone, text, tmpdir):
    """Say `text` in `tone`, keep it as Opus in `out`, and write it into the manifest (saved at once). -> {file, ms}.
    (2026-11-28) One clip at a time, so the device team can hand out one job per clip (team/tone_clips.py)."""
    import wave
    wav_bytes = engine.synthesize(text, tone=tone)
    wav = os.path.join(tmpdir, 'line.wav')
    with open(wav, 'wb') as f:
        f.write(wav_bytes)
    with wave.open(wav, 'rb') as r:
        ms = round(r.getnframes() * 1000 / r.getframerate())
    fname = L.clip_name(f'{MODEL}-{tone}', m['voices'][slot_of(tone)]['speaker'], text)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-ac', '1', '-c:a', 'libopus', '-b:a', L.BITRATE,
                    os.path.join(out, fname)], check=True)
    os.remove(wav)
    m['lines'][slot_of(tone)][text] = {'file': fname, 'ms': ms}
    m['made'] = datetime.datetime.now().isoformat(timespec='seconds')
    L.save_manifest(manifest_path(out), m)
    return {'file': fname, 'ms': ms}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--out', required=True)
    ap.add_argument('--lines', default=None, help='a file of more phrases, one a line')
    ap.add_argument('--tone', action='append', choices=TONES, default=None)
    ap.add_argument('--reference', default='', help='a short recording of the voice to speak in (none: the model\u2019s own)')
    ap.add_argument('--dry-run', action='store_true')
    a = ap.parse_args(argv)
    phrases = strip_phrases()
    if a.lines:
        with open(a.lines, encoding='utf-8') as f:
            phrases += [x.strip() for x in f if x.strip()]
    phrases = list(dict.fromkeys(phrases))
    tones = tuple(a.tone or TONES)
    m, todo = load(a.out, tones, phrases, a.reference)
    print(f'{len(phrases)} phrases in {len(tones)} tones: {len(todo)} to make', flush=True)
    if a.dry_run:
        return 0
    if not todo:
        m['made'] = datetime.datetime.now().isoformat(timespec='seconds')
        L.save_manifest(manifest_path(a.out), m)
        return 0
    if not shutil.which('ffmpeg'):
        raise SystemExit('ffmpeg is not on PATH')
    import tts_service as T   # the Chatterbox engine, tone table and WAV writer live there
    t0 = time.time()
    engine = T.ChatterboxEngine(reference=a.reference or None)
    print(f'Chatterbox loaded in {time.time() - t0:.0f} s', flush=True)
    tmpdir = tempfile.mkdtemp(prefix='nimrod_tone_')
    started = time.time()
    try:
        for i, (tone, text) in enumerate(todo, 1):
            make_one(engine, a.out, m, tone, text, tmpdir)
            print(f'{i}/{len(todo)} {tone}: {text[:40]} ({(time.time() - started) / i:.1f} s each)', flush=True)
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)
    return 0


if __name__ == '__main__':
    sys.exit(main())
