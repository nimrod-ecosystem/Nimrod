#!/usr/bin/env python3
"""tts_service.py - A VOICE FOR THE SCREEN: text to speech on this computer, for the page's local_voice.js.

Mike, 2026-10-14 (DECISIONS.md): "Yes to Piper on the bench (the program and an LJSpeech voice), to give the Pi a
voice." On a Raspberry Pi, Chromium's speechSynthesis speaks only through speech-dispatcher, and the bench has none,
so `say` there is silent. This is the program local_voice.js was written against (its header has the seam):

    GET  /health  -> {"ok": true, "engine": "piper:en_US-ljspeech-medium", "voices": [ids], "protocol": 1}
    POST /speak   {"text": "...", "voice"?: id, "rate"?: 0.5-2.0, "speaker"?: n}  -> audio/wav
                  (`speaker`: one speaker of a multi-speaker voice; /health lists each voice's count under "speakers")

Standard library only, plus Piper (https://github.com/OHF-Voice/piper1-gpl, `pip install piper-tts`, GPL-3.0-or-later)
for the real voice. Piper is imported only when a real model is loaded, so this file and its suite run anywhere.
THE VOICE, argued: en_US-ljspeech-medium. Its training data (LJ Speech) is public domain. NOT the common "lessac"
voices: their data is licensed for research only, no commercial use. There is no "low" LJSpeech voice (checked
2026-10-14: only medium and high are published).

*** THE GUARDS - the speech program's rules (speech_service/service.py), for plain HTTP: ***
  * It listens on THIS COMPUTER ONLY (127.0.0.1, ::1 or localhost) and refuses to start on any other address. Nothing
    on the house's network can make the screen talk. There is no option to change that, on purpose: a screen that
    anybody in the building can make speak is a different feature, with its own question.
  * Host must name this computer (any port). That stops "DNS rebinding": a site pointing its own name at 127.0.0.1 so
    its page counts as same-site and sends no Origin.
  * Origin: a page from a site on the list (default https://nimrodecosystem.com; --allow-origin adds more, e.g.
    https://nimrod.onrender.com) or a page on this computer itself (http://127.0.0.1 / localhost / [::1], any port:
    the dev server). No Origin at all is a program on this computer, which could send any Origin it likes, so it is
    allowed, as the speech program does. The literal Origin "null" (a sandboxed frame, a file) is refused. A refused
    page gets 403 and no CORS headers, so its script cannot read anything.
  * Sizes: a request body of at most 8 KB, text of at most 1000 characters (local_voice.js MAX_TEXT), one sentence at a
    time synthesised (a lock), and at most 4 waiting behind it: one more gets 503 and the page uses the browser's
    voice.
  * NOTHING SAID IS LOGGED. The log has lengths and timings, never the words: what the screen says is a person's.

Run:
    python3 tts_service.py --model ~/piper-bench/voices/en_US-ljspeech-medium.onnx
    python3 tts_service.py --fake                (a silent stand-in voice: for trying the page without Piper)
Its suite: py -3.13 tts_service/test_tts_service.py   (from web/; a fake voice, nothing downloaded)
"""
from __future__ import annotations

import argparse
import io
import json
import os
import re
import sys
import threading
import time
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PROTOCOL = 1
DEFAULT_PORT = 8794          # local_voice.js DEFAULT_LOCAL_VOICE_URL (8790 the helper, 8796 my-voice, 8797 speech)
DEFAULT_SITES = ('https://nimrodecosystem.com',)
MAX_BODY = 8 * 1024          # bytes: 1000 characters of text, a voice name and a rate, with room
MAX_TEXT = 1000              # characters (local_voice.js MAX_TEXT)
SPEAKER_MAX = 9999           # a bound on the number only; the voice's own count (libritts-high: 904) is the real check
MAX_WAITING = 4              # requests queued behind the one being spoken; more get 503
RATE_MIN, RATE_MAX = 0.5, 2.0
LOOPBACK_ADDRS = ('127.0.0.1', '::1', 'localhost')
LOCAL_ORIGIN = re.compile(r'^http://(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$', re.IGNORECASE)
LOCAL_HOST = re.compile(r'^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$', re.IGNORECASE)
VOICE_ID = re.compile(r'^[A-Za-z0-9_.\-]{1,80}$')
# The tones a page may ask for (web/client/tone.js TONES, kept equal by the suite). Piper says them all plain; an engine
# that can do tones (Chatterbox, later) lists the ones it honours under /health "tones".
TONES = ('plain', 'happy', 'sad', 'urgent', 'whisper')


