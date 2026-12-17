#!/usr/bin/env python3
"""Nimrod local media agent — Bring-Your-Own storage, run on YOUR machine.

WHY THIS EXISTS (the architectural boundary):
The Nimrod platform server is a THIN coordination layer. It stores tiny per-user
text (config, playlists, a few hundred bytes per play) and NOTHING ELSE — no
media, ever (see ../../DECISIONS.md "BYO storage + BYO compute"). Your photos and
videos never touch it and are never uploaded to any cloud.

Instead, YOU run this small file server on the machine where your media lives (the
kiosk itself, a home PC, a NAS). It does two things and nothing more:

  1. GET /list[?album=sub]  -> a JSON listing of the media in a folder you chose
     (&deep=1: and in every folder inside it - "EVERY FOLDER INSIDE" below).
  2. GET /files/<relpath>   -> the actual image / video bytes, served directly.

The browser client (loaded from the platform origin) fetches BOTH straight from
this agent, cross-origin — so the platform server never sees a single byte. That
is the whole point: you own the data and the machine it sits on; the platform only
holds a reference (a base_url + a folder name) that YOU type in at runtime and that
is NEVER committed to the repo.

DESIGN CHOICES:
  * Zero dependencies. Pure Python standard library, so `python agent.py --root
    <folder>` runs on any machine with Python 3.8+ — no pip install, no venv. The
    platform server is FastAPI; this agent deliberately is not, because a user-run
    BYO tool must be trivial to launch.
  * Serves RELATIVE paths only. The client prefixes them with the base_url it was
    given, so this agent never needs to know its own public address (localhost on
    the kiosk, a LAN IP, or a Tailscale name — all decided by the client's config).
  * Case-INSENSITIVE extension match, and videos are first-class (a real past bug
    hid ~497 `.JPG` files behind a case-sensitive filter — never again).
  * Read-only. It lists and serves; it never writes, deletes, or executes. Requests
    are path-traversal guarded to the root you chose - a symlink or junction pointing
    out of it included (WHICH FILE /files/<rel> SERVES, below).
    (agent history, 2026-10-08: ONE opt-in exception, off unless --data-dir is given -
    it may APPEND a person's history to History/ inside that Data folder and nowhere
    else. See "AGENT HISTORY" below.)
    (remove this picture, 2026-10-10: a SECOND opt-in exception, off unless --removals is given -
    it may MOVE a picture into .nimrod-removed/ inside the folder and back, never delete one.
    See "REMOVE THIS PICTURE" below.)

RUN IT:
    python agent.py --root "D:/Photos"
    python agent.py --root ~/Pictures --port 8770 --platform https://my-nimrod.example

(A page on this computer - the dev server on localhost - is always allowed, so --origin is only for a
Nimrod served somewhere other than --platform.)

Then point a Nimrod photos source at  http://<this-machine>:8770  (base_url), and
optionally an album (a subfolder name). Ctrl+C to stop.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import posixpath
import re
import socket
import sys
import threading
import time
import urllib.error
import urllib.request
import uuid
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse, parse_qs

# Media we recognize. Lower-cased comparison, so .JPG / .Jpg / .jpg all match.
# MIRRORED in web/client/folder_source.js (IMAGE_EXTS / VIDEO_EXTS / AUDIO_EXTS). test_agent.py
# reads that file and fails if the two drift, and both check web/client/dev/media_kinds.json.
# .svg (2026-10-07, folder art): drawings made with the art kit. An SVG can carry script, so every file this agent
# serves goes out with FILE_HEADERS below (a sandbox: opened on its own in a tab it runs nothing and fetches nothing).
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".heic", ".heif", ".avif", ".svg"}
VIDEO_EXTS = {".mp4", ".mov", ".webm", ".m4v", ".ogv"}
# Audio (2026-09-30), so a music folder is not listed as empty. .webm stays video (a container
# the listing cannot see inside); the list and its reasons are in folder_source.js. Every
# client consumer filters by kind - the photo slideshow shows image + video only.
AUDIO_EXTS = {".mp3", ".m4a", ".aac", ".ogg", ".oga", ".opus", ".wav", ".flac"}
MEDIA_EXTS = IMAGE_EXTS | VIDEO_EXTS | AUDIO_EXTS

# folder art: *** A FILE FROM THE FOLDER NEVER RUNS AS A PAGE OF THIS AGENT. *** In an <img> or a <video> nothing in
# a file runs whatever its headers say; these are for the other case - somebody opening a file's address on its own,
# where an .svg (or an .html that happens to sit in the folder) would otherwise run script with this agent's own
# address, able to read /list. `sandbox` gives the file no site at all and no script; `default-src 'none'` stops it
# loading anything; images and media may still show themselves. Ignored by <img>/<video>/fetch, so nothing the site
# does changes. (Not `nosniff`, argued: a cross-site <img> of a file whose type the computer does not know - a .heic
# sent as application/octet-stream - can then be refused by the browser's opaque-response blocking.)
FILE_HEADERS = (
    ("Content-Security-Policy", "sandbox; default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'"),
)
# The type an .svg is served with, said here rather than left to the computer's own table (Windows reads it from the
# registry, where a program can have changed it): an <img> shows an SVG only when it is sent as this.
SVG_TYPE = "image/svg+xml"

# Set once in main(); the handler reads them. Kept as globals because
# BaseHTTPRequestHandler is instantiated per-request by the server.
ROOT: Path = Path(".")
SITES: tuple = ()          # the sites whose pages may use the agent (--origin); see "WHICH WEB PAGES" below
CHECK_HOST: bool = True    # listening only on this computer: the Host header must name it too
DATA_DIR = None            # agent history: the Data folder history is appended to (--data-dir); None = off
RECORDS = False            # --records: the folder is somebody's records, served by the rule below (RECORDS MODE)
ALLOW_LOGINS: tuple = ()   # --allow-login: the tailnet people (their Tailscale login) records are shown to


# ------------------------------------------------------------------ RECORDS MODE (2026-12-16; note JZ 1, row 2.628)
# Mike: her records in Nimrod on his phone, "processed on the computer", with nothing copied. A second agent is started
# with --records on the records folder; a screen on the tailnet reads it through `tailscale serve`.
# *** THE RECORDS INVARIANT (security): a records agent answers ONLY a request that reached it on this computer's own
# loopback (nothing on the home network, whatever --host says: --lan is refused with --records), and, when the request
# names any host but this computer's own (it came through `tailscale serve`), only when the Tailscale-User-Login that
# serve attached is one of --allow-login. *** Why that header can be trusted: `tailscale serve` removes any copy a caller
# sends and sets it from the tailnet's own identity of the device's user (Tailscale's Serve docs, read 2026-12-16); it
# is absent for a tagged device and for Funnel, which are then refused. A program already running on this computer
# could send the header itself, but such a program can open the folder directly anyway, so it gains nothing.
# Otherwise it is the media agent: the same path-safety invariant for /files, every file type listed (a records folder
# is tables, text, PDFs), no pairing, no history, no removals, and nothing ever written into the folder.
RECORD_SKIP_DIRS = (".stfolder", ".stversions", ".git", ".trash", ".Trash", ".nimrod-removed", "node_modules")


def records_refusal(peer, host, login, allow) -> str:
    """'' when a records request may go on, else why not (RECORDS MODE, above). PURE."""
    if not from_this_computer(peer):
        return "records are not served to the network"
    if not host or LOCAL_HOST.match(str(host).strip()):
        return ""                       # asked for on this computer itself
    who = str(login or "").strip().lower()
    if who and who in {str(a).strip().lower() for a in (allow or ()) if str(a).strip()}:
        return ""
    return "this folder is not shared with you"


# ------------------------------------------------------------------ which web pages may use it
# (found 2026-10-07: the agent answered any request, and sent its one CORS origin to every one of them.)
#
# *** THE SECURITY INVARIANT: a page from a site that is not on the list is refused (403) before the agent
# lists, serves or says anything. ***
#
# THE SAME RULES AS THE SPEECH PROGRAM AND THE HELPER'S STATUS PAGE (speech_service/service.py, "WHICH WEB
# PAGES"), so the three cannot disagree about which pages are the person's:
#   * the sites given with --origin (the person's Nimrod; the helper passes its own list),
#   * any page on this computer itself (http://127.0.0.1, localhost, [::1], any port: the dev server),
#   * no Origin header at all: allowed. A plain <img>/<video> load sends none, nor does a program (curl, the
#     helper's port check); a program can send any Origin it likes, so refusing it would guard nothing.
#   * the literal Origin "null" (a sandboxed frame, a file opened from disk): refused, it names no site.
#   * '*' in the list: any site (the old open setting, kept for anybody who chooses it; printed at start).
# HOST, while the agent listens only on this computer: the Host header must name this computer too. That
# stops DNS rebinding (a site pointing its own name at 127.0.0.1, so its page counts as same-site and sends
# no Origin). With --lan or another --host the name a screen uses cannot be known here, so Host is not checked.
#
# COPIED, NOT IMPORTED, from speech_service/service.py (origin_allowed, refusal), argued: this agent is ONE
# FILE with nothing to install - the helper ships only media_agent/agent.py, the Linux and Windows installers
# run it on its own, and it promises Python 3.8, which service.py cannot be imported on (it uses `str | None`
# at run time). test_agent.py runs both checks over the same table of origins and hosts and fails if they drift.
LOCAL_ORIGIN = re.compile(r"^http://(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$")
LOCAL_HOST = re.compile(r"^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$", re.IGNORECASE)
LOOPBACK = ("127.0.0.1", "localhost", "::1")


def site_list(values) -> tuple:
    """--origin values (each may be comma-separated) as a clean tuple, no repeats, no trailing slashes."""
    out = []
    for v in values or ():
        for s in str(v).split(","):
            s = s.strip().rstrip("/")
            if s and s not in out:
                out.append(s)
    return tuple(out)


def origin_allowed(origin, sites) -> bool:
    """May a page from `origin` use the agent? None or '' (no header: not a CORS request) may."""
    if origin is None or origin == "":
        return True
    if "*" in (sites or ()):
        return True
    o = str(origin).rstrip("/")
    if LOCAL_ORIGIN.match(o):
        return True
    return o in {str(s).rstrip("/") for s in (sites or ()) if s}


def refusal(origin, host, sites, check_host: bool = True) -> str:
    """'' when the request may go on, else why not (said in the 403; never a file name or the folder)."""
    if not origin_allowed(origin, sites):
        return f"origin {str(origin)[:200]} is not allowed"
    if check_host and host and not LOCAL_HOST.match(str(host).strip()):
        return f"host {str(host)[:200]} is not this computer"
    return ""


def kind_of(name: str) -> str | None:
    ext = os.path.splitext(name)[1].lower()
    if ext in IMAGE_EXTS:
        return "image"
    if ext in VIDEO_EXTS:
        return "video"
    if ext in AUDIO_EXTS:
        return "audio"
    return None


def _within(child: Path, parent: Path) -> bool:
    """True iff `child` is inside `parent` (both already resolved)."""
    try:
        child.relative_to(parent)
        return True
    except ValueError:
        return False


# ------------------------------------------------------------------ WHICH FILE /files/<rel> SERVES (2026-10-10)
# Found 2026-10-10: /files served a symlinked file even when the link pointed outside --root. The inherited
# translate_path only tidied the WORDS of the address (dropping '..'); a link inside the folder named in those words
# was then followed wherever it went, so a link to ~/.ssh/id_ed25519 left in a Pictures folder was one address away.
#
# *** THE PATH-SAFETY INVARIANT (security): /files serves a file only when its REAL path - every symlink and junction
# followed - is inside --root's real path. The same rule list_deep (above) and ?album= use. *** A link that stays
# inside the folder is still served (a "Favourites" link to a picture elsewhere in the same folder, a junction from one
# album to another); one that leaves it is answered 404, the same as a file that is not there, so the answer does not
# say whether the outside file exists.
# THE ADDRESS ITSELF, before anything is opened (`files_rel`), the same on every computer except where noted:
#   * decoded ONCE (a '%252e%252e' is a folder literally named '%2e%2e', never '..');
#   * a part that is '.' or '..', or holds a NUL, is refused - not dropped, as the inherited guard did: no page of
#     Nimrod ever asks for one, so one that does is not a picture somebody wants;
#   * ON WINDOWS ONLY: a '\' (a folder separator there) or a ':' (a drive, 'C:', or a file's hidden stream) in a part
#     is refused. ELSEWHERE both are ordinary letters in a file name, and such a file is listed, so it is served.
# Not covered, said so: a HARD link is the file itself, inside the folder, and nothing can tell it apart; and a link
# swapped in the instant between the check and the open needs somebody who can already write into the folder.
def files_rel(url_path: str, windows: bool = os.name == "nt"):
    """The parts of a /files/<rel> address as a list of names, or None when the address is refused (above).
    `url_path` is the address's path after /files (still percent-encoded). Pure: nothing is opened."""
    # surrogateescape: bytes that are not UTF-8 become the same stand-ins this computer's own file names use, so a
    # name that is listed can be asked for; nothing raises.
    rest = unquote(str(url_path or ""), errors="surrogateescape")
    parts = []
    for part in rest.split("/"):
        if part == "":
            continue                    # '//' and the leading '/' are nothing, as they always were
        if part in (".", "..") or "\x00" in part:
            return None
        if windows and ("\\" in part or ":" in part):
            return None
        parts.append(part)
    return parts or None


