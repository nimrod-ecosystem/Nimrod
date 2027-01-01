"""screen_updates.py - THE ACCOUNT'S SCREENS AND THE SITE'S NEW VERSIONS (Mike, 2026-12-31: "reload every device from here").

One row per login, `reload-all` (app.py). What is in it:
    at       when somebody last pressed "Reload all when idle"
    auto     which screens pick a new version up by themselves at night: 'paired' | 'all' | 'off'
    hour     the hour that begins, on each screen's own clock
    screens  {id: {name, paired, v, at, waiting}}: what each screen last said of itself. A screen says so when its dashboard opens
             and when it hears the press; nothing asks it in between, so this is not a record of who was on when
             (`wait`: what for; `went`: when it took its turn to reload, until it is back; `now`: when somebody pressed "Reload now" on it)
    turn     {id, at, night}: whose turn it is to reload

WHO WENT QUIET (Mike, 2027-01-01: a Pi sat on "Aw, Snap" and the list did not say so). A crashed page cannot say that it crashed. But every open
dashboard asks the site every five minutes whether to reload, so one that stopped asking is off, asleep, closed, or crashed. app.py keeps when
each last asked, in memory only: no row is written for it, and after a restart of the site nobody is called quiet until QUIET_S has passed.

ONE AT A TIME. A screen asks for the turn before it reloads, and gives it back by saying it is here again. So a version that breaks a
screen stops at the first one: at night nobody else goes until TURN_NIGHT_S is over. After a press somebody is standing there, and a
screen that was switched off meanwhile should not hold the rest up, so that turn is short.

SOMEBODY ELSE'S SCREENS (Mike, 2026-12-31, asking for "reload every device": one he looks after is signed in as its own person). A login may
let another login's press reach its screens: CAP, on the connection between them, kept as "come here" is (links.py) but its own yes, because
saying "you may ask me to come" is not saying this. OFF until the screens' own login turns it on, for one person at a time. What the other
login gets: the press, and each screen's name and state. Not "Reload now", which would stop what somebody is listening to, and not the
night choice: those stay with the screens' own login.

PURE: no clock, no database. The row goes in, a new row comes out.
"""
import re

AUTO = ("paired", "all", "off")
# *** OFF UNTIL SOMEBODY CHOOSES IT (as since 2026-10-04, version_watch.js). *** FOR having it on: a screen added with a code is on a wall or by a
# bed with no keyboard, and stays on an old version until somebody walks over to it. AGAINST, and it wins as the default: somebody may
# depend on that screen, and nothing about it should change by itself without a person having said so. It is one choice, in plain sight.
AUTO_DEFAULT = "off"
CAP = "reload_screens"
# Presses that reach another login, for each pair: enough for somebody trying it again and again, and a stuck button stops there.
OTHERS_LIMIT = 10
OTHERS_WINDOW_S = 600.0
# Three in the morning: after the latest evening and before the earliest breakfast, in most houses. A setting.
HOUR_DEFAULT = 3
# Long enough for a page to load on a Pi 400 over slow Wi-Fi (about 40 s seen), twice over.
TURN_PRESS_S = 90
# Past the end of any night: a screen that did not come back holds the others until the next one.
TURN_NIGHT_S = 12 * 3600
# Three of the five-minute looks (screen_idle.js POLL_MS) missed: one slow answer is not a screen that stopped.
QUIET_S = 15 * 60
# What a screen may be waiting for: something playing, somebody using it (a question on it is that too), or only its turn.
WAITS = ("playing", "use", "turn")
# A household has a handful. Past fifty the longest unheard goes, and one not heard for sixty days is taken for gone (a cleared browser
# comes back under another id, so without an end the list would only grow).
SCREENS_MAX = 50
FORGET_S = 60 * 24 * 3600

ID_RE = re.compile(r"^[a-z]:[A-Za-z0-9_-]{4,40}$")
VERSION_RE = re.compile(r"^[A-Za-z0-9._:-]{4,80}$")


def _num(v):
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def clean(row) -> dict:
    """The row, whatever was in it, with every part there and of the right kind."""
    row = row if isinstance(row, dict) else {}
    screens = {}
    for k, s in (row.get("screens") or {}).items() if isinstance(row.get("screens"), dict) else ():
        if isinstance(k, str) and ID_RE.match(k) and isinstance(s, dict) and _num(s.get("at")) is not None:
            screens[k] = {"name": str(s.get("name") or "")[:60], "paired": s.get("paired") is True,
                          "v": str(s.get("v") or "")[:80], "at": _num(s["at"]), "waiting": s.get("waiting") is True,
                          "wait": s.get("wait") if s.get("wait") in WAITS else "", "went": _num(s.get("went")), "now": _num(s.get("now"))}
    turn = row.get("turn")
    ok = isinstance(turn, dict) and isinstance(turn.get("id"), str) and _num(turn.get("at")) is not None
    hour = row.get("hour")
    return {"at": _num(row.get("at")),
            "auto": row.get("auto") if row.get("auto") in AUTO else AUTO_DEFAULT,
            "hour": hour if type(hour) is int and 0 <= hour <= 23 else HOUR_DEFAULT,
            "screens": screens,
            "turn": {"id": turn["id"], "at": _num(turn["at"]), "night": turn.get("night") is True} if ok else None}


