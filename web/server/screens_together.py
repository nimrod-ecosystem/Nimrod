"""screens_together.py - SCREENS THAT ACT TOGETHER (row 2.951): ask one, and the others in its group do the same thing with it.

Mike, 2027-01-01: "I guess that could be an issue when I'm doing it in the family room with the 2 Pis, but maybe it could just go on both
Pis at that time." The weather's people are the first use (client/weather_walk.js); what else may be shared is the list WHAT below.

A GROUP is a list of this account's own screens, by the id each device keeps (client/device_id.js). None until somebody makes one, and a
screen is in one group at most. It is kept in the account's own row, as the notification groups are (notify_groups.py).

WHAT CROSSES THE WIRE, on the drive socket (drive.py), from a SCREEN only, and only when its login OWNS the person it shows:
  claim   "somebody asked me for this": the first screen of a group wins, and the rest hear no. Two microphones in one room both hear it.
  start   the winner's, to the rest of its group: what to show, as data (never markup, never a bus topic). The screen checks it again.
  at      the winner's: which step it is on now, so they keep in step.
  end     either way: it is over, or somebody pressed something.
Nothing is stored but the groups. It goes to screens signed in to the SAME account alone: the groups are read from the sender's own account,
and a helper's screen showing one of its people is left out, whatever id it says it has (app.py _own_screens).

The numbers, argued (nobody tunes them, so not settings): CLAIM_S 8, since two speech programs finish the same sentence a few seconds apart at
most, and asking twice on purpose takes about that long; DATA_MAX 16,000 characters is about three times a week's people and the day's; a
step is one person walking on, so 200 is far past any; 12 screens in a group and 20 groups are far past a household.
"""
from __future__ import annotations

import json
import re
import time

GROUPS_ROW = "screens-together"
GROUPS_MAX = 20
SCREENS_MAX = 12
NAME_MAX = 40
WHAT = frozenset({"weather"})
OPS = frozenset({"claim", "start", "at", "end"})
CLAIM_S = 8.0
DATA_MAX = 16_000
STEP_MAX = 200
_DEVICE = re.compile(r"^[A-Za-z0-9_-]{6,40}$")          # device_id.js ID_RE
_RUN = re.compile(r"^[A-Za-z0-9_-]{6,40}$")
_CONTROL = re.compile(r"[\x00-\x1f\x7f<>]")


def clean_groups(data) -> dict:
    """The row to keep. Raises ValueError for a shape that is not groups. A screen listed twice stays where it was first; a group left with
    one screen is no group. PURE."""
    groups = data.get("groups", []) if isinstance(data, dict) else None
    if not isinstance(groups, list):
        raise ValueError("groups must be a list")
    if len(groups) > GROUPS_MAX:
        raise ValueError(f"at most {GROUPS_MAX} groups")
    seen, out = set(), []
    for g in groups:
        screens = g.get("screens") if isinstance(g, dict) else None
        if not isinstance(screens, list):
            raise ValueError("a group's screens must be a list")
        kept = []
        for s in screens:
            sid = s.get("id") if isinstance(s, dict) else None
            if not isinstance(sid, str) or not _DEVICE.match(sid):
                raise ValueError("a screen's id is letters, digits, dashes and underscores")
            if sid in seen:
                continue
            seen.add(sid)
            name = s.get("name")
            kept.append({"id": sid, "name": " ".join(_CONTROL.sub("", name).split())[:NAME_MAX] if isinstance(name, str) else ""})
        if len(kept) > SCREENS_MAX:
            raise ValueError(f"at most {SCREENS_MAX} screens in a group")
        if len(kept) > 1:
            out.append({"screens": kept})
    return {"groups": out}


def groups_view(data) -> dict:
    """What a reader is given. Never raises: a row that does not read as groups reads as none."""
    try:
        return clean_groups(data or {})
    except ValueError:
        return {"groups": []}


def group_of(data, device: str) -> frozenset:
    """The ids of the group this screen is in, itself too. Empty: it is in none. PURE."""
    for g in groups_view(data)["groups"]:
        ids = frozenset(s["id"] for s in g["screens"])
        if device and device in ids:
            return ids
    return frozenset()


def parse_together(raw) -> dict | None:
    """One message, rebuilt field by field. None: dropped. PURE."""
    op, what, run = raw.get("op"), raw.get("what"), raw.get("run")
    if not isinstance(op, str) or op not in OPS or not isinstance(what, str) or what not in WHAT:
        return None
    if not isinstance(run, str) or not _RUN.match(run):
        return None
    out = {"type": "together", "op": op, "what": what, "run": run}
    if op == "start":
        data = raw.get("data")
        if not isinstance(data, dict):
            return None
        try:
            if len(json.dumps(data)) > DATA_MAX:
                return None
        except (TypeError, ValueError):
            return None
        out["data"] = data
    if op == "at":
        step = raw.get("step")
        if isinstance(step, bool) or not isinstance(step, int) or not 0 <= step <= STEP_MAX:
            return None
        out["step"] = step
    return out


class Claims:
    """Which screen of a group was asked first. In memory: a restart costs one weather shown twice."""

    def __init__(self, now=time.monotonic):
        self._now = now
        self._won: dict[tuple, tuple[str, float, str]] = {}      # -> the screen, when, and its run

    def claim(self, account: str, group: frozenset, what: str, device: str, run: str = "") -> bool:
        t = self._now()
        self._won = {k: v for k, v in self._won.items() if t - v[1] < CLAIM_S}
        who = self._won.get((account, group, what))
        if who and who[0] != device:
            return False
        self._won[(account, group, what)] = (device, t, run)
        return True

    def over(self, account: str, group: frozenset, what: str, run: str = "") -> None:
        """Somebody ended that one: the next to ask, on any of them, is heard at once. An older one ending leaves a newer claim alone."""
        if self._won.get((account, group, what), ("", 0, None))[2] == run:
            self._won.pop((account, group, what), None)
