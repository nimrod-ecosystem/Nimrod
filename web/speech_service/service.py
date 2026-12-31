"""service.py - THE PROTOCOL, and the two thin servers that speak it (rows 2.46, 2.47).

*** WHAT THIS CARRIES: A ROOM'S SOUND. *** Whatever connects sends the microphone audio of the room
the screen is in. By default this binds 127.0.0.1, so the sound never leaves the machine it was
heard on. Binding any other address (a Tailscale address, so a screen can send to a desktop or a
GPU box) is an explicit flag in `__main__.py`, needs a shared secret, and is an OPTION the person
whose room it is has to choose on the screen (Mike, 2026-09-30: her audio to his desktop "is fine
for an option"; another family computer when its GPU is free is another option; both OFF by default).
Only pages from the person's Nimrod (and pages on this computer) may connect: "WHICH WEB PAGES", below.

ONE PROTOCOL, over one WebSocket at /speech. Text frames are JSON; binary frames are audio.

  client -> service
    {"type":"hello", "secret"?:str, "rate":16000}      FIRST, always. Wrong or missing secret (when
                                                       the service has one): an error, then close 4401.
    {"type":"mode", "mode":"open"|"grammar", "grammar":[..]|null}
                                                       how to listen from the next utterance on. A
                                                       backend without grammars ignores it (hello says).
    {"type":"hints", "words":[str]}                    subtitle learning (2026-10-09): words people corrected the
                                                       subtitles to, from the next utterance on. Only a backend
                                                       that leans towards words without being limited to them
                                                       uses them (Whisper's hotwords; hello's "hints"); [] clears.
                                                       Kept in memory for this socket only, never written down.
    {"type":"begin", "utteranceId":str}                somebody started talking
    <binary>                                           16 kHz mono 16-bit little-endian PCM, for the
                                                       utterance begun last
    {"type":"end", "utteranceId":str}                  they stopped: transcribe it
    {"type":"cancel", "utteranceId":str}               never mind (a click, not speech)
    {"type":"wake", "on":bool}                         start/stop the WAKE STREAM (a service started
                                                       with --wake). While on, EVERY binary frame -
                                                       inside an utterance or not - is also scored by
                                                       the wake detector. Not stored: the detector
                                                       holds its last ~10 s of features in memory.
  WHO IS TALKING (row 2.56, speakers.py - only on a service with a speaker engine, see hello's "speakers"):
    {"type":"speakers", "on":bool, "sureAt"?:0..1}     from the next utterance on, every final says who
                                                       ("speaker", below). sureAt: the person's own "how
                                                       sure before naming" (default 0.8).
    {"type":"enrol", "person":id, "name":str}          SETTING UP A VOICE: each utterance from now on is
                                                       also turned into numbers, and its audio let go.
    {"type":"enrol-done", "person":id}                 make the voiceprint from them and keep it HERE
    {"type":"enrol-cancel"}                            never mind: everything collected is dropped
    {"type":"forget", "person":id}                     delete that person's voiceprint from this computer
    {"type":"voiceprints"}                             who is set up here (names and dates, never numbers)

  service -> client
    {"kind":"hello", "engine", "grammar":bool, "partials":bool, "protocol":1, "wake":[words],
       "speakers":engine name|null, "hints":bool}
    {"kind":"partial", "utteranceId", "text", "engine"}                (backends that have them)
    {"kind":"final", "utteranceId", "text", "confidence":0..1|null,
       "words":[{"w","conf"}], "engine", "ms":decode ms, "audioMs", "cut":bool,
       "skipped"?:"late"|"queue" (never worked out, so no words: MAX_WAIT_S below),
       "speaker": null (not asked) | {"who":name|null, "person":id|null, "sure":0..1|null,
                                      "maybe":name|null, "engine"[, "why"]}}
         *** who is a LABEL on the words, never a condition on them: a final is sent whatever who is. ***
    {"kind":"enrol-heard", "person", "utteranceId", "clips", "seconds"[, "short":true]}
    {"kind":"enrolled", "person", "name", "clips", "seconds", "enrolledAt", "dropped"}
    {"kind":"enrol-failed", "person", "error":a sentence}
    {"kind":"forgotten", "person", "existed":bool}
    {"kind":"voiceprints", "people":[{"person","name","engine","enrolledAt","clips","seconds","usable"}]}
         *** NO MESSAGE EVER CARRIES A VOICEPRINT'S NUMBERS (speakers.py, invariant 1). ***
    {"kind":"wake", "word", "score":0..1, "atMs":where in the stream, "ms":compute ms,
       "detector", "utteranceId"?:the one open on this socket}           (once per crossing)
    {"kind":"error", "error":str, "utteranceId"?}

A WAKE-ONLY SERVICE (`--backend none --wake hey_jarvis`) answers hello with engine 'none' and
refuses `begin`; a screen streams to it for wake events and sends its utterances elsewhere. The
two can also share one process (`--backend vosk --wake ...`), each on its own socket.

THE CLIENT DECIDES WHERE AN UTTERANCE STARTS AND ENDS, not the service. That is what lets one
utterance go to several services (the ranked list) and come back under ONE id from each - a fast
guess from the Pi and a better one from the desktop are then two answers to the same question,
not two unrelated transcripts to be lined up by clock time.
"""
# No `from __future__ import annotations` here: FastAPI reads the handler's `ws: WebSocket`
# annotation at runtime, and WebSocket is imported inside `create_app` (so the Pi, with no FastAPI,
# can still import this file).
import asyncio
import hmac
import json
import re
import sys
import time