# ---------------------------------------------------------------------------------------------------------------------
# who may ask
# ---------------------------------------------------------------------------------------------------------------------
def site_list(values) -> tuple:
    """--allow-origin values (each may be comma-separated). None or [] (not given): DEFAULT_SITES."""
    if not values:
        return DEFAULT_SITES
    out = []
    for v in values:
        for s in str(v).split(','):
            s = s.strip().rstrip('/')
            if s and s not in out:
                out.append(s)
    return tuple(out)


def origin_allowed(origin, sites=DEFAULT_SITES) -> bool:
    if origin is None or origin == '':
        return True
    o = str(origin).strip().rstrip('/')
    if LOCAL_ORIGIN.match(o):
        return True
    return o in {str(s).rstrip('/') for s in (sites or ()) if s}


def refusal(origin, host, sites=DEFAULT_SITES) -> str:
    """'' when the request may go on, else why not (said in the 403 and the log; never anything said aloud)."""
    if not origin_allowed(origin, sites):
        return f'origin {str(origin)[:200]} is not allowed'
    if host and not LOCAL_HOST.match(str(host).strip()):
        return f'host {str(host)[:200]} is not this computer'
    return ''


def is_loopback(host: str) -> bool:
    return str(host or '').strip().strip('[]').lower() in LOOPBACK_ADDRS


def read_request(raw: bytes) -> tuple:
    """A /speak body -> ({text, voice, rate}, '') or (None, why). Pure."""
    try:
        body = json.loads(raw.decode('utf-8'))
    except (UnicodeDecodeError, ValueError):
        return None, 'the body is not JSON'
    if not isinstance(body, dict):
        return None, 'the body is not a JSON object'
    text = body.get('text')
    if not isinstance(text, str):
        return None, 'no text'
    text = re.sub(r'\s+', ' ', text).strip()
    if not text:
        return None, 'no text'
    if len(text) > MAX_TEXT:
        return None, f'text longer than {MAX_TEXT} characters'
    voice = body.get('voice') or ''
    if voice and (not isinstance(voice, str) or not VOICE_ID.match(voice)):
        return None, 'a voice name is letters, digits, dot, dash and underscore'
    rate = body.get('rate')
    if rate is not None:
        try:
            rate = float(rate)
        except (TypeError, ValueError):
            return None, 'rate is a number'
        if not (rate == rate) or rate <= 0:      # NaN or not positive
            return None, 'rate is a positive number'
        rate = max(RATE_MIN, min(RATE_MAX, rate))
    # ONE MODEL, MANY SPEAKERS (2026-11-06, note FD 1): a multi-speaker voice (en_US-libritts-high has 904) says a line as
    # one of its speakers. Optional; a whole number here, checked against the voice's own count when it is spoken.
    speaker = body.get('speaker')
    if speaker is not None:
        if isinstance(speaker, bool) or not isinstance(speaker, int) or speaker < 0 or speaker > SPEAKER_MAX:
            return None, f'a speaker is a whole number from 0 to {SPEAKER_MAX}'
    # HOW IT IS SAID (2026-11-28, web/client/tone.js): a tone by name. Never refused: a tone this voice cannot do, or an
    # unknown one, is said plain (every speaker honours a tone or says it plain), so a page is never left silent by it.
    tone = body.get('tone')
    tone = tone if isinstance(tone, str) and tone in TONES else 'plain'
    return {'text': text, 'voice': voice, 'rate': rate, 'speaker': speaker, 'tone': tone}, ''