def served_file(url_path: str, root: Path = None, windows: bool = os.name == "nt"):
    """The real path of the file /files/<url_path> serves, or None (404). The invariant above."""
    parts = files_rel(url_path, windows=windows)
    if not parts:
        return None
    try:
        base = Path(root if root is not None else ROOT).resolve()
        real = base.joinpath(*parts).resolve()
    except (OSError, RuntimeError, ValueError):
        return None
    if real == base or not _within(real, base):
        return None                     # *** outside --root once every link is followed: never served ***
    try:
        if not real.is_file():
            return None
    except OSError:
        return None
    return str(real)


def list_album(album: str) -> dict:
    """Listing for one folder: its media files + its subfolders (as albums).

    `album` is a relative folder under ROOT ("" = the root itself). Traversal is
    guarded: a resolved path escaping ROOT yields an error dict the caller turns
    into a 403.
    """
    root = ROOT.resolve()
    target = (root / album).resolve() if album else root
    if not _within(target, root) and target != root:
        return {"error": "forbidden"}
    if not target.is_dir():
        return {"error": "not_found"}

    items: list[dict] = []
    albums: list[str] = []
    with os.scandir(target) as it:
        for entry in it:
            if entry.name.startswith("."):
                continue  # skip dotfiles / hidden system entries
            if entry.is_dir():
                rel = os.path.relpath(entry.path, root).replace(os.sep, "/")
                albums.append(rel)
                continue
            k = kind_of(entry.name)
            if not k:
                continue
            try:
                st = entry.stat()
            except OSError:
                continue
            rel = os.path.relpath(entry.path, root).replace(os.sep, "/")
            items.append({
                "id": rel,                 # stable id = path relative to ROOT
                "name": entry.name,
                "path": rel,               # client builds url = base_url + "/files/" + path
                "kind": k,
                "size": st.st_size,
                "mtime": int(st.st_mtime),
            })

    # Deterministic order: newest first is what a photo wall wants, but the picker
    # re-weights anyway, so a stable name sort keeps listings reproducible for tests.
    items.sort(key=lambda i: i["name"].lower())
    albums.sort(key=str.lower)
    return {"album": album, "albums": albums, "items": items, "count": len(items)}


# ------------------------------------------------------------------ EVERY FOLDER INSIDE (2026-10-10, row 2.78)
# Mike: "Could I just link her pictures folder as the drive from my computer and it would pull from all the folders
# inside it?" His Pictures folder holds 57 dated folders and almost nothing at its top, so a one-level listing showed
# "no photos". GET /list?deep=1 lists the media in the folder AND in every folder inside it, paths still relative to
# --root (so a picture's id, its play history and its hidden-picture key are its path, nested or not).
#   &skip=<folder>   (repeatable) a folder, relative to --root, left out with everything inside it - the panel's
#                    "Leave out" list. Only ever compared with names the walk finds; never opened.
# The answer adds `deep: true`, `folders` (every folder walked, relative to --root) and `truncated` ('' or why the walk
# stopped early: 'items', 'folders', 'depth', 'time'). Without deep=1 nothing changes.
#
# *** THE PATH-SAFETY INVARIANTS (security): ***
#   * A FOLDER THAT RESOLVES OUTSIDE --root IS NEVER WALKED (a symlink or a junction pointing elsewhere) - the same
#     rule ?album= already had. A file's own symlink is listed as the one-level listing lists it (unchanged).
#   * NO FOLDER IS WALKED TWICE: every folder walked is remembered by its resolved path, so a link back up the tree
#     (a loop) or a second way into the same folder ends there.
# SKIPPED, besides the left-out folders: anything whose name starts with "." (as the one-level listing: .nimrod-pull,
# .nimrod-removed, a .Trash-1000), the drive's own folders in SKIP_FOLDER_NAMES (a Windows drive's recycle bin holds
# DELETED pictures; a deleted picture coming back on a screen is the failure), and the --data-dir folder when it sits
# inside --root (history files, not pictures).
#
# HARD-CODED, each argued (Rule 1; a cap protects the computer, it is not a taste):
#   DEEP_MAX_ITEMS 20 000   pictures, videos and songs in one answer. Mike's folder is ~2 850 (57 x ~50); a big family
#                           library is 10-20 000. The answer is about 200 bytes an item, so 20 000 is ~4 MB of JSON -
#                           about what a Pi 400's browser can take into a slideshow without a stall. Bigger: choose a
#                           folder inside it (Album) or leave folders out.
#   DEEP_MAX_FOLDERS 5 000  folders walked. A whole drive pointed at by mistake (a program's folders, thousands of
#                           empty ones) stops here rather than walking the disk.
#   DEEP_MAX_DEPTH 8        folders below the one listed. Year/month/day is 3; a phone export (DCIM/100APPLE) 2; 8
#                           leaves room. A loop is stopped by the remembered folders above, not by this.
#   DEEP_MAX_SECONDS 10     the panel waits 20 s for a listing (media_sources.js LISTING_WAIT_MS) and then shows a
#                           stand-in; half of that leaves time for the answer to travel over facility wifi. A slow
#                           USB disk answers with what it found by then (`truncated: 'time'`).
# MIRRORED in web/client/folder_source.js (DEEP_LIMITS, SKIP_FOLDER_NAMES) for a folder read by the browser;
# test_agent.py fails if the two drift.
DEEP_MAX_ITEMS = 20000
DEEP_MAX_FOLDERS = 5000
DEEP_MAX_DEPTH = 8
DEEP_MAX_SECONDS = 10
SKIP_FOLDER_NAMES = ("$recycle.bin", "system volume information", "lost+found", "recycler")
# At most this many &skip= values are read (a longer list is the page's own filter's to finish: media_sources.js).
SKIP_MAX = 200


def clean_rel(p) -> str:
    """A folder path relative to --root, tidied for comparing: '/' separators, no leading/trailing slash, '' for one
    that climbs ('..') or is not text. Never used to open anything."""
    if not isinstance(p, str):
        return ""
    s = p.replace("\\", "/").strip().strip("/")
    if not s or len(s) > 1024 or any(part in ("", ".", "..") for part in s.split("/")):
        return ""
    return s


