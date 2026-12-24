"""The storage line on the state and event routes - the rules, then the six routes, then the collector.

    py -3.13 test_storage_line.py

Mike, 2026-10-07 (DECISIONS.md, "what the server may hold", row 2.58): nothing that is a person's content
or body goes on the server. storage_line.py is the server's half of that; this file proves each rule
refuses what it should, lets through what the site legitimately writes, and is wired into every route
that takes a client's JSON for state or events.
"""
import base64
import os
import sys
import tempfile
from pathlib import Path

import storage_line as sl

passed = failed = 0


def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"PASS  {name}")
    else:
        failed += 1
        print(f"FAIL  {name}   {detail}")


def section(t):
    print(f"\n-- {t}")


def refused(fn):
    """(status, detail) of a Refused, or None when it passed."""
    try:
        fn()
        return None
    except sl.Refused as e:
        return (e.status, e.detail)


B64_ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
def b64ish(n):
    return (B64_ALPHA * (n // len(B64_ALPHA) + 1))[:n]


# ---------------------------------------------------------------- rule 1: raw sensor recordings
section("rule 1 - raw sensor recordings are refused")
r = refused(lambda: sl.check_event("anything", "device-blob", {}))
check("*** kind device-blob is refused, whatever the stream ***", r and r[0] == 400, r)
check("...and the sentence says where it belongs (the household's own machine)",
      r and "household's own machine" in r[1], r)
r = refused(lambda: sl.check_event("device-data", "note", {"x": 1}))
check("*** stream device-data is refused, whatever the kind ***", r and r[0] == 400, r)
check("case does not get round it", refused(lambda: sl.check_event("Device-Data", "x", {}))
      and refused(lambda: sl.check_event("s", "DEVICE-BLOB", {})))
check("an ordinary event passes", refused(lambda: sl.check_event("gameplay", "trial", {"ms": 812, "ok": True})) is None)

# ---------------------------------------------------------------- rule 4: play history
section("rule 4 - play history (which photo, video or song played when) is refused (row 2.58)")
r = refused(lambda: sl.check_event("0f3c9a2b7d", "play", {"id": "dQw4w9WgXcQ", "at": 1759800000000}))
check("*** a panel's `play {id, at}` is refused, whatever the stream (a panel's stream is its instance id) ***",
      r and r[0] == 400, r)
check("...and the sentence says where it is kept (the screen that played it)", r and "screen that played it" in r[1], r)
r = refused(lambda: sl.check_event("plays", "play", {"source": "spotify", "id": "spotify:track:1", "panel": "m-1"}))
check("*** the shared `plays` stream is refused ***", r and r[0] == 400, r)
check("...whatever kind is sent on it", refused(lambda: sl.check_event("plays", "note", {"x": 1})))
check("case does not get round it", refused(lambda: sl.check_event("s", "PLAY", {"id": "a"}))
      and refused(lambda: sl.check_event("Plays", "x", {})))
check("*** NOT refused: game results (a trial), the talk board's words, a `held` notice - not ruled, left alone ***",
      refused(lambda: sl.check_event("gameplay", "trial", {"ms": 812, "ok": True})) is None
      and refused(lambda: sl.check_event("aac", "pressed", {"word": "drink"})) is None
      and refused(lambda: sl.check_event("0f3c9a2b7d", "held", {"id": "v", "at": 1, "afterMs": 60000})) is None)
check("a kind that merely starts with 'play' is its own kind (only `play` itself is play history)",
      refused(lambda: sl.check_event("gameplay", "player-joined", {"seat": 1})) is None
      and refused(lambda: sl.check_event("playlists", "added", {"id": "x"})) is None)

# ---------------------------------------------------------------- rule 2: pictures, sound, video
section("rule 2 - no picture, sound or video inside the JSON")
for prefix in ("data:image/png;base64,iVBOR", "data:audio/webm;base64,GkXf", "data:video/mp4;base64,AAAA"):
    r = refused(lambda: sl.check_state({"pic": prefix}))
    check(f"*** a string starting {prefix.split(';')[0]} is refused ***", r and r[0] == 400, r)
check("in any case (DATA:Image/...)", refused(lambda: sl.check_state({"a": "DATA:Image/JPEG;base64,/9j/"})))
check("after leading spaces", refused(lambda: sl.check_state({"a": "   data:image/gif;base64,R0lG"})))
check("deep inside lists and objects", refused(lambda: sl.check_state({"a": [{"b": [1, {"c": "data:audio/ogg,xx"}]}]})))
check("as an object KEY too", refused(lambda: sl.check_state({"data:image/png;base64,iVBOR": 1})))
check("in an event as well as in state", refused(lambda: sl.check_event("s", "k", {"img": "data:image/png;base64,x"})))
check("a data: address for TEXT is not a picture (only image/audio/video are named)",
      refused(lambda: sl.check_state({"a": "data:text/plain,hello"})) is None)
check("a link to a picture somewhere else is fine (a pointer, not the picture)",
      refused(lambda: sl.check_state({"src": "https://example.org/photo.jpg", "y": "https://youtu.be/dQw4w9WgXcQ"})) is None)
check("the words 'data:image' mid-sentence are fine (it has to START the string)",
      refused(lambda: sl.check_state({"note": "the site refuses data:image/ addresses now"})) is None)

section("rule 2 - a long unbroken base64 run")
check(f"a run of exactly {sl.BASE64_RUN_MAX} passes", refused(lambda: sl.check_state({"a": b64ish(sl.BASE64_RUN_MAX)})) is None)
r = refused(lambda: sl.check_state({"a": b64ish(sl.BASE64_RUN_MAX + 1)}))
check(f"*** a run of {sl.BASE64_RUN_MAX + 1} is refused, 400, with the count in the sentence ***",
      r and r[0] == 400 and f"{sl.BASE64_RUN_MAX + 1:,}" in r[1], r)
real = base64.b64encode(bytes(range(256)) * 8).decode()          # 2 KB of bytes -> 2,732 characters
check("real base64 of 2 KB of bytes is refused", refused(lambda: sl.check_state({"a": real})))
urlsafe = base64.urlsafe_b64encode(bytes(range(256)) * 8).decode().rstrip("=")
check("URL-safe base64 is refused too", refused(lambda: sl.check_state({"a": urlsafe})))
check("a hex dump is base64's alphabet too, so it is caught", refused(lambda: sl.check_state({"a": "0f" * 600})))
check("*** base64 inside a longer string (prefix, then the run) is caught ***",
      refused(lambda: sl.check_state({"a": "here it is: " + real + " - enjoy"})))
mime = "\n".join(real[i:i + 76] for i in range(0, len(real), 76))
check("*** base64 wrapped at 76 characters a line (MIME) is measured as one run and refused ***",
      sl.longest_base64_run(mime) > sl.BASE64_RUN_MAX and refused(lambda: sl.check_state({"a": mime})), sl.longest_base64_run(mime))
mime_crlf = "\r\n".join(real[i:i + 64] for i in range(0, len(real), 64))
check("...and at 64 with CRLF line ends", refused(lambda: sl.check_state({"a": mime_crlf})))
ids = "\n".join(f"dQw4w9WgXc{i % 10}" for i in range(300))            # 300 YouTube-style ids, one per line
check("a list of short ids one per line is NOT joined up (short lines never chain)",
      sl.longest_base64_run(ids) == 11 and refused(lambda: sl.check_state({"a": ids})) is None, sl.longest_base64_run(ids))
prose = ("I would like the photos to change a little slower in the morning, and the clock bigger. " * 60)
check("ordinary prose thousands of characters long passes", len(prose) > 5000 and refused(lambda: sl.check_state({"a": prose})) is None)
check("a 32-character hex id (the longest legitimate run in the dev database) passes",
      refused(lambda: sl.check_state({"id": "cfd1ec3d186f47e2beecd7ea11518d40"})) is None)
token = b64ish(380)
check("an OAuth-sized token (~380 characters) passes", refused(lambda: sl.check_state({"t": token})) is None)
check("Chinese text with no spaces is not base64", refused(lambda: sl.check_state({"a": "我想看照片" * 1000})) is None)

# ---------------------------------------------------------------- rule 3: size caps
section("rule 3 - a size cap per row")
def sized(n, ch="a b "):
    """A JSON object whose compact UTF-8 size is exactly n bytes (prose, so rule 2 has nothing to say)."""
    base = sl.row_bytes({"t": ""})
    s = (ch * (n // len(ch) + 1))[:n - base]
    d = {"t": s}
    assert sl.row_bytes(d) == n, (sl.row_bytes(d), n)
    return d
check(f"state of exactly {sl.STATE_MAX_BYTES:,} bytes passes", refused(lambda: sl.check_state(sized(sl.STATE_MAX_BYTES))) is None)
r = refused(lambda: sl.check_state(sized(sl.STATE_MAX_BYTES + 1)))
check("*** one byte over is refused with 413 and a plain sentence ***",
      r and r[0] == 413 and "too big" in r[1] and "KB" in r[1], r)
check(f"an event of exactly {sl.EVENT_MAX_BYTES:,} bytes passes",
      refused(lambda: sl.check_event("s", "k", sized(sl.EVENT_MAX_BYTES))) is None)
r = refused(lambda: sl.check_event("s", "k", sized(sl.EVENT_MAX_BYTES + 1)))
check("*** an event one byte over is refused with 413 ***", r and r[0] == 413 and "event" in r[1], r)
check("size is counted as UTF-8 as sent, not as the database's escaping (a CJK character is 3 bytes, not 6)",
      sl.row_bytes({"a": "我"}) == len('{"a":"我"}'.encode("utf-8")))

section("legitimate maxima the client can write still pass")
note = {"id": "n-abc-12345", "at": 1759800000000, "where": "w" * 80, "text": ("a note line. " * 400)[:4000],
        "context": {"dashboard": "d" * 120, "panel": "p" * 120, "page": "/home.html", "person": "x" * 120}}
nimrod_ai = {"ai": {"notes": [dict(note, id=f"n-{i}") for i in range(200)],
                    "wraps": [{"summary": "s " * 750, "cleaned": "c " * 3000, "lines": ["l " * 150] * 200} for _ in range(5)],
                    "persona": "p " * 1000}}
size = sl.row_bytes(nimrod_ai)
check(f"*** the person record nimrod-ai with EVERY list at its maximum ({size:,} bytes) passes the state cap ***",
      refused(lambda: sl.check_state(nimrod_ai)) is None, str(size))
trial = {"game": "wait-go", "ms": 812, "ok": True, "level": 3, "at": 1759800000000, "seat": 0, "mode": "solo"}
check("a game trial passes", refused(lambda: sl.check_event("gameplay", "trial", trial)) is None)
rec = {"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "t" * 200, "message": "m " * 140,
       "thumb": "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg", "from": "Aunt Dolly"}
check("a recommendation-sized event passes", refused(lambda: sl.check_event("recommendations", "rec", rec)) is None)
about = {"sections": [{"kind": "about", "text": "word " * 400}], "theme": {"bg": "#123456"}}
check("a page with a full 2,000-character About me passes", refused(lambda: sl.check_state(about)) is None)
# brick builder (2026-10-09): a person's models in the shared `brick_builder` row (modules/brickbuilder.js), one key per
# model - parts, sizes, places and colour names. A full model is brick_builder.js MAX_PARTS (300) parts.
def brick_model(n, i=0):
    return {"schema": "nimrod-brick-build/1", "id": f"bk{i}", "name": f"Model {i}", "floor": {"w": 640, "d": 640},
            "updated": 1759800000000,
            "parts": [{"id": f"p{k + 1}", "part": "brick", "w": 80, "l": 40, "h": 40, "x": (k % 16) * 40,
                       "y": (k // 256) * 40, "z": ((k // 16) % 16) * 40, "rot": k % 4,
                       "colour": "theme3" if k % 2 else "#c07a3e"} for k in range(n)]}
models = {f"build_bk{i}": brick_model(300, i) for i in range(20)}
size = sl.row_bytes(models)
check(f"*** brick builder: twenty full models (300 parts each, {size:,} bytes) pass the state cap and the content rules ***",
      refused(lambda: sl.check_state(models)) is None and size < sl.STATE_MAX_BYTES, str(size))
# snap building (2026-12-24): a part may also say how it is tipped, what it is held to and that it is off the grid, and a
# model may hold the dowels a person placed: at the most, 2,000 of them (brick_builder.js OWN_MAX).
snapped = brick_model(300, 0)
for p in snapped["parts"]:
    p.update(tip=3, to="p1", fine=1)
snapped["dowels"] = {"mode": "own", "own": [f"p{k % 300 + 1}.{k}~p{k % 299 + 1}.{k + 1}" for k in range(2000)]}
check("...and so does one with every part snapped to another and 2,000 dowels placed by hand",
      refused(lambda: sl.check_state({"build_bk0": snapped})) is None)
check("...and so does a deleted one (its key set to nothing)", refused(lambda: sl.check_state({"build_bk0": None})) is None)

# ---------------------------------------------------------------- rule 5: voiceprints
section("rule 5 - a voiceprint is refused, everywhere (row 2.56)")
import random  # noqa: E402
rnd = random.Random(7)
emb = [round(rnd.gauss(0, 0.06), 6) for _ in range(256)]
vp_file = {"format": "nimrod-voiceprint", "v": 1, "person": "p_1", "name": "Alex", "engine": "wespeaker:resnet34-LM",
           "dims": 256, "vector": emb, "enrolledAt": 1759800000000, "clips": 5, "seconds": 21.4}
r = refused(lambda: sl.check_state({"me": vp_file}))
check("*** the speech program's own voiceprint file, put in a setting: refused, 400, with a sentence ***",
      r and r[0] == 400 and "voiceprint" in r[1].lower(), r)
check("...in an event as well", refused(lambda: sl.check_event("anything", "note", {"x": vp_file})))
check("*** the tag alone is enough, whatever else is there (even no numbers) ***",
      refused(lambda: sl.check_state({"format": "nimrod-voiceprint"})) and
      refused(lambda: sl.check_state({"a": [{"FORMAT": " Nimrod-Voiceprint "}]})))
check("a key named voiceprint or voiceprints (any case) is refused, whatever it holds",
      refused(lambda: sl.check_state({"voiceprint": "x"})) and refused(lambda: sl.check_state({"VoicePrints": []})))
check("*** a bare list of 256 fractional numbers (an embedding with every label stripped) is refused ***",
      refused(lambda: sl.check_event("s", "k", {"v": emb})))
check(f"...and of exactly {sl.VOICEPRINT_NUMBERS_MIN}", refused(lambda: sl.check_state({"v": emb[:sl.VOICEPRINT_NUMBERS_MIN]})))
check(f"{sl.VOICEPRINT_NUMBERS_MIN - 1} of them pass (the floor, argued in storage_line.py)",
      refused(lambda: sl.check_state({"v": emb[:sl.VOICEPRINT_NUMBERS_MIN - 1]})) is None)
check("deep inside lists and objects", refused(lambda: sl.check_state({"a": [{"b": [1, {"c": emb}]}]})))
check("as 32-bit floats in base64 it is rule 2's (refused as encoded data)",
      refused(lambda: sl.check_state({"v": base64.b64encode(bytes(1024)).decode()})))
check("NOT refused: 500 reaction times in whole milliseconds (the site's long numeric facts are whole numbers)",
      refused(lambda: sl.check_event("gameplay", "trial", {"ms": [800 + i for i in range(500)]})) is None)
check("NOT refused: a list of 300 mixed numbers that are mostly whole",
      refused(lambda: sl.check_state({"v": [i if i % 4 else i + 0.5 for i in range(300)]})) is None)
check("NOT refused: the site's own who-is-talking settings (voiceIdOn / voiceIdSureAt)",
      refused(lambda: sl.check_state({"voiceIdOn": True, "voiceIdSureAt": 0.8})) is None)
check("NOT refused: the word in a sentence", refused(lambda: sl.check_state({"note": "set up my voiceprint today"})) is None)
check("NOT refused: a transcript's speaker label ({who, sure}) - a name and one number, not a voiceprint",
      refused(lambda: sl.check_event("s", "said", {"text": "hi", "speaker": {"who": "Alex", "sure": 0.91}})) is None)
spk_src = (Path(__file__).resolve().parents[1] / "speech_service" / "speakers.py").read_text(encoding="utf-8")
check("*** the tag here is the speech program's own (speakers.py FORMAT) - one name, two files ***",
      f"FORMAT = '{sl.VOICEPRINT_FORMAT}'" in spk_src)

deep = {}
cur = deep
for _ in range(5000):
    cur["n"] = {}
    cur = cur["n"]
cur["x"] = "data:image/png;base64,x"
check("a very deeply nested body is walked without blowing the stack (and the picture at the bottom found)",
      refused(lambda: sl.check_content(deep)) is not None)


# ---------------------------------------------------------------- rule 6: what the subtitles learned
section("rule 6 - what the subtitles learned from corrections is refused, everywhere (subtitle learning)")
learned = {"format": "nimrod-learned-words", "v": 1, "key": "p_1", "name": "Alex",
           "words": [{"w": "Rosalind", "n": 2, "at": 1759800000000}],
           "fixes": [{"from": "rose lind", "to": "Rosalind", "n": 2, "at": 1759800000000}], "updatedAt": 1759800000000}
r = refused(lambda: sl.check_state(learned))
check("*** a learned-words record, put in a setting: refused, 400, with a sentence ***",
      r and r[0] == 400 and "never kept on this site" in r[1], r)
check("...inside anything, in any case, and as a key named learnedWords / learned-words / learned_words",
      refused(lambda: sl.check_state({"a": [{"FORMAT": " Nimrod-Learned-Words "}]}))
      and refused(lambda: sl.check_state({"learnedWords": []})) and refused(lambda: sl.check_state({"x": {"Learned-Words": {}}}))
      and refused(lambda: sl.check_state({"learned_words": "Rosalind"})))
check("*** in an event, and through the history route even for a person who chose \"with us\" ***",
      refused(lambda: sl.check_event("s", "said", {"learned": learned}))
      and refused(lambda: sl.check_history("words", [{"kind": "select", "data": {"word": "hi", "learnedWords": ["Rosalind"]}}],
                                           {"words": "us"})))
check("NOT refused: the site's own subtitle-learning settings (subtitlesLearn / subtitlesFixAfter / subtitlesHints)",
      refused(lambda: sl.check_state({"subtitlesLearn": True, "subtitlesFixAfter": 2, "subtitlesHints": True})) is None)
check("NOT refused: the words in a sentence, or a talk-board word",
      refused(lambda: sl.check_state({"note": "the learned words list is long"})) is None
      and refused(lambda: sl.check_history("words", [{"kind": "select", "data": {"board": "home", "word": "drink"}}],
                                           {"words": "us"})) is None)
sl_src = (Path(__file__).resolve().parents[1] / "client" / "subtitle_learning.js").read_text(encoding="utf-8")
check("*** the tag here is the client's own (subtitle_learning.js LEARNED_FORMAT) - one name, two files ***",
      f"export const LEARNED_FORMAT = '{sl.LEARNED_FORMAT}';" in sl_src)


# ---------------------------------------------------------------- rule 7: which pictures somebody hid (hide picture)
section("rule 7 - the list of hidden pictures is refused, everywhere (hide picture, 2026-10-09)")
hidden_rec = {"k": "hidden:pictures", "format": "nimrod-hidden-pictures", "rows": [
    {"kind": "hide-picture", "created_at": "2026-10-09T10:00:00.000Z",
     "data": {"id": "a1", "path": "family_drive/IMG_0001.jpg", "name": "IMG_0001.jpg", "scope": "everyone"}}]}
r = refused(lambda: sl.check_state(hidden_rec))
check("*** the device's hidden-pictures record, put in a setting: refused, 400, with a sentence ***",
      r and r[0] == 400 and "never kept on this site" in r[1], r)
check("...inside anything, in any case, and as a key named hiddenPictures / hidden-pictures / hidden_pictures",
      refused(lambda: sl.check_state({"a": [{"Format": " NIMROD-hidden-pictures "}]}))
      and refused(lambda: sl.check_state({"hiddenPictures": []})) and refused(lambda: sl.check_state({"x": {"Hidden-Pictures": {}}}))
      and refused(lambda: sl.check_state({"hidden_pictures": "a.jpg"})))
r = refused(lambda: sl.check_event("photos-1", "hide-picture", {"path": "a.jpg", "scope": "everyone"}))
check("*** a hide row as an event, on any stream: refused, 400 ***", r and r[0] == 400 and "hid" in r[1], r)
check("...and a bring-back row, and anything on the `hidden` stream, in any case",
      refused(lambda: sl.check_event("s", "UNHIDE-picture", {"path": "a.jpg"}))
      and refused(lambda: sl.check_event("Hidden", "note", {"x": 1})))
r = refused(lambda: sl.check_history("hidden", [{"kind": "hide-picture", "data": {"path": "a.jpg"}}], {"plays": "us"}))
check("*** the history route does not take a `hidden` stream, whatever the person chose ***", r and r[0] == 400, r)
check("...nor a hide row smuggled into a stream it does take",
      refused(lambda: sl.check_history("plays", [{"kind": "play", "data": {"source": "photos", "id": "a.jpg",
                                                                            "hiddenPictures": ["a.jpg"]}}], {"plays": "us"})))
check("NOT refused: the slideshow's own settings (hideFor / hideSay), and the words in a sentence",
      refused(lambda: sl.check_state({"hideFor": "everyone", "hideSay": "voice", "intervalMs": 15000})) is None
      and refused(lambda: sl.check_state({"note": "some hidden pictures came back"})) is None
      and refused(lambda: sl.check_event("photos-1", "trial", {"hidden": True})) is None)
hp_src = (Path(__file__).resolve().parents[1] / "client" / "hidden_pictures.js").read_text(encoding="utf-8")
check("*** the tag, the kinds and the stream here are the client's own (hidden_pictures.js) - one name, two files ***",
      f"export const HIDDEN_FORMAT = '{sl.HIDDEN_FORMAT}';" in hp_src
      and "export const HIDE_KIND = 'hide-picture';" in hp_src and "export const UNHIDE_KIND = 'unhide-picture';" in hp_src
      and "export const HIDDEN_STREAM = 'hidden';" in hp_src
      and sl.HIDDEN_EVENT_KINDS == {"hide-picture", "unhide-picture"} and sl.HIDDEN_EVENT_STREAMS == {"hidden"})
check("*** hidden_pictures.js has no way to reach the site (no fetch, XMLHttpRequest, sendBeacon; only the folder) ***",
      not any(s in hp_src for s in ("fetch(", "XMLHttpRequest", "sendBeacon(", "/api/")))

section("rule 7 - and the list of removed pictures, the same way (remove this picture, 2026-10-10)")
removed_rec = {"k": "removed:pictures", "format": "nimrod-removed-pictures", "rows": [
    {"kind": "remove-picture", "created_at": "2026-10-10T10:00:00.000Z",
     "data": {"id": "r1", "path": "family_drive/IMG_0002.jpg", "name": "IMG_0002.jpg", "scope": "everyone"}}]}
r = refused(lambda: sl.check_state(removed_rec))
check("*** the device's removed-pictures record, put in a setting: refused, 400, with its own sentence ***",
      r and r[0] == 400 and "removed" in r[1] and "never kept on this site" in r[1], r)
check("...inside anything, in any case, and as a key named removedPictures / removed-pictures / removed_pictures",
      refused(lambda: sl.check_state({"a": [{"FORMAT": " Nimrod-Removed-Pictures "}]}))
      and refused(lambda: sl.check_state({"removedPictures": []})) and refused(lambda: sl.check_state({"x": {"REMOVED-pictures": {}}}))
      and refused(lambda: sl.check_state({"removed_pictures": "a.jpg"})))
r = refused(lambda: sl.check_event("photos-1", "remove-picture", {"path": "a.jpg"}))
check("*** a remove row as an event, on any stream: refused, 400 ***", r and r[0] == 400 and "removed" in r[1], r)
check("...and a bring-back (restore) row, and anything on the `removed` stream, in any case",
      refused(lambda: sl.check_event("s", "Restore-Picture", {"path": "a.jpg"}))
      and refused(lambda: sl.check_event("REMOVED", "note", {"x": 1})))
r = refused(lambda: sl.check_history("removed", [{"kind": "remove-picture", "data": {"path": "a.jpg"}}], {"plays": "us"}))
check("*** the history route does not take a `removed` stream, whatever the person chose ***", r and r[0] == 400, r)
check("...nor a removal list smuggled into a stream it does take",
      refused(lambda: sl.check_history("plays", [{"kind": "play", "data": {"source": "photos", "id": "a.jpg",
                                                                            "removedPictures": ["a.jpg"]}}], {"plays": "us"})))
check("NOT refused: a source's own choice (on_remove), and the word in a sentence",
      refused(lambda: sl.check_state({"on_remove": "remove", "note": "a removed picture came back"})) is None
      and refused(lambda: sl.check_event("photos-1", "trial", {"removed": True})) is None)
rp_path = Path(__file__).resolve().parents[1] / "client" / "removed_pictures.js"
rp_src = rp_path.read_text(encoding="utf-8") if rp_path.exists() else ""
check("*** the tag, the kinds and the stream here are the client's own (removed_pictures.js) - one name, two files ***",
      f"export const REMOVED_FORMAT = '{sl.REMOVED_FORMAT}';" in rp_src
      and "export const REMOVE_KIND = 'remove-picture';" in rp_src and "export const RESTORE_KIND = 'restore-picture';" in rp_src
      and "export const REMOVED_STREAM = 'removed';" in rp_src
      and sl.REMOVED_EVENT_KINDS == {"remove-picture", "restore-picture"} and sl.REMOVED_EVENT_STREAMS == {"removed"})
check("*** removed_pictures.js has no way to reach the site (no fetch, XMLHttpRequest, sendBeacon; only the folder) ***",
      rp_src and not any(s in rp_src for s in ("fetch(", "XMLHttpRequest", "sendBeacon(", "/api/")))


# ---------------------------------------------------------------- rule 8: how the drives are doing (drive status)
section("rule 8 - a note of how a drive is doing is not kept here; it goes to the person's Nimrod folder (2026-10-10)")
drive_note = {"format": "nimrod-drive-status", "v": 1, "source": "src-drive", "name": "Photo drive", "kind": "agent",
              "scope": "loopback", "host": "localhost:8770", "by": "b-1234567", "state": "ok",
              "copies": [{"at": "2026-10-10T09:00:00Z", "job": "drive", "role": "primary", "new": 12, "changed": 1,
                          "free_bytes": 41200000000, "ok": True}]}
r = refused(lambda: sl.check_state({"theme": "warm", "drives": [drive_note]}))
check("*** a drive note, put in a setting: refused, 400, with a sentence that says where it goes instead ***",
      r and r[0] == 400 and "Nimrod folder" in r[1] and "not kept on this site" in r[1], r)
check("...by its tag in any case, and as a key named driveStatus / drive-status / drive_status",
      refused(lambda: sl.check_state({"a": [{"Format": " NIMROD-drive-status "}]}))
      and refused(lambda: sl.check_state({"driveStatus": {}})) and refused(lambda: sl.check_state({"x": {"Drive-Status": []}}))
      and refused(lambda: sl.check_state({"drive_status": "ok"})))
r = refused(lambda: sl.check_event("photos-1", "drive-status", {"source": "src-drive", "new": 3}))
check("*** a drive-status row as an event, on any stream: refused, 400 ***", r and r[0] == 400 and "drive" in r[1], r)
check("...and anything on the `storage` stream, in any case, and a note inside an ordinary event",
      refused(lambda: sl.check_event("Storage", "note", {"x": 1}))
      and refused(lambda: sl.check_event("gameplay", "trial", {"ok": True, "n": drive_note})))
r = refused(lambda: sl.check_history("storage", [{"kind": "drive-status", "data": {"source": "a"}}], {"plays": "us"}))
check("*** the history route does not take a `storage` stream, whatever the person chose ***", r and r[0] == 400, r)
check("...nor a note smuggled into a stream it does take",
      refused(lambda: sl.check_history("plays", [{"kind": "play", "data": {"source": "photos", "id": "a.jpg",
                                                                            "n": drive_note}}], {"plays": "us"})))
check("NOT refused: the Storage section's own words in a sentence, free space in a game result, a 'storage' setting key",
      refused(lambda: sl.check_state({"note": "the drive status looked fine", "storage": "local"})) is None
      and refused(lambda: sl.check_event("photos-1", "trial", {"free_bytes": 5, "drive": "e"})) is None)
sn_src = (Path(__file__).resolve().parents[1] / "client" / "storage_notes.js").read_text(encoding="utf-8")
check("*** the tag, the kind and the stream here are the client's own (storage_notes.js) - one name, two files ***",
      f"export const NOTE_FORMAT = '{sl.DRIVE_FORMAT}';" in sn_src
      and "export const NOTE_KIND = 'drive-status';" in sn_src and "export const NOTES_STREAM = 'storage';" in sn_src
      and sl.DRIVE_EVENT_KINDS == {"drive-status"} and sl.DRIVE_EVENT_STREAMS == {"storage"})
check("*** storage_notes.js has no way to reach the site (no fetch, XMLHttpRequest, sendBeacon, /api/; only the folder) ***",
      not any(s in sn_src for s in ("fetch(", "XMLHttpRequest", "sendBeacon(", "/api/")))


# ---------------------------------------------------------------- rule 9: a conversation or story with the town
section("rule 9 - a conversation or a story with the town is the person's own words, and is not kept here (2026-10-12)")
story_rec = {"format": "nimrod-story", "kind": "adventure", "character": "king", "theme": "nimrod",
             "summary": "We found a key under the bridge.", "choices": ["Open the door", "Go home"],
             "turns": [{"role": "user", "text": "I look under the bridge"},
                       {"role": "assistant", "text": "You find a small brass key."}],
             "lastSay": "You find a small brass key.", "count": 1, "at": 1760300000000}
r = refused(lambda: sl.check_state({"theme": "warm", "story": story_rec}))
check("*** a saved story, put in a setting: refused, 400, with a sentence that says where it stays ***",
      r and r[0] == 400 and "Nimrod folder" in r[1] and "never kept on this site" in r[1], r)
check("...by its tag in any case, a talk with a character too (kind 'talk')",
      refused(lambda: sl.check_state({"a": [{"Format": " NIMROD-Story "}]}))
      and refused(lambda: sl.check_state({**story_rec, "kind": "talk"})))
check("...and as a key that is the device copy's own name (a page copying its local storage into a setting)",
      refused(lambda: sl.check_state({"nimrod.story.adv-1": {"summary": "x"}}))
      and refused(lambda: sl.check_state({"saved": {"Nimrod.Story.panel7": "{}"}})))
r = refused(lambda: sl.check_event("gameplay", "trial", {"ok": True, "story": story_rec}))
check("*** a story carried in an event, on any stream: refused, 400 (check_event reaches it through its content) ***",
      r and r[0] == 400 and "own words" in r[1], r)
check("...and inside a history row the person DID opt in for: refused anyway (no opt-in covers stories)",
      refused(lambda: sl.check_history("plays", [{"kind": "play", "data": {"source": "photos", "id": "a.jpg",
                                                                            "n": story_rec}}], {"plays": "us"})))
check("NOT refused: the word 'story' in a setting, Story time's own choices, a story module's panel settings",
      refused(lambda: sl.check_state({"story": "The Three Bears", "storyTime": {"readAloud": True},
                                      "format": "nimrod-stories-list", "keepOnDevice": True})) is None
      and refused(lambda: sl.check_event("gameplay", "trial", {"game": "story", "format": "nimrod-story-time"})) is None)
sa_src = (Path(__file__).resolve().parents[1] / "client" / "story_ai.js").read_text(encoding="utf-8")
check("*** the tag and the device copy's name here are the client's own (story_ai.js) - one name, two files ***",
      f"export const STORY_FORMAT = '{sl.STORY_FORMAT}';" in sa_src
      and f"export const STORY_SAVE_PREFIX = '{sl.STORY_SAVE_PREFIX}';" in sa_src)
adv_src = (Path(__file__).resolve().parents[1] / "client" / "modules" / "adventure.js").read_text(encoding="utf-8")
check("*** the Adventure module never puts a story in its server copy (no state.set / state?.set / events append) ***",
      not any(s in adv_src for s in ("state.set(", "state?.set(", "state?.set?.(", ".append(\"", "events?.append")), "found a write")


# ---------------------------------------------------------------- own board clips (2026-10-09)
section("own board clips - a board's card sounds stay on the device and in the Nimrod folder (board_sounds.js)")
own_board = {"board": {"id": "own-x", "name": "My board", "cols": 3, "rows": 2, "cells": [
    {"id": "c0", "word": "Thank you", "sound": {"file": "thank_you-lq3k2a.webm", "from": "recorded"}},
    {"id": "c1", "word": "Tea", "sound": {"file": "tea-lq3k9z.mp3", "from": "file"}}]}, "boardId": "custom"}
check("a board whose cards NAME their sounds passes (a name is small text the site needs on every device)",
      refused(lambda: sl.check_state(own_board)) is None)
one_second = base64.b64encode(os.urandom(6000)).decode()     # ~1 s of compressed speech, as text
inline = {"board": {**own_board["board"], "cells": [{"id": "c0", "word": "Thank you",
                                                     "sound": {"file": "thank_you.webm", "data": "data:audio/webm;base64," + one_second}}]}}
r = refused(lambda: sl.check_state(inline))
check("*** the same board with the recording INSIDE it (data:audio/...): refused, 400, keep it at home ***",
      r and r[0] == 400 and "own machine" in r[1], r)
bare = {"board": {**own_board["board"], "cells": [{"id": "c0", "word": "Thank you", "sound": {"file": "thank_you.webm", "bytes": one_second}}]}}
r = refused(lambda: sl.check_state(bare))
check("*** ...and as bare base64 with no data: address: refused too ***", r and r[0] == 400, r)
check("...in an event as well", refused(lambda: sl.check_event("s", "select", {"word": "hi", "clip": "data:audio/ogg;base64," + one_second})))
bs_src = (Path(__file__).resolve().parents[1] / "client" / "board_sounds.js").read_text(encoding="utf-8")
check("*** board_sounds.js has no way to send a sound anywhere (no fetch, FormData, XMLHttpRequest, sendBeacon) ***",
      not any(s in bs_src for s in ("fetch(", "new FormData", "XMLHttpRequest", "sendBeacon(")))


# ---------------------------------------------------------------- rule 10: a person's own sound, in other shapes
section("rule 10 - a person's own sound or other media, in the shapes rule 2 does not see (2026-10-13)")
check("*** the rule's own words: the storage line applied, who wants the opposite, and the 'with us' way it could change ***",
      all(s in (sl.__doc__ or "") for s in ("We can't be letting people store their own audio files on the site",
                                            "the storage line applied", "Who wants the opposite", "becomes conditional")))
# (a) a data: address of a file, anywhere in a string
for s, why in (("data:application/octet-stream;base64,T2dnUwACAAAA", "application/octet-stream at the start"),
               ("data:application/ogg,OggS%00%02", "a sound typed application/ogg, not base64"),
               ('background: url("data:audio/webm;base64,GkXfo59ChoEB") no-repeat', "inside CSS url(...)"),
               ("my clip is data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAAD - play it", "after other words"),
               ("DATA:Font/woff2;base64,d09GMgABAAAA", "a font, in capitals"),
               ("data:;base64,UklGRiQAAABXQVZFZm10IBAAAAAB", "no type, marked ;base64"),
               ("data:text/plain;base64,UklGRiQAAABXQVZF", "text, but marked ;base64"),
               ("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%22%3E", "an SVG mid-string")):
    r = refused(lambda: sl.check_state({"x": "a " + s}))
    check(f"*** (a) refused: {why} ***", r and r[0] == 400 and "Nimrod folder" in r[1], r)
r = refused(lambda: sl.check_state({"x": "here: data:audio/ogg;base64,T2dnUwAC"}))
check("*** (a) the sentence names a sound, says where it is kept and that the site keeps only its own ***",
      r and "a sound" in r[1] and "own device or in their Nimrod folder" in r[1]
      and "only sounds this site keeps are its own" in r[1], r)
check("(a) as an object KEY too", refused(lambda: sl.check_state({"k data:audio/ogg;base64,T2dn": 1})))
check("(a) in an event too", refused(lambda: sl.check_event("s", "k", {"x": "see data:video/mp4;base64,AAAAIGZ0"})))
check("(a) passes: a plain-text data: address (text, not a file)", refused(lambda: sl.check_state({"a": "x data:text/plain,hello"})) is None)
check("(a) passes: the words 'data:image/' in a sentence (an address needs its comma)",
      refused(lambda: sl.check_state({"n": "the site refuses data:image/ and data:audio/ addresses now"})) is None)
check("(a) passes: 'metadata:' is not a data: address", refused(lambda: sl.check_state({"n": "metadata:image/png, two"})) is None)
check("(a) passes: a link to a sound somewhere else (a pointer, not the sound)",
      refused(lambda: sl.check_state({"clip": "https://example.org/sounds/hello.ogg", "file": "thank_you-lq3k2a.webm"})) is None)

# (b) base64 cut into pieces
def rand_b64(nbytes, seed):
    return base64.b64encode(random.Random(seed).randbytes(nbytes)).decode()
pieces = [rand_b64(45, i) for i in range(30)]                              # 30 pieces of 60 characters
r = refused(lambda: sl.check_state({"clip": pieces}))
check("*** (b) a sound cut into 30 pieces of 60 characters (a list) is refused, 400, 'in pieces' ***",
      r and r[0] == 400 and "in pieces" in r[1] and "Nimrod folder" in r[1], r)
three = [rand_b64(750, 100 + i) for i in range(3)]                         # pieces of 1,000: each under rule 2's run
check("(b) three pieces of 1,000 (each one under rule 2's 1,024) are refused",
      all(len(p) <= sl.BASE64_RUN_MAX for p in three) and refused(lambda: sl.check_state({"a": three[0], "b": {"c": three[1:]}})))
board_pieces = {"board": {"cells": [{"id": f"c{i}", "word": "hi", "sound": {"file": "hi.webm", "part": three[i]}} for i in range(3)]}}
check("*** (b) a board whose cards each carry a piece of a recording is refused ***", refused(lambda: sl.check_state(board_pieces)))
check("(b) pieces separated by spaces in ONE string are caught too", refused(lambda: sl.check_state({"a": " ".join(pieces)})))
check("(b) in an event too", refused(lambda: sl.check_event("s", "k", {"p": pieces})))
just = [rand_b64(45, 200 + i) for i in range(17)]                          # 17 x 60 = 1,020: within the allowance
check(f"(b) passes: pieces adding up to {sum(map(len, just)):,} (not over {sl.BASE64_RUN_MAX:,})",
      refused(lambda: sl.check_state({"p": just})) is None)
paths = [f"/media/unclemikemic/easystore/Cici/Photos/Family_Photos/2019/Summer_Holiday_Cornwall/Day_{i}/IMG_2019070{i % 10}_1234{i}"
         for i in range(300)]
total, bits = sl.encoded_pieces({"p": paths})
check(f"*** (b) passes: 300 deep photo-folder paths ({total:,} characters in long runs, {bits:.2f} bits each) ***",
      total > 10 * sl.BASE64_RUN_MAX and bits < sl.ENCODED_BITS and refused(lambda: sl.check_state({"p": paths})) is None, (total, bits))
hexes = ["%064x" % random.Random(i).getrandbits(256) for i in range(500)]
check("(b) passes: 500 64-character hex hashes (hex can carry 4 bits a letter at most)",
      refused(lambda: sl.check_state({"h": hexes})) is None)
ids = [rand_b64(24, 300 + i)[:33] for i in range(400)]                      # Drive-style ids: under WRAP_MIN, never counted
check("(b) passes: 400 random 33-character ids (shorter than a piece)", refused(lambda: sl.check_state({"ids": ids})) is None)
check("(b) passes: the brick builder's twenty full models and the nimrod-ai record at its maximum (above) - re-checked",
      refused(lambda: sl.check_state(models)) is None and refused(lambda: sl.check_state(nimrod_ai)) is None)
silence = base64.b64encode(bytes(750 * 4)).decode()
silent_pieces = [silence[i:i + 1000] for i in range(0, len(silence), 1000)]
check("(b) THE KNOWN GAP, held so it is not forgotten: uncompressed silence cut up is not mixed enough, left to the cap",
      refused(lambda: sl.check_state({"p": silent_pieces})) is None and refused(lambda: sl.check_state({"p": silence})))

# (c) bytes written out as numbers
clip = list(random.Random(5).randbytes(6000))
r = refused(lambda: sl.check_state({"clip": clip}))
check("*** (c) a recording's bytes as a list of 6,000 numbers is refused, 400, with the count ***",
      r and r[0] == 400 and "6,000" in r[1] and "Nimrod folder" in r[1], r)
typed = {str(i): b for i, b in enumerate(clip)}                             # what JSON.stringify(new Uint8Array(...)) makes
check("*** (c) ...and as JSON.stringify makes a typed array ({\"0\": .., \"1\": ..}) ***", refused(lambda: sl.check_state({"clip": typed})))
pcm = [random.Random(9).randint(-32768, 32767) for _ in range(5000)]
check("(c) 16-bit samples as whole numbers are refused", refused(lambda: sl.check_state({"pcm": pcm})))
check("(c) cut into lists of 256 adding up past the limit, refused",
      refused(lambda: sl.check_state({"parts": [clip[i:i + 256] for i in range(0, 4352, 256)]})))
quiet = [0, 1, 2, 1] * 1050                                                # 4,200 numbers in ~8 KB: under the event cap
r = refused(lambda: sl.check_event("s", "k", {"clip": quiet}))
check("(c) in an event too (under the event's size cap, so it is this rule that says no)",
      sl.row_bytes({"clip": quiet}) < sl.EVENT_MAX_BYTES and r and "small whole numbers" in r[1], r)
check(f"(c) passes: exactly {sl.NUMBERS_MAX:,}", refused(lambda: sl.check_state({"clip": clip[:sl.NUMBERS_MAX]})) is None)
check("(c) passes: 10,000 times in milliseconds (far bigger than a byte or a sample)",
      refused(lambda: sl.check_state({"at": [1759800000000 + i * 997 for i in range(10000)]})) is None)
check("(c) passes: short lists ([x, y, z] points) however many",
      refused(lambda: sl.check_state({"pts": [[i % 200, (i * 7) % 200, 3] for i in range(3000)]})) is None)
check("(c) passes: a list of words", refused(lambda: sl.check_state({"w": ["yes", "no"] * 3000})) is None)
check("*** rule 10 in history too: a history row carrying a file as a data: address is refused ***",
      refused(lambda: sl.check_history("gameplay", [{"kind": "trial", "data": {"n": "x data:audio/ogg;base64,T2dn"}}],
                                        {"games": "us"})) is not None)
aac_src = (Path(__file__).resolve().parents[1] / "client" / "aac_clips.js").read_text(encoding="utf-8")
check("*** the site's own recordings are files it serves (aac_clips.js points at ./aac/audio), not rows ***",
      "DEFAULT_CLIP_BASE = './aac/audio'" in aac_src
      and (Path(__file__).resolve().parents[1] / "client" / "aac" / "audio").is_dir())


# ---------------------------------------------------------------- the six routes
section("the six routes refuse, and keep nothing")
tmp = tempfile.mkdtemp(prefix="nimrod_storage_line_")
os.environ["NIMROD_DB"] = os.path.join(tmp, "storage_line_test.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)
U = "storage-line-user"
H = {"X-Dev-User": U}
person = c.get("/api/people", headers=H).json()["people"][0]["id"]
screen = c.post("/api/profiles", json={"name": "Bedside", "person_id": person}, headers=H).json()["id"]

state_urls = {
    "per-screen state": f"/api/profiles/{screen}/state/settings",
    "per-person state": f"/api/people/{person}/state/prefs",
    "account (user) state": "/api/user-state/prefs-legacy",   # the default person's row: its own key here
}
event_urls = {
    "per-screen events": f"/api/profiles/{screen}/events/gameplay",
    "per-person events": f"/api/people/{person}/events/gameplay",
    "account (user) events": "/api/user-events/gameplay",
}
PIC = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ"
for name, url in state_urls.items():
    ok = c.put(url, json={"data": {"theme": "warm"}, "base_version": 0}, headers=H)
    check(f"{name}: an ordinary setting saves", ok.status_code == 200, ok.text)
    v = ok.json().get("version", 0)
    r = c.put(url, json={"data": {"theme": "warm", "pic": PIC}, "base_version": v}, headers=H)
    check(f"*** {name}: a picture inside is refused, 400, with a sentence ***",
          r.status_code == 400 and "picture" in r.json().get("detail", ""), r.text)
    r = c.put(url, json={"data": {"blob": b64ish(5000)}, "base_version": v}, headers=H)
    check(f"{name}: a long base64 run is refused", r.status_code == 400, r.text)
    r = c.put(url, json={"data": {"theme": "warm", "me": vp_file}, "base_version": v}, headers=H)
    check(f"*** {name}: a voiceprint inside is refused, 400, with a sentence (rule 5) ***",
          r.status_code == 400 and "voiceprint" in r.json().get("detail", "").lower(), r.text)
    r = c.put(url, json={"data": {"theme": "warm", "subs": learned}, "base_version": v}, headers=H)
    check(f"*** {name}: what the subtitles learned is refused, 400 (rule 6) ***",
          r.status_code == 400 and "never kept on this site" in r.json().get("detail", ""), r.text)
    r = c.put(url, json={"data": {"theme": "warm", "photos": hidden_rec}, "base_version": v}, headers=H)
    check(f"*** {name}: the list of hidden pictures is refused, 400 (rule 7) ***",
          r.status_code == 400 and "hid" in r.json().get("detail", ""), r.text)
    r = c.put(url, json={"data": {"theme": "warm", "photos": removed_rec}, "base_version": v}, headers=H)
    check(f"*** {name}: the list of removed pictures is refused, 400 (rule 7) ***",
          r.status_code == 400 and "removed" in r.json().get("detail", ""), r.text)
    r = c.put(url, json={"data": {"theme": "warm", "drives": [drive_note]}, "base_version": v}, headers=H)
    check(f"*** {name}: a drive note is refused, 400 (rule 8) ***",
          r.status_code == 400 and "Nimrod folder" in r.json().get("detail", ""), r.text)
    r = c.put(url, json={"data": {"theme": "warm", "story": story_rec}, "base_version": v}, headers=H)
    check(f"*** {name}: a story with the town is refused, 400 (rule 9) ***",
          r.status_code == 400 and "own words" in r.json().get("detail", ""), r.text)
    r = c.put(url, json={"data": sized(sl.STATE_MAX_BYTES + 10), "base_version": v}, headers=H)
    check(f"*** {name}: too big is refused, 413 ***", r.status_code == 413 and "too big" in r.json().get("detail", ""),
          f"{r.status_code} {r.text[:200]}")
    got = c.get(url, headers=H).json()
    check(f"{name}: ...and none of it was kept (still the ordinary setting, same version)",
          got.get("data") == {"theme": "warm"} and got.get("version") == v, str(got)[:200])

for name, url in event_urls.items():
    ok = c.post(url, json={"kind": "trial", "data": trial}, headers=H)
    check(f"{name}: an ordinary event is kept", ok.status_code == 200, ok.text)
    before = c.get(url, headers=H).json()["total"]
    blob_url = url.rsplit("/", 1)[0] + "/device-data"
    r = c.post(blob_url, json={"kind": "device-blob", "data": {"bytes": "AAAA", "encoding": "base64"}}, headers=H)
    check(f"*** {name}: the collector's device-blob on device-data is refused, 400 ***",
          r.status_code == 400 and "household's own machine" in r.json().get("detail", ""), r.text)
    r = c.post(url, json={"kind": "device-blob", "data": {}}, headers=H)
    check(f"{name}: device-blob on any other stream is refused", r.status_code == 400, r.text)
    r = c.post(blob_url, json={"kind": "trial", "data": {}}, headers=H)
    check(f"{name}: the device-data stream refuses any kind", r.status_code == 400, r.text)
    r = c.post(url, json={"kind": "trial", "data": {"clip": "data:audio/webm;base64,GkXfo"}}, headers=H)
    check(f"{name}: a sound inside an event is refused", r.status_code == 400, r.text)
    r = c.post(url, json={"kind": "trial", "data": {"v": emb}}, headers=H)
    check(f"*** {name}: a voiceprint's numbers in an event are refused, 400 (rule 5) ***",
          r.status_code == 400 and "voiceprint" in r.json().get("detail", "").lower(), r.text)
    r = c.post(url, json={"kind": "trial", "data": {"learned": learned}}, headers=H)
    check(f"*** {name}: what the subtitles learned, in an event: refused, 400 (rule 6) ***",
          r.status_code == 400 and "never kept on this site" in r.json().get("detail", ""), r.text)
    r = c.post(url, json={"kind": "trial", "data": sized(sl.EVENT_MAX_BYTES + 10)}, headers=H)
    check(f"*** {name}: an event too big is refused, 413 ***", r.status_code == 413, f"{r.status_code} {r.text[:200]}")
    r = c.post(url, json={"kind": "play", "data": {"id": "dQw4w9WgXcQ", "at": 1759800000000}}, headers=H)
    check(f"*** {name}: a `play` (what played when) is refused, 400 ***",
          r.status_code == 400 and "screen that played it" in r.json().get("detail", ""), r.text)
    plays_url = url.rsplit("/", 1)[0] + "/plays"
    r = c.post(plays_url, json={"kind": "play", "data": {"source": "youtube", "id": "dQw4w9WgXcQ"}}, headers=H)
    check(f"{name}: the shared `plays` stream is refused", r.status_code == 400, r.text)
    r = c.post(url, json={"kind": "hide-picture", "data": {"path": "a.jpg", "scope": "everyone"}}, headers=H)
    check(f"*** {name}: a hidden picture (`hide-picture`) is refused, 400 (rule 7) ***", r.status_code == 400, r.text)
    hidden_url = url.rsplit("/", 1)[0] + "/hidden"
    r = c.post(hidden_url, json={"kind": "note", "data": {"x": 1}}, headers=H)
    check(f"{name}: the `hidden` stream is refused, whatever the kind (rule 7)", r.status_code == 400, r.text)
    r = c.post(url, json={"kind": "remove-picture", "data": {"path": "a.jpg"}}, headers=H)
    check(f"*** {name}: a removed picture (`remove-picture`) is refused, 400 (rule 7) ***", r.status_code == 400, r.text)
    removed_url = url.rsplit("/", 1)[0] + "/removed"
    r = c.post(removed_url, json={"kind": "note", "data": {"x": 1}}, headers=H)
    check(f"{name}: the `removed` stream is refused, whatever the kind (rule 7)", r.status_code == 400, r.text)
    check(f"{name}: ...nor on removed", c.get(removed_url, headers=H).json()["total"] == 0)
    r = c.post(url, json={"kind": "drive-status", "data": drive_note}, headers=H)
    check(f"*** {name}: a drive note (`drive-status`) is refused, 400 (rule 8) ***", r.status_code == 400, r.text)
    storage_url = url.rsplit("/", 1)[0] + "/storage"
    r = c.post(storage_url, json={"kind": "note", "data": {"x": 1}}, headers=H)
    check(f"{name}: the `storage` stream is refused, whatever the kind (rule 8)", r.status_code == 400, r.text)
    r = c.post(url, json={"kind": "trial", "data": {"story": story_rec}}, headers=H)
    check(f"*** {name}: a story with the town, in an event: refused, 400 (rule 9) ***",
          r.status_code == 400 and "own words" in r.json().get("detail", ""), r.text)
    check(f"{name}: ...and nothing refused was appended", c.get(url, headers=H).json()["total"] == before)
    check(f"{name}: ...nor on hidden", c.get(hidden_url, headers=H).json()["total"] == 0)
    check(f"{name}: ...nor on storage", c.get(storage_url, headers=H).json()["total"] == 0)
    check(f"{name}: ...nor on device-data", c.get(blob_url, headers=H).json()["total"] == 0)
    check(f"{name}: ...nor on plays", c.get(plays_url, headers=H).json()["total"] == 0)


section("rule 10 on the routes - the six, and the other routes that keep what a client sends")
for name, url in state_urls.items():
    v = c.get(url, headers=H).json().get("version", 0)
    for what, data in (("a sound as a data: address mid-string", {"css": 'url("data:audio/webm;base64,GkXfo59C")'}),
                       ("a sound cut into pieces", {"clip": pieces}),
                       ("a sound's bytes as numbers", {"clip": clip})):
        r = c.put(url, json={"data": data, "base_version": v}, headers=H)
        check(f"*** {name}: {what} is refused, 400, and says where it is kept ***",
              r.status_code == 400 and "Nimrod folder" in r.json().get("detail", ""), r.text[:200])
    got = c.get(url, headers=H).json()
    check(f"{name}: ...and none of it was kept", got.get("data") == {"theme": "warm"} and got.get("version") == v, str(got)[:200])
for name, url in event_urls.items():
    before = c.get(url, headers=H).json()["total"]
    for what, data in (("a file as a data: address", {"x": "a data:application/octet-stream;base64,AAAA"}),
                       ("a sound cut into pieces", {"clip": pieces}),
                       ("a sound's bytes as numbers", {"clip": quiet})):
        r = c.post(url, json={"kind": "trial", "data": data}, headers=H)
        check(f"*** {name}: {what} is refused, 400 ***", r.status_code == 400 and "Nimrod folder" in r.json().get("detail", ""),
              r.text[:200])
    check(f"{name}: ...and nothing was appended", c.get(url, headers=H).json()["total"] == before)

# The routes outside state and events that keep text a client sends.
ev = c.post(f"/api/profiles/{screen}/events/gameplay", json={"kind": "trial", "data": trial}, headers=H).json()
before = c.get(f"/api/profiles/{screen}/events/gameplay", headers=H).json()["total"]
r = c.post(f"/api/profiles/{screen}/events/gameplay/{ev['id']}/attest", json={"note": "heard it: data:audio/ogg;base64,T2dnUwAC"}, headers=H)
check("*** an attestation's note carrying a sound is refused, 400 ***",
      r.status_code == 400 and "Nimrod folder" in r.json().get("detail", ""), r.text[:200])
r = c.post(f"/api/profiles/{screen}/events/gameplay/{ev['id']}/attest", json={"note": " ".join(pieces)}, headers=H)
check("an attestation's note carrying a sound in pieces is refused", r.status_code == 400, r.text[:200])
check("...and nothing was appended", c.get(f"/api/profiles/{screen}/events/gameplay", headers=H).json()["total"] == before)
r = c.post(f"/api/profiles/{screen}/events/gameplay/{ev['id']}/attest", json={"note": "watched it happen"}, headers=H)
check("an ordinary attestation note is not refused by the line", r.status_code != 400 or "Nimrod folder" not in r.text, r.text[:200])

r = c.post("/api/account/reviews", json={"kind": "note", "data": {"key": "c-abc", "note": "listen: data:audio/ogg;base64,T2dnUwAC"}},
           headers=H)
check("*** a review note carrying a sound is refused, 400 ***", r.status_code == 400 and "Nimrod folder" in r.json().get("detail", ""),
      r.text[:200])
r = c.post("/api/account/reviews", json={"kind": "note", "data": {"key": "c-abc", "note": "The answer is out of date."}}, headers=H)
check("an ordinary review note is kept", r.status_code == 200, r.text[:200])

long_b64 = "https://192.168.1.20:8765/" + rand_b64(1200, 77).replace("+", "-").replace("/", "_")
for what, url in (("a media folder address with a recording folded into it", long_b64),
                  ("a media folder address longer than BASE_URL_MAX", "https://192.168.1.20:8765/" + "a/" * 1100)):
    r = c.post("/api/media-sources", json={"label": "Photos", "base_url": url}, headers=H)
    check(f"*** {what} is refused, 400 ***", r.status_code == 400, r.text[:200])
    r = c.post("/api/pair/request", json={"label": "Media device", "base_urls": [url]})
    check(f"*** ...and on the pairing route, which needs no sign-in ***", r.status_code == 400, r.text[:200])
check("...and no media source was kept", c.get("/api/media-sources", headers=H).json()["sources"] == [])
r = c.post("/api/media-sources", json={"label": "Photos", "base_url": "http://192.168.1.20:8765"}, headers=H)
check("an ordinary media folder address is kept", r.status_code == 200, r.text[:200])
r = c.post("/api/pair/request", json={"label": "Media device", "base_urls": ["http://localhost:8765", "http://192.168.1.20:8765"]})
check("an ordinary pairing request still works", r.status_code == 200, r.text[:200])


# ---------------------------------------------------------------- the collector, end to end
section("tools/collector.py pointed at this site: refused, not retried, nothing kept")
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
from collector import Settings, Spool, Uploader  # noqa: E402

spool_dir = Path(tmp) / "spool"
s = Settings(spool_dir=str(spool_dir), server="http://testserver", device_key="unused", person_id=person)
spool = Spool(str(spool_dir), s.device_name)
spool.append(bytes((i * 7 + 11) % 256 for i in range(4096)))
check("the defaults name no Nimrod site and upload nowhere until told to", Settings().server == "")


def post_through_testclient(url, body, headers):
    return c.post(url.replace("http://testserver", ""), json=body, headers=H).status_code


up = Uploader(s, post=post_through_testclient)
ok, msg = up.send_next(spool)
check("*** the site refuses the collector's upload ***", ok is False and "400" in msg, msg)
check("*** ...and the collector treats it as a rejection, not an outage (no blind retry) ***", "will not retry" in msg, msg)
check("...its upload pointer did not move, so the bytes are still in its spool", spool.state["uploaded"] == 0)
check("...and the site kept none of it", c.get(f"/api/people/{person}/events/device-data", headers=H).json()["total"] == 0)


# ---------------------------------------------------------------- the privacy page agrees
section("the privacy page no longer says sensor readings arrive here")
text = str(c.get("/api/what-we-store").json())
check("*** /api/what-we-store does not say sensor readings arrive here ***",
      "Sensor readings" not in text and "run a logger" not in text, "found the old sentence")
store_page = c.get("/api/what-we-store").json()
events_row = next((row["what"] for row in store_page["stores"] if row["table"] == "events"), "")
check("*** the event log's description no longer says which photo was shown when ***",
      events_row and "which photo was shown" not in events_row, events_row[:200])
check("*** ...and the never-stored list says what played is kept on the screen that played it ***",
      any("played" in n and "screen that played" in n for n in store_page["never"]), str(store_page["never"]))


print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