from .speakers import ENROL_MAX_CLIPS, SURE_NAMED, person_ok

PROTOCOL = 1
SAMPLE_RATE = 16000
SPEAKER_TYPES = frozenset({'speakers', 'enrol', 'enrol-done', 'enrol-cancel', 'forget', 'voiceprints'})
# The longest one utterance may be before later audio is dropped (and `cut` says so). 30 s: Whisper
# reads a fixed 30 s window, so audio past it would be ignored anyway, and a stuck "begin" with no
# "end" must not grow memory forever. A flag (`--max-utterance-s`).
MAX_UTTERANCE_S = 30.0
# *** THE QUEUE IS SHORT, AND WORK NOBODY IS WAITING FOR IS NOT DONE (2026-12-27). *** Whisper works on one utterance
# at a time (~2 s each on the desktop, however short), and a microphone near a TV can cut more utterances than that. The
# queue had no limit and outlived the screen: one open tab kept 5-6 of 12 cores busy without a gap, and closing it would
# still have left everything queued to be worked out. Three rules, for one screen's connection:
#   * the screen hung up: everything queued is dropped (`Session.hang_up`). The one being worked on finishes.
#   * MAX_WAIT_S: an utterance that has waited this long since its end is not worked out. 15 s, the page's own GIVE_UP_MS
#     (web/client/speech_engines.js; a test holds them equal): past it the page has already closed that utterance.
#   * QUEUE_MAX: at most this many wait behind the one being worked on; past it the OLDEST is let go, because the newest
#     is the one somebody may be waiting for. 4: about 8 s of work at ~2 s each, so what is kept is normally answered
#     inside MAX_WAIT_S even on a computer half as fast. Against: a caption can be lost when the computer is that far
#     behind. Before, every caption after it came later and later instead.
# One let go is still ANSWERED: a final with no words and `skipped` ('late' or 'queue'), so a screen does not wait for it.
# Setting up a voice is exempt from all three: those sentences were asked for, and `enrol-done` counts them. A backend
# that decodes as audio arrives (Vosk) is exempt from the last two: by an utterance's end its work is already done.
# The two numbers are flags (`--max-wait-s`, `--queue-max`).
MAX_WAIT_S = 15.0
QUEUE_MAX = 4
# A SCREEN THAT ONLY WANTS COMMANDS says so (`mode` with "commands": true: no subtitles, no dictation, no conversation). In a room
# with a TV on, a command waited behind talk nobody asked for: 42 of one evening's 119 log lines were about things that had waited too long
# (2026-12-31). So for that screen 3 wait, not 4, and the one let go is the LONGEST, not the oldest: a command is a few seconds long and
# talk off a TV is not. The newest is never the one let go. Not "commands first": "Computer please", a pause, then the rest must stay in order.
COMMAND_QUEUE = 3
# subtitle learning (2026-10-09): the most learned words one screen may lean the recogniser towards, and the
# longest one may be. NOT settings, argued: plumbing nobody in a room can judge. 40 words of a few tokens each,
# comma-separated, stays well inside the 223 tokens faster-whisper keeps of its prompt (backends.hint_text); a
# longer list would be cut there anyway, and a longer prompt is more for the decoder to copy onto silence.
# 40 characters is longer than any one name or place.
HINTS_MAX = 40
HINT_CHARS_MAX = 40
CLOSE_UNAUTHORISED = 4401


def clean_hints(words) -> list:
    """A screen's hint list as the service keeps it: strings only, trimmed, no control characters, no repeats
    (case-insensitively), each at most HINT_CHARS_MAX characters, at most HINTS_MAX of them. Anything else: []."""
    if not isinstance(words, list):
        return []
    out, seen = [], set()
    for w in words:
        if not isinstance(w, str):
            continue
        s = ''.join(ch for ch in w if ch.isprintable()).strip()[:HINT_CHARS_MAX].strip()
        if not s or s.lower() in seen:
            continue
        seen.add(s.lower())
        out.append(s)
        if len(out) >= HINTS_MAX:
            break
    return out
CLOSE_PROTOCOL = 4400