def list_deep(album: str, skip=(), max_items: int = DEEP_MAX_ITEMS, max_folders: int = DEEP_MAX_FOLDERS,
              max_depth: int = DEEP_MAX_DEPTH, max_seconds: float = DEEP_MAX_SECONDS, clock=time.monotonic,
              everything: bool = False) -> dict:
    """GET /list?deep=1: the media in `album` and in every folder inside it (EVERY FOLDER INSIDE, above).
    Breadth first, each folder's entries in name order, so a walk cut short has listed the shallow folders whole.
    `everything` (RECORDS MODE): every file, kind 'file' when it is not media, and the hidden folders a records folder
    keeps its text in (.text_copies, .ocr_cache), all but RECORD_SKIP_DIRS; hidden FILES stay out either way."""
    root = ROOT.resolve()
    target = (root / album).resolve() if album else root
    if not _within(target, root) and target != root:
        return {"error": "forbidden"}
    if not target.is_dir():
        return {"error": "not_found"}
    left_out = {c for c in (clean_rel(s) for s in skip) if c}
    data_real = None
    if DATA_DIR is not None:
        try:
            data_real = Path(DATA_DIR).resolve()
        except (OSError, RuntimeError):
            data_real = None

    start = clock()
    seen = {target}
    queue = [(str(target), 0)]
    head = 0
    items: list = []
    folders: list = []
    albums: list = []
    truncated = ""
    while head < len(queue):
        here, depth = queue[head]
        head += 1
        try:
            with os.scandir(here) as it:
                entries = sorted(it, key=lambda e: e.name.lower())
        except OSError:
            continue    # a folder that cannot be read is passed over; the rest still lists
        for entry in entries:
            name = entry.name
            if name.startswith(".") and not everything:
                continue
            try:
                is_dir = entry.is_dir()
            except OSError:
                continue
            if name.startswith(".") and (not is_dir or name in RECORD_SKIP_DIRS):
                continue
            rel = os.path.relpath(entry.path, root).replace(os.sep, "/")
            if is_dir:
                if name.lower() in SKIP_FOLDER_NAMES or rel in left_out:
                    continue
                if depth + 1 > max_depth:
                    truncated = truncated or "depth"
                    continue
                try:
                    real = Path(entry.path).resolve()
                except (OSError, RuntimeError):
                    continue
                if real != root and not _within(real, root):
                    continue    # *** a folder pointing outside --root is never walked ***
                if real in seen:
                    continue    # *** a loop, or a second way into a folder already walked ***
                if data_real is not None and (real == data_real or _within(real, data_real)):
                    continue
                if len(folders) >= max_folders:
                    truncated = truncated or "folders"
                    continue
                seen.add(real)
                folders.append(rel)
                if depth == 0:
                    albums.append(rel)
                queue.append((entry.path, depth + 1))
                continue
            k = kind_of(name) or ("file" if everything else None)
            if not k:
                continue
            if len(items) >= max_items:
                truncated = "items"
                break
            try:
                st = entry.stat()
            except OSError:
                continue
            items.append({"id": rel, "name": name, "path": rel, "kind": k,
                          "size": st.st_size, "mtime": int(st.st_mtime)})
        if truncated == "items":
            break
        if clock() - start > max_seconds and head < len(queue):
            truncated = "time"
            break

    # Path order (not name order, as one level is): a folder's pictures stay together, and music played "in name
    # order" goes album by album.
    items.sort(key=lambda i: i["path"].lower())
    folders.sort(key=str.lower)
    albums.sort(key=str.lower)
    return {"album": album, "albums": albums, "items": items, "count": len(items), "deep": True,
            "folders": folders, "truncated": truncated}


# ------------------------------------------------------------------ AGENT HISTORY: a person's history, to their Data folder
# (2026-10-08.) When a person chose "your Nimrod folder" for their history (web/client/history_place.js), the page
# writes it to the Data folder through the browser's own folder access - and Chrome can ask for that permission again
# after a restart, so after a power cut a screen nobody is at would wait for someone to press "Allow it again". This
# agent already runs on that computer as a service, so with --data-dir it writes the files itself and the page needs
# no folder permission. The page uses it when it finds an agent on this computer that offers it; otherwise it goes on
# using the browser folder (history_place.js `nimrodFolder`).
#
# OFF UNLESS GIVEN (--data-dir, or NIMROD_MEDIA_DATA). Then, and only then:
#   POST /history/<stream>  {"scope": "<panel or screen>", "rows": [{"at": "<ISO>", "kind": "...", "data": {...}}],
#                            "folder_id": "<optional: refused with 409 unless it is this folder's>"}
#                           -> appends one JSON line per row to <data-dir>/History/<stream>-<scope>-<YYYY-MM>.jsonl
#   GET  /history/status    -> whether it can write now, the folder's id (History/folder-id.txt, made when missing),
#                              and how many files and bytes each stream has
# THE FILES ARE THE PAGE'S OWN (history_place.js folderSink): the same names, the same line, the same rotation at
# 512 KiB (<base>.part2.jsonl, ...), the same folder-id.txt - so a folder written by either is read by the other, and
# the page's markers (one per folder id) mean nothing is written twice when it moves from one writer to the other.
#
# *** THE SECURITY INVARIANTS: ***
#   * APPEND-ONLY. No route deletes, renames, truncates or overwrites anything. A history file is only ever opened to
#     append; README.txt and folder-id.txt are only ever created (an EMPTY folder-id.txt is appended to). PUT, DELETE
#     and PATCH do not exist here (501).
#   * NEVER OUTSIDE THE DATA DIR. <stream> and <scope> must match a strict pattern (letters, digits, _ and -; never a
#     dot or a slash), the month is taken from the row's date and is digits only, and every path is resolved and must
#     sit inside <data-dir>/History - a symlink pointing elsewhere is refused.
#   * THE DATA DIR ITSELF IS NEVER CREATED, only History inside it. A drive that is not mounted is "missing" - never
#     a fresh empty folder made on the SD card where the drive's mount point should be.
#   * FROM THIS COMPUTER ONLY. The same page checks as /list (WHICH WEB PAGES, above), and on top of them the request
#     must come from this computer's own address, so an agent run with --lan for a screen elsewhere still takes no
#     history from the network. Only JSON is taken (Content-Type: application/json), so a plain form on another site
#     cannot post here without the browser asking first (a preflight).
#   * A SIZE CAP: a body over HISTORY_BODY_MAX is refused (413) without being read.
# NO READ ROUTE, argued: the narrowest opening that solves the power cut is a write. Reading a person's history back
# (an empty device filling itself) still works through the browser folder when it is allowed; adding a reader here
# is a separate decision.
#
# HARD-CODED, each argued (Rule 1):
#   HISTORY_FILE_MAX  512 KiB - the page's own rotation (history_place.js HISTORY_DEFAULTS.fileMax); test_agent.py
#                     fails if they differ, because two writers rotating at different sizes would still work but
#                     would split the same month differently depending on who wrote last.
#   HISTORY_BODY_MAX  256 KiB - the page sends at most 192 KiB at once (history_place.js AGENT_HISTORY_DEFAULTS
#                     .postBytes); anything bigger is not the page. Small enough that a bad caller cannot make the
#                     agent hold much in memory.
HISTORY_FOLDER = "History"
FOLDER_ID_FILE = "folder-id.txt"
HISTORY_FILE_MAX = 512 * 1024
HISTORY_BODY_MAX = 256 * 1024
HISTORY_STREAM_RE = re.compile(r"^[a-z][a-z0-9_]{0,31}$")          # plays, gameplay, words - never a dash (it splits names)
HISTORY_SCOPE_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")             # history_place.js safeName()
HISTORY_ROW_KIND_RE = re.compile(r"^[A-Za-z0-9_.:-]{1,64}$")        # play, trial, select
HISTORY_MONTH_RE = re.compile(r"^(\d{4}-\d{2})")
FOLDER_ID_RE = re.compile(r"^[A-Za-z0-9-]{6,64}$")                  # history_place.js ID_RE
HISTORY_README = (
    "Your history from Nimrod, kept on this computer because you chose your Nimrod folder for it.\n"
    "One file per kind, per panel or screen, per month: plays-..., gameplay-..., words-... Each line is one entry:\n"
    "when it happened (\"at\"), what kind it is, and its data. Nothing here is uploaded, and Nimrod does not delete these\n"
    "files: they are yours, and deleting them here deletes them.\n"
    "folder-id.txt names this folder, so a device knows what it has already copied here. Deleting it only means\n"
    "each device copies everything it still holds here again.\n"
)
HISTORY_LOCK = threading.Lock()     # one writer at a time: a rotation decision and its append are one step
LOOPBACK_PEERS = ("127.0.0.1", "::1", "::ffff:127.0.0.1")


def from_this_computer(peer) -> bool:
    """Did the request come from this computer's own address? (agent history: writes are taken from nowhere else.)"""
    p = str(peer or "")
    return p in LOOPBACK_PEERS or p.startswith("127.") or p.startswith("::ffff:127.")


def _history_path(hdir: Path, name: str) -> Path:
    """<History>/<name>, refused (ValueError) unless it resolves inside History - a symlink pointing out included."""
    p = hdir / name
    if not _within(p.resolve(), hdir.resolve()):
        raise ValueError("outside the History folder")
    return p


def history_dir(data_dir):
    """(<data-dir>/History, '') when it can be written now; else (None, why): 'off', 'missing' or 'write'.
    Creates History (and its README) inside the data dir; NEVER the data dir itself."""
    if data_dir is None:
        return None, "off"
    d = Path(data_dir)
    if not d.is_dir():
        return None, "missing"
    h = d / HISTORY_FOLDER
    try:
        h.mkdir(exist_ok=True)
        if not h.is_dir() or not _within(h.resolve(), d.resolve()):
            return None, "write"
    except OSError:
        return None, "write"
    try:
        with open(_history_path(h, "README.txt"), "x", encoding="utf-8", newline="\n") as f:
            f.write(HISTORY_README)
    except (OSError, ValueError):
        pass    # already there, or not writable: the history works without it
    return h, ""


