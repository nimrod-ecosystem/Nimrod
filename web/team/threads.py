"""threads.py - THE AI SESSIONS OPEN ON THIS COMPUTER, AS WORKERS FOR THE AI OFFICE (Mike, 2026-12-27).

The Claude app keeps one small file for each session it has open, <home>/.claude/sessions/<process id>.json, and writes its
state there ("busy" or "idle"; "waiting" is read too, though it had not been seen when this was written). This reads those
files, and nothing else: no transcript, no AI, a few kilobytes each time the office asks.

*** WHAT LEAVES THIS FILE, UNLESS ASKED FOR MORE: A STATE, A KIND OF WORK FROM A SHORT FIXED LIST, AND A MADE-UP ID. *** Never a title, a folder, a
file name, a time or a session's own id. The title is looked at here only to choose the kind. The made-up id lets a worker
keep the same face between two looks; it is salted afresh each time the program starts, so it says nothing anywhere else.

*** WITH `names` (Mike, 2026-12-27: "I'd rather see the thread name"), ALSO ITS TITLE AND ITS OWN ID, so the page can show a
nameplate and open the chat. *** The page asks for them only while the site's owner is signed in (web/client/team_office.js),
shows them on that page, and sends them nowhere. A PRIVATE title (below) is still never told: it says `private` instead.

*** WHAT IS TOLD WITHOUT `names` ALSO GOES TO THE SITE (Mike, 2026-12-30), for the account's other screens: report.py says how, and
how to keep it here. A title goes only when somebody
turned names on for the account, and a session's own id never. ***

WITHOUT `names`, PRIVATE WORK LOOKS LIKE ANY OTHER. A title about health, or one holding a word from this computer's own list of words that
stay on it, gets the kind OTHER, the same as a title that says nothing: so the office cannot tell them apart either.

States: `working`; `waiting`; `finished` (stopped within FINISHED_S); `resting` (stopped longer ago, still open).

WAITING FOR AN ANSWER (Mike, 2026-12-28: "have like a light or something on their desk"). The app calls a session that asked something and
stopped "idle", the same as one that is done, so the session says so itself, from its own shell, last thing before it stops:
    py -3.13 -m team.threads waiting
The mark goes by itself when the session starts working again (`look`, from the coordinator's own sweep, so with no office open too).
    py -3.13 -m team.threads answered     takes it away by hand: for a session whose background work kept it "busy" all along
That is an empty file named after the session, in ~/.nimrod_team/waiting on this computer: not what was asked, nor of whom. While the
session works it is drawn working, whatever the mark says.

WHICH AI IT IS (Mike, 2026-12-30: "the more obvious thing be the name of the AI that's doing it"). Nothing on the computer says, so each
says it itself, once, by the name it picked:
    py -3.13 -m team.threads name Splice        (an AI with a character of its own adds --mine)
It is refused when another AI here has it, or a character, or a person on the account. It stays with the session, also after a restart.
AN AI THAT ALREADY HAS A NAME KEEPS IT (Mike, 2026-12-31: "They've already had names and avatars"): the ones who wrote a character of their own
(client/character_pool.js, ai_characters.js) say that name with --mine, and are drawn as that character.
One without a character says how it looks, in the drawing kit's own pieces (with nothing after `look`, it lists them):
    py -3.13 -m team.threads look 6 curly copper glasses harvestCardigan
In ~/.nimrod_team/looks, told with `names` only, as `look`. One that says nothing keeps the plain face its made-up id gives it.
Kept the same way, in ~/.nimrod_team/names, and told with `names` only, as `ai`.

WHAT IT IS ON, when the title does not say it well (Mike, 2026-12-31: "maybe I'll make it like the name of the module they're building"):
a few words the AI picks, the module's name or "art"; with none, the title is shown.
    py -3.13 -m team.threads on Photos module
    py -3.13 -m team.threads on                      # back to the title
In ~/.nimrod_team/on, told with `names` only, as `on`. One that sounds private is not shown, and a private title stays private beside it.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import secrets
import sys
import time
from pathlib import Path

OTHER = 'other'
# First match wins. The words are everyday ones a title is likely to use; a title with none of them is OTHER.
KINDS = (
    ('lights', r'lights?|lamps?|led|tiles?'),
    ('devices', r'pi|pis|dial|m5\w*|atom|buttons?|switch(?:es)?|mic|microphones?|firmware|devices?|helper|install\w*'),
    ('games', r'games?|cards?|trivia|puzzles?|rhythm|chess|solitaire|play\w*'),
    ('music', r'music|songs?|sounds?|audio|voices?|speech|tones?|concert'),
    ('drawing', r'draw\w*|art|pictures?|images?|themes?|avatars?|characters?|colou?rs?|icons?|design\w*|look'),
    ('testing', r'tests?|testing|check\w*|fix\w*|bugs?|review\w*|clean\w*|audit\w*'),
    ('research', r'research\w*|find|facts?|look up|lookup|compare|history'),
    ('writing', r'writ\w*|emails?|letters?|notes?|lessons?|docs?|documents?|words?'),
    ('site', r'site|website|page|pages|modules?|dashboards?|menu|settings?|office|kiosk'),
)
_KINDS = tuple((k, re.compile(rf'\b(?:{p})\b', re.I)) for k, p in KINDS)
_PRIVATE = re.compile(r'health|medic|doctor|hospital|patient|pharma|\bpills?\b|symptom|diagnos|therap|nurs(?:e|ing)|\bcare\b'
                      r'|\blabs?\b|clinic|insur|legal|lawyer|court|\bbank|\btax', re.I)
# Stopped less than this long ago counts as just finished, and its worker is up and about in the break area. Half an hour: Mike,
# 2026-12-27, wanted them to "hang around for a while"; much longer, and the break area is everybody who worked today.
FINISHED_S = 30 * 60
# A file still saying "busy" this long after it last changed was left by a session that ended badly.
STALE_S = 12 * 3600
MOST = 60           # a bound on one answer, not on anybody's work
MAX_FILE = 64 * 1024
NAME_MAX = 80       # longer than any title the app shows whole
_OPENS = re.compile(r'session_[A-Za-z0-9]{8,64}')     # the id in the address of a chat, https://claude.ai/code/<id>


def is_private(title, private_words=()) -> bool:
    """A title about health and the like, or one holding a word that stays on this computer. PURE."""
    t = str(title or '')
    return bool(_PRIVATE.search(t)) or any(w and re.search(re.escape(w), t, re.I) for w in private_words)


def kind_of(title, private_words=()) -> str:
    """The kind of work a title is about, or OTHER. PURE."""
    t = str(title or '')
    if is_private(t, private_words):
        return OTHER
    return next((k for k, rx in _KINDS if rx.search(t)), OTHER)


def state_of(status, age_s: float) -> str | None:
    """`age_s`: how long the status has been what it is. None: not a session to show. PURE."""
    if status in ('busy', 'waiting'):
        return None if age_s > STALE_S else 'working' if status == 'busy' else 'waiting'
    if status == 'idle':
        return 'finished' if age_s <= FINISHED_S else 'resting'
    return None


def threads_view(sessions, now: float, salt: str, private_words=(), names: bool = False, asked=(), called=None, on=None, looks=None) -> list[dict]:
    """[{id, state, work}], the busiest first; with `names`, also `name` (or `private`), `ai`, `look`, `on` and `open`, its id in Claude's address. `sessions` are the files' contents; `now` in seconds; `asked` the ids of those that wait for an answer. PURE."""
    order = ('working', 'waiting', 'finished', 'resting')
    out = []
    for s in sessions:
        try:
            state = state_of(s.get('status'), now - float(s.get('statusUpdatedAt') or 0) / 1000)
        except (AttributeError, TypeError, ValueError):
            continue
        if state is None:
            continue
        if state in ('finished', 'resting') and s.get('sessionId') in asked:
            state = 'waiting'
        who = hashlib.sha256(f"{salt}/{s.get('sessionId')}".encode()).hexdigest()[:8]
        doing = (on or {}).get(s.get('sessionId'))
        if is_private(doing, private_words):
            doing = None
        work = kind_of(s.get('name'), private_words)
        t = {'id': who, 'state': state, 'work': kind_of(doing, private_words) if work == OTHER else work}
        if names:
            title = ' '.join(str(s.get('name') or '').split())
            if is_private(title, private_words):
                t['private'] = True
            elif title:
                t['name'] = title[:NAME_MAX]
            ai = (called or {}).get(s.get('sessionId'))
            if ai and not is_private(ai, private_words):
                t['ai'] = ai
            if (looks or {}).get(s.get('sessionId')):
                t['look'] = looks[s['sessionId']]
            if doing:
                t['on'] = doing
            if _OPENS.fullmatch(str(s.get('bridgeSessionId') or '')):
                t['open'] = s['bridgeSessionId']
        out.append(t)
    out.sort(key=lambda t: (order.index(t['state']), t['id']))
    return out[:MOST]


def running(pid) -> bool:
    """Is there a process with this id? A session that ended badly leaves its file behind."""
    try:
        pid = int(pid)
    except (TypeError, ValueError):
        return False
    if pid <= 0:
        return False
    if sys.platform == 'win32':
        import ctypes
        from ctypes import wintypes
        k32 = ctypes.WinDLL('kernel32', use_last_error=True)
        k32.OpenProcess.restype = wintypes.HANDLE
        h = k32.OpenProcess(0x1000, False, pid)          # only enough to ask whether it has ended
        if not h:
            return False
        code = wintypes.DWORD()
        ok = k32.GetExitCodeProcess(wintypes.HANDLE(h), ctypes.byref(code))
        k32.CloseHandle(wintypes.HANDLE(h))
        return bool(ok) and code.value == 259            # 259: still running
    try:
        os.kill(pid, 0)
    except PermissionError:
        return True
    except OSError:
        return False
    return True


def private_words(home: Path | None = None) -> list[str]:
    """This computer's own list of words that stay on it (the same file nimrod_helper/team_talk.py reads), or none."""
    named = os.environ.get('NIMROD_BLOCKED_NAMES')
    here = Path(__file__).resolve().parents[2] / '.git' / 'info' / 'nimrod-blocked-names'
    try:
        lines = (Path(named) if named else here).read_text(encoding='utf-8').splitlines()
    except OSError:
        return []
    return [v.strip() for k, _, v in (x.strip().partition(':') for x in lines) if k in ('block', 'block-new') and v.strip()]