# ---------------------------------------------------------------------------------------------
# WHICH WEB PAGES MAY USE THIS SERVICE (found 2026-10-07: it accepted any page from any site).
#
# A browser lets a page on ANY site open a WebSocket to 127.0.0.1 - there is no CORS check on a
# WebSocket. Without this, a page somebody merely visits could connect, send audio and read back
# what was said, or stream the room's sound through the wake detector. So the service checks the
# page's Origin itself, and refuses every other site with 403 before the socket opens.
#
# *** THE SECURITY INVARIANT: a page from a site that is not on the list never gets a socket. ***
#
# Allowed, the same as the helper's status page (nimrod_helper/supervisor.py allowed_origin):
#   * the person's Nimrod and the other addresses it is served at (DEFAULT_SITES, or --allow-origin),
#   * any page on this computer itself (http://127.0.0.1, localhost, [::1], any port: the dev server).
# No Origin header at all: ALLOWED, as the status page serves a request with none. A browser always
# sends Origin when it opens a WebSocket, so a request without one is a program, not a web page - and a
# program on this computer can send whatever Origin it likes, so refusing it would guard nothing. When
# the service listens beyond this computer, the shared secret is what stops a program elsewhere.
# The literal Origin "null" (a sandboxed frame, a page opened from a file) is refused: it names no site.
#
# HOST, while the service listens only on this computer: the Host header must name this computer too.
# That stops "DNS rebinding" (a site that points its own name at 127.0.0.1 so its page counts as
# same-site and sends no Origin). When the service listens on another address (a Tailscale address, by
# choice and with a secret), the name a screen uses for it cannot be known here, so Host is not checked.
# A SECURE NAME IN FRONT OF IT (2026-10-11, DESKTOP_SECOND_PASS.md): `tailscale serve` on this computer gives the
# service an https/wss name (your-desktop.your-tailnet.ts.net) and proxies to 127.0.0.1, keeping that name in Host
# (tailscale ipn/ipnlocal/serve.go: `r.Out.Host = r.In.Host`). `--allow-host <that name>` accepts exactly it; every
# other name is still refused, so the rebinding guard stands.
# ---------------------------------------------------------------------------------------------
# MIRRORS nimrod_helper/settings.py DEFAULTS 'platform' + 'alsoAllow'; test_helper.py fails if they
# drift. Kept here as well because the service also runs on its own (a Pi has no helper).
DEFAULT_SITES = ('https://nimrodecosystem.com', 'https://nimrod.onrender.com')
LOCAL_ORIGIN = re.compile(r'^http://(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$')
LOCAL_HOST = re.compile(r'^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$', re.IGNORECASE)


def site_list(values) -> tuple:
    """--allow-origin values (each may be comma-separated) as a clean tuple. None or [] (not given): DEFAULT_SITES.
    Given but empty (`--allow-origin ""`): no sites at all, only pages on this computer."""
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
    """May a page from `origin` use the service? None or '' (no header: not a web page) may."""
    if origin is None or origin == '':
        return True
    o = str(origin).rstrip('/')
    if LOCAL_ORIGIN.match(o):
        return True
    return o in {str(s).rstrip('/') for s in (sites or ()) if s}


def host_names(values) -> tuple:
    """--allow-host values (each may be comma-separated) as clean lower-case names, no port. None or []: ()."""
    out = []
    for v in values or ():
        for s in str(v).split(','):
            s = s.strip().lower().rstrip('.')
            if s and s not in out:
                out.append(s)
    return tuple(out)


def host_refusal(host, also=()) -> str:
    """'' when a Host header names this computer (or there is none), else why not. For a server that listens
    only on this computer; the helper's status page uses it too (nimrod_helper/supervisor.py).
    `also`: names the person allowed by hand (--allow-host) - the secure name a proxy on this computer answers to
    (`tailscale serve`, DESKTOP_SECOND_PASS.md). Such a proxy keeps the name the screen used in Host, so without
    this the service would refuse its own proxy. Matched whole, case-insensitive, any port."""
    if host and not LOCAL_HOST.match(str(host).strip()):
        name = str(host).strip().lower()
        name = re.sub(r':\d+$', '', name).rstrip('.') if not name.startswith('[') else name
        if also and name in also:
            return ''
        return f'host {str(host)[:200]} is not this computer'
    return ''


def refusal(origin, host, sites=DEFAULT_SITES, loopback: bool = True, hosts=()) -> str:
    """'' when the request may go on, else why not (said in the 403 and the log, never anything heard).
    `hosts`: extra Host names accepted while listening only on this computer (see host_refusal)."""
    if not origin_allowed(origin, sites):
        return f'origin {str(origin)[:200]} is not allowed'
    return host_refusal(host, hosts) if loopback else ''


def secret_for(secret: str | None, host, loopback: bool) -> str | None:
    """The pass phrase a connection must give: none for a screen ON THIS COMPUTER (HL 3a, 2026-12-01).
    A pass phrase exists for screens elsewhere (the Pis, through `tailscale serve`, DESKTOP_SECOND_PASS.md); with one
    set, the desktop's own screen - which has no pass phrase to give - was refused, and voice did nothing on it.
    Waived only when BOTH hold: the service listens only on this computer (`loopback`), so a connection can only come
    from a program here; and Host names this computer itself (127.0.0.1, localhost, [::1]), not the name a proxy on
    this computer answers to - `tailscale serve` keeps the screen's own name (its.tailnet.ts.net) in Host, so a Pi
    through it still gives the pass phrase. Argued: AGAINST, any program on this computer may now use the service
    without it - but such a program is already on the computer, and could read the pass phrase from the helper's own
    settings file. A proxy that rewrote Host to 127.0.0.1 would carry the waiver to whoever reaches it: tailscale serve
    does not, and `--allow-host` is how one is named. A service listening beyond this computer never waives it: a Host
    header there is whatever the far end typed."""
    if not secret:
        return None
    if loopback and host and LOCAL_HOST.match(str(host).strip()):
        return None
    return secret


def secrets_match(expected: str | None, given) -> bool:
    if not expected:
        return True
    if not isinstance(given, str):
        return False
    return hmac.compare_digest(expected.encode('utf-8'), given.encode('utf-8'))


