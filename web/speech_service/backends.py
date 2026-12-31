"""backends.py - the recognisers behind the one protocol.

Each backend makes one `Utterance` per thing somebody said. The service feeds it 16 kHz mono
16-bit little-endian PCM and asks it to finish; nothing else about a backend is visible outside
this file, which is what lets the Pi (Vosk) and a desktop or a GPU box (faster-whisper) answer
the screen in exactly the same words.

    backend.name               e.g. 'whisper:small.en', 'vosk:vosk-model-small-en-us-0.15'
    backend.supports_grammar   True when a word list limits what it can hear (Vosk)
    backend.supports_hints     True when a list of words can LEAN it towards them without limiting it (Whisper)
    backend.open(grammar[, hints])  -> Utterance; grammar is a list of phrases or None (open); hints is a list
                               of words, passed only to a backend whose supports_hints is True
    utt.feed(pcm) -> str|None  a partial transcript when the backend has one, else None
    utt.finish() -> dict       { text, confidence (0..1 or None), words: [{w, conf}] }

`finish()` may be slow (Whisper: ~2 s on the desktop, row 2.28) and is run off the event loop by
the service. Imports of the heavy libraries happen inside the constructors, so the protocol tests
and the fake backend run on a machine with neither installed.
"""
from __future__ import annotations

import contextlib
import json
import math
import os
import sys
import threading
from typing import Iterable

SAMPLE_RATE = 16000


def _clip01(x):
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(v):
        return None
    return max(0.0, min(1.0, v))


def _mean(xs: Iterable[float]):
    xs = [x for x in xs if x is not None]
    return sum(xs) / len(xs) if xs else None


# ---------------------------------------------------------------------------------------------
# faster-whisper (the desktop now; another family computer's GPU when it is free)
# ---------------------------------------------------------------------------------------------
THREADS_MAX = 3


def default_threads() -> int:
    """Physical cores, guessed as half the logical ones, and at most THREADS_MAX.

    Measured 2026-09-30 on the i5-10400 (whisper_desktop_measure_20260930.md): 6 threads (= its
    physical cores) 2.03 s median; the library default 3.01 s; 12 (hyperthreads) 2.42 s. So the
    default is the physical count, and `--threads` overrides it on a machine where halving is
    wrong (no hyperthreading: pass the core count).

    AT MOST 3 (2026-12-27): a room with a TV on keeps this program working, and with every core it slowed everything
    else on the computer. Measured that day on the same desktop, otherwise idle, 24 clips, the same words every time:
        threads   a command   work (core-seconds)
        6         2.27-2.44 s   13.6-14.5
        4         2.34-2.38 s    9.4-9.5
        3         2.47 s         7.5
        2         3.02 s         6.0
    So 3 costs a person about 0.1 s and does about half the work; at 2 the wait starts to grow. A lower priority was the
    other way, and is not used: it would make a person's command slowest when the computer is
    busiest. `--threads 6` puts it back.
    """
    return max(1, min(THREADS_MAX, (os.cpu_count() or 2) // 2))


# ---------------------------------------------------------------------------------------------
# A MODEL FOLDER: a Whisper fine-tuned on one person's voice (2026-10-02)
# ---------------------------------------------------------------------------------------------
# Google's Euphonia toolkit (github.com/google/project-euphonia-app, Apache-2.0) fine-tunes Whisper on
# ~100 phrases read by one person. Its own api converts the checkpoint for faster-whisper with
#     ct2-transformers-converter --model <checkpoint> --output_dir <folder> --quantization int8
#         --copy_files tokenizer.json preprocessor_config.json
# and `--model <folder>` loads that folder (faster-whisper takes a local directory as it is). The page
# that walks a person through it is web/client/voice_model.js.
#
# WHAT A FOLDER MUST HOLD, checked at start-up so a broken one is said at once, file by file:
#   model.bin, config.json  - the converted weights and their shape. Without them nothing loads.
#   tokenizer.json          - REQUIRED although faster-whisper can do without it: missing, it fetches
#                             a stock tokenizer from the internet at load (openai/whisper-tiny[.en])
#                             [training knowledge, faster-whisper 1.x]. A fetch nobody asked for, so
#                             a refusal instead.
#   vocabulary.json / .txt  - the converter writes one or the other depending on its version.
#   preprocessor_config.json - ADVISED, NOT REQUIRED (argued): missing, faster-whisper uses its own
#                             defaults (80 mel bands), which are right for every model up to medium
#                             and wrong for large-v3 (128). Refusing would refuse working folders
#                             (stock converted folders often lack it), so it is a printed note.
WHISPER_FOLDER_FILES = ('model.bin', 'config.json', 'tokenizer.json')
WHISPER_VOCABULARY = ('vocabulary.json', 'vocabulary.txt')
WHISPER_FOLDER_ADVISED = ('preprocessor_config.json',)
CONVERT_HINT = ('Convert the checkpoint again with the tokenizer files copied: ct2-transformers-converter '
                '--model <checkpoint> --output_dir <folder> --quantization int8 '
                '--copy_files tokenizer.json preprocessor_config.json')


# *** WHERE `--my-voice` LOOKS (2026-10-03). *** The site used to carry a "its folder" text box, which it only
# pasted into a command it showed: the service needs a PATH, at START, on the machine it runs on, and a browser
# can give none of that. So the service has one place of its own, beside this file, and nobody types a path.
# A folder and not an environment variable (argued): a folder is visible - you can see whether the model is
# there - and an environment variable is invisible state that would quietly load a different model months later.
# A model kept anywhere else is `--model <folder>`, which already existed. Kept out of git (.gitignore), because
# a person's voice is not project history.
MY_VOICE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'my_voice_model')
MY_VOICE_PORT = 8796      # beside the shared service's 8797; the person's "its port" setting must match

# *** THE NIMROD FOLDER (2026-10-04). *** The site now sets up one folder a person chooses, with a subfolder per
# kind of file (web/client/user_folders.js SUBFOLDERS). Its "Voice model" subfolder is where a converted model
# goes, so `--my-voice` looks there FIRST when it knows the Nimrod folder: from `--root <path>`, or from the one
# line in NIMROD_FOLDER_FILE (a plain text file, argued: a person can open and fix it in Notepad, and a Windows
# path needs no escaping, which JSON would demand of every backslash). MY_VOICE_DIR stays the fallback, as before.
# The subfolder's NAME must be the site's: test_service.py reads user_folders.js and holds the two equal.
VOICE_MODEL_SUBFOLDER = 'Voice model'
NIMROD_FOLDER_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'nimrod_folder.txt')


