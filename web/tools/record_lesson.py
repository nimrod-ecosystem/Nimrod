"""record_lesson.py - a video of one class: played in Watch, voiced by Piper, with a caption file (chat's note JD 7).

    py -3.13 web/tools/record_lesson.py --course consciousness --class 1 --out E:\\nimrod_videos
    options: --base http://127.0.0.1:8000  --voice-a <model.onnx>  --voice-b <model.onnx>  --width 1280 --height 720
             --hold 2000 (ms after each part)  --ask-wait 15000 (ms a question waits)  --theme default
             --questions during|after|none (when the questions come; the film shows no buttons either way)

HOW. A headless Chrome opens dev/lesson_record.html, which plays the class with the Lessons panel's own code in Watch,
on no account and with nobody's data (the class is one of the site's own). Its voice is a stand-in that takes exactly as
long as each line's Piper recording, made here first, and writes down when each line began. Chrome films the page
(devtools screencast, a picture whenever it changes); then ffmpeg makes the film from those pictures at their own times,
lays each recording under it at the moment it began, and adds the captions, written from the same list, as a subtitle
track and a .srt beside the film. So picture, voice and captions come from one timeline and cannot drift apart.

THE LINES come from the panel itself (make_lesson_clips.read_lines, dev/lesson_lines.html): the words recorded are the
words the panel says. Teacher A's lines and the learner's own are voice A; teacher B's and the philosophical side's are B.

Needs a Nimrod server at --base, Chrome, ffmpeg on PATH, and the piper-tts package with the two voice models.
"""
from __future__ import annotations

import argparse
import array
import asyncio
import base64
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import wave

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

DEFAULT_A = r'E:\nimrod-wakeword\downloads\en_US-hfc_female-medium.onnx'
DEFAULT_B = r'E:\nimrod-wakeword\downloads\en_US-hfc_male-medium.onnx'


def voice_of(who):
    return 'b' if str(who or '').lower() in ('b', 'philosophical') else 'a'


def make_clips(lines, models, outdir):
    """Each (voice, text) spoken by Piper into outdir as WAV. Returns {(voice, text): (path, ms)}."""
    from piper import PiperVoice
    try:
        from piper import SynthesisConfig
    except ImportError:
        SynthesisConfig = None
    os.makedirs(outdir, exist_ok=True)
    loaded, out = {}, {}
    for v, text in lines:
        path = os.path.join(outdir, hashlib.sha256(f'{models[v]}\n{text}'.encode('utf-8')).hexdigest()[:20] + '.wav')
        if not os.path.exists(path):
            voice = loaded.get(v) or loaded.setdefault(v, PiperVoice.load(models[v]))
            with wave.open(path, 'wb') as w:
                if SynthesisConfig is not None:
                    voice.synthesize_wav(text, w, syn_config=SynthesisConfig())
                else:
                    voice.synthesize(text, w)
        with wave.open(path, 'rb') as r:
            out[(v, text)] = (path, round(r.getnframes() * 1000 / r.getframerate()))
    return out


class Live:
    """Devtools with events: replies go to whoever asked, screencast pictures are saved and acknowledged at once."""

    def __init__(self, ws, framedir):
        self.ws, self.n, self.pending, self.frames, self.framedir = ws, 0, {}, [], framedir

    async def reader(self):
        async for raw in self.ws:
            msg = json.loads(raw)
            if 'id' in msg:
                fut = self.pending.pop(msg['id'], None)
                if fut and not fut.done():
                    fut.set_result(msg)
            elif msg.get('method') == 'Page.screencastFrame':
                p = msg['params']
                path = os.path.join(self.framedir, f'{len(self.frames):06d}.jpg')
                with open(path, 'wb') as f:
                    f.write(base64.b64decode(p['data']))
                self.frames.append((p['metadata']['timestamp'], path))
                asyncio.ensure_future(self.send('Page.screencastFrameAck', sessionId=p['sessionId']))

    async def send(self, method, **params):
        self.n += 1
        fut = asyncio.get_event_loop().create_future()
        self.pending[self.n] = fut
        await self.ws.send(json.dumps({'id': self.n, 'method': method, 'params': params}))
        msg = await asyncio.wait_for(fut, 60)
        if 'error' in msg:
            raise RuntimeError(f"{method}: {msg['error']}")
        return msg.get('result', {})

    async def js(self, expr):
        r = await self.send('Runtime.evaluate', expression=expr, awaitPromise=True, returnByValue=True)
        if r.get('exceptionDetails'):
            raise RuntimeError(str(r['exceptionDetails']))
        return r.get('result', {}).get('value')