WAITING_DIR = Path.home() / '.nimrod_team' / 'waiting'
_SESSION = re.compile(r'[A-Za-z0-9-]{8,64}')          # a session's own id, and so a safe file name


def asked_now(folder=None) -> set[str]:
    """The sessions that said they wait for an answer."""
    try:
        return {f.name for f in Path(folder or WAITING_DIR).iterdir()}
    except OSError:
        return set()


def say_waiting(session, on: bool, folder=None) -> bool:
    """Put this session's mark there, or take it away. False: that is not a session's id."""
    if not _SESSION.fullmatch(str(session or '')):
        return False
    f = Path(folder or WAITING_DIR) / session
    if on:
        f.parent.mkdir(parents=True, exist_ok=True)
        f.touch()
    else:
        f.unlink(missing_ok=True)
    return True


ON_DIR = Path.home() / '.nimrod_team' / 'on'
ON_MAX = 40         # two lines on a nameplate (client/office_room.js nameLines)
NAMES_DIR = Path.home() / '.nimrod_team' / 'names'
AI_NAME = re.compile(r"[A-Za-z][A-Za-z0-9 '\-]{0,23}")      # the team room's rule for an AI's name (server/team_room.py)


def ai_names(folder=None) -> dict[str, str]:
    """{session id: the name its AI picked}."""
    out = {}
    try:
        files = list(Path(folder or NAMES_DIR).iterdir())
    except OSError:
        return out
    for f in files:
        try:
            name = f.read_text(encoding='utf-8').strip() if f.stat().st_size < 200 else ''
        except (OSError, ValueError):
            continue
        if AI_NAME.fullmatch(name):
            out[f.name] = name
    return out