class Session:
    """One connected screen. Transport-agnostic: `send(dict)` and `close(code)` are coroutines the
    server hands in, and `on_text` / `on_bytes` are called with what arrives."""

    def __init__(self, backend, send, close, secret: str | None = None,
                 max_utterance_s: float = MAX_UTTERANCE_S, wake=None, speakers=None,
                 max_wait_s: float = MAX_WAIT_S, queue_max: int = QUEUE_MAX):
        self.b = backend
        self.wake = wake              # a detector (backends.make_wake) or None
        self.wake_stream = None       # this socket's stream, while the screen asked for one
        self.speakers = speakers      # speakers.Speakers or None (row 2.56)
        self.spk_on = False           # this screen asked for "who" on its finals
        self.spk_sure_at = SURE_NAMED
        self.enrolling = None         # {'person', 'name', 'clips': [(embedding, seconds)]} while setting up a voice
        self._send = send
        self._close = close
        self.secret = secret or None
        self.commands = False      # COMMAND_QUEUE
        self.max_bytes = int(max(0.5, float(max_utterance_s)) * SAMPLE_RATE * 2)
        self.greeted = False
        self.grammar = None
        self.hints = []               # subtitle learning: this screen's learned words (memory only, this socket)
        self.cur = None               # {'id', 'utt', 'bytes', 'cut'}
        self.tasks = set()
        self.max_wait_s = max(0.0, float(max_wait_s))
        self.queue_max = max(1, int(queue_max))
        self.waiting = []             # ended utterances not started yet, oldest first (MAX_WAIT_S argues the limits)
        self.working = False          # one of this screen's utterances is being worked on
        self._last = None
        self.closed = False
        # FEEDING OFF THE EVENT LOOP (2026-10-10). A backend that decodes AS AUDIO ARRIVES (Vosk: `feed_in_thread`)
        # used to run on the loop itself, so every socket's decoding shared one core: two of a screen's microphones
        # (speech_engines.js speechMic 'both'), or the room and a call's captions at once, decoded one after the other,
        # and a slow open-mode decode held up every other socket's frames, the wake detector's included. Now each
        # such socket feeds its own single worker thread: frames in order (one worker), finish queued behind its own
        # frames, and two sockets on two cores [Vosk's C calls release the GIL - cffi does for every call; training
        # knowledge, to be confirmed on the bench]. A backend that only buffers (Whisper, the fake) stays inline.
        self.pool = None

    def _threaded(self) -> bool:
        return bool(getattr(self.b, 'feed_in_thread', False))

    def _pool(self):
        if self.pool is None:
            from concurrent.futures import ThreadPoolExecutor
            self.pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix='speech-feed')
        return self.pool

    async def send(self, msg: dict):
        if self.closed:
            return
        try:
            await self._send(msg)
        except Exception:  # noqa: BLE001 - a screen that went away is not the service's error
            self.closed = True

    async def fail(self, error: str, code: int, **extra):
        await self.send({'kind': 'error', 'error': error, **extra})
        self.closed = True
        try:
            await self._close(code)
        except Exception:  # noqa: BLE001
            pass

    async def on_text(self, raw: str):
        try:
            msg = json.loads(raw)
        except (TypeError, ValueError):
            await self.send({'kind': 'error', 'error': 'not json'})
            return
        if not isinstance(msg, dict):
            await self.send({'kind': 'error', 'error': 'not an object'})
            return
        t = msg.get('type')
        if not self.greeted:
            if t != 'hello':
                await self.fail('hello first', CLOSE_PROTOCOL)
                return
            if not secrets_match(self.secret, msg.get('secret')):
                await self.fail('secret', CLOSE_UNAUTHORISED)
                return
            rate = msg.get('rate', SAMPLE_RATE)
            if rate != SAMPLE_RATE:
                await self.fail(f'rate must be {SAMPLE_RATE}', CLOSE_PROTOCOL)
                return
            self.greeted = True
            await self.send({'kind': 'hello', 'engine': self.b.name if self.b is not None else 'none',
                             'protocol': PROTOCOL,
                             'grammar': bool(getattr(self.b, 'supports_grammar', False)),
                             'partials': bool(getattr(self.b, 'partials', False)),
                             'wake': list(getattr(self.wake, 'words', None) or []),
                             'speakers': self.speakers.name if self.speakers is not None and self.b is not None
                             else None,
                             'hints': bool(getattr(self.b, 'supports_hints', False))})
            return
        if t in SPEAKER_TYPES:
            await self._speaker_message(t, msg)
            return
        if t == 'wake':
            if msg.get('on') is False:
                self.wake_stream = None
            elif self.wake is None:
                await self.send({'kind': 'error', 'error': 'no wake detector on this service'})
            elif self.wake_stream is None:
                try:
                    self.wake_stream = self.wake.stream()
                except Exception as err:  # noqa: BLE001
                    await self.send({'kind': 'error', 'error': f'wake: {err}'})
            return
        if t == 'begin' and self.b is None:
            await self.send({'kind': 'error', 'error': 'this service only detects wake words',
                             'utteranceId': str(msg.get('utteranceId') or '')})
            return
        if t == 'mode':
            g = msg.get('grammar')
            ok = msg.get('mode') == 'grammar' and isinstance(g, list) and all(isinstance(x, str) for x in g)
            self.grammar = [x for x in g if x] if ok else None
            self.commands = msg.get('commands') is True
        elif t == 'hints':
            # subtitle learning: accepted from any screen, used only by a backend that says it can (hello's hints).
            self.hints = clean_hints(msg.get('words'))
        elif t == 'begin':
            await self._end_current(abandon=True)
            uid = str(msg.get('utteranceId') or '')
            if not uid:
                await self.send({'kind': 'error', 'error': 'begin needs an utteranceId'})
                return
            try:
                g = self.grammar if getattr(self.b, 'supports_grammar', False) else None
                # A GRAMMAR WINS: while the screen asks for a closed list (even of a backend that cannot keep to
                # one), nothing leans it towards names instead of the commands it is waiting for.
                if self.hints and self.grammar is None and getattr(self.b, 'supports_hints', False):
                    utt = self.b.open(g, hints=list(self.hints))
                else:
                    utt = self.b.open(g)
            except Exception as err:  # noqa: BLE001
                await self.send({'kind': 'error', 'error': f'open: {err}', 'utteranceId': uid})
                return
            self.cur = {'id': uid, 'utt': utt, 'bytes': 0, 'cut': False, 'last_partial': None,
                        # Who-is-talking needs the audio itself: a copy is kept for this utterance ONLY when this
                        # screen asked for "who" or is setting up a voice, and let go when the final is sent.
                        'spk': self.spk_on and self.speakers is not None,
                        'enrol': dict(person=self.enrolling['person']) if self.enrolling else None}
            if self.cur['spk'] or self.cur['enrol']:
                self.cur['pcm'] = bytearray()
        elif t == 'end':
            uid = str(msg.get('utteranceId') or '')
            if self.cur and self.cur['id'] == uid:
                await self._end_current(abandon=False)
            else:
                await self.send({'kind': 'error', 'error': 'end for an utterance not begun', 'utteranceId': uid})
        elif t == 'cancel':
            uid = str(msg.get('utteranceId') or '')
            if self.cur and self.cur['id'] == uid:
                self.cur = None
        elif t == 'hello':
            pass   # a second hello is harmless
        else:
            await self.send({'kind': 'error', 'error': f'unknown type {t!r}'})

    async def on_bytes(self, data: bytes):
        if not self.greeted:
            await self.fail('hello first', CLOSE_PROTOCOL)
            return
        if self.wake_stream is not None and data:
            await self._wake_feed(data)
        c = self.cur
        if not c or not data:
            return          # audio between utterances is not anybody's words: dropped, not stored
        if c['cut']:
            return
        room = self.max_bytes - c['bytes']
        if len(data) > room:
            data = data[:max(0, room - (room % 2))]
            c['cut'] = True
        if not data:
            return
        c['bytes'] += len(data)
        if 'pcm' in c:
            c['pcm'].extend(data)
        if self._threaded():
            fut = asyncio.get_running_loop().run_in_executor(self._pool(), c['utt'].feed, data)
            task = asyncio.ensure_future(self._partial_after(c, fut))
            self.tasks.add(task)
            task.add_done_callback(self.tasks.discard)
            return
        try:
            partial = c['utt'].feed(data)
        except Exception as err:  # noqa: BLE001
            await self.send({'kind': 'error', 'error': f'feed: {err}', 'utteranceId': c['id']})
            return
        await self._partial(c, partial)

    async def _partial(self, c, partial):
        if partial is not None and partial != c['last_partial'] and not c.get('done'):
            c['last_partial'] = partial
            await self.send({'kind': 'partial', 'utteranceId': c['id'], 'text': partial, 'engine': self.b.name})

    async def _partial_after(self, c, fut):
        # One worker per socket finishes these in the order they were queued, so partials still go out in order;
        # one that lands after its utterance's final is dropped (`done`).
        try:
            partial = await fut
        except Exception as err:  # noqa: BLE001
            if not c.get('feed_failed'):
                c['feed_failed'] = True
                await self.send({'kind': 'error', 'error': f'feed: {err}', 'utteranceId': c['id']})
            return
        await self._partial(c, partial)

    async def _wake_feed(self, data: bytes):
        # ON THE LOOP, not a thread: one 80 ms step is a few ms (bench: see the report), the order of
        # frames matters, and a thread hop per 20 ms frame would cost more than the step itself.
        t0 = time.perf_counter()
        try:
            hits = self.wake_stream.feed(data)
        except Exception as err:  # noqa: BLE001
            self.wake_stream = None
            await self.send({'kind': 'error', 'error': f'wake: {err}'})
            return
        if not hits:
            return
        ms = round((time.perf_counter() - t0) * 1000, 1)
        for h in hits:
            ev = {'kind': 'wake', 'word': h['word'], 'score': h['score'], 'atMs': h['atMs'], 'ms': ms,
                  'detector': getattr(self.wake, 'name', 'wake')}
            if self.cur:
                ev['utteranceId'] = self.cur['id']
            await self.send(ev)

    async def _end_current(self, abandon: bool):
        c, self.cur = self.cur, None
        if not c or abandon:
            return
        if self._threaded():
            # Queued NOW, straight behind this utterance's own frames on the same worker: it cannot run before them.
            c['finish_fut'] = asyncio.get_running_loop().run_in_executor(self._pool(), c['utt'].finish)
        else:
            c['ended_at'] = time.monotonic()
            self.waiting.append(c)
            # Nothing being worked on: the first in line is about to start, so it is not one of those waiting behind it.
            room = (min(self.queue_max, COMMAND_QUEUE) if self.commands else self.queue_max) + (0 if self.working else 1)
            mine = [w for w in self.waiting if not w.get('enrol') and not w.get('skip')]
            if len(mine) > room:
                self._let_go(max(mine[:-1], key=lambda w: w['bytes']) if self.commands and len(mine) > 1 else mine[0], 'queue')
        # IN ORDER: each utterance's decode waits for the one before it, so finals come back in the
        # order things were said (a screen reading them as a conversation depends on it).
        task = asyncio.ensure_future(self._finish(c, self._last))
        self._last = task
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)

    @staticmethod
    def _let_go(c, why: str):
        """This one will not be worked out: its sound goes now, not when its turn comes."""
        c['skip'] = why
        c['utt'] = None
        c.pop('pcm', None)

    async def _finish(self, c, before=None):
        if before is not None:
            try:
                await before
            except Exception:  # noqa: BLE001 - its own error was already sent
                pass
        if c in self.waiting:
            self.waiting.remove(c)
        if not c.get('enrol') and not c.get('skip'):
            if self.closed:
                self._let_go(c, 'gone')
            elif 'ended_at' in c and time.monotonic() - c['ended_at'] > self.max_wait_s:
                self._let_go(c, 'late')
        if c.get('skip'):
            c['done'] = True
            note_skipped(c['skip'])
            await self.send({'kind': 'final', 'utteranceId': c['id'], 'text': '', 'confidence': None, 'words': [],
                             'engine': self.b.name, 'ms': 0, 'audioMs': round(c['bytes'] / 2 / SAMPLE_RATE * 1000),
                             'cut': bool(c['cut']), 'speaker': None, 'skipped': c['skip']})
            return
        self.working = True
        try:
            await self._work_out(c)
        finally:
            self.working = False

    async def _work_out(self, c):
        t0 = time.perf_counter()
        pcm = bytes(c.pop('pcm', b'') or b'')
        # The words and the voice are worked out SIDE BY SIDE (two threads), so "who" costs the final no more than
        # whichever is slower - on the desktop the voice (~0.1 s) finishes well inside Whisper's ~2 s.
        spk_job = None
        if c.get('enrol') and pcm:
            spk_job = asyncio.ensure_future(self._enrol_clip(c, pcm))
        elif c.get('spk') and self.speakers is not None:
            spk_job = asyncio.ensure_future(self._who(pcm))
        try:
            r = await (c['finish_fut'] if 'finish_fut' in c else asyncio.to_thread(c['utt'].finish))
            c['done'] = True
        except Exception as err:  # noqa: BLE001
            c['done'] = True
            if spk_job is not None:
                await asyncio.gather(spk_job, return_exceptions=True)
            await self.send({'kind': 'error', 'error': f'finish: {err}', 'utteranceId': c['id']})
            return
        speaker = None
        if spk_job is not None:
            try:
                speaker = await spk_job
            except Exception as err:  # noqa: BLE001 - who failing never costs the words
                speaker = {'who': None, 'person': None, 'sure': None, 'maybe': None,
                           'engine': getattr(self.speakers, 'name', None), 'why': 'error', 'error': str(err)[:200]}
        r = r or {}
        await self.send({
            'kind': 'final', 'utteranceId': c['id'], 'text': str(r.get('text') or ''),
            'confidence': r.get('confidence'), 'words': list(r.get('words') or []),
            'engine': self.b.name, 'ms': round((time.perf_counter() - t0) * 1000),
            'audioMs': round(c['bytes'] / 2 / SAMPLE_RATE * 1000), 'cut': bool(c['cut']),
            'speaker': speaker if c.get('spk') and not c.get('enrol') else None,
        })
        if c.get('enrol') and isinstance(speaker, dict) and speaker.get('progress'):
            await self.send(speaker['progress'])

    # ---- who is talking (row 2.56) ------------------------------------------------------------
    async def _who(self, pcm: bytes):
        return await asyncio.to_thread(self.speakers.identify, pcm, self.spk_sure_at)

    async def _enrol_clip(self, c, pcm: bytes):
        """One sentence of a voice being set up: its numbers are kept (in memory, for this socket) and its audio
        is not. Returns a holder whose `progress` is the enrol-heard message (sent after the final)."""
        e = self.enrolling
        person = c['enrol']['person']
        secs = len(pcm) / 2 / SAMPLE_RATE
        heard = {'kind': 'enrol-heard', 'person': person, 'utteranceId': c['id']}
        if e is None or e['person'] != person:
            return {'progress': None}                 # cancelled meanwhile: nothing kept
        if secs < self.speakers.min_s:
            return {'progress': {**heard, 'clips': len(e['clips']), 'seconds': round(sum(s for _, s in e['clips']), 1),
                                 'short': True}}
        try:
            vec = await asyncio.to_thread(self.speakers.embed, pcm)
        except Exception as err:  # noqa: BLE001
            return {'progress': {'kind': 'enrol-failed', 'person': person, 'error': str(err)[:300]}}
        if self.enrolling is e and len(e['clips']) < ENROL_MAX_CLIPS:
            e['clips'].append((vec, secs))
        return {'progress': {**heard, 'clips': len(e['clips']), 'seconds': round(sum(s for _, s in e['clips']), 1)}}

    async def _speaker_message(self, t: str, msg: dict):
        sp = self.speakers
        if sp is None or self.b is None:
            await self.send({'kind': 'error', 'error': 'no speaker identification on this service'})
            return
        if t == 'speakers':
            self.spk_on = msg.get('on') is not False
            try:
                v = float(msg.get('sureAt', SURE_NAMED))
                self.spk_sure_at = v if 0 < v <= 1.01 else SURE_NAMED
            except (TypeError, ValueError):
                self.spk_sure_at = SURE_NAMED
            return
        if t == 'voiceprints':
            people = await asyncio.to_thread(sp.store.summary, sp.name)
            await self.send({'kind': 'voiceprints', 'people': people})
            return
        person = msg.get('person')
        if t == 'enrol-cancel':
            self.enrolling = None
            return
        if not person_ok(person):
            await self.send({'kind': 'enrol-failed' if t != 'forget' else 'error', 'person': None,
                             'error': 'That person cannot be set up here (their id is not one this computer can '
                                      'store).'})
            return
        if t == 'forget':
            existed = await asyncio.to_thread(sp.forget, person)
            await self.send({'kind': 'forgotten', 'person': person, 'existed': bool(existed)})
            return
        if t == 'enrol':
            self.enrolling = {'person': person, 'name': str(msg.get('name') or '').strip()[:80], 'clips': []}
            return
        if t == 'enrol-done':
            # After every sentence already said has been worked out: chained behind the decodes, in order.
            task = asyncio.ensure_future(self._enrol_done(person, self._last))
            self._last = task
            self.tasks.add(task)
            task.add_done_callback(self.tasks.discard)

    async def _enrol_done(self, person: str, before=None):
        if before is not None:
            try:
                await before
            except Exception:  # noqa: BLE001
                pass
        e = self.enrolling
        if e is None or e['person'] != person:
            await self.send({'kind': 'enrol-failed', 'person': person, 'error': 'Setting up that voice was not started '
                             'on this connection, or it was canceled. Nothing was saved.'})
            return
        self.enrolling = None
        try:
            done = await asyncio.to_thread(self.speakers.enrol, person, e['name'], e['clips'])
        except (ValueError, OSError) as err:
            await self.send({'kind': 'enrol-failed', 'person': person, 'error': str(err)[:300]})
            return
        await self.send({'kind': 'enrolled', **done})

    async def hang_up(self):
        """The screen is gone: drop what is queued (MAX_WAIT_S argues it) and wait only for the one being worked on."""
        self.closed = True
        self.cur = None
        self.wake_stream = None
        for c in self.waiting:
            if not c.get('enrol'):
                self._let_go(c, 'gone')
        if self.pool is not None and self.enrolling is None:
            self.pool.shutdown(wait=False, cancel_futures=True)
            self.pool = None
        await self.drain()

    async def drain(self):
        """Wait for everything already said to be worked out."""
        if self.tasks:
            await asyncio.gather(*list(self.tasks), return_exceptions=True)
        if self.pool is not None:
            # Frames of an utterance the screen abandoned may still be queued; nobody waits for them.
            self.pool.shutdown(wait=False, cancel_futures=True)
            self.pool = None


