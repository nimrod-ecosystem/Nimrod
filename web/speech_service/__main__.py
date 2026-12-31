"""Run the speech service.

From `web/`:

    py -3.13 -m speech_service --backend whisper                 # this desktop, faster-whisper small.en
    python3 -m speech_service --backend vosk --model ~/vosk-bench/models/vosk-model-small-en-us-0.15
    py -3.13 -m speech_service --backend fake                    # the protocol with no model
    python3 -m speech_service --backend none --wake hey_jarvis   # wake events only (openWakeWord)
    python3 -m speech_service --backend none --wake computer_please,nimrod_please   # our own (models/)
    py -3.13 -m speech_service --my-voice                        # ONE PERSON'S OWN voice model, port 8796
    py -3.13 -m speech_service --my-voice --root "D:\\Nimrod"    # ...from your Nimrod folder's "Voice model"
    py -3.13 -m speech_service --my-voice --model "D:\\voice\\ct2"  # ...kept somewhere else

A model trained on one person's voice (Google's Euphonia toolkit; the page is web/client/voice_model.js)
is a FOLDER: the one `ct2-transformers-converter --output_dir` wrote. `--my-voice` looks for it, in order:
`--model <folder>` if given; else "<your Nimrod folder>/Voice model" when the Nimrod folder is known
(`--root <path>`, or the one line in speech_service/nimrod_folder.txt) and a model is in it; else
speech_service/my_voice_model/ (kept out of git), as before. Nobody types a path into the site.
It is checked at start-up: a folder missing a file faster-whisper needs is refused here, every
missing file named. It runs as its OWN service on its own port (8796 by default, a setting on that
person's row), so only the person whose speech settings point at it is ever heard by it; the shared
service on 8797 keeps the stock model for everybody else.

It binds 127.0.0.1:8797 by default: the room's sound stays on the machine that heard it, and only a
screen on that same machine can reach it. The screen's "this screen" recogniser looks there.

*** --host WITH ANY OTHER ADDRESS CARRIES A ROOM'S SOUND ACROSS THE NETWORK. *** It needs a shared
secret (`--secret` or the NIMROD_SPEECH_SECRET environment variable), which the screen sends as its
first message - never in the address, where logs keep it. Use a Tailscale address, not 0.0.0.0. The
refusal can be overridden only by `--no-secret-i-understand`, which exists for a closed test network.

WHICH PAGES MAY CONNECT: pages from the person's Nimrod (https://nimrodecosystem.com and
https://nimrod.onrender.com by default; `--allow-origin` or NIMROD_SPEECH_ORIGINS for a self-hosted one)
and pages on this computer. Any other site is refused with 403 (service.py, "WHICH WEB PAGES").

A SECURE ADDRESS FOR ANOTHER COMPUTER'S SCREEN (DESKTOP_SECOND_PASS.md): the site is https, so a screen elsewhere
needs wss://. Keep the service on 127.0.0.1, put `tailscale serve` in front of it, and pass
`--allow-host your-desktop.your-tailnet.ts.net` (and `--secret`): the proxy keeps that name in the Host header.

WHO IS TALKING (row 2.56, speakers.py): `--speakers auto` (the default) offers it when the WeSpeaker model is already
on this computer (the Hugging Face cache, or --speaker-model) and pyannote.audio loads; the model loads the first time a
screen asks. Voiceprints are kept in --voiceprints (default speech_service/voiceprints/, kept out of git; the helper
passes its own data folder). Nothing is downloaded. `--speakers none` turns it off.

Port 8797: nothing else here uses it (checked 2026-09-30: 8000 the site's dev server, 8080 the Cici
dashboard, 8765 the Cici session receiver on the desktop, 8770-8773 the media agents, 8791
corpus_desk). `--port` and the screen's "address" setting both change it.
"""
from __future__ import annotations

import argparse
import asyncio
import os
import sys