def history_folder_id(hdir: Path):
    """The folder's id from History/folder-id.txt, made when missing (or when the file is empty); None when the
    file holds something else (never overwritten - it is the person's file) or cannot be read."""
    try:
        p = _history_path(hdir, FOLDER_ID_FILE)
    except ValueError:
        return None
    for _ in range(2):
        try:
            text = p.read_text(encoding="utf-8")
        except FileNotFoundError:
            text = None
        except OSError:
            return None
        if text is not None and text.strip():
            got = text.strip().split()[0]
            return got if FOLDER_ID_RE.match(got) else None
        new = str(uuid.uuid4())
        try:
            # "x": made only when missing; "a": an empty file is appended to. Never "w".
            with open(p, "x" if text is None else "a", encoding="utf-8", newline="\n") as f:
                f.write(new + "\n")
            return new
        except FileExistsError:
            continue    # another request made it a moment ago: read it
        except OSError:
            return None
    return None


def history_status(data_dir) -> dict:
    """GET /history/status. Never says the folder's path."""
    if data_dir is None:
        return {"ok": True, "enabled": False}
    with HISTORY_LOCK:
        h, why = history_dir(data_dir)
        if h is None:
            return {"ok": True, "enabled": True, "ready": False, "why": why}
        fid = history_folder_id(h)
        if not fid:
            return {"ok": True, "enabled": True, "ready": False, "why": "id",
                    "error": f"History/{FOLDER_ID_FILE} does not hold a folder id; delete it and one is made"}
        streams = {}
        try:
            with os.scandir(h) as it:
                for e in it:
                    if not e.name.endswith(".jsonl") or not e.is_file(follow_symlinks=False):
                        continue
                    s = e.name.split("-", 1)[0]
                    if not HISTORY_STREAM_RE.match(s):
                        continue
                    got = streams.setdefault(s, {"files": 0, "bytes": 0})
                    got["files"] += 1
                    try:
                        got["bytes"] += e.stat(follow_symlinks=False).st_size
                    except OSError:
                        pass
        except OSError:
            return {"ok": True, "enabled": True, "ready": False, "why": "write"}
        return {"ok": True, "enabled": True, "ready": True, "folder_id": fid, "streams": streams}


def _append_rotating(hdir: Path, base: str, data: bytes, file_max: int) -> None:
    """Append `data` to <base>.jsonl, or the first <base>.partN.jsonl with room - the page's own rule
    (history_place.js appendLines): an empty file always takes it; else it must fit under file_max."""
    path = None
    for part in range(1, 1000):
        name = f"{base}.jsonl" if part == 1 else f"{base}.part{part}.jsonl"
        path = _history_path(hdir, name)
        size = path.stat().st_size if path.exists() else 0
        if size == 0 or size + len(data) <= file_max:
            break
    with open(path, "ab") as f:      # APPEND ONLY
        f.write(data)


def history_append(data_dir, stream, scope, rows, expect_id=None, file_max: int = HISTORY_FILE_MAX):
    """POST /history/<stream>: (answer, HTTP status). Rows that are not an entry (no date, no kind, data not an
    object) are skipped and counted, so one bad row never stops the ones after it."""
    if data_dir is None:
        return {"ok": False, "why": "off"}, HTTPStatus.NOT_FOUND
    if not isinstance(stream, str) or not HISTORY_STREAM_RE.match(stream):
        return {"ok": False, "why": "bad", "error": "not a history stream"}, HTTPStatus.BAD_REQUEST
    if not isinstance(scope, str) or not HISTORY_SCOPE_RE.match(scope):
        return {"ok": False, "why": "bad", "error": "not a scope"}, HTTPStatus.BAD_REQUEST
    if not isinstance(rows, list):
        return {"ok": False, "why": "bad", "error": "rows must be a list"}, HTTPStatus.BAD_REQUEST
    months = {}         # month -> [lines, newest at]; insertion order = the rows' order
    skipped = 0
    for r in rows:
        at = r.get("at") if isinstance(r, dict) else None
        kind = r.get("kind") if isinstance(r, dict) else None
        data = r.get("data") if isinstance(r, dict) else None
        if not isinstance(at, str) or len(at) > 64 or not isinstance(kind, str) \
                or not HISTORY_ROW_KIND_RE.match(kind) or not isinstance(data, dict):
            skipped += 1
            continue
        m = HISTORY_MONTH_RE.match(at)
        month = m.group(1) if m else "undated"
        line = json.dumps({"at": at, "kind": kind, "data": data}, ensure_ascii=False, separators=(",", ":"))
        got = months.setdefault(month, [[], None])
        got[0].append(line)
        got[1] = at
    with HISTORY_LOCK:
        h, why = history_dir(data_dir)
        if h is None:
            return {"ok": False, "why": why}, HTTPStatus.SERVICE_UNAVAILABLE
        fid = history_folder_id(h)
        if not fid:
            return {"ok": False, "why": "id"}, HTTPStatus.SERVICE_UNAVAILABLE
        if expect_id and expect_id != fid:
            # A different folder than the page counted on (a drive swapped): its markers are for the other one.
            return {"ok": False, "why": "changed", "folder_id": fid}, HTTPStatus.CONFLICT
        written = 0
        up_to = None
        for month, (lines, newest) in months.items():
            try:
                _append_rotating(h, f"{stream}-{scope}-{month}", ("\n".join(lines) + "\n").encode("utf-8"), file_max)
            except (OSError, ValueError) as e:
                out = {"ok": False, "why": "write", "error": str(e)[:200], "written": written}
                if up_to:
                    out["up_to"] = up_to
                return out, HTTPStatus.INTERNAL_SERVER_ERROR
            written += len(lines)
            up_to = newest
        return {"ok": True, "written": written, "skipped": skipped, "folder_id": fid}, HTTPStatus.OK


# ------------------------------------------------------------------ REMOVE THIS PICTURE (2026-10-10, opt-in)
# Mike, 2026-10-10: "There should be options for this when you're setting up folders. You can decide whether pictures
# are deleted off of each drive when they are deleted." On the site, each source says "When a picture is removed:
# remove it here too / keep it here" (keep by default: DECISIONS 2026-10-09/10). For a source set to "remove it here
# too" that this agent serves, the page asks this agent to MOVE the picture into a Removed folder inside the folder it
# serves, and to move it back on "bring it back":
#   POST /media/remove   {"path": "<a picture's path, as /list gives it>"}
#        -> moves <root>/<path> to <root>/.nimrod-removed/<YYYY-MM-DD>/<path>, adds <path> to
#           <root>/.nimrod-removed/removed-paths.txt (what the photo pull reads, so a removed picture is never copied
#           back from Google Drive), and appends a line to removed-log.jsonl beside it
#   POST /media/restore  {"path": "..."}
#        -> moves the newest removed copy back to <root>/<path> and takes <path> off removed-paths.txt
#   GET  /media/removals -> {"enabled": true|false} (whether this agent was started with --removals)
# A picture already gone from this folder (a copy that never arrived here) is still put on removed-paths.txt, so it
# is not copied in later; a restore whose Removed copy was emptied takes it off the list (a copy elsewhere, a Drive
# folder, may then come back at the next pull).
#
# *** THE SECURITY INVARIANTS (the same guards as AGENT HISTORY): ***
#   * OFF UNLESS GIVEN (--removals, or NIMROD_MEDIA_REMOVALS=1). Off, both routes answer 404 and nothing is touched.
#   * MOVE, NEVER DELETE. A picture is renamed into the Removed folder and back; no route deletes, truncates or
#     overwrites a picture. A move that would land on an existing file goes to a fresh folder (<day>-2, -3, ...)
#     instead, and a restore never replaces a picture already at the path. A move across drives (the Removed folder
#     made a mount point) fails rather than falling back to copy-and-delete. The ONE real delete in the whole feature is
#     the photo pull emptying Removed folders past their age (nimrod-photo-pull.sh), never this agent.
#   * ONLY INSIDE --root. The path is checked as /files checks it (files_rel: no '.', '..', NUL; on Windows no '\' or
#     ':'), must name a picture, video or song (kind_of), no part may start with '.' (so nothing inside .nimrod-removed
#     or .nimrod-pull is ever "removed"), and the picture's REAL path - every link followed - must be inside --root's.
#     A name holding a line break or a tab is refused: removed-paths.txt is one path per line.
#   * FROM THIS COMPUTER ONLY (from_this_computer), JSON only, a size cap (REMOVE_BODY_MAX), and the page checks of
#     WHICH WEB PAGES. So a screen elsewhere on the network never removes anything here; the page on this computer
#     does, when it lists this source (web/client/removed_pictures.js "THE FOLLOW-UP").
# removed-paths.txt IS REWRITTEN (to a .part file, then renamed over it), not appended: it is this agent's own index of
# what is removed now, which the pull reads whole. The record of what happened is removed-log.jsonl, append-only.
#
# HARD-CODED, argued (Rule 1): REMOVE_BODY_MAX 8 KiB - one path of at most 1 024 characters, as JSON; anything bigger
# is not the page. REMOVED_DAY_RE: the folder names this agent makes (the pull empties only those).
REMOVALS = False           # set in main() from --removals
REMOVED_FOLDER = ".nimrod-removed"
REMOVED_LIST = "removed-paths.txt"
REMOVED_LOG = "removed-log.jsonl"
REMOVED_PATH_MAX = 1024
REMOVE_BODY_MAX = 8 * 1024
REMOVED_DAY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}(-\d{1,4})?$")
REMOVED_README = (
    "Pictures removed from Nimrod's slideshows, moved here instead of deleted.\n"
    "Each dated folder holds what was removed that day, in the same folders as before. To bring one back, move it back,\n"
    "or say \"bring it back\" on the screen. removed-paths.txt lists what is removed now, so the photo copy from Google\n"
    "Drive does not bring it back; removed-log.jsonl is the record of every removal.\n"
    "The photo copy on this computer empties dated folders older than its setting (30 days unless it was changed).\n"
)
REMOVED_LOCK = threading.Lock()