# ---------------------------------------------------------------------------------------------
# THE TWO SERVERS. FastAPI where it is installed (the desktop); plain `websockets` where it is not
# (the bench Pi's Vosk venv has websockets and no FastAPI, and nothing new is installed for this).
# ---------------------------------------------------------------------------------------------
_last_refusal = [0.0]
_skipped = {'n': 0, 'at': None}


def note_skipped(why: str, every_s: float = 60.0) -> None:
    """A line in the log when utterances are let go, at most one a minute (a TV would fill the log otherwise), with how
    many since the last line. Before, a program far behind looked just like an idle one. Never anything heard."""
    _skipped['n'] += 1
    now = time.monotonic()
    if _skipped['at'] is None or now - _skipped['at'] >= every_s:
        n, _skipped['n'], _skipped['at'] = _skipped['n'], 0, now
        print(f'speech service: {n} utterance(s) not worked out (the last one: {why})', file=sys.stderr, flush=True)


# ONE COPY PER PORT (2026-10-07, the same fix as media_agent/agent.py "one copy per port"). uvicorn turns on
# SO_REUSEADDR, and on Windows that lets a second program bind a port another is already listening on: a copy
# started by hand beside the helper's both "start", and a page's socket goes to either one. So the service
# makes its own socket and hands it to the server:
#   * Windows: SO_EXCLUSIVEADDRUSE (Windows' own answer), so the second bind fails.
#   * Elsewhere: SO_REUSEADDR, as uvicorn and asyncio set it there. It never lets two programs LISTEN on one
#     port, and it lets a service that was just restarted bind again straight away.
# It only BINDS here; the server starts listening once the model has loaded. Bound is enough to hold the port
# (on Windows), and the helper reads "something answers on the port" as "running", so listening before the
# model is ready would tell its status page the speech program is running while it is still loading.
# Elsewhere two copies started in the same second can both bind; the second then fails when it starts to listen.
def listen_socket(host: str, port: int):
    """A TCP socket bound to host:port, for the server to listen on. Raises OSError when the port is taken."""
    import socket
    sock = socket.socket(socket.AF_INET6 if ':' in host else socket.AF_INET, socket.SOCK_STREAM)
    try:
        if sys.platform == 'win32' and hasattr(socket, 'SO_EXCLUSIVEADDRUSE'):
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        else:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.bind((host, int(port)))
    except OSError:
        sock.close()
        raise
    return sock