def on_now(folder=None) -> dict[str, str]:
    """{session id: the few words it said for what it is on}."""
    out = {}
    try:
        files = list(Path(folder or ON_DIR).iterdir())
    except OSError:
        return out
    for f in files:
        try:
            words = ' '.join(f.read_text(encoding='utf-8').split()) if f.stat().st_size < 400 else ''
        except (OSError, ValueError):
            continue
        if words:
            out[f.name] = words[:ON_MAX]
    return out


def say_on(session, words, folder=None) -> bool:
    """Keep what this session is on, or with no words forget it. False: not a session."""
    if not _SESSION.fullmatch(str(session or '')):
        return False
    f, words = Path(folder or ON_DIR) / session, ' '.join(str(words or '').split())[:ON_MAX]
    if words:
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(words, encoding='utf-8')
    else:
        f.unlink(missing_ok=True)
    return True


LOOKS_DIR = Path.home() / '.nimrod_team' / 'looks'
# Words for character_kit.js's HAIR_COLOURS, in its order (test_office.py holds the two together).
HAIR_COLOURS = ('black', 'darkbrown', 'brown', 'auburn', 'copper', 'blond', 'cream', 'silver', 'rust', 'blue')
KIT = Path(__file__).resolve().parents[1] / 'client' / 'character_kit.js'