def removal_parts(rel, windows: bool = os.name == "nt"):
    """The parts of a picture's path for a removal, or None when it is refused (the invariants above). Pure."""
    if not isinstance(rel, str) or not rel or len(rel) > REMOVED_PATH_MAX:
        return None
    if any(c in rel for c in ("\n", "\r", "\t", "\x00")):
        return None
    parts = []
    for part in rel.split("/"):
        if part == "":
            continue
        if part in (".", "..") or part.startswith("."):
            return None
        if windows and ("\\" in part or ":" in part):
            return None
        parts.append(part)
    if not parts or not kind_of(parts[-1]):
        return None
    return parts


def _read_removed(rdir: Path) -> list:
    try:
        text = (rdir / REMOVED_LIST).read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        return []
    return [ln for ln in text.splitlines() if ln.strip()]


def _write_removed(rdir: Path, paths: list) -> None:
    tmp = rdir / (REMOVED_LIST + ".part")
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        f.write("".join(p + "\n" for p in paths))
    os.replace(str(tmp), str(rdir / REMOVED_LIST))


def _removed_dir(base: Path):
    """<root>/.nimrod-removed, made when missing (with its README), refused when it resolves outside --root."""
    rdir = base / REMOVED_FOLDER
    rdir.mkdir(exist_ok=True)
    if not rdir.is_dir() or not _within(rdir.resolve(), base):
        raise ValueError("the Removed folder is not inside the folder")
    try:
        with open(rdir / "README.txt", "x", encoding="utf-8", newline="\n") as f:
            f.write(REMOVED_README)
    except OSError:
        pass
    return rdir


def _log_removal(rdir: Path, kind: str, rel: str, where: str, at: str) -> None:
    line = json.dumps({"at": at, "kind": kind, "path": rel, "where": where}, ensure_ascii=False, separators=(",", ":"))
    try:
        with open(rdir / REMOVED_LOG, "a", encoding="utf-8", newline="\n") as f:     # APPEND ONLY
            f.write(line + "\n")
    except OSError:
        pass        # the record is a courtesy; the move and the list are what matter


def remove_picture(root, rel, today: str = None, windows: bool = os.name == "nt"):
    """POST /media/remove: (answer, HTTP status). Moves, never deletes (REMOVE THIS PICTURE, above)."""
    parts = removal_parts(rel, windows=windows)
    if parts is None:
        return {"ok": False, "why": "bad", "error": "not a picture's path in this folder"}, HTTPStatus.BAD_REQUEST
    key = "/".join(parts)
    day = today or time.strftime("%Y-%m-%d")
    at = time.strftime("%Y-%m-%dT%H:%M:%S")
    with REMOVED_LOCK:
        try:
            base = Path(root).resolve()
            src = base.joinpath(*parts)
            real = src.resolve()
        except (OSError, RuntimeError, ValueError):
            return {"ok": False, "why": "bad"}, HTTPStatus.BAD_REQUEST
        if real == base or not _within(real, base):
            return {"ok": False, "why": "bad", "error": "outside the folder"}, HTTPStatus.BAD_REQUEST
        try:
            rdir = _removed_dir(base)
            listed = _read_removed(rdir)
        except (OSError, ValueError) as e:
            return {"ok": False, "why": "write", "error": str(e)[:200]}, HTTPStatus.INTERNAL_SERVER_ERROR
        here = src.is_file() or src.is_symlink()
        if not here:
            # Not in this folder now (never copied here, or removed already): kept from coming in later all the same.
            if key not in listed:
                try:
                    _write_removed(rdir, listed + [key])
                except OSError as e:
                    return {"ok": False, "why": "write", "error": str(e)[:200]}, HTTPStatus.INTERNAL_SERVER_ERROR
                _log_removal(rdir, "listed", key, "", at)
            return {"ok": True, "removed": False, "why": "not here", "listed": True}, HTTPStatus.OK
        dest = None
        for n in range(1, 1000):
            folder = day if n == 1 else f"{day}-{n}"
            cand = rdir.joinpath(folder, *parts)
            if not cand.exists() and not cand.is_symlink():
                dest = (folder, cand)
                break
        if dest is None:
            return {"ok": False, "why": "write", "error": "no free name in the Removed folder"}, HTTPStatus.INTERNAL_SERVER_ERROR
        try:
            dest[1].parent.mkdir(parents=True, exist_ok=True)
            if not _within(dest[1].parent.resolve(), rdir.resolve()):
                raise ValueError("outside the Removed folder")
            os.rename(str(src), str(dest[1]))        # A MOVE: never a copy-and-delete
        except (OSError, ValueError) as e:
            return {"ok": False, "why": "write", "error": str(e)[:200]}, HTTPStatus.INTERNAL_SERVER_ERROR
        try:
            if key not in listed:
                _write_removed(rdir, listed + [key])
        except OSError:
            pass    # moved; the list is caught up by the next removal or the page's follow-up
        _log_removal(rdir, "remove", key, dest[0], at)
        return {"ok": True, "removed": True, "folder": dest[0]}, HTTPStatus.OK


def restore_picture(root, rel, windows: bool = os.name == "nt"):
    """POST /media/restore: (answer, HTTP status). The newest removed copy goes back; never replaces a picture."""
    parts = removal_parts(rel, windows=windows)
    if parts is None:
        return {"ok": False, "why": "bad", "error": "not a picture's path in this folder"}, HTTPStatus.BAD_REQUEST
    key = "/".join(parts)
    at = time.strftime("%Y-%m-%dT%H:%M:%S")
    with REMOVED_LOCK:
        try:
            base = Path(root).resolve()
            dst = base.joinpath(*parts)
            rdir = base / REMOVED_FOLDER
        except (OSError, RuntimeError, ValueError):
            return {"ok": False, "why": "bad"}, HTTPStatus.BAD_REQUEST
        if not rdir.is_dir():
            return {"ok": True, "back": False, "why": "not removed"}, HTTPStatus.OK
        listed = _read_removed(rdir)

        def unlist():
            if key in listed:
                _write_removed(rdir, [p for p in listed if p != key])

        try:
            days = [e.name for e in os.scandir(rdir) if e.is_dir(follow_symlinks=False) and REMOVED_DAY_RE.match(e.name)]
        except OSError:
            days = []
        # newest first: by date, then the -N folders of the same day before the plain one
        days.sort(key=lambda d: (d[:10], int(d[11:]) if len(d) > 10 else 1), reverse=True)
        found = None
        for d in days:
            cand = rdir.joinpath(d, *parts)
            if cand.is_file() or cand.is_symlink():
                found = (d, cand)
                break
        try:
            if dst.exists() or dst.is_symlink():
                unlist()     # it is back already (copied in by hand): never replaced; the Removed copy waits to be emptied
                return {"ok": True, "back": True, "already": True}, HTTPStatus.OK
            if found is None:
                was = key in listed
                unlist()
                if was:
                    _log_removal(rdir, "unlisted", key, "", at)
                return {"ok": True, "back": False, "why": "emptied" if was else "not removed"}, HTTPStatus.OK
            dst.parent.mkdir(parents=True, exist_ok=True)
            if not _within(dst.parent.resolve(), base):
                return {"ok": False, "why": "bad", "error": "outside the folder"}, HTTPStatus.BAD_REQUEST
            os.rename(str(found[1]), str(dst))
            unlist()
        except OSError as e:
            return {"ok": False, "why": "write", "error": str(e)[:200]}, HTTPStatus.INTERNAL_SERVER_ERROR
        _log_removal(rdir, "restore", key, found[0], at)
        return {"ok": True, "back": True}, HTTPStatus.OK