# *** A THIRD OF A GIGABYTE, NOT THREE (2026-12-31; it was stopped by a night with no memory left). *** Measured on this desktop with
# small.en: 2,829 MB reserved from Windows as it was, 369 MB with these two and backends.py's `without_torch`; 48 computer-voice clips
# (clean, and with noise 10 and 3 dB down) gave the same words, 3.7 s a clip against 4.2 with other work going on, and 3.8 against
# 3.6 alone. CTranslate2 then uses its other math library, and numpy keeps one thread's buffers instead of twelve (it only
# copies sound here). Set before either loads. A value already in the environment wins, so `CT2_USE_MKL=1` puts it back.
os.environ.setdefault('CT2_USE_MKL', '0')
os.environ.setdefault('OPENBLAS_NUM_THREADS', '1')

from .backends import (MY_VOICE_DIR, MY_VOICE_PORT, NIMROD_FOLDER_FILE, VOICE_MODEL_SUBFOLDER, WAKE_REFRACTORY_S,
                       WAKE_THRESHOLD, WHISPER_FOLDER_FILES, ModelFolderError, check_whisper_folder, default_threads,
                       is_model_folder, make_backend, make_wake)
from .service import (DEFAULT_SITES, MAX_UTTERANCE_S, MAX_WAIT_S, PROTOCOL, QUEUE_MAX, host_names, listen_socket,
                      site_list)
from .speakers import (SPEAKER_MARGIN, SPEAKER_MATCH, SPEAKER_MAYBE, SPEAKER_MIN_S, VOICEPRINTS_DIR, find_wespeaker,
                       make_speakers)


def speakers_from(a, backend_kind: str):
    """(the Speakers to serve, a line to print). None when it is off, or 'auto' finds no model or library here.
    Cheap: whether the libraries EXIST is asked without importing them, and the model is only looked for."""
    import importlib.util
    kind = getattr(a, 'speakers', 'auto') or 'auto'
    if kind == 'none' or backend_kind == 'none':
        return None, ''
    rules = dict(folder=getattr(a, 'voiceprints', None), checkpoint=getattr(a, 'speaker_model', None),
                 match=a.speaker_match, maybe=a.speaker_maybe, margin=a.speaker_margin, min_s=a.speaker_min_s)
    if kind == 'fake':
        return make_speakers('fake', **rules), 'who-is-talking: the fake engine'
    try:
        have_libs = all(importlib.util.find_spec(m) is not None for m in ('torch', 'pyannote.audio'))
    except (ImportError, ValueError):
        have_libs = False
    model = find_wespeaker(rules['checkpoint'])
    if kind == 'auto' and not (have_libs and model):
        why = 'its model is not on this computer' if not model else 'pyannote.audio / torch are not installed'
        return None, f'who-is-talking: off ({why}; nothing is downloaded)'
    sp = make_speakers('wespeaker', **rules)
    return sp, f'who-is-talking: offered (WeSpeaker, loaded when a screen first asks); voiceprints in {sp.store.folder}'

LOOPBACK = {'127.0.0.1', 'localhost', '::1'}
# The port was taken by something that is not this service (the same code the media agent uses for it).
EXIT_PORT_TAKEN = 3