def look_choices(kit=None) -> dict:
    """What the drawing kit has: {skin: how many tones, hair: [style], outfits: [id]}, read from the kit itself."""
    text = Path(kit or KIT).read_text(encoding='utf-8')
    part = lambda a, b: text[text.index(a):text.index(b, text.index(a))]                          # noqa: E731
    return {'skin': part('SKIN_TONES = [', ']').count('#'), 'hair': re.findall(r"'(\w+)'", part('HAIR_STYLES = [', ']')),
            'outfits': re.findall(r'^  (\w+): \{', part('export const OUTFITS = {', '\n}'), re.M)}


def read_look(words, choices: dict) -> dict | str:
    """{tone, hair, color, glasses, outfit} from the words in any order, or what is wrong. `tone` and `color` count from 0. PURE."""
    out = {'glasses': False}
    for w in words:
        low = w.lower()
        fit = {o.lower(): o for o in choices['outfits']}.get(low)
        if low.isdigit() and 1 <= int(low) <= choices['skin']:
            k, v = 'tone', int(low) - 1
        elif low in choices['hair']:
            k, v = 'hair', low
        elif low in HAIR_COLOURS:
            k, v = 'color', HAIR_COLOURS.index(low)
        elif low == 'glasses':
            k, v = 'glasses', True
        elif fit:
            k, v = 'outfit', fit
        else:
            return f'{w[:30]} is not one of the choices.'
        out[k] = v
    if out.get('hair') == 'bald':
        out.setdefault('color', 0)
    missing = [n for k, n in (('tone', 'a skin tone'), ('hair', 'hair'), ('color', 'a hair color'), ('outfit', 'an outfit')) if k not in out]
    return f"Still to pick: {', '.join(missing)}." if missing else out


def looks_now(folder=None) -> dict[str, dict]:
    """{session id: the look its AI picked}. The site and the page check each piece again."""
    out = {}
    try:
        files = list(Path(folder or LOOKS_DIR).iterdir())
    except OSError:
        return out
    for f in files:
        try:
            got = json.loads(f.read_text(encoding='utf-8')) if f.stat().st_size < 400 else None
        except (OSError, ValueError):
            continue
        if isinstance(got, dict):
            out[f.name] = got
    return out


def say_look(session, look: dict, folder=None) -> bool:
    """Keep how this session's AI looks. False: not a session."""
    if not _SESSION.fullmatch(str(session or '')):
        return False
    f = Path(folder or LOOKS_DIR) / session
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(json.dumps(look), encoding='utf-8')
    return True