def here(row, sid: str, name: str, paired: bool, version: str, waiting: bool, now: float, wait: str = "") -> dict:
    """A screen says it is here, on `version`; `waiting`: it heard the press and is in use."""
    row = clean(row)
    kept = {k: s for k, s in row["screens"].items() if now - s["at"] < FORGET_S and k != sid}
    before = row["screens"].get(sid) or {}
    kept[sid] = {"name": name[:60], "paired": paired, "v": version if VERSION_RE.match(version or "") else "", "at": now, "waiting": waiting,
                 "wait": wait if waiting and wait in WAITS else "", "went": None, "now": before.get("now") if waiting else None}
    while len(kept) > SCREENS_MAX:
        del kept[min(kept, key=lambda k: kept[k]["at"])]
    row["screens"] = kept
    # Back on a page of its own, so its turn is over. "Waiting" is the page from before.
    if row["turn"] and row["turn"]["id"] == sid and not waiting:
        row["turn"] = None
    return row


def take_turn(row, sid: str, night: bool, now: float) -> tuple[dict, bool]:
    """(the row, may it reload now)."""
    row = clean(row)
    t = row["turn"]
    if t and t["id"] != sid and 0 <= now - t["at"] < (TURN_NIGHT_S if t["night"] else TURN_PRESS_S):
        return row, False
    row["turn"] = {"id": sid, "at": now, "night": night}
    if sid in row["screens"]:
        row["screens"][sid]["went"] = now
    return row, True


def ask_now(row, sid: str, now: float) -> tuple[dict, bool]:
    """(the row, is there such a screen): "Reload now" on one screen, without waiting for what it plays."""
    row = clean(row)
    if sid not in row["screens"]:
        return row, False
    row["screens"][sid]["now"] = now
    return row, True


def view(row, now: float, sid: str = "") -> dict:
    """What every screen asks every few minutes: small. `now_ago`: only for a screen somebody pressed "Reload now" on."""
    row = clean(row)
    pressed = (row["screens"].get(sid) or {}).get("now")
    return {"ago": max(0.0, round(now - row["at"], 2)) if row["at"] is not None else None, "auto": row["auto"], "hour": row["hour"],
            **({"now_ago": max(0.0, round(now - pressed, 2))} if pressed is not None else {})}


def listing(row, paired: list[dict], version: str, now: float, seen: dict | None = None, since: float | None = None) -> list[dict]:
    """Every screen for the page, each with `state`:
        new       on the version the site serves now       old      on an older one
        waiting   heard the last press, and is in use      silent   has not answered the last press
        unknown   added with a code, and has not said (its dashboard has not opened since this began)
        going     reloading now                            lost     went to reload, and is not back
    `quiet`: seconds since it last asked anything, when that is past QUIET_S; else None. `wait`: what a waiting one waits for.
    `seen`: {id: when it last asked}, and `since`: when that began being kept. Without them nobody is called quiet.
    `paired`: [{id, label}], the screens added with a code, so one that never answered is there too."""
    row = clean(row)
    out, asked = [], row["at"]
    labels = {f"k:{p['id']}": p["label"] for p in paired}
    for k in [*labels, *[k for k, s in row["screens"].items() if k not in labels and not s["paired"]]]:
        s = row["screens"].get(k)
        if s and s["went"] is not None:
            state = "going" if now - s["went"] < TURN_PRESS_S else "lost"
        elif s and s["v"] == version:
            state = "new"
        elif asked is not None and s and s["at"] >= asked:
            state = "waiting" if s["waiting"] else "old"
        elif asked is not None:
            state = "silent"
        else:
            state = "old" if s else "unknown"
        quiet = None
        if s and since is not None:
            # Heard of in neither since the site started: quiet for that long at least, and its own row knows better.
            heard = max(s["at"], (seen or {}).get(k, 0.0))
            if now - max(heard, since) >= QUIET_S:
                quiet = round(now - heard)
        out.append({"id": k, "name": labels.get(k) or (s or {}).get("name") or "A browser", "paired": k in labels, "state": state,
                    "wait": s["wait"] if s and state == "waiting" else "", "quiet": quiet,
                    "ago": round(max(0.0, now - s["at"])) if s else None})
    return out