def parse(argv=None):
    p = argparse.ArgumentParser(prog='speech_service', description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--backend', choices=['whisper', 'vosk', 'fake', 'none'], default='whisper',
                   help="'none': no transcription - a wake-word-only service (needs --wake)")
    p.add_argument('--wake', default=None,
                   help="wake-word models, comma-separated: this project's own by bare name (e.g. "
                        "computer_please - any <name>.onnx in speech_service/models/), openWakeWord "
                        "pre-trained names (hey_jarvis) or paths to a custom .onnx; 'fake' for tests. "
                        "Off when not given.")
    p.add_argument('--wake-threshold', type=float, default=WAKE_THRESHOLD,
                   help=f'score that counts as the wake phrase (default {WAKE_THRESHOLD}, openWakeWord\'s own)')
    p.add_argument('--wake-refractory-s', type=float, default=WAKE_REFRACTORY_S,
                   help=f'quiet time after a wake before the same phrase can fire again (default {WAKE_REFRACTORY_S})')
    p.add_argument('--wake-vad', type=float, default=0.0,
                   help="openWakeWord's Silero VAD gate, 0..1 (default 0 = off)")
    p.add_argument('--model', default=None,
                   help="whisper: a model name in the local cache (default small.en) or a converted model "
                        "FOLDER (checked at start-up); vosk: the model folder")
    p.add_argument('--threads', type=int, default=None,
                   help=f'whisper CPU threads (default: physical cores, at most 3: {default_threads()} here)')
    p.add_argument('--compute-type', default='int8', help='whisper: int8 (default, measured fastest) or float32')
    p.add_argument('--device', default='cpu', help="whisper: 'cpu' or 'cuda' (a GPU box)")
    p.add_argument('--no-word-confidence', action='store_true',
                   help='whisper: skip per-word confidence (the screen then cannot mark unsure words)')
    p.add_argument('--my-voice', action='store_true',
                   help='one person\'s own voice model (whisper): "<Nimrod folder>/Voice model" when --root (or '
                        'speech_service/nimrod_folder.txt) names the Nimrod folder and a model is there, else '
                        f'speech_service/my_voice_model/ (or --model), on port {MY_VOICE_PORT} unless --port says otherwise')
    p.add_argument('--root', default=None,
                   help='your Nimrod folder (the one the site set up). Without it, the first line of '
                        'speech_service/nimrod_folder.txt is used, if that file exists')
    # WHO IS TALKING (row 2.56, speakers.py). Nothing loads until a screen asks; nothing is ever downloaded.
    p.add_argument('--speakers', choices=['auto', 'wespeaker', 'fake', 'none'], default='auto',
                   help="who-is-talking: 'auto' (default) offers it when the speaker model is already on this "
                        "computer and its libraries load; 'none' never; 'fake' for tests")
    p.add_argument('--voiceprints', default=None, metavar='FOLDER',
                   help=f'where voiceprints are kept on this computer (default {VOICEPRINTS_DIR}; the helper passes '
                        'its own data folder). A folder that a cloud drive syncs sends them there: your choice.')
    p.add_argument('--speaker-model', default=None, metavar='PATH',
                   help='the WeSpeaker checkpoint (a pytorch_model.bin, or a folder holding one); default: looked '
                        'for in the Hugging Face cache and speech_service/models/speaker/')
    p.add_argument('--speaker-match', type=float, default=SPEAKER_MATCH,
                   help=f'the engine score that counts as "named" (default {SPEAKER_MATCH})')
    p.add_argument('--speaker-maybe', type=float, default=SPEAKER_MAYBE,
                   help=f'the engine score below which nobody is even suggested (default {SPEAKER_MAYBE})')
    p.add_argument('--speaker-margin', type=float, default=SPEAKER_MARGIN,
                   help=f'how far ahead of the next voiceprint the closest must be (default {SPEAKER_MARGIN})')
    p.add_argument('--speaker-min-s', type=float, default=SPEAKER_MIN_S,
                   help=f'utterances shorter than this (seconds) are not compared (default {SPEAKER_MIN_S})')
    p.add_argument('--host', default='127.0.0.1')
    p.add_argument('--allow-origin', action='append', default=None, metavar='SITE[,SITE...]',
                   help='the sites whose pages may use this service, e.g. https://nimrodecosystem.com; comma-'
                        'separated or given more than once. REPLACES the default list ('
                        + ', '.join(DEFAULT_SITES) + '; or NIMROD_SPEECH_ORIGINS). Pages on this computer itself '
                        '(http://127.0.0.1, localhost) are always allowed; every other site is refused with 403.')
    p.add_argument('--allow-host', action='append', default=None, metavar='NAME[,NAME...]',
                   help='while listening only on this computer: also accept connections addressed to this name, e.g. '
                        'your-desktop.your-tailnet.ts.net when `tailscale serve` on this computer gives the service a '
                        'secure (wss://) address (see speech_service/DESKTOP_SECOND_PASS.md). Every other name is '
                        'still refused.')
    p.add_argument('--port', type=int, default=None, help=f'default 8797 ({MY_VOICE_PORT} with --my-voice)')
    p.add_argument('--secret', default=os.environ.get('NIMROD_SPEECH_SECRET') or None)
    p.add_argument('--no-secret-i-understand', action='store_true')
    p.add_argument('--max-utterance-s', type=float, default=MAX_UTTERANCE_S)
    p.add_argument('--max-wait-s', type=float, default=MAX_WAIT_S,
                   help=f'an utterance that has waited this long is not worked out (default {MAX_WAIT_S:g}, when the '
                        'page stops waiting for it)')
    p.add_argument('--queue-max', type=int, default=QUEUE_MAX,
                   help=f'how many of one screen\'s utterances may wait their turn (default {QUEUE_MAX}); past it the '
                        'oldest is let go')
    p.add_argument('--feed-inline', action='store_true',
                   help='vosk: decode on the event loop, as before 2026-10-10, instead of one worker thread per screen '
                        'connection (service.py "FEEDING OFF THE EVENT LOOP"). Only if the threads misbehave somewhere.')
    p.add_argument('--server', choices=['auto', 'fastapi', 'websockets'], default='auto',
                   help='auto: FastAPI/uvicorn when installed, else plain websockets')
    return p.parse_args(argv)