class ModelFolderError(ValueError):
    """A --model folder that cannot be loaded, with what is wrong said in words."""


@contextlib.contextmanager
def without_torch():
    """faster-whisper's own engine imports torch when it is installed, only to convert models, which nothing here does: about 160 MB in
    use for nothing. So it is told there is none. Who-is-talking (speakers.py) needs it and loads it itself, after this."""
    if 'torch' in sys.modules:
        yield
        return
    sys.modules['torch'] = None
    try:
        yield
    finally:
        if sys.modules.get('torch', 0) is None:
            del sys.modules['torch']


def is_model_folder(model) -> bool:
    """A path (it has a separator, or names a directory that exists), not a model name like small.en.
    The same test faster-whisper itself makes before it would look a name up."""
    m = str(model or '')
    return any(c in m for c in '/\\') or os.path.isdir(m)


def whisper_folder_missing(path: str):
    """(missing, advised): the files a loader needs that are not there, and the advised ones absent."""
    has = lambda f: os.path.isfile(os.path.join(path, f))  # noqa: E731
    missing = [f for f in WHISPER_FOLDER_FILES if not has(f)]
    if not any(has(v) for v in WHISPER_VOCABULARY):
        missing.append('vocabulary.json (or vocabulary.txt)')
    return missing, [f for f in WHISPER_FOLDER_ADVISED if not has(f)]


def check_whisper_folder(path: str):
    """Raise ModelFolderError naming every missing file; return the advised files that are absent."""
    if not os.path.isdir(path):
        raise ModelFolderError(f'the model folder {path} does not exist (or is not a folder)')
    missing, advised = whisper_folder_missing(path)
    if missing:
        raise ModelFolderError(f'the model folder {path} is missing: {", ".join(missing)}. '
                               f'faster-whisper needs these to load it. {CONVERT_HINT}')
    return advised


def whisper_engine_name(model: str) -> str:
    """'whisper:small.en', or 'whisper:<the folder's own name>' - never a full path: it is sent to every
    screen in hello and /health, and a path usually names the person whose computer it is on."""
    m = str(model)
    return f'whisper:{os.path.basename(os.path.normpath(m))}' if is_model_folder(m) else f'whisper:{m}'