# ---------------------------------------------------------------------------------------------------------------------
# the voices
# ---------------------------------------------------------------------------------------------------------------------
class FakeEngine:
    """A stand-in voice: silence, 22050 Hz mono, 50 ms per character (capped at 5 s). For the suite and for trying the
    page without Piper. `delay` (seconds) imitates a slow computer."""

    def __init__(self, voices=('fake',), delay: float = 0.0, speakers=None):
        self.voices = list(voices)
        self.delay = float(delay)
        self.calls = []
        self._speakers = dict(speakers or {})

    @property
    def name(self) -> str:
        return f'fake:{self.voices[0]}'

    def speakers(self, voice: str = '') -> int:
        """How many speakers the voice has (1 for a one-speaker voice)."""
        return int(self._speakers.get(voice or self.voices[0], 1))

    def synthesize(self, text: str, voice: str = '', rate=None, speaker=None) -> bytes:
        self.calls.append({'chars': len(text), 'voice': voice or self.voices[0], 'rate': rate, 'speaker': speaker})
        if self.delay:
            time.sleep(self.delay)
        frames = int(22050 * min(5.0, 0.05 * len(text)) / (rate or 1.0))
        buf = io.BytesIO()
        with wave.open(buf, 'wb') as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(22050)
            w.writeframes(b'\x00\x00' * max(1, frames))
        return buf.getvalue()


class PiperEngine:
    """Piper voices, by model file. The voice id is the file's name without .onnx ("en_US-ljspeech-medium"); the first
    is the default. Each is loaded at start (about 11 s on the bench Pi 400), not on the first sentence."""

    def __init__(self, models):
        from piper import PiperVoice, SynthesisConfig   # imported here: the suite runs without Piper
        self._config = SynthesisConfig
        self._voices = {}
        for m in models:
            p = Path(m).expanduser()
            if not p.is_file():
                raise FileNotFoundError(f'no voice model at {p}')
            self._voices[p.name[:-5] if p.name.endswith('.onnx') else p.stem] = PiperVoice.load(str(p))
        if not self._voices:
            raise ValueError('no voice models given')
        self.voices = list(self._voices)

    @property
    def name(self) -> str:
        return f'piper:{self.voices[0]}'

    def speakers(self, voice: str = '') -> int:
        """How many speakers the voice has (its model's own count; 1 for a one-speaker voice)."""
        v = self._voices[voice or self.voices[0]]
        try:
            return max(1, int(getattr(v.config, 'num_speakers', 1) or 1))
        except (TypeError, ValueError):
            return 1

    def synthesize(self, text: str, voice: str = '', rate=None, speaker=None) -> bytes:
        v = self._voices[voice or self.voices[0]]
        # Piper's speed is `length_scale`: how long each sound lasts, so faster speech is a smaller number.
        cfg = self._config(length_scale=(1.0 / rate) if rate else None, speaker_id=speaker)
        buf = io.BytesIO()
        with wave.open(buf, 'wb') as w:
            v.synthesize_wav(text, w, syn_config=cfg)
        return buf.getvalue()


# HOW EACH TONE IS ASKED OF CHATTERBOX TURBO (2026-11-28). Its paralinguistic tags (Resemble AI's list: [sigh] [gasp]
# [cough] [laugh] [whisper] [breath] among them) go in front of the sentence; `exaggeration` is its emotion dial. NOT YET
# HEARD by anybody: measured for speed only (about 3 s of work per second of speech on Mike's i5-10400), so this table is
# the first guess, to be tuned by ear. Plain is exactly the sentence.
CHATTERBOX_TONES = {
    'plain': ('', None),
    'happy': ('', 0.7),
    'sad': ('[sigh] ', 0.3),
    'urgent': ('', 0.8),
    'whisper': ('[whisper] ', None),
}