def read_root_file(path):
    """The Nimrod folder from a nimrod_folder.txt: its first line that is not blank or a # comment, with any
    surrounding quotes taken off (a path copied from Explorer often has them). None when there is no file."""
    try:
        with open(path, encoding='utf-8-sig') as f:
            text = f.read()
    except OSError:
        return None
    for line in text.splitlines():
        s = line.strip().strip('"').strip("'").strip()
        if s and not s.startswith('#'):
            return os.path.expanduser(s)
    return None


def nimrod_root(a):
    """(the Nimrod folder, where that came from): --root first, then NIMROD_FOLDER_FILE; (None, None) if neither."""
    if getattr(a, 'root', None):
        return os.path.expanduser(a.root), '--root'
    r = read_root_file(NIMROD_FOLDER_FILE)
    return (r, NIMROD_FOLDER_FILE) if r else (None, None)


# What says "a model was put here" (even a half-converted one, or a training checkpoint that was never converted):
# such a folder is USED, so the start-up check names what is wrong with it, rather than quietly falling back to an
# older model somewhere else. A folder holding only the site's README is not one.
MODEL_MARKERS = ('model.bin', 'model.safetensors', 'pytorch_model.bin')


def holds_model(folder) -> bool:
    return bool(folder) and any(os.path.isfile(os.path.join(folder, m)) for m in MODEL_MARKERS)


def my_voice_folder(a):
    """Where --my-voice loads from: (folder, how, note).
    how: 'model' (--model), 'root' ("<Nimrod folder>/Voice model"), 'fallback' (MY_VOICE_DIR), 'none' (nowhere:
    `folder` is then the place to put it). `note` is a line to print ('' for nothing)."""
    if a.model:
        return a.model, 'model', ''
    root, came = nimrod_root(a)
    if root:
        mine = os.path.join(root, VOICE_MODEL_SUBFOLDER)
        if holds_model(mine):
            return mine, 'root', ''
        why = (f'your Nimrod folder {root} (from {came}) does not exist' if not os.path.isdir(root)
               else f'there is no model in {mine} yet')
        if os.path.isdir(MY_VOICE_DIR):
            return MY_VOICE_DIR, 'fallback', f'{why}, so it uses {MY_VOICE_DIR}'
        return mine, 'none', why
    return MY_VOICE_DIR, ('fallback' if os.path.isdir(MY_VOICE_DIR) else 'none'), ''


def model_and_port(a):
    """(model, port) after --my-voice: its folder (my_voice_folder) and port unless --model / --port name others."""
    if a.my_voice:
        return my_voice_folder(a)[0], (a.port if a.port is not None else MY_VOICE_PORT)
    return (a.model or ('small.en' if a.backend == 'whisper' else None)), (a.port if a.port is not None else 8797)