def hint_text(hints) -> str:
    """subtitle learning (2026-10-09): the learned words as faster-whisper's `hotwords` string, or '' for none.

    faster-whisper 1.2.1 (installed here, read 2026-10-09: transcribe.py get_prompt) puts `hotwords` in the same
    "previous text" slot `initial_prompt` uses, cut at half the decoder's length (223 tokens). So this is a PROMPT,
    not a hard constraint: it makes the words likelier, it cannot force them. [Unmeasured here: the 2026-09-30
    measurement found a COMMAND prompt pulled silence and "pie" onto command words - the same slot. VAD stays on,
    which stopped every hallucination on silence in that run; whether a list of names does the same is the thing
    to measure on the desktop.] Comma-separated, the way people write a list of names."""
    return ', '.join(str(h).strip() for h in (hints or []) if str(h).strip())


class WhisperBackend:
    supports_grammar = False
    supports_hints = True
    partials = False

    def __init__(self, model: str = 'small.en', device: str = 'cpu', compute_type: str = 'int8',
                 threads: int | None = None, beam_size: int = 5, short_window: int = 12, word_confidence: bool = True,
                 local_only: bool = True):
        # Every default here is the measured recommendation (whisper_desktop_measure_20260930.md):
        # small.en int8, VAD on (it stopped every hallucination on silence/noise/music), temperature
        # 0 (caps the worst case at ~4 s instead of 8-10 s), NO command prompt (it pulled silence and
        # "pie" onto command words). `local_only` refuses to download: a model not already on the
        # machine is an error to report, not a fetch.
        # A FOLDER (one person's own model) is checked before anything heavy is imported, so a broken
        # one fails at once with its missing files named.
        if is_model_folder(model):
            check_whisper_folder(model)
        with without_torch():
            from faster_whisper import WhisperModel  # noqa: WPS433 (heavy import, on purpose here)
        self.model_name = model
        self.name = whisper_engine_name(model)
        self.beam_size = int(beam_size)
        self.short_window = int(short_window)
        self.word_confidence = bool(word_confidence)
        self._model = WhisperModel(model, device=device, compute_type=compute_type,
                                   cpu_threads=int(threads or default_threads()),
                                   local_files_only=bool(local_only))
        # One decode at a time: two at once on one CPU is slower for both, and the second utterance
        # is the later one anyway.
        self._lock = threading.Lock()
        # THE WINDOW THE MODEL LISTENS TO (`_window`, set under the lock): `encode` gets the sound padded to 30 s, and working through that
        # is about 70% of the time, whatever was said. faster-whisper's own `chunk_length` does not shorten it (its transcribe.py pads back
        # to 30 s), so the silence at the end is cut off here, before the encoder.
        self._window = None
        whole = self._model.encode
        self._model.encode = lambda features: whole(features if self._window is None else features[..., :self._window * 100])

    def open(self, grammar=None, hints=None):
        return _WhisperUtterance(self, hints)

    def transcribe(self, pcm: bytes, hints=None) -> dict:
        import numpy as np
        audio = np.frombuffer(pcm, dtype='<i2').astype(np.float32) / 32768.0
        if audio.size == 0:
            return {'text': '', 'confidence': None, 'words': []}
        # subtitle learning: the words people corrected the subtitles to, as `hotwords` (hint_text says what it is).
        extra = {'hotwords': hint_text(hints)} if hint_text(hints) else {}
        # A SHORT ONE IS WORKED OUT IN A SHORTER WINDOW (`_window`, above). Whisper pads everything to 30 s, so three words cost what thirty
        # seconds do. Only under 10 s of sound, so nothing is cut in two. `short_window=0` puts it back.
        # MEASURED 2026-12-31 (computer voices with a room's noise, one core at idle priority): 26 clips, 2 to 4 s of sound: 6.8 s of
        # work at 30 s, 2.5 at 12, and 1.5 at 6. At 12 the words were the same in 17, and the rest were noisy ones that 30 s got wrong too or
        # that differed in a word; at 6, 13 were the same, and one ran on. So 12. At the usual three cores, on a PC in use: 1.1-1.8 s, was
        # 3.4-5.2. (The 12 s of 2026-12-30 was `chunk_length`, which did nothing: the time it seemed to save was the PC being less busy.)
        if self.short_window and audio.size <= 10 * SAMPLE_RATE:
            # AND IT CANNOT RUN ON. In noise the model can write one word over and over ("share, share, share"): one clip took 62 s, and
            # everything said meanwhile was let go as late. Fast speech is about 7 tokens a second, so 10 a second and 20 over is room.
            extra['max_new_tokens'] = 20 + 10 * math.ceil(audio.size / SAMPLE_RATE)
        with self._lock:
            self._window = self.short_window if 'max_new_tokens' in extra else None
            try:
                segments, _info = self._model.transcribe(
                    audio, language='en', beam_size=self.beam_size, vad_filter=True, temperature=0.0,
                    condition_on_previous_text=False, word_timestamps=self.word_confidence, **extra)
                segs = list(segments)
            finally:
                self._window = None
        text = ' '.join(s.text.strip() for s in segs).strip()
        words = []
        for s in segs:
            for w in (getattr(s, 'words', None) or []):
                ww = (w.word or '').strip()
                if ww:
                    words.append({'w': ww, 'conf': _clip01(w.probability)})
        # CONFIDENCE: the mean of the words' probabilities when there are words (what the screen
        # marks word by word), else exp(average log-probability) of the segments. Neither is a
        # calibrated probability [training knowledge]; it is "how sure", compared against the
        # person's own threshold, and measured in the report rather than assumed.
        conf = _mean(w['conf'] for w in words)
        if conf is None and segs:
            conf = _clip01(math.exp(_mean(s.avg_logprob for s in segs) or -10))
        return {'text': text, 'confidence': conf if text else None, 'words': words}


