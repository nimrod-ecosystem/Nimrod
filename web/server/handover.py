"""handover.py - WHAT GOES ACROSS WHEN SOMEBODY TAKES OVER A PERSON YOU SET UP (row 2.724, beta). The rules, pure.

Mike, 2026-12-22: "I build the account for them here and kind of set some things up. And then ... it's like, here, you
can take over this." The name, picture and page already went (claims.py, db.copy_profile_if_empty). This adds the
dashboards made for that person, and their look settings. The maker's own stay exactly as they are: these are copies.

The page's own copy (client/dashboard_copy.js, "Save as a new dashboard") was looked at first and is not used: it copies
every setting, which is right on one login and wrong between two. Its rule is kept: a panel is copied AS IT SHOWS NOW.

*** SECURITY: IT GOES BY LIST, SO A NEW THING STAYS BEHIND UNTIL SOMEBODY LISTS IT. ***
  * LEFT_OUT panels are never made on the other login: health, records, a person's own recordings, cameras, the home.
  * CARRIES panels keep plain choices only: yes/no, numbers and one short word. Never a sentence, an address, a folder,
    a picture, a key, or an id of the maker's login (`plain`, NOT_PLAIN).
  * Any other panel is made fresh, as if just added.
  * A dashboard keeps its arrangement and DASHBOARD_KEYS; a person keeps PERSON_KEYS and their own color themes.
  * Nothing here gives either login any say over the other. A connection's permissions are links.py's, unchanged.
Not carried either: points, levels, messages, buttons and switches (they belong to a device), and pictures folders.
"""
from __future__ import annotations

import re

LEFT_OUT = frozenset({
    "brief", "datainfo", "data_info", "datamanager", "data_manager", "charts", "timeline", "progress", "page_records",      # health and records
    "good_jar", "personal", "presslog", "archive", "voice_model", "voice_review", "camera", "home_controls",            # a person's own, the home
})
CARRIES = frozenset({
    "adventure", "algebra", "ask_ball", "bank", "beanstalk", "board", "brain_games", "brickbreaker", "brickbuilder", "brickdrop",
    "brickmosaic", "bricks", "calculator", "card_box", "card_sort", "clock", "comet", "comet_ambient", "crossword", "didyouknow",
    "dressup", "electronics", "escape_room", "fill_plate", "game_jam", "karaoke", "lamplighter", "lighthouse", "livecams", "music", "name_that", "overlays", "paint_pots", "photos", "play_objects", "pond",
    "postcard_train", "pressgame", "quests", "quick_change", "quilt", "quiz_mix", "relay_run", "rhythm", "room", "scene", "scoreboard", "shader", "solitaire", "songofday",
    "brickmosaic", "bricks", "calculator", "card_sort", "clock", "comet", "comet_ambient", "crossword", "didyouknow",
    "dressup", "electronics", "fill_plate", "game_jam", "karaoke", "lamplighter", "lighthouse", "livecams", "music", "name_that", "night_sky", "overlays", "photos", "play_objects", "pond",
    "dressup", "electronics", "fill_plate", "game_jam", "indoor_weather", "karaoke", "lamplighter", "lighthouse", "livecams", "music", "name_that", "overlays", "photos", "play_objects", "pond",
    "dressup", "electronics", "fill_plate", "game_jam", "how_big", "karaoke", "lamplighter", "lighthouse", "livecams", "music", "name_that", "overlays", "photos", "play_objects", "pond",
    "dressup", "electronics", "fill_plate", "game_jam", "karaoke", "lamplighter", "lighthouse", "livecams", "music", "music_box", "name_that", "overlays", "photos", "play_objects", "pond",
    "dressup", "electronics", "fill_plate", "game_jam", "karaoke", "kitchen_measures", "lamplighter", "lighthouse", "livecams", "music", "name_that", "overlays", "photos", "play_objects", "pond",
    "postcard_train", "pressgame", "quests", "quick_change", "quiz_mix", "relay_run", "rhythm", "room", "scene", "scoreboard", "shader", "solitaire", "songofday",
    "sortbricks", "spelling", "sprint", "stackline", "switchboard", "think_games", "town", "trivia", "video_quiz", "village", "wallpaper",
    "weather", "whodunit", "whoswho", "word_builder", "word_finder", "word_games", "word_hands", "word_trellis", "wordforge", "youtube",
})
# A setting whose NAME says it points at a device, a place, a person, words somebody wrote, or a secret.
NOT_PLAIN = re.compile(
    r"key$|^key|token|secret|password|client|account|person|people|player|subject|source|folder|album|path|file|url|link|"
    r"device|speaker|camera|mic|host|address|place|email|phone|name|label|title|text|words$|say$|note|topic|task|hello|"
    r"opens|playon|presetid|image|picture$|last|count$|score$|total|history|saved|versions|seed|current|phase|endsat|remain", re.I)