def allowed_sites(a) -> tuple:
    """The sites whose pages may connect: --allow-origin, else NIMROD_SPEECH_ORIGINS, else DEFAULT_SITES."""
    given = a.allow_origin or ([os.environ['NIMROD_SPEECH_ORIGINS']] if os.environ.get('NIMROD_SPEECH_ORIGINS') else [])
    return site_list(given)


def who_holds(host: str, port: int, timeout: float = 1.5):
    """What answers /health on host:port: its JSON, {} when something answers but not with JSON, or None when
    nothing answers at all. (media_agent/agent.py has its own: it runs as one file, with nothing imported.)"""
    import json
    import socket
    import urllib.request
    ask = '127.0.0.1' if host in ('', '0.0.0.0') else ('::1' if host == '::' else host)
    try:
        with socket.create_connection((ask, int(port)), timeout=timeout):
            pass
    except OSError:
        return None
    url_host = f'[{ask}]' if ':' in ask else ask
    try:
        with urllib.request.urlopen(f'http://{url_host}:{port}/health', timeout=timeout) as r:
            j = json.loads(r.read().decode('utf-8'))
            return j if isinstance(j, dict) else {}
    except (OSError, ValueError):   # an HTTP error, no answer in time, not JSON
        return {}


def already_running(host: str, port: int, err: OSError, probe=who_holds) -> tuple:
    """The port could not be bound: (exit code, the one line to print)."""
    there = probe(host, port)
    if there and there.get('protocol') == PROTOCOL and 'engine' in there:
        return 0, (f'speech service: not starting a second copy: the speech service is already running on port '
                   f'{port} (engine {there.get("engine")}).')
    if there is not None:
        return EXIT_PORT_TAKEN, (f'speech service: not starting: port {port} is already in use by another program '
                                 '(or a speech service with no /health). Stop it, or pass --port with a free one.')
    return EXIT_PORT_TAKEN, (f'speech service: not starting: could not listen on {host}:{port} ({err}). If another '
                             'copy is still loading its model, it is holding the port; otherwise pass --port with a '
                             'free one.')


def main(argv=None):
    a = parse(argv)
    if a.my_voice and a.backend != 'whisper':
        print('--my-voice is a Whisper model: leave --backend out (or say whisper)', file=sys.stderr)
        return 2
    model_arg, a.port = model_and_port(a)
    if a.my_voice and not a.model:
        folder, how, note = my_voice_folder(a)
        need = ', '.join([*WHISPER_FOLDER_FILES, 'vocabulary.json (or vocabulary.txt)', 'preprocessor_config.json'])
        if how == 'none' and note:
            # The Nimrod folder is known: that is the place to name. The old place still works.
            print(f'speech service: --my-voice looks for your model in {folder}, and {note}. Put the files of the '
                  'converted folder (the one ct2-transformers-converter --output_dir wrote) directly in it, or pass '
                  f'--model <folder> for one kept elsewhere ({MY_VOICE_DIR} also still works). It holds: {need}.',
                  file=sys.stderr)
            return 2
        if how == 'none':
            print(f'speech service: --my-voice looks for your model in {MY_VOICE_DIR}, and there is no such folder yet. '
                  'Put the converted folder there with that name (the one ct2-transformers-converter --output_dir wrote), '
                  'or name your Nimrod folder with --root <folder> and put it in its "Voice model" folder, '
                  f'or pass --model <folder> for one kept elsewhere. It holds: {need}.', file=sys.stderr)
            return 2
        if note:
            print(f'speech service: note: {note}', file=sys.stderr)
        print(f'speech service: your own voice model: {folder}', file=sys.stderr)
    remote = a.host not in LOOPBACK
    if remote and not a.secret and not a.no_secret_i_understand:
        print(f'refusing to bind {a.host} without a secret: this service carries a room\'s sound. '
              'Pass --secret (or NIMROD_SPEECH_SECRET).', file=sys.stderr)
        return 2
    if remote:
        print(f'*** listening on {a.host}:{a.port}: screens elsewhere can send this machine the sound '
              'of their room. ***', file=sys.stderr)
    kw = {'device': a.device, 'compute_type': a.compute_type, 'threads': a.threads,
          'word_confidence': not a.no_word_confidence}
    if a.backend == 'whisper':
        model = os.path.expanduser(model_arg)
        if is_model_folder(model):
            # Before the model loads (seconds, and a traceback if it cannot): every missing file, by name.
            try:
                advised = check_whisper_folder(model)
            except ModelFolderError as err:
                print(f'speech service: {err}', file=sys.stderr)
                return 2
            for f in advised:
                print(f'speech service: note: the model folder has no {f}; faster-whisper uses its own defaults '
                      '(right for models up to medium, wrong for large-v3)', file=sys.stderr)
        kw['model'] = model
    elif a.backend == 'vosk':
        if not a.model:
            print('--model is required for vosk (the model folder)', file=sys.stderr)
            return 2
        kw['model'] = os.path.expanduser(a.model)
    if a.backend == 'none' and not a.wake:
        print('--backend none needs --wake (otherwise the service would do nothing)', file=sys.stderr)
        return 2
    # THE PORT IS THE LOCK (service.py listen_socket). Taken BEFORE the model loads, so a second copy says so at
    # once instead of loading a model it cannot serve.
    try:
        sock = listen_socket(a.host, a.port)
    except OSError as err:
        code, line = already_running(a.host, a.port, err)
        print(line, file=sys.stderr, flush=True)
        return code
    try:
        return _serve(a, kw, sock, remote)
    finally:
        sock.close()