class _WhisperUtterance:
    def __init__(self, backend: WhisperBackend, hints=None):
        self.b = backend
        self.hints = list(hints or [])
        self.buf = bytearray()

    def feed(self, pcm: bytes):
        self.buf.extend(pcm)
        return None          # no partials: Whisper encodes a fixed 30 s window, a re-run per chunk costs ~2 s each

    def finish(self) -> dict:
        return self.b.transcribe(bytes(self.buf), self.hints)


# ---------------------------------------------------------------------------------------------
# Vosk (the Pi: row 2.28 measured it at ~35 ms per answer on a Pi 400)
# ---------------------------------------------------------------------------------------------
class VoskBackend:
    supports_grammar = True
    # subtitle learning (2026-10-09): NO HINTS, argued. Vosk's Python API has no "lean towards these words": in
    # OPEN mode the recogniser takes the model and nothing else, and its GRAMMAR (a model with a dynamic graph,
    # like the small English ones) LIMITS what it can hear to the list - a learned name added there could only be
    # heard as one of the listed phrases, which is the command grammar's job, not a subtitle's. A word the model's
    # vocabulary lacks is dropped from a grammar with a warning [training knowledge]; adding a NEW word to a Vosk
    # model means rebuilding its graph with Kaldi's tools, off the Pi. So on the Pi the replacement map
    # (client/subtitle_learning.js) is what fixes a name Vosk keeps mishearing, and the hello says hints: false.
    supports_hints = False
    partials = True
    # Decodes as audio arrives, so its feeding runs on a worker thread per socket (service.py "FEEDING OFF THE EVENT
    # LOOP"): two microphones, or the room and a call, decode on two cores instead of taking turns on one.
    # `--feed-inline` (__main__.py) puts it back on the event loop.
    feed_in_thread = True

    def __init__(self, model_path: str):
        import vosk  # noqa: WPS433
        vosk.SetLogLevel(-1)
        self._vosk = vosk
        self.model_path = model_path
        self.name = f'vosk:{os.path.basename(os.path.normpath(model_path))}'
        self._model = vosk.Model(model_path)

    def open(self, grammar=None):
        if grammar:
            # [unk] always: row 2.28 found a grammar with no way out ALWAYS hears one of its phrases.
            g = list(dict.fromkeys([*grammar, '[unk]']))
            rec = self._vosk.KaldiRecognizer(self._model, SAMPLE_RATE, json.dumps(g))
        else:
            rec = self._vosk.KaldiRecognizer(self._model, SAMPLE_RATE)
        rec.SetWords(True)
        return _VoskUtterance(rec)