async def film(a, line_ms, framedir):
    """Plays the class and films it. Returns (frames [(t, path)], said [{at, text, voice, ms, cut}], end time)."""
    import run_suite as RS
    import websockets
    profile = tempfile.mkdtemp(prefix='nimrod_record_')
    import quiet_browser
    proc = quiet_browser.launch([RS.CHROME, '--headless=new', f'--remote-debugging-port={RS.PORT}', f'--user-data-dir={profile}',
                             '--no-first-run', '--no-default-browser-check', f'--window-size={a.width},{a.height}',
                             'about:blank'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        target = next(t for t in RS.http_json('/json/list') if t['type'] == 'page')
        async with websockets.connect(target['webSocketDebuggerUrl'], max_size=256 * 1024 * 1024) as ws:
            live = Live(ws, framedir)
            reader = asyncio.ensure_future(live.reader())
            await live.send('Page.enable')
            await live.send('Runtime.enable')
            await live.send('Page.addScriptToEvaluateOnNewDocument', source=quiet_browser.first_script())
            await live.send('Emulation.setDeviceMetricsOverride', width=a.width, height=a.height, deviceScaleFactor=1, mobile=False)
            await live.send('Page.navigate', url=f'{a.base.rstrip("/")}/dev/lesson_record.html')
            for _ in range(120):
                try:
                    if await live.js('!!window.recordReady'):
                        break
                except RuntimeError:
                    pass
                await asyncio.sleep(0.5)
            else:
                raise SystemExit('dev/lesson_record.html never loaded: is the server running at --base?')
            await live.js(f'window.lineMs = {json.dumps(line_ms)}; true')
            await live.send('Page.startScreencast', format='jpeg', quality=85, maxWidth=a.width, maxHeight=a.height)
            await asyncio.sleep(1.0)
            cfg = {'course': a.course, 'classN': a.klass, 'holdMs': a.hold, 'askWait': a.ask_wait, 'theme': a.theme,
                   'questions': a.questions}
            await live.js(f'window.startLesson({json.dumps(cfg)})')
            # THE END: the last part reached, its line said, and nothing new said for the hold and a little more.
            quiet_for = (a.hold + 2500) / 1000
            deadline = time.time() + a.max_minutes * 60
            last_n, last_change = 0, time.time()
            while time.time() < deadline:
                await asyncio.sleep(1.0)
                st = await live.js('JSON.stringify({p: window.lessonProbe(), n: window.saidLog.length, '
                                   'busy: window.saidLog.some((s) => s.timer)})')
                st = json.loads(st)
                if st['n'] != last_n or st['busy']:
                    last_n, last_change = st['n'], time.time()
                p = st['p']
                if p['total'] and p['at'] >= p['total'] - 1 and not st['busy'] and time.time() - last_change > quiet_for:
                    break
                print(f"\r  part {min(p['at'] + 1, p['total'])} of {p['total']}, {st['n']} lines said", end='', flush=True)
            print()
            end = time.time()
            said = json.loads(await live.js('JSON.stringify(window.saidLog.map(({ timer, ...s }) => s))'))
            await live.send('Page.stopScreencast')
            reader.cancel()
            return live.frames, said, end
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except Exception:
            proc.kill()
        shutil.rmtree(profile, ignore_errors=True)


def srt_time(s):
    ms = max(0, round(s * 1000))
    return f'{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}'


def build(a, frames, said, end, clips, work):
    t0 = frames[0][0]
    total = end - t0
    # the film: each picture shown until the next one
    lst = os.path.join(work, 'frames.txt')
    with open(lst, 'w', encoding='utf-8') as f:
        for i, (t, path) in enumerate(frames):
            nxt = frames[i + 1][0] if i + 1 < len(frames) else end
            f.write(f"file '{path.replace(os.sep, '/')}'\nduration {max(0.001, nxt - t):.3f}\n")
        f.write(f"file '{frames[-1][1].replace(os.sep, '/')}'\n")
    video = os.path.join(work, 'video.mp4')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lst, '-vf', 'fps=30,format=yuv420p',
                    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', video], check=True)
    # the voice: every recording at the moment its line began (cut where the panel cut it)
    rate = None
    for s in said:
        hit = clips.get((s['voice'], s['text']))
        if hit:
            with wave.open(hit[0], 'rb') as r:
                rate = rate or r.getframerate()
                if r.getframerate() != rate or r.getnchannels() != 1 or r.getsampwidth() != 2:
                    raise SystemExit('the two voices must be 16-bit mono at the same rate')
    rate = rate or 22050
    track = array.array('h', bytes(2 * int((total + 1) * rate)))
    for s in said:
        hit = clips.get((s['voice'], s['text']))
        if not hit:
            continue
        with wave.open(hit[0], 'rb') as r:
            pcm = array.array('h', r.readframes(r.getnframes()))
        start = int((s['at'] - t0) * rate)
        if s.get('cut'):
            pcm = pcm[:max(0, int((s['cut'] - s['at']) * rate))]
        for i, v in enumerate(pcm):
            j = start + i
            if 0 <= j < len(track):
                track[j] = max(-32768, min(32767, track[j] + v))
    audio = os.path.join(work, 'voice.wav')
    with wave.open(audio, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(track.tobytes())
    # the captions, from the same list
    name = f'{a.course}_class_{a.klass:03d}'
    srt = os.path.join(a.out, name + '.srt')
    with open(srt, 'w', encoding='utf-8', newline='\n') as f:
        for i, s in enumerate(said, 1):
            start = s['at'] - t0
            stop = (s['cut'] or s['at'] + s['ms'] / 1000) - t0
            f.write(f"{i}\n{srt_time(start)} --> {srt_time(stop)}\n{s['text']}\n\n")
    out = os.path.join(a.out, name + '.mp4')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', video, '-i', audio, '-i', srt, '-map', '0:v', '-map', '1:a',
                    '-map', '2:s', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '96k', '-c:s', 'mov_text',
                    '-metadata:s:s:0', 'language=eng', '-shortest', out], check=True)
    return out, srt, total


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--course', required=True)
    ap.add_argument('--class', dest='klass', type=int, default=1)
    ap.add_argument('--out', required=True)
    ap.add_argument('--base', default='http://127.0.0.1:8000')
    ap.add_argument('--voice-a', default=DEFAULT_A)
    ap.add_argument('--voice-b', default=DEFAULT_B)
    ap.add_argument('--width', type=int, default=1280)
    ap.add_argument('--height', type=int, default=720)
    # A film is watched, and paused by whoever wants longer: the screen's 3-second pause and 30-second question wait
    # (lesson_player.js, argued there) become 2 and 15 seconds here. Both are options.
    ap.add_argument('--hold', type=int, default=2000)
    ap.add_argument('--ask-wait', type=int, default=15000)
    ap.add_argument('--theme', default='default')
    # (Mike, 2026-12-13) when the questions come in the film: during the lesson (the default), all at the end, or none.
    # The film never shows a button: nothing in a video can be pressed (dev/lesson_record.html sets the panel so).
    ap.add_argument('--questions', choices=('during', 'after', 'none'), default='during')
    ap.add_argument('--max-minutes', type=float, default=60)
    a = ap.parse_args()
    for tool in ('ffmpeg',):
        if not shutil.which(tool):
            raise SystemExit(f'{tool} is not on PATH')
    os.makedirs(a.out, exist_ok=True)

    from make_lesson_clips import read_lines
    classes = asyncio.run(read_lines(a.base, '', [a.course], questions=a.questions))
    mine = next((c for c in classes if c['n'] == a.klass), None)
    if not mine:
        raise SystemExit(f'no class {a.klass} in {a.course}')
    lines = list(dict.fromkeys((voice_of(l.get('who')), l['text']) for l in mine['lines']))
    print(f'{a.course} class {a.klass}: {len(lines)} lines to voice')
    work = tempfile.mkdtemp(prefix='nimrod_lesson_film_')
    clips = make_clips(lines, {'a': a.voice_a, 'b': a.voice_b}, os.path.join(a.out, 'voice_clips'))
    line_ms = {f'{v}\n{t}': ms for (v, t), (_, ms) in clips.items()}
    framedir = os.path.join(work, 'frames')
    os.makedirs(framedir)
    frames, said, end = asyncio.run(film(a, line_ms, framedir))
    if not frames:
        raise SystemExit('no pictures were filmed')
    missing = [s['text'][:50] for s in said if (s['voice'], s['text']) not in clips]
    if missing:
        print(f'  {len(missing)} lines had no recording (said silently): {missing[:3]}')
    out, srt, total = build(a, frames, said, end, clips, work)
    shutil.rmtree(work, ignore_errors=True)
    print(f'{out}\n{srt}\n{total / 60:.1f} minutes, {len(said)} lines, {len(frames)} pictures')


if __name__ == '__main__':
    main()