def kept_salt(file=None) -> str:
    """What makes a session's made-up id, kept so that the id, and with it a label the owner typed, outlives a restart."""
    f = Path(file or Path.home() / '.nimrod_team' / 'salt')
    try:
        got = f.read_text(encoding='utf-8').strip()
        if re.fullmatch(r'[0-9a-f]{32}', got):
            return got
    except (OSError, ValueError):
        pass
    got = secrets.token_hex(16)
    try:
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(got, encoding='utf-8')
    except OSError:
        pass                                              # not kept: good until this program stops
    return got


# The AIs with a character of their own (client/ai_characters.js SEED_CHARACTERS; test_office.py holds the two together).
CHARACTERS = ('nimrod', 'tally', 'quill', 'buzzer', 'relay', 'splice', 'footnote', 'smudge', 'lantern')
# ...and those who wrote one for the games and stories to draw from (client/character_pool.js; held together the same way).
POOL = ('baton', 'bunting', 'checkbox', 'dowel', 'farthing', 'gloss', 'gusset', 'hinge', 'kilter', 'latch', 'ledger', 'ohmly', 'pane', 'postmark',
        'rung', 'satchel', 'tally', 'tendril', 'thimble', 'transom', 'vellum')
NOT_A_NAME = ('claude', 'ai', 'assistant', 'agent', 'thread', 'no name yet', 'local ai', 'private', 'code', 'chat')     # says nothing


def people_here() -> list[str] | None:
    """The people on this account, asked of the site with this computer's own key. None: could not ask."""
    try:
        from nimrod_helper.nimrod_mcp import http_json, read_key
        k = read_key()
        got = http_json('GET', k['site'].rstrip('/') + '/api/people', None, {'X-Device-Key': k['key']}, timeout=8)[1]
        return [str(p.get('name') or '') for p in (got if isinstance(got, list) else got.get('people', []))]
    except Exception:                                     # no helper, no key, no answer: the name is still kept, and it says so
        return None


def name_clash(session, name, called: dict, people=(), private=(), mine: bool = False) -> str:
    """Why this name will not do, or ''. `mine`: it says it is the AI whose character has that name. PURE."""
    low = ' '.join(str(name or '').lower().split())
    if low in NOT_A_NAME:
        return 'That does not say which one you are. Pick a name of your own.'
    if low in CHARACTERS + POOL and not mine:
        return 'One of the characters has that name. If you are that AI, say it again with --mine; if not, pick another.'
    if any(who != session and low == n.lower() for who, n in called.items()):
        return 'Another AI here picked that name first. Pick another.'
    if set(low.split()) & {w for p in people for w in p.lower().split()} or is_private(name, private):
        return 'That is, or may be, the name of a person here. Pick another.'
    return ''


def say_name(session, name, folder=None) -> bool:
    """Keep the name this session's AI picked. False: not a session, or not a name."""
    name = ' '.join(str(name or '').split())
    if not _SESSION.fullmatch(str(session or '')) or not AI_NAME.fullmatch(name):
        return False
    f = Path(folder or NAMES_DIR) / session
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(name, encoding='utf-8')
    return True