class Handler(SimpleHTTPRequestHandler):
    """Serves /list + /health as JSON and /files/<rel> as bytes.

    File serving (Range requests, content types, If-Modified-Since) is inherited
    from SimpleHTTPRequestHandler; we only route paths, add CORS, and keep every
    request read-only and inside ROOT.
    """

    server_version = "NimrodMediaAgent/1.0"

    # --- CORS on every response, including file bytes and errors ---------------
    # The page's own Origin is echoed when it is allowed (several sites can be, so one fixed value no longer
    # fits); a request with no Origin needs no CORS header, and a refused one gets none.
    def end_headers(self):
        allow = getattr(self, "_allow", "")
        if allow:
            self.send_header("Access-Control-Allow-Origin", allow)
        self.send_header("Vary", "Origin")
        self.send_header("Cross-Origin-Resource-Policy", "cross-origin")
        if RECORDS:
            self.send_header("Cache-Control", "no-store")   # records are never kept in a browser's or a proxy's cache
        super().end_headers()

    def _refused(self) -> bool:
        """Checks the page (WHICH WEB PAGES, above), and in RECORDS MODE who is asking. Refused: answers 403 itself and
        returns True."""
        origin = self.headers.get("Origin")
        if RECORDS:
            why = ("" if origin_allowed(origin, SITES) else f"origin {str(origin)[:200]} is not allowed") or records_refusal(
                self.client_address[0], self.headers.get("Host"), self.headers.get("Tailscale-User-Login"), ALLOW_LOGINS)
        else:
            why = refusal(origin, self.headers.get("Host"), SITES, CHECK_HOST)
        if why:
            self._allow = ""
            self._json({"ok": False, "error": why}, HTTPStatus.FORBIDDEN)
            return True
        self._allow = origin or ""
        return False

    def do_OPTIONS(self):  # CORS preflight
        if self._refused():
            return
        # PRIVATE NETWORK ACCESS. Chrome treats a request from a public page (the Nimrod
        # site) to a private address (this agent, on a LAN IP or localhost) as something
        # that needs explicit consent, and sends this preflight to ask for it. Without the
        # header below, pairing works perfectly right up until the browser silently
        # refuses to fetch a single photo - which looks exactly like a broken agent.
        self.send_response(HTTPStatus.NO_CONTENT)
        # agent history: POST only on /history/... (and only when it is on); everything else stays read-only.
        writes = DATA_DIR is not None and self._route().startswith("/history/")
        # remove this picture: POST on /media/remove and /media/restore, only when the agent was started with --removals.
        writes = writes or (REMOVALS and self._route() in ("/media/remove", "/media/restore"))
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS" if writes else "GET, HEAD, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Range, Content-Type")
        self.send_header("Access-Control-Max-Age", "600")
        if self.headers.get("Access-Control-Request-Private-Network") == "true":
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.end_headers()

    # --- Routing ---------------------------------------------------------------
    def _route(self):
        return urlparse(self.path).path

    def do_GET(self):
        if self._refused():
            return
        path = self._route()
        if path == "/health":
            # AGENT_ID is what lets the client tell "something is answering on this
            # address" apart from "the thing I just paired with is answering". Without it a
            # different agent on the same port, on a machine that took the same DHCP lease,
            # silently becomes somebody's photo source.
            # ONLY WHAT THE SITE READS (media_sources.js: `ok` and `agent_id`). The folder's full path used
            # to be here too: it names a person's folders (often their name) and no page uses it. The agent
            # prints it when it starts, for the person running it.
            return self._json({"ok": True, "agent_id": AGENT_ID})
        if path == "/list":
            qs = parse_qs(urlparse(self.path).query)
            album = (qs.get("album", [""])[0] or "").strip("/")
            # every folder inside (row 2.78): ?deep=1, with &skip=<folder> for each folder left out
            if RECORDS:
                result = list_deep(album, qs.get("skip", [])[:SKIP_MAX], everything=True)
            elif (qs.get("deep", [""])[0] or "").lower() in ("1", "true", "yes"):
                result = list_deep(album, qs.get("skip", [])[:SKIP_MAX])
            else:
                result = list_album(album)
            if result.get("error") == "forbidden":
                return self._json({"error": "forbidden"}, HTTPStatus.FORBIDDEN)
            if result.get("error") == "not_found":
                return self._json({"error": "not_found"}, HTTPStatus.NOT_FOUND)
            return self._json(result)
        if path == "/files" or path.startswith("/files/"):
            return self._serve_file(head=False)
        if path == "/history/status":    # agent history
            if not from_this_computer(self.client_address[0]):
                return self._json({"ok": False, "error": "history is only for this computer"}, HTTPStatus.FORBIDDEN)
            return self._json(history_status(DATA_DIR))
        if path == "/media/removals":    # remove this picture: is it on? (never says the folder)
            if not from_this_computer(self.client_address[0]):
                return self._json({"ok": False, "error": "removals are only for this computer"}, HTTPStatus.FORBIDDEN)
            return self._json({"ok": True, "enabled": bool(REMOVALS)})
        if path == "/":
            return self._json({
                "service": "nimrod-media-agent",
                "endpoints": ["/health", "/list?album=<sub>", "/list?deep=1&skip=<folder>", "/files/<relpath>"]
                + (["/history/status", "POST /history/<stream>"] if DATA_DIR is not None else [])
                + (["/media/removals", "POST /media/remove", "POST /media/restore"] if REMOVALS else []),
            })
        return self._json({"error": "not_found"}, HTTPStatus.NOT_FOUND)

    def do_POST(self):
        """agent history: POST /history/<stream>; remove this picture: POST /media/remove and /media/restore; nothing
        else (AGENT HISTORY, REMOVE THIS PICTURE, above)."""
        if self._refused():
            return
        self.close_connection = True     # a refused body is never read, so the connection is not reused
        path = self._route()
        if path in ("/media/remove", "/media/restore"):
            return self._post_removal(path)
        if not path.startswith("/history/") or path == "/history/status":
            return self._json({"ok": False, "error": "not_found"}, HTTPStatus.NOT_FOUND)
        if not from_this_computer(self.client_address[0]):
            return self._json({"ok": False, "why": "refused", "error": "history is only taken from this computer"},
                              HTTPStatus.FORBIDDEN)
        if DATA_DIR is None:
            return self._json({"ok": False, "why": "off"}, HTTPStatus.NOT_FOUND)
        stream = unquote(path[len("/history/"):])
        if not HISTORY_STREAM_RE.match(stream):
            return self._json({"ok": False, "why": "bad", "error": "not a history stream"}, HTTPStatus.BAD_REQUEST)
        ctype = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        if ctype != "application/json":
            return self._json({"ok": False, "why": "bad", "error": "JSON only"}, HTTPStatus.UNSUPPORTED_MEDIA_TYPE)
        try:
            n = int(self.headers.get("Content-Length") or "")
        except ValueError:
            return self._json({"ok": False, "why": "bad", "error": "a length is needed"}, HTTPStatus.LENGTH_REQUIRED)
        if n > HISTORY_BODY_MAX:
            return self._json({"ok": False, "why": "too big", "error": f"at most {HISTORY_BODY_MAX} bytes at once"},
                              HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        if n <= 0:
            return self._json({"ok": False, "why": "bad", "error": "empty"}, HTTPStatus.BAD_REQUEST)
        try:
            body = json.loads(self.rfile.read(n).decode("utf-8"))
        except (ValueError, UnicodeDecodeError, OSError):
            return self._json({"ok": False, "why": "bad", "error": "not JSON"}, HTTPStatus.BAD_REQUEST)
        if not isinstance(body, dict):
            return self._json({"ok": False, "why": "bad", "error": "not an object"}, HTTPStatus.BAD_REQUEST)
        expect = body.get("folder_id")
        answer, status = history_append(DATA_DIR, stream, body.get("scope"), body.get("rows"),
                                        expect_id=expect if isinstance(expect, str) else None)
        return self._json(answer, status)

    def _post_removal(self, path: str):
        """remove this picture: the guards in order - this computer, on, JSON, the cap - then the move."""
        if not from_this_computer(self.client_address[0]):
            return self._json({"ok": False, "why": "refused", "error": "pictures are only removed from this computer"},
                              HTTPStatus.FORBIDDEN)
        if not REMOVALS:
            return self._json({"ok": False, "why": "off"}, HTTPStatus.NOT_FOUND)
        ctype = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        if ctype != "application/json":
            return self._json({"ok": False, "why": "bad", "error": "JSON only"}, HTTPStatus.UNSUPPORTED_MEDIA_TYPE)
        try:
            n = int(self.headers.get("Content-Length") or "")
        except ValueError:
            return self._json({"ok": False, "why": "bad", "error": "a length is needed"}, HTTPStatus.LENGTH_REQUIRED)
        if n > REMOVE_BODY_MAX:
            return self._json({"ok": False, "why": "too big"}, HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        if n <= 0:
            return self._json({"ok": False, "why": "bad", "error": "empty"}, HTTPStatus.BAD_REQUEST)
        try:
            body = json.loads(self.rfile.read(n).decode("utf-8"))
        except (ValueError, UnicodeDecodeError, OSError):
            return self._json({"ok": False, "why": "bad", "error": "not JSON"}, HTTPStatus.BAD_REQUEST)
        rel = body.get("path") if isinstance(body, dict) else None
        if path == "/media/remove":
            answer, status = remove_picture(ROOT, rel)
        else:
            answer, status = restore_picture(ROOT, rel)
        return self._json(answer, status)

    def do_HEAD(self):
        if self._refused():
            return
        path = self._route()
        if path == "/files" or path.startswith("/files/"):
            return self._serve_file(head=True)
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "application/json")
        self.end_headers()

    # --- Range-aware file serving ---------------------------------------------
    # stdlib SimpleHTTPRequestHandler does NOT honor Range, but <video> seeking
    # (and Safari playback at all) needs 206 partial responses, so we serve media
    # ourselves. translate_path (below) still does the traversal guard.
    def _serve_file(self, head: bool):
        # WHICH FILE /files/<rel> SERVES (above): the real path, inside --root once every link is followed, or 404. The
        # file opened is that real path, so the check and the open name the same file.
        fs_path = served_file(self._route()[len("/files"):])
        if fs_path is None:
            return self._json({"error": "not_found"}, HTTPStatus.NOT_FOUND)
        try:
            f = open(fs_path, "rb")
        except OSError:
            return self._json({"error": "not_found"}, HTTPStatus.NOT_FOUND)
        try:
            st = os.fstat(f.fileno())
            size = st.st_size
            ctype = SVG_TYPE if fs_path.lower().endswith(".svg") else self.guess_type(fs_path)   # folder art
            rng = self._parse_range(self.headers.get("Range"), size)

            if rng is None and self.headers.get("Range"):
                # Unsatisfiable range.
                self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Accept-Ranges", "bytes")
                self.end_headers()
                return

            if rng:
                start, end = rng
                length = end - start + 1
                self.send_response(HTTPStatus.PARTIAL_CONTENT)
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
            else:
                start, length = 0, size
                self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(length))
            self.send_header("Accept-Ranges", "bytes")
            for name, value in FILE_HEADERS:   # folder art: the sandbox (above)
                self.send_header(name, value)
            self.send_header("Last-Modified", self.date_time_string(int(st.st_mtime)))
            self.end_headers()

            if head:
                return
            f.seek(start)
            remaining = length
            while remaining > 0:
                chunk = f.read(min(64 * 1024, remaining))
                if not chunk:
                    break
                try:
                    self.wfile.write(chunk)
                except (BrokenPipeError, ConnectionResetError):
                    break
                remaining -= len(chunk)
        finally:
            f.close()

    @staticmethod
    def _parse_range(header: str | None, size: int):
        """Parse a single 'bytes=start-end' range. Returns (start,end) inclusive,
        or None (no/invalid range -> caller serves full, or 416 if header present)."""
        if not header or not header.startswith("bytes="):
            return None
        spec = header[len("bytes="):].split(",")[0].strip()
        if "-" not in spec:
            return None
        lo, hi = spec.split("-", 1)
        try:
            if lo == "":                       # suffix: bytes=-N (last N bytes)
                n = int(hi)
                if n <= 0:
                    return None
                start = max(0, size - n)
                end = size - 1
            else:
                start = int(lo)
                end = int(hi) if hi else size - 1
        except ValueError:
            return None
        if start > end or start >= size:
            return None
        return start, min(end, size - 1)

    # --- Map /files/<rel> onto ROOT ---------------------------------------------
    # No longer what decides which file is served (`served_file` does, WHICH FILE /files/<rel> SERVES above); kept so
    # nothing inherited from SimpleHTTPRequestHandler can map an address outside ROOT's words either.
    def translate_path(self, path):
        parsed = urlparse(path).path
        if parsed.startswith("/files"):
            rest = parsed[len("/files"):]
        else:
            rest = parsed
        if not rest.startswith("/"):
            rest = "/" + rest
        # Reconstruct with the query stripped; parent re-parses.
        saved, self.path = self.path, rest
        try:
            return super().translate_path(rest)
        finally:
            self.path = saved

    # --- helpers ---------------------------------------------------------------
    def _json(self, obj, status: HTTPStatus = HTTPStatus.OK):
        body = json.dumps(obj).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def log_message(self, fmt, *args):
        sys.stderr.write("  %s - %s\n" % (self.address_string(), fmt % args))