WORD = re.compile(r"#?[A-Za-z0-9][A-Za-z0-9_.%-]{0,23}")
YOUTUBE_ID = re.compile(r"[A-Za-z0-9_-]{6,64}")
HEX = re.compile(r"#[0-9a-fA-F]{6}")
THEME_ID = re.compile(r"[a-z0-9-]{1,48}")

DASHBOARD_KEYS = frozenset({
    "theme", "panelSurface", "complexity", "burnIn", "questMode", "barWhilePlaying", "masterVolume", "faderSfx", "panelGap",
    "quietHours", "quietFrom", "quietTo", "reduceMotion", "sceneMotion", "barQuietMs", "barShowsItself", "editIdleMs",
    "dashboardOffers", "dashboardTrayMs", "nestLiveDepth", "skyFollow", "flashLimitPerSecond", "gameOn", "learningOn",
    "holidayDiwali", "holidayNewYear", "holidayLunarNewYear", "holidayValentines", "holidayStPatricks", "holidayEaster",
    "holidayJuly4", "holidayHalloween", "holidayHarvest", "holidayThanksgiving", "holidayHanukkah", "holidayChristmas",
})
# On the person's own `input-bindings` row, which also holds their buttons, helpers' addresses and who may do what: by name.
PERSON_ROW = "input-bindings"
PERSON_KEYS = frozenset({"theme", "sceneMotion", "reduceMotion", "flashLimitPerSecond", "subtitlesOn", "listenVisual", "holdMs", "showBeta", "kid", "wordLevel"})
THEMES_ROW = "my-themes"
# Bounds on one request, not on a person: nobody hands over fifty dashboards.
MAX_DASHBOARDS = 50
MAX_DEPTH = 6


def _obj(v) -> dict:
    return v if isinstance(v, dict) else {}


def _word(v) -> bool:
    return v is None or isinstance(v, (bool, int, float)) or (isinstance(v, str) and bool(WORD.fullmatch(v)))


def plain(doc) -> dict:
    """The plain choices of one panel or dashboard: yes/no, a number, one short word."""
    return {k: v for k, v in _obj(doc).items() if isinstance(k, str) and WORD.fullmatch(k) and not NOT_PLAIN.search(k) and _word(v)}


def _furniture(v, depth=0):
    """A room's own furniture: `plain`, all the way down."""
    if depth > MAX_DEPTH:
        return None
    if isinstance(v, dict):
        return {k: _furniture(x, depth + 1) for k, x in v.items()
                if isinstance(k, str) and WORD.fullmatch(k) and not NOT_PLAIN.search(k) and (isinstance(x, (dict, list)) or _word(x))}
    if isinstance(v, list):
        return [_furniture(x, depth + 1) for x in v if isinstance(x, (dict, list)) or _word(x)]
    return v if _word(v) else None


def panel_state(type_: str, doc) -> dict:
    if type_ not in CARRIES:
        return {}
    out = plain(doc)
    if type_ == "youtube":            # the videos chosen for them: public ones, by YouTube's own id
        out["playlist"] = [{k: str(x[k])[:200] for k in ("id", "title", "channel") if isinstance(x.get(k), str)}
                           for x in (_obj(doc).get("playlist") or []) if isinstance(x, dict)
                           and isinstance(x.get("id"), str) and YOUTUBE_ID.fullmatch(x["id"])]
        if not out["playlist"]:
            del out["playlist"]
    return out


