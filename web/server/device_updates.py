"""device_updates.py - A CONTROLLER'S NEW PROGRAM, OVER WI-FI (2026-12-27).

Mike: "make whatever changes you want from your desktop and not simply go get every device and plug it into the desktop."

THE CONTROLLER ASKS, NOTHING PUSHES. It says with its own key what it is and what it runs (POST /api/device/firmware,
app.py), and is told what to install only when a signed-in person has pressed Update for it (PUT
/api/screens/<id>/firmware). So it works in any building, no controller listens for anybody, and nothing installs by
itself: a Yes/No button does not change on its own.

THE SITE IS NOT TRUSTED WITH WHAT A CONTROLLER RUNS. The answer carries the release's signature
(firmware/tools/sign_firmware.py); the controller checks it, and the key is not here. This file decides what is OFFERED.

WHAT FITS A CONTROLLER (options): the same board, a program that carries the updater itself (only those are signed, so
only those have an `update` in the manifest: a program without it would cut the controller off), and small enough for
its second slot. A controller that reports no second slot (`slot` 0) is offered nothing.

A FAILED UPDATE IS NOT OFFERED AGAIN BY ITSELF. A controller that went back to its old program says `failed`, which
clears the choice. Without that it would download, fail and go back all day. A download that was cut off is not a
failure: the choice stays, and it tries again when it next asks.
"""
from __future__ import annotations

import json
import os
import re

ID_RE = re.compile(r"^[a-z][a-z0-9_]{0,39}$")
VERSION_RE = re.compile(r"^\d{1,4}(\.\d{1,4}){1,3}$")
SLOT_MAX = 64 * 1024 * 1024     # more than any ESP32's flash: a check on the number, not a limit on programs
UPDATE_FIELDS = ("board", "target", "version", "path", "bytes", "sha256", "sig")


def clean_report(raw) -> dict | None:
    """What a controller says it is: {board, target, version, slot, failed}. None when it is not that. PURE."""
    r = raw if isinstance(raw, dict) else {}
    board, target, version = r.get("board"), r.get("target"), r.get("version")
    slot, failed = r.get("slot", 0), r.get("failed") or ""
    if not all(isinstance(x, str) for x in (board, target, version, failed)):
        return None
    if not (ID_RE.fullmatch(board) and ID_RE.fullmatch(target) and VERSION_RE.fullmatch(version)):
        return None
    if isinstance(slot, bool) or not isinstance(slot, int) or not 0 <= slot <= SLOT_MAX:
        return None
    if failed and not VERSION_RE.fullmatch(failed):
        return None
    return {"board": board, "target": target, "version": version, "slot": slot, "failed": failed}


def version_key(v: str) -> tuple:
    return tuple(int(x) for x in str(v).split("."))


def options(manifest, report) -> list[dict]:
    """The programs this controller could install: [{target, label, version, now, newer}]. `now`: the one it runs.
    `newer`: a newer version than it has (always False for a different program). PURE."""
    if not isinstance(report, dict) or not report.get("slot"):
        return []
    out = []
    for t in (manifest or {}).get("targets", []):
        u = t.get("update")
        if not isinstance(u, dict) or any(k not in u for k in UPDATE_FIELDS):
            continue
        if u["board"] != report["board"] or u["bytes"] > report["slot"]:
            continue
        now = u["target"] == report["target"]
        out.append({"target": u["target"], "label": t.get("label") or u["target"], "version": u["version"], "now": now,
                    "newer": now and version_key(u["version"]) > version_key(report["version"])})
    return out


def name_of(manifest, report) -> str:
    """The plain name of the program a controller runs, the one the "Add a device" page calls it by; "" when the list has
    no such program. Asked of the whole list, not of `options`: most programs cannot be updated over Wi-Fi yet, and the
    Devices page then showed the program's file name ("dial_wifi"). PURE."""
    target = report.get("target") if isinstance(report, dict) else None
    return next((t.get("label") or "" for t in (manifest or {}).get("targets", []) if target and t.get("id") == target), "")


def offer(manifest, report, want: str) -> dict | None:
    """What to tell the controller to install: the signed update and its address, or None. `want`: the program a person
    chose. None too when it already runs exactly that. PURE."""
    if not want or not any(o["target"] == want for o in options(manifest, report)):
        return None
    if done(manifest, report, want):
        return None
    u = next(t["update"] for t in manifest["targets"] if (t.get("update") or {}).get("target") == want)
    return {**{k: u[k] for k in UPDATE_FIELDS if k != "path"}, "url": "/firmware/" + u["path"]}


def done(manifest, report, want: str) -> bool:
    """The controller runs the program a person chose, at the version the site has. PURE."""
    return any(o["now"] and o["target"] == want and o["version"] == report["version"] for o in options(manifest, report))


class Manifest:
    """web/client/firmware/manifest.json, read again only when the file changes."""

    def __init__(self, path: str):
        self.path, self._stamp, self._data = path, None, {}

    def get(self) -> dict:
        try:
            st = os.stat(self.path)
            stamp = (st.st_mtime_ns, st.st_size)
            if stamp != self._stamp:
                with open(self.path, encoding="utf-8") as f:
                    self._data = json.load(f)
                self._stamp = stamp
        except (OSError, ValueError):
            return {}     # no list, no offers: a controller keeps what it runs
        return self._data