# ------------------------------------------------------------------ one copy per port
# TWO COPIES MUST NOT SHARE A PORT (found 2026-10-07). Python's HTTP server turns on SO_REUSEADDR, and on
# Windows that lets a second program bind a port another is already listening on: two agents started by
# hand, or one by hand and one by the Nimrod helper, both "start", and requests go to either one. So:
#   * On Windows the agent binds with SO_EXCLUSIVEADDRUSE (Windows' own answer), so the second bind fails.
#     Elsewhere SO_REUSEADDR is kept: there it never lets two programs listen on one port, and it lets an
#     agent that systemd just restarted bind again straight away.
#   * The second copy then asks whatever holds the port for /health, says in one line what it found, and
#     exits: 0 when it is this same agent on this same folder (nothing is wrong, it is already running),
#     EXIT_PORT_TAKEN when it is anything else (a person has something to fix).
# THE PORT IS THE LOCK, not a pid file: a pid file outlives a crash and its number gets reused by some
# other program; a port is let go by the system the moment its program ends, however it ends.
EXIT_PORT_TAKEN = 3


class AgentServer(ThreadingHTTPServer):
    if sys.platform == "win32":
        allow_reuse_address = False

    def server_bind(self):
        if sys.platform == "win32" and hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def who_holds(host: str, port: int, timeout: float = 1.5):
    """What answers /health on host:port: its JSON, {} when something answers but not as a media agent,
    or None when nothing answers at all."""
    ask = "127.0.0.1" if host in ("", "0.0.0.0") else ("::1" if host == "::" else host)
    try:
        with socket.create_connection((ask, int(port)), timeout=timeout):
            pass
    except OSError:
        return None
    url_host = f"[{ask}]" if ":" in ask else ask
    try:
        with urllib.request.urlopen(f"http://{url_host}:{port}/health", timeout=timeout) as r:
            j = json.loads(r.read().decode("utf-8"))
            return j if isinstance(j, dict) else {}
    except (OSError, ValueError):   # an HTTP error, no answer in time, not JSON: not a media agent
        return {}


def already_running(host: str, port: int, aid: str, err: OSError, probe=who_holds) -> tuple:
    """The bind failed: (exit code, the one line to print)."""
    there = probe(host, port)
    if there and there.get("agent_id") and there.get("agent_id") == aid:
        return 0, (f"media agent: not starting a second copy: this agent is already running for this folder "
                   f"on port {port}.")
    if there and there.get("agent_id"):
        return EXIT_PORT_TAKEN, (f"media agent: not starting: another media agent (for a different folder) is "
                                 f"already using port {port}. Stop it, or pass --port with a free one.")
    if there is not None:
        return EXIT_PORT_TAKEN, (f"media agent: not starting: port {port} is already in use by another program. "
                                 f"Stop it, or pass --port with a free one.")
    return EXIT_PORT_TAKEN, f"media agent: not starting: could not listen on {host}:{port} ({err})."


# The platform origin the browser loads Nimrod from. The agent is fetched cross-origin BY that page.
# (2026-10-07: nimrodecosystem.com, the address the site is served at today, NOT nimrod.onrender.com any
# more. The helper already started this agent with --platform nimrodecosystem.com; only the agent run by
# hand or by the Linux/Windows installers still allowed the older address alone, so a page loaded from the
# site's real address got a 403 that looks exactly like a broken agent.)
# MIRRORS nimrod_helper/settings.py DEFAULTS 'platform' + 'alsoAllow' and speech_service/service.py
# DEFAULT_SITES - the helper's settings are the one source; test_agent.py fails if these drift. Copied, not
# imported, for the reason in "WHICH WEB PAGES" above (one file, Python 3.8, runs without the helper).
DEFAULT_ORIGIN = "https://nimrodecosystem.com"
# The sites the default Nimrod is served at: the address above, and the older one that still serves the same
# site. www.nimrodecosystem.com is not here: it only redirects (nimrod_helper/settings.py says so).
DEFAULT_SITES = (DEFAULT_ORIGIN, "https://nimrod.onrender.com")
AGENT_ID = ""


def sites_for(origin_args, platform, env_origin: str = "") -> tuple:
    """The sites whose pages may use the agent. --origin (or NIMROD_MEDIA_ORIGIN) when given - it REPLACES the
    default; else --platform - and when that is the default Nimrod, every address it is served at (DEFAULT_SITES),
    the same list the helper passes. A self-hosted --platform allows only itself."""
    given = site_list(origin_args or [env_origin])
    if given:
        return given
    own = site_list([platform])
    return DEFAULT_SITES if own == (DEFAULT_ORIGIN,) else own


# ---------------------------------------------------------------------- pairing
# SIX CHARACTERS INSTEAD OF AN IP ADDRESS.
#
# The old instructions were: find this machine's address on the network, then go to
# another machine and type it into a box. That is a thing a systems administrator does. It
# is not a thing you ask of somebody setting up a screen for their mother, and it was the
# reason this agent was, in practice, unusable by the people it exists for.
#
# So the agent introduces ITSELF to the platform, gets a short code back, and prints it.
# Somebody signed in types those six characters and the two ends are joined. Nobody reads
# an address out loud. Plex, Chromecast and Tailscale all work this way.
#
# WHY IT OFFERS A LIST OF ADDRESSES AND DOES NOT PICK ONE. This agent genuinely cannot
# know which of its addresses the browser will be able to reach: `localhost` works only
# when they are the same machine, a LAN address only from the same network, and it has no
# way to test either from here. The browser is the thing doing the reaching, so it is the
# thing that gets to decide - the agent offers candidates and the client keeps whichever
# one answers.
AGENT_ID_FILE = ".nimrod-agent-id"


def agent_id(root: Path) -> str:
    """A stable id for this agent, kept beside the media it serves.

    Beside the media on purpose: it identifies THIS FOLDER ON THIS MACHINE, which is what
    a media source actually is. Move the folder to a new machine and the id should travel
    with it; serve a different folder and it should not."""
    f = root / AGENT_ID_FILE
    try:
        existing = f.read_text(encoding="utf-8").strip()
        if existing:
            return existing[:32]
    except OSError:
        pass
    new = uuid.uuid4().hex
    try:
        f.write_text(new, encoding="utf-8")
    except OSError:
        # A read-only folder is a fine thing to serve; it just means the id is per-run.
        pass
    return new


def local_addresses(port: int) -> list:
    """Every address this agent might be reachable at, best first.

    localhost leads because the commonest case by far is the kiosk serving itself. The
    LAN addresses follow for the case where the screen is a different machine. Nothing
    here is a guess about which one WORKS - that is the client's job."""
    urls = [f"http://localhost:{port}"]
    seen = {"127.0.0.1", "localhost"}
    try:
        # Does not send anything; asking the routing table which interface would be used
        # to reach the internet is how you find the address other machines can see, rather
        # than the loopback that gethostbyname often returns.
        probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            probe.connect(("8.8.8.8", 80))
            ip = probe.getsockname()[0]
        finally:
            probe.close()
        if ip and ip not in seen:
            seen.add(ip)
            urls.append(f"http://{ip}:{port}")
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip not in seen and not ip.startswith("127."):
                seen.add(ip)
                urls.append(f"http://{ip}:{port}")
    except OSError:
        pass
    return urls[:8]