def shown(modules: list[dict], settings) -> list[dict]:
    """A dashboard's panels as they show now: [{id, type, state_key}] (arrangement.js switchKey)."""
    sw = _obj(_obj(settings).get("panelSwitches"))
    out = []
    for m in modules:
        t = sw.get(m["id"])
        switched = isinstance(t, str) and t and t != m["type"]
        out.append({"id": m["id"], "type": t if switched else m["type"],
                    "state_key": f"{m['id']}--{t}"[:64] if switched else m["id"]})
    return out


def split(panels: list[dict]) -> dict:
    """{goes, fresh, left}: panel types, for the window that says what goes before the link is made."""
    out = {"goes": [], "fresh": [], "left": []}
    for p in panels:
        out["left" if p["type"] in LEFT_OUT else "goes" if p["type"] in CARRIES else "fresh"].append(p["type"])
    return out


def layout(saved, ids: dict) -> dict:
    """The arrangement in the copy's own ids (`ids`: old -> new). A panel that did not go leaves its place empty."""
    L = _obj(saved)
    slots = L.get("slots") if isinstance(L.get("slots"), list) else []
    out = {"preset": L["preset"] if isinstance(L.get("preset"), str) and WORD.fullmatch(L["preset"]) else "quad",
           "slots": [ids.get(s) if isinstance(s, str) else None for s in slots]}
    placed = []
    for e in L.get("placed") if isinstance(L.get("placed"), list) else []:
        if isinstance(e, dict) and isinstance(e.get("id"), str) and e["id"] in ids:
            placed.append({**{k: e[k] for k in ("place", "x", "y", "w", "h", "scale", "rot", "layer", "surface", "slot", "shown",
                                                "locked", "scan") if k in e and _word(e[k])}, "id": ids[e["id"]]})
    if placed:
        out["placed"] = placed
    scene = _furniture(_obj(L.get("scene")))
    if scene:
        out["scene"] = scene
    return out


def dashboard_settings(doc, ids: dict) -> dict:
    d = _obj(doc)
    out = {k: v for k, v in d.items() if k in DASHBOARD_KEYS and _word(v)}
    kiosk = _obj(d.get("kiosk"))
    if kiosk.get("layout"):
        out["kiosk"] = {"layout": layout(kiosk["layout"], ids)}
    if isinstance(d.get("locked"), list):
        out["locked"] = [ids[x] for x in d["locked"] if isinstance(x, str) and x in ids]
    return out


def person_settings(doc) -> dict:
    return {k: v for k, v in _obj(doc).items() if k in PERSON_KEYS and _word(v)}


def themes(doc) -> dict:
    """Their own color themes (custom_themes.js normalizeDef's shape), without the kept earlier versions."""
    out = []
    for t in _obj(doc).get("themes") or []:
        if not isinstance(t, dict) or not isinstance(t.get("id"), str) or not THEME_ID.fullmatch(t["id"]):
            continue
        out.append({"id": t["id"], "label": str(t.get("label") or "")[:60],
                    "from": t["from"] if isinstance(t.get("from"), str) and THEME_ID.fullmatch(t["from"]) else "default",
                    "colours": {k: v for k, v in _obj(t.get("colours")).items()
                                if isinstance(v, str) and HEX.fullmatch(v)}, **({"iKnow": True} if t.get("iKnow") is True else {})})
    return {"v": doc["v"], "themes": out, "past": [], "future": []} if out and _obj(doc).get("v") else {}


