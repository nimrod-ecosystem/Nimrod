"""scene_start.py - ONE PRESS, SEVERAL SCREENS (client: scene_run.js on each screen, scenes_page.js for the page).

Mike, 2027-01-02: "it's, you know, bedtime. And I had it set like my desktop and the computer's out in [another] room to a different
dashboard and maybe even different music", and the lights.

A scene (client scenes.js, a person's own `scenes` row) may have `screens`, each with what it should show and play, and `lights`. Starting
it writes what each screen was asked into one row per login, `scene-start`, and tells that login's screens (push). Each screen asks for
its own part, does it or leaves itself alone, and says which. Built as "Reload all when idle" is (screen_updates.py), for its reasons.

    screens  {id: {n, at, scene, dash, play, stop, anyway, own, did, music}}   the last thing each was asked. `own`: pressed on it
    lights   {n, at, items, did}                                              for whichever of the screens is connected to them
    names    {id: name}   what somebody called a browser that only signed in: two of them are both "Chrome on Windows" otherwise. A screen
             added with a code has its name already (Devices)
    sent     {n, at, scene, to: {login: {screen id: its name}}}                the last press from this login, so the page can follow it

SOMEBODY ELSE'S SCREENS: a login may let another login's scenes reach its screens (CAP, on the connection, as screen_updates.CAP is, and its
own yes, for saying "you may reload me" is not saying this). OFF until that login turns it on, for one person at a time. What the other login
gets: the screens' and the dashboards' names, to choose from, and whether each screen changed. NOT music and not lights: what is heard and
lit in somebody's room stays theirs. And not "even while it is in use". Not why a screen stayed as it was, only that it did.

A PAGE OPENED BEFORE SCENES HAD THESE PARTS still reads each scene, leaves out what it does not know, and saves the rest. So a page that knows
them marks each scene it saves (`parts: 1`), and one saved without the mark keeps the screens and lights it had (`kept`). AGAINST a row of their
own, which no old page would touch: the Dial, the page, and the start would each read two rows and have to fit them together.

A SCENE THAT IS OLD IS NOT STARTED. A screen that was off and comes on an hour later keeps what it has: FRESH_S.

PURE: no clock, no database.
"""
import re

ROW = "scene-start"
CAP = "start_scenes"
# A Pi 400 takes about 40 s to open a dashboard, and its music starts after that, so its part has to last that long with room for a slow
# network. Longer, and a screen somebody has just turned on would change under them.
FRESH_S = 180
# As many as the client keeps (scenes.js SCENE_SCREENS_MAX, SCENE_LIGHTS_MAX); the suite checks they agree.
SCREENS_MAX = 24
LIGHTS_MAX = 24
OTHERS_LIMIT = 10           # presses reaching another login, as for reloads: a stuck button stops there
OTHERS_WINDOW_S = 600.0

SCREEN_RE = re.compile(r"^[a-z]:[A-Za-z0-9_-]{4,40}$")
ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
# Lights, plugs, fans, and Home Assistant's own scenes. Not a lock, a door, or a heater: nobody is standing at those when a scene starts.
LIGHT_RE = re.compile(r"^(light|switch|fan|scene)\.[a-z0-9_]{1,120}$")
CONTROL = re.compile(r"[\x00-\x1f\x7f]")
# What a screen may answer. The first ones are "left alone", and why.
DID = ("call", "question", "playing", "use", "board", "locked", "kept", "failed", "shown", "same")
MUSIC = ("playing", "stopped", "none", "missing", "blocked", "failed")


def _words(v, most=60) -> str:
    return CONTROL.sub("", v).strip()[:most] if isinstance(v, str) else ""


def _num(v):
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def _is(rx, v) -> str:
    return v if isinstance(v, str) and rx.match(v) else ""


def parts(scene) -> tuple[list[dict], list[dict]]:
    """A stored scene's screens and lights, checked. One screen twice: the first counts."""
    scene = scene if isinstance(scene, dict) else {}
    screens, lights, seen = [], [], set()
    for s in scene.get("screens") if isinstance(scene.get("screens"), list) else []:
        if not isinstance(s, dict) or not _is(SCREEN_RE, s.get("screen")):
            continue
        link = _is(ID_RE, s.get("link"))
        key = (link, s["screen"])
        if key in seen or len(screens) >= SCREENS_MAX:
            continue
        seen.add(key)
        stop = s.get("stop") is True
        screens.append({"screen": s["screen"], "link": link, "name": _words(s.get("name")), "dash": _is(ID_RE, s.get("dash")),
                        "play": "" if stop or link else _words(s.get("play")), "stop": stop and not link,
                        # "even while in use" is for one's own screens: whoever is at somebody else's did not say that
                        "anyway": s.get("anyway") is True and not link})
    for x in scene.get("lights") if isinstance(scene.get("lights"), list) else []:
        if isinstance(x, dict) and _is(LIGHT_RE, x.get("id")) and x.get("do") in ("on", "off") and len(lights) < LIGHTS_MAX:
            if not (x["id"].startswith("scene.") and x["do"] == "off"):
                lights.append({"id": x["id"], "do": x["do"]})
    return screens, lights