def _post_json(url: str, payload: dict, timeout: float = 15.0) -> dict:
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, method="POST",
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def _get_json(url: str, timeout: float = 15.0) -> dict:
    with urllib.request.urlopen(url, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def show_code(code: str, platform: str) -> None:
    """Big, spaced, and surrounded by whitespace. Somebody is going to read this off a
    console in a room with bad light and carry it to another machine.

    FLUSHED, because Python buffers stdout the moment it is not a terminal — and this
    agent is run as a service, from a shortcut, or piped to a log file at least as often
    as it is run in a console. An unflushed pairing code is an empty log and a person
    waiting for a number that already arrived."""
    spaced = " ".join(code)
    line = "=" * (len(spaced) + 12)
    print(f"\n{line}\n     {spaced}\n{line}", flush=True)
    print(f"\n  Type that code into Nimrod:  {platform}/home.html  ->  Media", flush=True)
    print("  Waiting... (Ctrl+C to stop)\n", flush=True)


def pair(platform: str, label: str, aid: str, urls: list, poll_seconds: float = 3.0,
         get_json=_get_json, post_json=_post_json, sleep=time.sleep) -> bool:
    """Ask for a code, print it, and wait until somebody claims it.

    Returns True when claimed. The network calls and the sleep are injectable so the test
    can run the whole handshake without a server and without waiting."""
    try:
        got = post_json(f"{platform}/api/pair/request",
                        {"label": label, "base_urls": urls, "agent_id": aid})
    except urllib.error.HTTPError as e:
        print(f"could not get a pairing code: {e.code} {e.reason}")
        return False
    except OSError as e:
        print(f"could not reach {platform}: {e}")
        return False

    code = got.get("code", "")
    if not code:
        print("the platform did not return a code")
        return False
    show_code(code, platform)

    while True:
        try:
            st = get_json(f"{platform}/api/pair/status/{code}")
        except OSError:
            # A dropped connection mid-wait is not a failed pairing. The code is still
            # good on the server; keep asking rather than sending someone back to the
            # start of a setup they already finished half of.
            sleep(poll_seconds)
            continue
        if st.get("claimed"):
            print(f'  Paired. This folder is now connected as "{label}".\n', flush=True)
            return True
        if not st.get("known"):
            print("  That code expired before anyone used it. Restart to get a new one.\n", flush=True)
            return False
        sleep(poll_seconds)


def main(argv=None):
    global ROOT, SITES, CHECK_HOST, AGENT_ID, DATA_DIR, REMOVALS, RECORDS, ALLOW_LOGINS
    ap = argparse.ArgumentParser(description="Nimrod local media agent (BYO storage).")
    # CLI args take precedence; each falls back to an env var so the agent can run as
    # an always-on service (systemd / Windows task) configured from an env file.
    ap.add_argument("--root", default=os.environ.get("NIMROD_MEDIA_ROOT"),
                    help="folder to serve (your photos/videos live here; or set NIMROD_MEDIA_ROOT)")
    # CLOSED BY DEFAULT. This used to bind 0.0.0.0 with CORS "*", which on a care
    # facility's shared wifi meant a resident's entire photo folder was readable by
    # anything else on the network — no password, no prompt, nothing in the UI saying so.
    # Serving your own photos to your own screen does not require that, so it is now an
    # explicit choice: --lan, which prints what it is doing.
    ap.add_argument("--host", default=os.environ.get("NIMROD_MEDIA_HOST", "127.0.0.1"),
                    help="bind address (default: 127.0.0.1, this machine only; or NIMROD_MEDIA_HOST)")
    ap.add_argument("--lan", action="store_true",
                    help="serve to your whole local network (binds 0.0.0.0). Only for a screen "
                         "on a DIFFERENT machine, and only on a network you trust.")
    ap.add_argument("--port", type=int, default=int(os.environ.get("NIMROD_MEDIA_PORT", "8770")),
                    help="port (default: 8770; or NIMROD_MEDIA_PORT)")
    # DEFAULTS TO --platform, and that is the fix for a bug this would otherwise ship
    # with. The origin that needs to be allowed is exactly the site the browser loads
    # Nimrod from, which is what --platform already names. Pinning it to the hosted
    # instance instead meant a self-hosted Nimrod, or a local one, paired successfully and
    # then could not fetch a single photo — the browser blocking on CORS looks identical to
    # a broken agent, and there is nothing on either console to say otherwise.
    ap.add_argument("--origin", action="append", default=None, metavar="SITE[,SITE...]",
                    help="the sites whose pages may use this agent (comma-separated or given more than "
                         "once; defaults to --platform, which is the site the browser loads Nimrod from - "
                         "for the default Nimrod, both addresses it is served at; "
                         "or NIMROD_MEDIA_ORIGIN). Pages on this computer itself (http://127.0.0.1, "
                         "localhost) are always allowed; every other site is refused with 403. '*' allows "
                         "any site, which you should not need.")
    ap.add_argument("--pair", action="store_true",
                    help="show a pairing code and wait for someone to type it into Nimrod. "
                         "Do this once; afterwards just run the agent.")
    ap.add_argument("--platform", default=os.environ.get("NIMROD_PLATFORM", DEFAULT_ORIGIN),
                    help=f"where Nimrod is running (default {DEFAULT_ORIGIN}; or NIMROD_PLATFORM)")
    ap.add_argument("--name", default=os.environ.get("NIMROD_MEDIA_NAME", "Media device"),
                    help="what to call this device in Nimrod (e.g. \"the bedside screen\")")
    # agent history (2026-10-08): off unless given. See "AGENT HISTORY" above.
    ap.add_argument("--data-dir", default=os.environ.get("NIMROD_MEDIA_DATA") or None, metavar="FOLDER",
                    help="the Data folder in your Nimrod folder (e.g. /media/you/drive/Nimrod/Data; or "
                         "NIMROD_MEDIA_DATA). When given, a Nimrod page on this computer may APPEND history there "
                         "(History/*.jsonl) without asking the browser for folder permission. Off when not given. "
                         "The folder itself is never created: a drive not plugged in just waits.")
    # remove this picture (2026-10-10): off unless given. See "REMOVE THIS PICTURE" above.
    ap.add_argument("--removals", action="store_true",
                    default=os.environ.get("NIMROD_MEDIA_REMOVALS", "").strip().lower() in ("1", "true", "yes"),
                    help="let a Nimrod page on this computer MOVE a removed picture into .nimrod-removed/<date>/ inside "
                         "the folder (and back again), for a source set to \"remove it here too\" (or "
                         "NIMROD_MEDIA_REMOVALS=1). Nothing is ever deleted by the agent. Off when not given.")
    # RECORDS MODE (above): off unless given.
    ap.add_argument("--records", action="store_true",
                    help="serve --root as somebody's records: every file type, read only, only on this computer and, "
                         "through `tailscale serve`, to the tailnet people named with --allow-login. Not with --lan, "
                         "--pair, --data-dir or --removals.")
    ap.add_argument("--allow-login", action="append", default=None, metavar="LOGIN[,LOGIN...]",
                    help="with --records: a Tailscale login (as `tailscale status` shows it) whose devices may read "
                         "the records through `tailscale serve`. None given: only this computer may.")
    args = ap.parse_args(argv)

    if not args.root:
        ap.error("a folder to serve is required — pass --root or set NIMROD_MEDIA_ROOT")
    root = Path(args.root).expanduser()
    if not root.is_dir():
        ap.error(f"--root is not a folder: {root}")
    if args.records and (args.lan or args.pair or args.data_dir or args.removals or args.host not in LOOPBACK):
        ap.error("--records is served on this computer only (through `tailscale serve` for the tailnet): "
                 "not with --lan, --host, --pair, --data-dir or --removals")
    ROOT = root
    RECORDS = bool(args.records)
    ALLOW_LOGINS = site_list(args.allow_login) if RECORDS else ()
    DATA_DIR = Path(args.data_dir).expanduser().absolute() if args.data_dir else None   # agent history
    REMOVALS = bool(args.removals)   # remove this picture
    SITES = sites_for(args.origin, args.platform, os.environ.get("NIMROD_MEDIA_ORIGIN", ""))
    # A records agent writes nothing into the folder, not even its id file: the id is the folder's real path, hashed.
    AGENT_ID = (hashlib.sha256(str(root.resolve()).lower().encode("utf-8")).hexdigest()[:32] if RECORDS
                else agent_id(root))
    host = "0.0.0.0" if args.lan else args.host
    CHECK_HOST = host in LOOPBACK

    # SimpleHTTPRequestHandler serves relative to `directory`; point it at ROOT so
    # the inherited translate_path guard keeps every file request inside it.
    def make_handler(*a, **kw):
        return Handler(*a, directory=str(ROOT.resolve()), **kw)

    try:
        httpd = AgentServer((host, args.port), make_handler)
    except OSError as err:
        code, line = already_running(host, args.port, AGENT_ID, err)
        print(line, file=sys.stderr, flush=True)
        return code

    # PAIR WHILE SERVING, NOT BEFORE IT. The browser probes the candidate addresses the
    # moment the code is claimed, so the agent has to be answering /health by then. Pair
    # first and every probe fails against a socket that is not listening yet.
    if args.pair:
        aid = agent_id(ROOT)
        urls = local_addresses(args.port)
        threading.Thread(target=pair, args=(args.platform.rstrip("/"), args.name, aid, urls),
                         daemon=True).start()
    resolved = ROOT.resolve()
    print(f"Nimrod media agent serving:  {resolved}")
    print(f"  listening on  http://{host}:{args.port}")
    print(f"  pages allowed from {', '.join(SITES)} and this computer; other sites get 403")
    print(f"  try           http://localhost:{args.port}/list")
    # Say the exposure out loud, every time. Someone who typed --lan months ago and left
    # it running in a facility should be reminded what that means whenever they look.
    if host == "0.0.0.0":
        print("  NOTE: reachable by ANY device on this network. Everything in the folder "
              "above is readable by them.")
    if "*" in SITES:
        print("  NOTE: open to any website (--origin '*'): any page you visit can list and read this folder.")
    if RECORDS:
        print("  records:      every file in the folder, read only; this computer, and through `tailscale serve` "
              + (f"the devices of {', '.join(ALLOW_LOGINS)}" if ALLOW_LOGINS else "nobody else (no --allow-login)"))
    if DATA_DIR is not None:    # agent history
        print(f"  history:      appended to {DATA_DIR / HISTORY_FOLDER} (from pages on this computer only)")
        if not DATA_DIR.is_dir():
            print("  NOTE: that Data folder is not there right now (a drive not plugged in?). History waits on the "
                  "screen until it is; this agent never creates it.")
        elif _within(DATA_DIR.resolve(), resolved):
            print("  NOTE: the Data folder is inside the media folder, so its history files can be fetched from "
                  "/files like a photo. A Data folder beside the media folder keeps them out of it.")
    if REMOVALS:    # remove this picture
        print(f"  removals:     a removed picture is MOVED to {resolved / REMOVED_FOLDER} (from pages on this computer "
              "only; never deleted here)")
    print("  Ctrl+C to stop.")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nstopped.")
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