class ChatterboxEngine:
    """Chatterbox Turbo (Resemble AI, MIT licence), which can do tones. Its own Python environment (it needs torch): run
    this program with THAT environment's Python, e.g. E:\\chatterbox\\.venv\\Scripts\\python.exe tts_service.py
    --chatterbox. Loading takes minutes on a processor; a sentence takes about three times its own length. Every sound it
    makes carries Resemble AI's watermark (the model adds it; nothing here removes it). `reference`: a short recording of
    the voice to speak in; none is the model's own voice. `clones`: cloned voices by id, each loaded by consent.py only
    with that person's valid consent record (note GU 3); a page asks for one by its id, never by whose it is."""

    tones = tuple(CHATTERBOX_TONES)

    def __init__(self, device: str = 'cpu', reference: str | None = None, clones: dict | None = None):
        from chatterbox.tts_turbo import ChatterboxTurboTTS   # imported here: the suite runs without it
        self._model = ChatterboxTurboTTS.from_pretrained(device=device)
        self._reference = reference
        # (note GU 3) cloned voices, each loaded only with a valid consent record (consent.py read_voices).
        self._clones = dict(clones or {})
        self.voices = ['chatterbox-turbo', *self._clones]

    @property
    def name(self) -> str:
        return 'chatterbox:turbo'

    def speakers(self, voice: str = '') -> int:
        return 1

    def synthesize(self, text: str, voice: str = '', rate=None, speaker=None, tone: str = 'plain') -> bytes:
        tag, exaggeration = CHATTERBOX_TONES.get(tone, CHATTERBOX_TONES['plain'])
        kw = {}
        if exaggeration is not None:
            kw['exaggeration'] = exaggeration
        ref = self._clones.get(voice) or self._reference
        if ref:
            kw['audio_prompt_path'] = ref
        wav = self._model.generate(tag + text, **kw)
        return pcm_wav(wav.squeeze().tolist(), int(self._model.sr))


def pcm_wav(samples, rate: int) -> bytes:
    """Float samples (-1..1) as a 16-bit mono WAV. Pure."""
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(b''.join(int(max(-1.0, min(1.0, float(s))) * 32767).to_bytes(2, 'little', signed=True) for s in samples))
    return buf.getvalue()


# ---------------------------------------------------------------------------------------------------------------------
# the program
# ---------------------------------------------------------------------------------------------------------------------
class Speaker:
    """One sentence at a time (the computer has one processor to share with the screen), and a short queue."""

    def __init__(self, engine, max_waiting: int = MAX_WAITING):
        self.engine = engine
        self.max_waiting = max_waiting
        self._lock = threading.Lock()
        self._count = threading.Lock()
        self._waiting = 0

    def speak(self, text: str, voice: str = '', rate=None, speaker=None, tone: str = 'plain'):
        """-> (wav bytes, '') or (None, why). 'busy' when too many are already waiting. `tone` reaches an engine that
        lists it under `tones`; any other engine says the sentence plain."""
        if voice and voice not in self.engine.voices:
            return None, f'no voice called {voice}'
        if speaker is not None:
            n = self.engine.speakers(voice)
            if not (0 <= speaker < n):
                return None, f'{voice or self.engine.voices[0]} has {n} speaker{"" if n == 1 else "s"}, so no speaker {speaker}'
        with self._count:
            if self._waiting > self.max_waiting:      # one being spoken + max_waiting behind it
                return None, 'busy'
            self._waiting += 1
        try:
            with self._lock:
                if tone and tone != 'plain' and tone in getattr(self.engine, 'tones', ()):
                    return self.engine.synthesize(text, voice, rate, speaker, tone=tone), ''
                return self.engine.synthesize(text, voice, rate, speaker), ''
        finally:
            with self._count:
                self._waiting -= 1


def note(msg: str) -> None:
    print(f'tts_service: {msg}', file=sys.stderr, flush=True)


# *** RECORDINGS MADE AHEAD OF TIME (2026-11-04, proposal_lesson_voice_clips). *** A voice too slow to speak live on this
# computer (libritts-high on a Pi 400: about 2.3 times slower than speaking) is made ahead on a faster one
# (web/tools/make_lesson_clips.py) and served from here, with --clips <folder>: GET /clips is its clips.json (which line is
# which file), GET /clips/<file>.ogg one recording. Read only, the same allow-list as /speak, and nothing but a clip's own
# name is ever opened: no path, no other file in the folder.
CLIP_NAME = re.compile(r'^[0-9a-f]{20}\.ogg$')


def clip_file(folder, name):
    """The path of recording `name` in `folder`, or None (no folder, a name that is not a clip's, or no such file). Pure."""
    if not folder or not CLIP_NAME.match(name or ''):
        return None
    p = os.path.join(folder, name)
    return p if os.path.isfile(p) else None