def kept(data, had):
    """What to keep when `data` is saved over `had`, both a person's `scenes` row. A scene that is not in `data` was deleted, and stays so."""
    if not isinstance(data, dict) or not isinstance(data.get("list"), list) or not isinstance(had, dict) or not isinstance(had.get("list"), list):
        return data
    old = {s["id"]: {k: s[k] for k in ("screens", "lights") if s.get(k)} for s in had["list"] if isinstance(s, dict) and isinstance(s.get("id"), str)}
    return {**data, "list": [{**s, **old.get(s["id"], {})} if isinstance(s, dict) and isinstance(s.get("id"), str) and s.get("parts") != 1 else s
                             for s in data["list"]]}


def clean(row) -> dict:
    row = row if isinstance(row, dict) else {}
    screens = {}
    for k, s in (row.get("screens") or {}).items() if isinstance(row.get("screens"), dict) else ():
        if isinstance(k, str) and SCREEN_RE.match(k) and isinstance(s, dict) and _num(s.get("at")) is not None and isinstance(s.get("n"), str):
            screens[k] = s
    lights, sent, names = row.get("lights"), row.get("sent"), row.get("names")
    return {"screens": screens,
            "names": {k: _words(v) for k, v in names.items() if _is(SCREEN_RE, k) and _words(v)} if isinstance(names, dict) else {},
            "lights": lights if isinstance(lights, dict) and _num(lights.get("at")) is not None and isinstance(lights.get("items"), list) else None,
            "sent": sent if isinstance(sent, dict) and isinstance(sent.get("to"), dict) else None}


def ask(row, n: str, scene: str, screens: list[dict], lights: list[dict], now: float, own: str = "") -> dict:
    """This login's screens are asked. What is too old to matter goes, so the row stays small."""
    row = clean(row)
    row["screens"] = {k: s for k, s in row["screens"].items() if now - s["at"] < FRESH_S}
    for s in screens:
        row["screens"][s["screen"]] = {"n": n, "at": now, "scene": scene, "dash": s["dash"], "play": s["play"], "stop": s["stop"],
                                       "anyway": s["anyway"], "own": s["screen"] == own, "did": "", "music": ""}
    if lights:
        row["lights"] = {"n": n, "at": now, "items": lights, "did": None}
    return row


def call_it(row, sid: str, name: str, known) -> dict:
    """Name one browser, or with '' give it back its own. Names of browsers that are no longer on the list go."""
    row = clean(row)
    row["names"] = {k: v for k, v in {**row["names"], sid: _words(name)}.items() if v and k in known}
    return row


def view(row, sid: str, now: float) -> dict:
    """What one screen asks for: its own part, and the lights. {} when there is nothing for it, or nothing new enough."""
    row, out = clean(row), {}
    s = row["screens"].get(sid)
    if s and 0 <= now - s["at"] < FRESH_S:
        out["screen"] = {k: s.get(k) for k in ("n", "scene", "dash", "play", "stop", "anyway", "own")}
    lights = row["lights"]
    if lights and 0 <= now - lights["at"] < FRESH_S and not lights.get("did"):
        out["lights"] = {"n": lights["n"], "items": lights["items"]}
    return out


def answer(row, sid: str, n: str, did: str = "", music: str = "") -> dict:
    row = clean(row)
    s = row["screens"].get(sid)
    if s and s["n"] == n:
        row["screens"][sid] = {**s, "did": did if did in DID else s.get("did", ""), "music": music if music in MUSIC else s.get("music", "")}
    return row


def lit(row, n: str, ok: int, of: int) -> dict:
    """How the lights went. Two screens may both be connected to them: the one that reached more is the answer."""
    row = clean(row)
    lights = row["lights"]
    if lights and lights["n"] == n and 0 <= ok <= of <= LIGHTS_MAX and ok >= ((lights.get("did") or {}).get("ok") or 0):
        row["lights"] = {**lights, "did": {"ok": ok, "of": of}}
    return row


def result(row, n: str, names: dict, mine: bool) -> list[dict]:
    """What the screens in `names` said about press `n`. Another login's says only whether it changed."""
    row, out = clean(row), []
    for sid, name in names.items():
        s = row["screens"].get(sid) or {}
        did = s.get("did", "") if s.get("n") == n else ""
        if not mine and did not in ("", "shown", "same"):
            did = "left"
        out.append({"id": sid, "name": name, "did": did, **({"music": s.get("music", "") if s.get("n") == n else ""} if mine else {})})
    return out