def _serve(a, kw, sock, remote) -> int:
    backend = make_backend(a.backend, **kw)
    if getattr(a, 'feed_inline', False) and backend is not None:
        backend.feed_in_thread = False
    wake = make_wake([w.strip() for w in (a.wake or '').split(',') if w.strip()],
                     threshold=a.wake_threshold, refractory_s=a.wake_refractory_s, vad_threshold=a.wake_vad)
    names = ' + '.join(x.name for x in (backend, wake) if x is not None)
    print(f'speech service: {names} on ws://{a.host}:{a.port}/speech', file=sys.stderr)
    speakers, said = speakers_from(a, a.backend)
    if said:
        print(f'speech service: {said}', file=sys.stderr)
    sites, loopback = allowed_sites(a), not remote
    hosts = host_names(getattr(a, 'allow_host', None))
    print(f'speech service: pages allowed from {", ".join(sites) + " and " if sites else ""}this computer; '
          'other sites get 403', file=sys.stderr)
    if hosts:
        print(f'speech service: also answers to {", ".join(hosts)} (a proxy on this computer, e.g. tailscale serve)'
              + ('' if a.secret else '; no --secret given, so any device that can reach that name can send sound'),
              file=sys.stderr)
    server = a.server
    if server == 'auto':
        try:
            import fastapi  # noqa: F401
            import uvicorn  # noqa: F401
            server = 'fastapi'
        except ImportError:
            server = 'websockets'
    if server == 'fastapi':
        import uvicorn
        from .service import create_app
        # uvicorn.Server on our own socket, not uvicorn.run(host, port): uvicorn's own bind sets SO_REUSEADDR.
        userver = uvicorn.Server(uvicorn.Config(create_app(backend, secret=a.secret, max_utterance_s=a.max_utterance_s,
                                                           wake=wake, sites=sites, loopback=loopback,
                                                           speakers=speakers, hosts=hosts,
                                                           max_wait_s=a.max_wait_s, queue_max=a.queue_max),
                                                host=a.host, port=a.port, log_level='warning', ws_max_size=2 ** 20))
        try:
            userver.run(sockets=[sock])
        except KeyboardInterrupt:
            pass
        return 0 if userver.started else 3     # 3: what uvicorn.run exits with when its server never started
    from .service import serve_websockets
    try:
        asyncio.run(serve_websockets(backend, a.host, a.port, secret=a.secret,
                                     max_utterance_s=a.max_utterance_s, wake=wake,
                                     sites=sites, loopback=loopback, sock=sock, speakers=speakers, hosts=hosts,
                                     max_wait_s=a.max_wait_s, queue_max=a.queue_max))
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == '__main__':
    sys.exit(main())