def note_refusal(why: str, every_s: float = 10.0) -> None:
    """One line in the log for a refused page, at most one per 10 s: a page that keeps trying must not fill
    the log (the helper moves a log aside only when the part starts again)."""
    now = time.monotonic()
    if now - _last_refusal[0] >= every_s:
        _last_refusal[0] = now
        print(f'speech service: refused a connection (403): {why}', file=sys.stderr, flush=True)


def create_app(backend, secret: str | None = None, max_utterance_s: float = MAX_UTTERANCE_S, wake=None,
               sites=DEFAULT_SITES, loopback: bool = True, speakers=None, hosts=(),
               max_wait_s: float = MAX_WAIT_S, queue_max: int = QUEUE_MAX):
    from fastapi import FastAPI, WebSocket, WebSocketDisconnect
    from fastapi.responses import JSONResponse, Response

    app = FastAPI(title='speech service', docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware('http')
    async def guard(request, call_next):
        # Plain HTTP (/health and its preflight). The same check as the socket below; an allowed page gets
        # the same CORS answer the helper's status page gives (its Origin echoed, the private-network
        # preflight answered), so a page on the person's Nimrod may read /health.
        origin = request.headers.get('origin')
        why = refusal(origin, request.headers.get('host'), sites, loopback, hosts)
        if why:
            note_refusal(why)
            return JSONResponse({'ok': False, 'error': why}, status_code=403)
        if request.method == 'OPTIONS':
            resp = Response(status_code=204)
            resp.headers['Access-Control-Allow-Methods'] = 'GET, OPTIONS'
            resp.headers['Access-Control-Max-Age'] = '600'
        else:
            resp = await call_next(request)
        if origin:
            resp.headers['Access-Control-Allow-Origin'] = origin
            resp.headers['Vary'] = 'Origin'
            if request.headers.get('access-control-request-private-network') == 'true':
                resp.headers['Access-Control-Allow-Private-Network'] = 'true'
        return resp

    @app.get('/health')
    def health():
        # Says only that it is up and which engine. Never anything heard.
        return {'ok': True, 'engine': backend.name if backend is not None else 'none', 'protocol': PROTOCOL,
                'secret': bool(secret), 'wake': list(getattr(wake, 'words', None) or []),
                'speakers': speakers.name if speakers is not None and backend is not None else None}

    @app.websocket('/speech')
    async def speech(ws: WebSocket):
        why = refusal(ws.headers.get('origin'), ws.headers.get('host'), sites, loopback, hosts)
        if why:
            note_refusal(why)
            # Closed BEFORE it is accepted: the server answers the handshake with HTTP 403, and no socket opens.
            await ws.close(code=1008)
            return
        await ws.accept()
        s = Session(backend, ws.send_json, lambda code: ws.close(code=code),
                    secret=secret_for(secret, ws.headers.get('host'), loopback),
                    max_utterance_s=max_utterance_s, wake=wake, speakers=speakers,
                    max_wait_s=max_wait_s, queue_max=queue_max)
        try:
            while not s.closed:
                m = await ws.receive()
                if m.get('type') == 'websocket.disconnect':
                    break
                if m.get('bytes') is not None:
                    await s.on_bytes(m['bytes'])
                elif m.get('text') is not None:
                    await s.on_text(m['text'])
        except WebSocketDisconnect:
            pass
        finally:
            await s.hang_up()

    return app


async def serve_websockets(backend, host: str, port: int, secret: str | None = None,
                           max_utterance_s: float = MAX_UTTERANCE_S, ready=None, wake=None,
                           sites=DEFAULT_SITES, loopback: bool | None = None, sock=None, speakers=None, hosts=(),
                           max_wait_s: float = MAX_WAIT_S, queue_max: int = QUEUE_MAX):
    """`sock`: a socket from listen_socket() to serve on (host and port are then only what it was bound to)."""
    from http import HTTPStatus
    from websockets.asyncio.server import serve

    if loopback is None:
        loopback = host in ('127.0.0.1', 'localhost', '::1')

    def guard(connection, request):
        # Before the handshake completes: a page from another site gets HTTP 403 and no socket.
        why = refusal(request.headers.get('Origin'), request.headers.get('Host'), sites, loopback, hosts)
        if why:
            note_refusal(why)
            return connection.respond(HTTPStatus.FORBIDDEN, f'{why}\n')
        return None

    async def handler(ws):
        if ws.request is not None and ws.request.path.split('?')[0] != '/speech':
            await ws.close(code=CLOSE_PROTOCOL)
            return

        async def send(msg):
            await ws.send(json.dumps(msg))

        async def close(code):
            await ws.close(code=code)

        req_host = ws.request.headers.get('Host') if ws.request is not None else None
        s = Session(backend, send, close, secret=secret_for(secret, req_host, loopback),
                    max_utterance_s=max_utterance_s, wake=wake, speakers=speakers,
                    max_wait_s=max_wait_s, queue_max=queue_max)
        try:
            async for m in ws:
                if isinstance(m, (bytes, bytearray)):
                    await s.on_bytes(bytes(m))
                else:
                    await s.on_text(m)
                if s.closed:
                    break
        except Exception:  # noqa: BLE001 - the screen hung up
            pass
        finally:
            await s.hang_up()

    where = {'sock': sock} if sock is not None else {'host': host, 'port': port}
    async with serve(handler, max_size=2 ** 20, process_request=guard, **where) as server:
        if ready is not None:
            ready.set()
        await server.serve_forever()