class _VoskUtterance:
    def __init__(self, rec):
        self.rec = rec
        self.last_partial = ''
        self.done = []          # results Vosk finalised on its own mid-utterance (a long pause inside)

    def feed(self, pcm: bytes):
        if self.rec.AcceptWaveform(pcm):
            self.done.append(json.loads(self.rec.Result() or '{}'))
            self.last_partial = ''
            return self._joined_text()
        p = json.loads(self.rec.PartialResult() or '{}').get('partial', '')
        if p and p != self.last_partial:
            self.last_partial = p
            return ' '.join(x for x in (self._joined_text(), p) if x)
        return None

    def _joined_text(self):
        return ' '.join(r.get('text', '') for r in self.done if r.get('text')).strip()

    def finish(self) -> dict:
        self.done.append(json.loads(self.rec.FinalResult() or '{}'))
        words = []
        for r in self.done:
            for w in r.get('result', []) or []:
                if w.get('word'):
                    words.append({'w': w['word'], 'conf': _clip01(w.get('conf'))})
        text = self._joined_text()
        # Vosk's per-word `conf` is a posterior [training knowledge]; with a grammar it is often 1.0
        # even when wrong (row 2.28: "hello there" -> "louder" at 1.0), which is why a grammar is an
        # option and not the default.
        return {'text': text, 'confidence': _mean(w['conf'] for w in words) if text else None,
                'words': words}


# ---------------------------------------------------------------------------------------------
# A fake, for the protocol tests and for a screen being built without a model
# ---------------------------------------------------------------------------------------------
class FakeBackend:
    """Answers from a script instead of a model. `script` is a list of texts (or dicts with text /
    confidence / words), used in order and then repeated from the end; or a callable taking the
    utterance's PCM bytes. Nothing is ever heard - it exists so the protocol can be tested anywhere."""

    def __init__(self, script=None, name: str = 'fake', supports_grammar: bool = True,
                 partials: bool = True, delay_s: float = 0.0, supports_hints: bool = False,
                 feed_in_thread: bool = False, feed_delay_s: float = 0.0):
        self.name = name
        self.supports_grammar = supports_grammar
        self.supports_hints = supports_hints
        self.partials = partials
        self.delay_s = float(delay_s)
        # Stand-ins for a backend that decodes as audio arrives (Vosk): fed on a worker thread, and each frame costs time.
        self.feed_in_thread = bool(feed_in_thread)
        self.feed_delay_s = float(feed_delay_s)
        self.feed_threads = set()   # which threads fed it (the tests check it was not the event loop's)
        self.grammars = []
        self.hints = []          # subtitle learning: the hints each utterance was opened with (None = none passed)
        self._script = script if script is not None else ['hello']
        self._i = 0

    def _next(self, pcm: bytes, grammar):
        r = self._script(pcm, grammar)
        if isinstance(r, str):
            words = [{'w': w, 'conf': 0.9} for w in r.split()]
            r = {'text': r, 'confidence': 0.9 if r else None, 'words': words}
        return r

    def open(self, grammar=None, hints=None):
        self.grammars.append(list(grammar) if grammar else None)
        self.hints.append(list(hints) if hints is not None else None)
        return _FakeUtterance(self, grammar, self._i)

    def _pick(self, pcm: bytes, grammar, i: int):
        if callable(self._script):
            return self._next(pcm, grammar)
        s = list(self._script)
        r = s[min(i, len(s) - 1)] if s else ''
        if isinstance(r, str):
            words = [{'w': w, 'conf': 0.9} for w in r.split()]
            r = {'text': r, 'confidence': 0.9 if r else None, 'words': words}
        return r


class _FakeUtterance:
    def __init__(self, b: FakeBackend, grammar, index: int = 0):
        # The script entry is fixed when the utterance OPENS, so which answer an utterance gets
        # never depends on which decode thread finishes first.
        b._i += 1
        self.index = index
        self.b = b
        self.grammar = grammar
        self.buf = bytearray()
        self.n = 0

    def feed(self, pcm: bytes):
        if self.b.feed_delay_s:
            import time
            time.sleep(self.b.feed_delay_s)
        self.b.feed_threads.add(threading.get_ident())
        self.buf.extend(pcm)
        self.n += 1
        return f'partial {self.n}' if self.b.partials else None

    def finish(self) -> dict:
        if self.b.delay_s:
            import time
            time.sleep(self.b.delay_s)
        return self.b._pick(bytes(self.buf), self.grammar, self.index)


def make_backend(kind: str, **kw) -> object:
    if kind == 'whisper':
        return WhisperBackend(**{k: v for k, v in kw.items() if k in (
            'model', 'device', 'compute_type', 'threads', 'beam_size', 'word_confidence', 'local_only')})
    if kind == 'vosk':
        return VoskBackend(kw['model'])
    if kind == 'fake':
        return FakeBackend(script=kw.get('script'))
    if kind == 'none':
        return None          # a wake-word-only service: no transcription at all
    raise ValueError(f'unknown backend {kind!r}')


