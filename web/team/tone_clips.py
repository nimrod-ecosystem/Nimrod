"""tone_clips.py - THE BOARD'S PHRASES RECORDED IN EACH TONE, AS DEVICE-TEAM JOBS (note GU, step 4; note GX).

web/tools/make_tone_clips.py makes the Quick reactions strip's phrases in each tone with Chatterbox, overnight. As a job
kind (`tone-clips`) the team can do it instead, one job per phrase and tone, so the AI office's music station shows the
batch going (team/office.py puts any kind with "tone" in it there).

  * THE JOB is `{phrase, tone}`. Nothing else is read from it: never a path, never a voice. Where the clips go and whose
    voice speaks are the WORKER's own settings (`--tone-clips DIR`, `--reference FILE`), so a job cannot make a device
    write anywhere, or speak as anybody, its owner did not set up.
  * It needs no second check (`needs_check` off): it states no fact; a person listens to the result.
  * The model loads once per worker, on its first job, and stays loaded (about 160 s to load on the i5-10400, measured
    2026-11-28), so a batch pays for it once.
  * One worker per clips folder: two writing one clips.json would lose each other's lines.

A worker that makes them runs under the Python that has Chatterbox (it needs torch), from web/:
    E:/chatterbox/.venv/Scripts/python.exe -m team.worker --tone-clips E:/nimrod_overnight/tone_clips
Queue the clips still missing, from web/ (the folder must be the worker's own):
    py -3.13 -m team.tone_clips --coordinator http://127.0.0.1:8799 --key-file ~/.nimrod_team/team_key.txt --out E:/nimrod_overnight/tone_clips
"""
from __future__ import annotations

import argparse
import shutil
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'tools'))
import make_tone_clips as M  # noqa: E402

KIND = 'tone-clips'
PHRASE_MAX = 200


def check_payload(p) -> tuple[str, str]:
    """(tone, phrase) from a job's payload, or ValueError. Only these two fields are read."""
    if not isinstance(p, dict):
        raise ValueError('not a job')
    tone, phrase = p.get('tone'), p.get('phrase')
    if tone not in M.TONES:
        raise ValueError(f'tone must be one of {", ".join(M.TONES)}')
    if not isinstance(phrase, str) or not phrase.strip() or len(phrase) > PHRASE_MAX:
        raise ValueError('phrase')
    return tone, phrase.strip()


class ToneClips:
    """The handler a worker runs. `engine_factory(reference)` makes the speaking engine (Chatterbox by default)."""

    def __init__(self, out: str, reference: str = '', engine_factory=None):
        self.out = out
        self.reference = reference
        self.engine_factory = engine_factory or self._chatterbox
        self.engine = None

    @staticmethod
    def _chatterbox(reference):
        sys.path.insert(0, str(HERE.parent / 'tts_service'))
        import tts_service as T   # noqa: E402 - needs torch; only a worker that makes clips loads it
        return T.ChatterboxEngine(reference=reference or None)

    def __call__(self, payload) -> dict:
        try:
            tone, phrase = check_payload(payload)
        except ValueError as err:
            return {'error': str(err)}
        m, todo = M.load(self.out, (tone,), [phrase], self.reference)
        if not todo:
            have = m['lines'][M.slot_of(tone)][phrase]
            M.L.save_manifest(M.manifest_path(self.out), m)
            return {'made': False, 'file': have['file'], 'ms': have['ms']}
        if not shutil.which('ffmpeg'):
            return {'error': 'ffmpeg is not on PATH'}
        if self.engine is None:
            self.engine = self.engine_factory(self.reference)
        tmp = tempfile.mkdtemp(prefix='nimrod_tone_')
        try:
            got = M.make_one(self.engine, self.out, m, tone, phrase, tmp)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
        return {'made': True, **got}


def jobs_missing(out: str, tones=M.TONES, phrases=None, reference: str = '') -> list[dict]:
    """The `{phrase, tone}` jobs for every clip the folder has not got yet."""
    ph = list(dict.fromkeys(phrases if phrases is not None else M.strip_phrases()))
    _, todo = M.load(out, tuple(tones), ph, reference)
    return [{'tone': t, 'phrase': p} for t, p in todo]


def main(argv=None):
    from team.worker import Client
    ap = argparse.ArgumentParser(description='Queue the missing tone clips as device-team jobs.')
    ap.add_argument('--coordinator', default='http://127.0.0.1:8799')
    ap.add_argument('--key-file', default=str(Path.home() / '.nimrod_team' / 'team_key.txt'))
    ap.add_argument('--out', required=True, help='the clips folder the worker making them writes to')
    ap.add_argument('--reference', default='')
    ap.add_argument('--tone', action='append', choices=M.TONES, default=None)
    ap.add_argument('--urgency', default='whenever')
    a = ap.parse_args(argv)
    key = Path(a.key_file).expanduser().read_text(encoding='utf-8').strip()
    c = Client(a.coordinator, key, 'tone-clips-queue')
    jobs = jobs_missing(a.out, tuple(a.tone or M.TONES), reference=a.reference)
    for p in jobs:
        c.call('POST', '/job', {'kind': KIND, 'urgency': a.urgency, 'payload': p, 'needs_check': False})
    print(f'{len(jobs)} tone clips queued')
    return 0


if __name__ == '__main__':
    sys.exit(main())