def make_handler(speaker: Speaker, sites=DEFAULT_SITES, quiet: bool = False, clips=None):
    class Handler(BaseHTTPRequestHandler):
        server_version = 'nimrod-tts'
        sys_version = ''
        protocol_version = 'HTTP/1.1'
        timeout = 15                       # a client that opens a socket and says nothing is dropped

        def log_message(self, fmt, *args):  # the default prints the request line; never anything said
            if not quiet:
                note(f'{self.command} {self.path.split("?")[0][:40]} ' + (fmt % args)[-24:])

        def _origin(self):
            return self.headers.get('Origin')

        def _guard(self) -> bool:
            why = refusal(self._origin(), self.headers.get('Host'), sites)
            if why:
                note(f'refused: {why}')
                self._json(403, {'ok': False, 'error': why}, cors=False)
                return False
            return True

        def _cors(self):
            o = self._origin()
            if o:
                self.send_header('Access-Control-Allow-Origin', o)
                self.send_header('Vary', 'Origin')
                if self.headers.get('Access-Control-Request-Private-Network') == 'true':
                    self.send_header('Access-Control-Allow-Private-Network', 'true')

        def _send(self, code: int, body: bytes, ctype: str, cors: bool = True):
            self.send_response(code)
            self.send_header('Content-Type', ctype)
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            if cors:
                self._cors()
            self.end_headers()
            if self.command != 'HEAD':
                self.wfile.write(body)

        def _json(self, code: int, obj, cors: bool = True):
            self._send(code, json.dumps(obj).encode('utf-8'), 'application/json', cors)

        def do_OPTIONS(self):
            if not self._guard():
                return
            self.send_response(204)
            self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type')
            self.send_header('Access-Control-Max-Age', '600')
            self.send_header('Content-Length', '0')
            self._cors()
            self.end_headers()

        def do_GET(self):
            if not self._guard():
                return
            path = self.path.split('?')[0]
            if path == '/clips':
                index = os.path.join(clips, 'clips.json') if clips else ''
                if not index or not os.path.isfile(index):
                    self._json(404, {'ok': False, 'error': 'no recordings here'})
                    return
                with open(index, 'rb') as f:
                    self._send(200, f.read(), 'application/json')
                return
            if path.startswith('/clips/'):
                p = clip_file(clips, path[len('/clips/'):])
                if not p:
                    self._json(404, {'ok': False, 'error': 'no such recording'})
                    return
                with open(p, 'rb') as f:
                    self._send(200, f.read(), 'audio/ogg')
                return
            if path != '/health':
                self._json(404, {'ok': False, 'error': 'not found'})
                return
            self._json(200, {'ok': True, 'engine': speaker.engine.name, 'voices': list(speaker.engine.voices),
                             'speakers': {v: speaker.engine.speakers(v) for v in speaker.engine.voices},
                             'protocol': PROTOCOL, 'maxText': MAX_TEXT, 'clips': bool(clips),
                             # (2026-11-28) the tones this voice honours; Piper and the stand-in say every tone plain
                             'tones': list(getattr(speaker.engine, 'tones', ('plain',)))})

        def do_POST(self):
            if not self._guard():
                return
            if self.path.split('?')[0] != '/speak':
                self._json(404, {'ok': False, 'error': 'not found'})
                return
            ctype = (self.headers.get('Content-Type') or '').split(';')[0].strip().lower()
            if ctype != 'application/json':
                self._json(415, {'ok': False, 'error': 'send JSON (Content-Type: application/json)'})
                return
            try:
                n = int(self.headers.get('Content-Length') or '-1')
            except ValueError:
                n = -1
            if n < 0:
                self._json(411, {'ok': False, 'error': 'a length is needed'})
                return
            if n > MAX_BODY:
                self.close_connection = True       # the body is not read, so this connection cannot be reused
                self._json(413, {'ok': False, 'error': f'at most {MAX_BODY} bytes'})
                return
            req, why = read_request(self.rfile.read(n))
            if req is None:
                self._json(400, {'ok': False, 'error': why})
                return
            t0 = time.perf_counter()
            try:
                wav, why = speaker.speak(req['text'], req['voice'], req['rate'], req['speaker'], req.get('tone', 'plain'))
            except Exception as err:            # a broken model must not take the program down
                note(f'synthesis failed: {type(err).__name__}')
                self._json(500, {'ok': False, 'error': 'the voice could not say that'})
                return
            if wav is None:
                self._json(503 if why == 'busy' else 400, {'ok': False, 'error': why})
                return
            note(f'said {len(req["text"])} characters in {time.perf_counter() - t0:.2f} s')
            self._send(200, wav, 'audio/wav')

        def do_PUT(self):
            self._json(405, {'ok': False, 'error': 'GET /health or POST /speak'})

        do_DELETE = do_PATCH = do_PUT

    return Handler