# ---------------------------------------------------------------------------------------------
# WAKE-WORD DETECTORS (row 2.28 / note AO 2): a stream, not utterances
# ---------------------------------------------------------------------------------------------
# A wake detector does not transcribe. It scores ONE phrase, continuously, every 80 ms, and says
# when the score crosses its threshold - so the screen can show "Listening" and duck the video the
# moment the phrase ends, while the command itself goes to Whisper/Vosk as before (~2 s later on the
# desktop). Bench numbers: openwakeword_measure_20261001.md (private repo).
#
#     detector.name              e.g. 'oww:hey_jarvis'
#     detector.words             what it can hear, e.g. ['hey_jarvis']
#     detector.stream() -> s     one per connection (each holds its own ~10 s of audio features)
#     s.feed(pcm) -> [events]    {word, score, atMs}: atMs = where in THIS stream's audio it fired
#
# *** ONE FIRE PER CROSSING. *** The score stays over the threshold for several 80 ms frames while
# the phrase ends; a detector that fired on each would duck, unduck and re-duck. After a fire the
# word is quiet until its score has dropped back under the threshold AND `refractory_s` has passed.

WAKE_THRESHOLD = 0.5      # openWakeWord's own documented default; a flag (--wake-threshold)
WAKE_REFRACTORY_S = 2.0   # nobody says the wake phrase twice inside 2 s; a flag (--wake-refractory-s)
_OWW_CHUNK = 1280         # 80 ms at 16 kHz: the frame openWakeWord's models step by

# The project's own trained phrases (2026-10-02, trained on the desktop; how, and how they measured:
# wakeword_training_20261002.md in the private repo, and models/README.md here). `--wake
# computer_please` means models/computer_please.onnx; the event's `word` is that same name.
WAKE_MODELS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'models')


def resolve_wake_models(names, models_dir: str = WAKE_MODELS_DIR):
    """A bare name with a file in models/ becomes that file's path. Anything else - a path, or one of
    openWakeWord's pre-trained names such as hey_jarvis - passes through unchanged."""
    out = []
    for n in names:
        n = str(n)
        bare = not any(c in n for c in '/\\') and not n.endswith(('.onnx', '.tflite'))
        p = os.path.join(models_dir, n + '.onnx')
        out.append(p if bare and os.path.isfile(p) else n)
    return out


class _Edge:
    """The one-fire-per-crossing rule, shared by the real detector and the fake."""

    def __init__(self, threshold: float, refractory_s: float):
        self.threshold = float(threshold)
        self.refractory = float(refractory_s)
        self.last = {}        # word -> audio seconds of its last fire
        self.armed = {}       # word -> may fire again

    def check(self, word: str, score: float, t: float):
        armed = self.armed.get(word, True)
        last = self.last.get(word)
        if score >= self.threshold:
            if armed and (last is None or t - last >= self.refractory):
                self.armed[word] = False
                self.last[word] = t
                return True
            return False
        if not armed and (last is None or t - last >= self.refractory):
            self.armed[word] = True
        return False


class OpenWakeWordDetector:
    def __init__(self, models=('hey_jarvis',), threshold: float = WAKE_THRESHOLD,
                 refractory_s: float = WAKE_REFRACTORY_S, vad_threshold: float = 0.0,
                 framework: str = 'onnx'):
        # `models`: openWakeWord's pre-trained names ('hey_jarvis', 'alexa', ...) or paths to a
        # custom .onnx/.tflite. NOTHING IS DOWNLOADED HERE: a model missing from the machine is an
        # error to report (the models were fetched once, by hand, with Mike's OK - 2026-10-01).
        # onnx, not tflite: tflite-runtime has no wheel for Python 3.13 on the Pi (Trixie), and
        # onnxruntime is what openWakeWord uses on Windows anyway - one framework everywhere.
        import openwakeword  # noqa: WPS433 (heavy import, on purpose here)
        self._oww = openwakeword
        self.models = resolve_wake_models(models)
        self.threshold = float(threshold)
        self.refractory_s = float(refractory_s)
        self.vad_threshold = float(vad_threshold)
        self.framework = framework
        probe = self._model()                  # fail at start-up, not on the first connection
        self.words = list(probe.models.keys())
        self.name = 'oww:' + '+'.join(self.words)

    def _model(self):
        return self._oww.Model(wakeword_models=list(self.models), inference_framework=self.framework,
                               vad_threshold=self.vad_threshold)

    def stream(self):
        return _OwwStream(self)