class Handover:
    """The rules over the store. `account_scope`: app.ACCOUNT_SCOPE; `person_scope`: db.person_scope."""
    ROW = "handovers"           # the maker's: {invite id: {dashboards: [id], settings: bool}}, what was agreed to
    DONE = "handed-over"        # the taker's: {old dashboard id: new one}, so doing it twice makes one copy

    def __init__(self, store, account_scope: str, person_scope):
        self.store, self.scope, self.person_scope = store, account_scope, person_scope

    def _get(self, user, scope, key) -> dict:
        return _obj(self.store.get_state(user, scope, key).get("data"))

    def _change(self, user, scope, key, change) -> dict:
        for _ in range(5):          # somebody saving the same row in the same moment: read again
            cur = self.store.get_state(user, scope, key)
            doc = change(dict(_obj(cur.get("data"))))
            if self.store.put_state(user, scope, key, doc, cur.get("version", 0))[0] == "ok":
                return doc
        raise RuntimeError(f"could not save {key}")

    def _panels(self, owner, pid):
        p = self.store.get_profile(owner, pid)
        return shown((p or {}).get("modules") or [], self._get(owner, pid, "settings"))

    def _person(self, owner, person) -> tuple[dict, dict]:
        s = self.person_scope(person)
        return person_settings(self._get(owner, s, PERSON_ROW)), themes(self._get(owner, s, THEMES_ROW))

    def preview(self, owner: str, person: str) -> dict:
        """What would go: [{id, name, goes, fresh, left}] and whether there are look settings."""
        rows = []
        for p in self.store.list_profiles(owner, person)[:MAX_DASHBOARDS]:
            rows.append({"id": p["id"], "name": p["name"], **split(self._panels(owner, p["id"]))})
        look, own = self._person(owner, person)
        return {"dashboards": rows, "settings": bool(look), "themes": [t["label"] for t in own.get("themes", [])]}

    def choose(self, owner: str, person: str, invite_id: str, dashboards, settings: bool) -> None:
        """Keep what was agreed to when the link was made. Only this person's own dashboards; ValueError otherwise."""
        mine = {p["id"] for p in self.store.list_profiles(owner, person)}
        picked = list(dict.fromkeys(dashboards or []))
        if len(picked) > MAX_DASHBOARDS or any(not isinstance(d, str) or d not in mine for d in picked):
            raise ValueError("dashboards")
        live = {i["id"] for i in self.store.list_invites(owner, person, kind="claim")} | {invite_id}

        def change(doc):
            others = {k: v for k, v in doc.items() if _obj(v).get("person") != person or k in live}
            return {**others, invite_id: {"person": person, "dashboards": picked, "settings": bool(settings)}}
        self._change(owner, self.scope, self.ROW, change)

    def chosen(self, owner: str, person: str, invite_id: str) -> dict:
        """What the link says goes. A link made before this carried nothing, and still does."""
        c = _obj(self._get(owner, self.scope, self.ROW).get(invite_id))
        if c.get("person") != person:
            return {"dashboards": [], "settings": False}
        mine = {p["id"]: p["name"] for p in self.store.list_profiles(owner, person)}
        return {"dashboards": [{"id": d, "name": mine[d]} for d in c.get("dashboards") or []
                               if d in mine and any(p["type"] not in LEFT_OUT for p in self._panels(owner, d))],
                "settings": c.get("settings") is True}

    def carry(self, owner: str, person: str, want: dict, taker: str, me: str) -> int:
        """Make the copies on `taker`'s login for their own person `me`. -> how many dashboards."""
        done = self._get(taker, self.scope, self.DONE)
        n = 0
        for d in want["dashboards"]:
            if done.get(d["id"]) and self.store.get_profile(taker, done[d["id"]]):
                continue
            if self._dashboard(owner, d["id"], taker, me):
                n += 1
        if want["settings"]:
            look, own = self._person(owner, person)
            s = self.person_scope(me)
            if look:                # never over a choice they have made
                self._change(taker, s, PERSON_ROW, lambda doc: {**look, **doc})
            if own and not self._get(taker, s, THEMES_ROW).get("themes"):
                self._change(taker, s, THEMES_ROW, lambda _doc: own)
        return n

    def _dashboard(self, owner, pid, taker, me) -> bool:
        src = self.store.get_profile(owner, pid)
        panels = [p for p in self._panels(owner, pid) if p["type"] not in LEFT_OUT]
        if not src or not panels:
            return False
        made = self.store.create_profile(taker, src["name"], me)
        ids = {}
        for p in panels:
            new = self.store.add_module(made["id"], p["type"])["id"]
            ids[p["id"]] = new
            state = panel_state(p["type"], self._get(owner, pid, p["state_key"]))
            if state:
                self.store.put_state(taker, made["id"], new, state, 0)
        self.store.put_state(taker, made["id"], "settings", dashboard_settings(self._get(owner, pid, "settings"), ids), 0)
        self._change(taker, self.scope, self.DONE, lambda doc: {**doc, pid: made["id"]})
        return True