def create_server(engine, host: str = '127.0.0.1', port: int = DEFAULT_PORT, sites=DEFAULT_SITES, quiet: bool = False,
                  clips=None):
    """The server, bound and ready (serve_forever() to run it). Refuses any address that is not this computer."""
    if not is_loopback(host):
        raise ValueError(f'{host} is not this computer: the voice program listens on 127.0.0.1 or ::1 only')

    class Server(ThreadingHTTPServer):
        daemon_threads = True
        allow_reuse_address = True
        address_family = __import__('socket').AF_INET6 if ':' in host else __import__('socket').AF_INET

    return Server((host.strip('[]'), int(port)), make_handler(Speaker(engine), sites, quiet, clips))


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description='A voice for the screen: text to speech on this computer (local_voice.js).')
    ap.add_argument('--model', action='append', default=[], help='a Piper voice (.onnx; its .onnx.json beside it). '
                    'Repeat for more voices; the first is the default.')
    ap.add_argument('--fake', action='store_true', help='a silent stand-in voice, no Piper needed')
    ap.add_argument('--chatterbox', action='store_true', help='Chatterbox Turbo, which can do tones (run with the Python '
                    'that has it installed; slow on a processor)')
    ap.add_argument('--reference', default=None, help='with --chatterbox: a short recording of the voice to speak in')
    ap.add_argument('--clone-voices', default=None, help='with --chatterbox: a folder of cloned voices, each with its consent '
                    'record (consent.py); a voice without a valid one is not loaded')
    ap.add_argument('--host', default='127.0.0.1', help='127.0.0.1 (default) or ::1; nothing else is accepted')
    ap.add_argument('--port', type=int, default=DEFAULT_PORT)
    ap.add_argument('--allow-origin', action='append', default=None,
                    help=f'a website allowed to use the voice (default {", ".join(DEFAULT_SITES)}); repeatable')
    ap.add_argument('--quiet', action='store_true', help='no line per request')
    ap.add_argument('--clips', default=None, help='a folder of recordings made ahead (make_lesson_clips.py), served read only')
    a = ap.parse_args(argv)
    if not is_loopback(a.host):
        note(f'refusing to listen on {a.host}: this computer only (127.0.0.1 or ::1)')
        return 2
    if a.fake:
        engine = FakeEngine()
    elif a.chatterbox:
        from consent import read_voices
        clones, refused = read_voices(a.clone_voices)
        for name, why in refused.items():
            note(f'cloned voice {name} not loaded: {why}')
        t0 = time.perf_counter()
        engine = ChatterboxEngine(reference=a.reference, clones=clones)
        note(f'loaded Chatterbox Turbo in {time.perf_counter() - t0:.1f} s ({len(clones)} cloned voice{"" if len(clones) == 1 else "s"})')
    elif a.model:
        t0 = time.perf_counter()
        engine = PiperEngine(a.model)
        note(f'loaded {", ".join(engine.voices)} in {time.perf_counter() - t0:.1f} s')
    else:
        ap.error('give --model <voice.onnx> (or --fake)')
        return 2
    sites = site_list(a.allow_origin)
    srv = create_server(engine, a.host, a.port, sites, a.quiet, a.clips)
    note(f'listening on http://{a.host}:{a.port} for {", ".join(sites) or "pages on this computer only"} ({engine.name})')
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()
    return 0


if __name__ == '__main__':
    sys.exit(main())