class _OwwStream:
    def __init__(self, d: OpenWakeWordDetector):
        import numpy as np  # noqa: WPS433
        self._np = np
        self.d = d
        self.model = d._model()
        # openWakeWord keeps 10 s of raw audio in a deque and list()-copies all of it every 80 ms step,
        # but reads only the last ~110 ms. 2 s is plenty: measured 2026-10-01, scores identical (max
        # difference 3e-7), the step ~10% cheaper on the Pi 400 (28.9% -> 25.6% of a core) and ~1/3
        # cheaper on the desktop. A private attribute, so only when it is there.
        from collections import deque  # noqa: WPS433
        pre = getattr(self.model, 'preprocessor', None)
        if pre is not None and isinstance(getattr(pre, 'raw_data_buffer', None), deque):
            pre.raw_data_buffer = deque(pre.raw_data_buffer, maxlen=SAMPLE_RATE * 2)
        self.edge = _Edge(d.threshold, d.refractory_s)
        self.pending = bytearray()
        self.samples = 0                       # audio fed so far, for atMs

    def feed(self, pcm: bytes):
        self.pending.extend(pcm)
        out = []
        step = _OWW_CHUNK * 2
        while len(self.pending) >= step:
            chunk = bytes(self.pending[:step])
            del self.pending[:step]
            self.samples += _OWW_CHUNK
            scores = self.model.predict(self._np.frombuffer(chunk, dtype='<i2'))
            t = self.samples / SAMPLE_RATE
            for word, score in scores.items():
                s = float(score)
                if self.edge.check(word, s, t):
                    out.append({'word': word, 'score': round(s, 3), 'atMs': round(t * 1000)})
        return out

    def reset(self):
        self.model.reset()
        self.pending.clear()


class FakeWakeDetector:
    """For the tests: fires `word` wherever a 20 ms run of the sample value `marker` appears in the
    audio. Same edge rule as the real one, so the tests exercise it."""

    def __init__(self, word: str = 'computer_please', marker: int = 12345, score: float = 0.9,
                 threshold: float = WAKE_THRESHOLD, refractory_s: float = WAKE_REFRACTORY_S):
        self.words = [word]
        self.name = f'fake-wake:{word}'
        self.word, self.marker, self.score = word, int(marker), float(score)
        self.threshold, self.refractory_s = float(threshold), float(refractory_s)

    def stream(self):
        return _FakeWakeStream(self)


class _FakeWakeStream:
    def __init__(self, d: FakeWakeDetector):
        self.d = d
        self.edge = _Edge(d.threshold, d.refractory_s)
        self.samples = 0
        self.mark = d.marker.to_bytes(2, 'little', signed=True) * 320

    def feed(self, pcm: bytes):
        out = []
        n = len(pcm) // 2
        hit = self.mark in pcm
        self.samples += n
        t = self.samples / SAMPLE_RATE
        if self.edge.check(self.d.word, self.d.score if hit else 0.0, t):
            out.append({'word': self.d.word, 'score': self.d.score, 'atMs': round(t * 1000)})
        return out

    def reset(self):
        pass


def make_wake(models, **kw):
    if not models:
        return None
    if list(models) == ['fake']:
        return FakeWakeDetector()
    return OpenWakeWordDetector(models=models, **{k: v for k, v in kw.items() if k in (
        'threshold', 'refractory_s', 'vad_threshold', 'framework')})


__all__ = ['SAMPLE_RATE', 'WhisperBackend', 'ModelFolderError', 'is_model_folder', 'whisper_folder_missing',
           'check_whisper_folder', 'whisper_engine_name', 'WHISPER_FOLDER_FILES', 'MY_VOICE_DIR', 'MY_VOICE_PORT', 'VOICE_MODEL_SUBFOLDER',
           'NIMROD_FOLDER_FILE', 'VoskBackend', 'FakeBackend', 'make_backend', 'default_threads',
           'OpenWakeWordDetector', 'FakeWakeDetector', 'make_wake', 'WAKE_THRESHOLD', 'WAKE_REFRACTORY_S',
           'WAKE_MODELS_DIR', 'resolve_wake_models']