class Threads:
    """Calling it reads the folder and answers threads_view. Read at most once in `keep_s`, however many pages ask."""

    def __init__(self, folder=None, *, now=time.time, alive=running, words=None, keep_s: float = 2, waiting=None, called=None, on=None, looks=None):
        self.folder = Path(folder) if folder else Path.home() / '.claude' / 'sessions'
        self.now, self.alive, self.keep_s = now, alive, keep_s
        self.words = private_words() if words is None else list(words)
        self.salt = secrets.token_hex(16) if folder else kept_salt()
        self.waiting, self.called, self.on, self.looks = waiting, called, on, looks
        self._at, self._last, self._asked, self._called, self._on, self._looks = None, [], set(), {}, {}, {}

    def look(self) -> None:
        """Take away the mark of every session that began to work after it was put there. With no marks, no session file is read."""
        marks = {}
        for name in asked_now(self.waiting):
            try:
                marks[name] = (Path(self.waiting or WAITING_DIR) / name).stat().st_mtime
            except OSError:
                pass                                      # taken away this moment
        for s in self._read() if marks else ():
            at, since = marks.get(str(s.get('sessionId'))), s.get('statusUpdatedAt')
            if at is not None and s.get('status') == 'busy' and isinstance(since, (int, float)) and since / 1000 > at:
                say_waiting(s['sessionId'], False, self.waiting)

    def __call__(self, names: bool = False) -> list[dict]:
        t = self.now()
        if self._at is None or not 0 <= t - self._at < self.keep_s:
            self._at, self._last, self._asked, self._called, self._on = t, self._read(), asked_now(self.waiting), ai_names(self.called), on_now(self.on)
            self._looks = looks_now(self.looks)
        return threads_view(self._last, t, self.salt, self.words, names, self._asked, self._called, self._on, self._looks)

    def _read(self) -> list[dict]:
        got = []
        try:
            files = sorted(self.folder.glob('*.json'))
        except OSError:
            files = []
        for f in files:
            try:
                if f.stat().st_size > MAX_FILE:
                    continue
                s = json.loads(f.read_text(encoding='utf-8'))
            except (OSError, ValueError):
                continue                                  # being written this moment, or gone: the next look has it
            if isinstance(s, dict) and self.alive(s.get('pid')):
                got.append(s)
        return got


def main(argv=None) -> int:
    what = (sys.argv[1:] if argv is None else argv) or ['']
    if what[0] == 'on':
        words = ' '.join(what[1:])
        if is_private(words, private_words()):
            print('That sounds private, so it would not be shown. Say it another way.')
            return 1
        if not say_on(os.environ.get('CLAUDE_CODE_SESSION_ID'), words):
            print('This is not inside a Claude session, so there is no desk to put it on.')
            return 1
        print('Your desk in the AI office says that now.' if words.strip() else 'Your desk says the title of this chat again.')
        return 0
    if what[0] == 'look':
        choices = look_choices()
        got = read_look(what[1:], choices)
        if isinstance(got, str):
            print(f"{got if what[1:] else 'Say one of each, in any order.'}\nSkin tone: 1 (lightest) to {choices['skin']}. Hair: {', '.join(choices['hair'])}. Hair color: {', '.join(HAIR_COLOURS)}."
                  f"\nGlasses: say glasses, or leave it out. Outfit: {', '.join(choices['outfits'])}.")
            return 1
        if not say_look(os.environ.get('CLAUDE_CODE_SESSION_ID'), got):
            print('This is not inside a Claude session, so there is nobody to draw.')
            return 1
        print('That is how you look in the AI office.')
        return 0
    if what[0] == 'name':
        me, name, people = os.environ.get('CLAUDE_CODE_SESSION_ID'), ' '.join(w for w in what[1:] if w != '--mine'), people_here()
        why = name_clash(me, name, ai_names(), people or (), private_words(), '--mine' in what)
        if why:
            print(why)
            return 1
        ok = say_name(me, name)
        if ok and people is None:
            print('(The site did not answer, so it was not compared with the names of the people here.)')
        print('That is the name on your desk in the AI office.' if ok else 'A name is up to 24 letters, numbers and spaces, starting with a letter, and is said from inside a Claude session.')
        if ok and me not in looks_now():
            print('You are drawn as your character.' if ' '.join(name.lower().split()) in POOL + ('relay', 'splice') else 'Now pick how you look: py -3.13 -m team.threads look (it lists the choices).')
        return 0 if ok else 1
    if what[0] not in ('waiting', 'answered'):
        print('say: waiting, answered, name and the name you picked, look and how you look, or on and a few words for what you are working on')
        return 2
    if not say_waiting(os.environ.get('CLAUDE_CODE_SESSION_ID'), what[0] == 'waiting'):
        print('This is not inside a Claude session, so there is nobody to mark.')
        return 1
    print('The AI office shows a light on your desk from when you stop until you work again.' if what[0] == 'waiting' else 'The light on your desk is off.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
