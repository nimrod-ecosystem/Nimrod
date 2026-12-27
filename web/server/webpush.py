"""webpush.py -- NOTICES TO A PHONE OR TABLET WHILE NIMROD IS NOT OPEN (push, step 2; Mike, 2026-12-11: "yes to pywebpush").

Step 1 (push_notices.js, sw.js) let a device allow notices. This is the server's half: a device that turns notices on
gives the browser's push address ("subscription") here, and a notice put in a person's mailbox (the `notify` stream,
notify.js) is sent on to every device that asked for that person's notices.

WHAT IS KEPT: the push address the BROWSER made (its push service's URL and two keys), the device's name, and whose
notices it wants -- in the account's own row (app.ACCOUNT_SCOPE), like notification groups. Nothing of the notices.

WHAT A NOTICE SAYS ON THE LOCK SCREEN, the proposal's default (proposal_phone_push_20261210.md, item 5): "A notice from
the family" (an urgent one: "An urgent notice from the family"), and the words after the press, on Nimrod's own page.
ARGUED: the payload is encrypted end to end (RFC 8291), so the push service never reads it; the lock screen is the
exposure, read by whoever picks the phone up, and some notices will be medical. A device can choose to show the words
(`words: True`, a setting on its card). THE WORDS ARE NEVER WRITTEN HERE: they come in the letter the sender's screen
wrote (notify.js `notifyLetter`, `data.words`; a reply's `data.answer`), so the kinds' words have one home.

WHICH PUSH SERVICES, argued. The browser names the URL; this server then POSTs to it. FOR any https URL: every browser,
known or not. AGAINST, and it decides: a server that POSTs wherever a request says is a way to make it reach addresses
it should not (its own network). So only the push services the browsers use are accepted (KNOWN_SERVICES); an unknown
one is refused with its host named in the log, so it can be added on purpose. Silk (Fire tablets) is not known yet:
the log will say what it uses.

NOT HERE YET, said: Do not disturb (the proposal rides quiet hours on the person's DND; today the phone's own DND
governs), and choosing kinds per device. Both are rows on the device's card when they come.

OPTIONAL AT RUNTIME, like claude_ai.py: without pywebpush installed, or without the keys in the environment
(NIMROD_VAPID_PUBLIC, NIMROD_VAPID_PRIVATE), the site runs and the card says sending is not on.
"""
from __future__ import annotations

import base64
import logging
import os
import re
import time
from urllib.parse import urlsplit

log = logging.getLogger("nimrod.webpush")

SUBS_ROW = "webpush-subscriptions"
# Storage limits, not product rules (argued as notify_groups.py's): a household's phones and tablets are a handful.
SUBS_MAX = 20
LABEL_MAX = 60
ENDPOINT_MAX = 1024
KEY_MAX = 200
WORDS_MAX = 200
# The push services the browsers use (Chrome and other Chromium browsers: FCM; Firefox: Mozilla's; Safari: Apple's;
# Edge on Windows: WNS). A host matches itself or ends with "." + one of these.
KNOWN_SERVICES = ("fcm.googleapis.com", "android.googleapis.com", "push.services.mozilla.com", "push.apple.com",
                  "notify.windows.com")
_B64URL = re.compile(r"^[A-Za-z0-9_-]+={0,2}$")
_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
_CONTROL = re.compile(r"[\x00-\x1f\x7f]")


def keys():
    """(public, private, subject) from the environment, or None. The subject is the contact the push services may use;
    the site's own address by default, so no person's address is sent anywhere."""
    pub = (os.environ.get("NIMROD_VAPID_PUBLIC") or "").strip()
    priv = (os.environ.get("NIMROD_VAPID_PRIVATE") or "").strip()
    if not pub or not priv:
        return None
    return pub, priv, (os.environ.get("NIMROD_VAPID_SUBJECT") or "https://nimrodecosystem.com").strip()


def library():
    try:
        import pywebpush  # noqa: F401
        return True
    except ImportError:
        return False


def service_known(endpoint: str) -> bool:
    try:
        u = urlsplit(endpoint)
    except ValueError:
        return False
    host = (u.hostname or "").lower()
    return u.scheme == "https" and any(host == s or host.endswith("." + s) for s in KNOWN_SERVICES)


def clean_subscription(raw) -> dict:
    """The browser's PushSubscription (its JSON), checked. Raises ValueError with words a person can read."""
    if not isinstance(raw, dict):
        raise ValueError("not a push subscription")
    ep = raw.get("endpoint")
    ks = raw.get("keys") if isinstance(raw.get("keys"), dict) else {}
    if not isinstance(ep, str) or not ep or len(ep) > ENDPOINT_MAX:
        raise ValueError("not a push subscription")
    if not service_known(ep):
        host = urlsplit(ep).hostname if isinstance(ep, str) else None
        log.warning("webpush: a push service Nimrod does not know yet: %s", host)
        raise ValueError(f"this browser's push service ({host}) is not one Nimrod knows yet")
    out = {"endpoint": ep, "keys": {}}
    for k in ("p256dh", "auth"):
        v = ks.get(k)
        if not isinstance(v, str) or not v or len(v) > KEY_MAX or not _B64URL.match(v):
            raise ValueError("not a push subscription")
        out["keys"][k] = v
    return out


def clean_label(v) -> str:
    s = " ".join(str(v or "").split())
    s = _CONTROL.sub("", s)[:LABEL_MAX]
    return s or "A device"


def rows_of(data) -> list:
    rows = data.get("subs") if isinstance(data, dict) else None
    return [r for r in (rows or []) if isinstance(r, dict) and isinstance(r.get("endpoint"), str)]


def add(data, sub: dict, person_id: str, label: str, now: float | None = None) -> dict:
    """The row with this device added (or its entry replaced: the same push address is the same device)."""
    if not _ID.match(str(person_id or "")):
        raise ValueError("whose notices this device gets is missing")
    rows = [r for r in rows_of(data) if r["endpoint"] != sub["endpoint"]]
    rows.append({**sub, "person": person_id, "label": clean_label(label), "words": False,
                 "added": int(now if now is not None else time.time())})
    if len(rows) > SUBS_MAX:
        raise ValueError(f"at most {SUBS_MAX} devices get notices; stop them on one first")
    return {"subs": rows}


def remove(data, endpoint: str) -> dict:
    return {"subs": [r for r in rows_of(data) if r["endpoint"] != endpoint]}


def set_words(data, endpoint: str, on: bool) -> dict:
    return {"subs": [({**r, "words": bool(on)} if r["endpoint"] == endpoint else r) for r in rows_of(data)]}


def view(data, endpoint: str | None = None) -> list:
    """What the page may see: no keys, the push address only as `mine` (this device or not)."""
    return [{"label": r.get("label") or "A device", "person": r.get("person"), "words": bool(r.get("words")),
             "added": r.get("added"), "mine": bool(endpoint) and r["endpoint"] == endpoint} for r in rows_of(data)]


def for_person(data, person_id: str) -> list:
    return [r for r in rows_of(data) if r.get("person") == person_id]


def payload_for(kind: str, letter: dict, words_on: bool, urgent_kinds=("emergency",)) -> dict:
    """What one device is sent for one mailbox letter: { title, body, url, tag }."""
    d = letter if isinstance(letter, dict) else {}
    urgent = kind in urgent_kinds
    title = "An urgent notice from the family" if urgent else "A notice from the family"
    body = ""
    if words_on:
        who = _CONTROL.sub("", str(d.get("fromName") or ""))[:80]
        said = d.get("answer") if kind == "reply" else d.get("words")
        said = _CONTROL.sub("", str(said or ""))[:WORDS_MAX]
        if said:
            # an ended connection's words carry on from the name (come_asks.py ENDED_WORDS), as notify.js noticeWords has it
            body = f"{who}{'' if kind == 'sharing-ended' else ':'} {said}" if who else said
    return {"title": title, "body": body, "url": "/home.html", "tag": f"nimrod-{kind}"[:64]}


def test_payload() -> dict:
    return {"title": "A test notice from Nimrod", "body": "Notices reach this device.", "url": "/home.html", "tag": "nimrod-test"}


def send(sub: dict, payload: dict, k=None, sender=None) -> str:
    """Send one. -> 'ok' | 'gone' (the device let it go: forget it) | 'off' (no keys or no library) | 'error'.
    `sender` is a seam for the tests: (subscription_info, data, private_key, claims) -> status code."""
    k = k or keys()
    if not k:
        return "off"
    import json
    info = {"endpoint": sub["endpoint"], "keys": sub["keys"]}
    data = json.dumps(payload)
    claims = {"sub": k[2] if k[2].startswith(("mailto:", "https:")) else "https://nimrodecosystem.com"}
    try:
        if sender is not None:
            code = sender(info, data, k[1], claims)
        else:
            from pywebpush import webpush, WebPushException
            try:
                r = webpush(subscription_info=info, data=data, vapid_private_key=k[1], vapid_claims=dict(claims),
                            ttl=12 * 3600, timeout=10)
                code = getattr(r, "status_code", 201)
            except WebPushException as e:
                code = getattr(getattr(e, "response", None), "status_code", None) or 0
    except ImportError:
        return "off"
    except Exception as e:  # a push service down is said, never raised into the request that wrote the letter
        log.warning("webpush: send failed: %s", type(e).__name__)
        return "error"
    if code in (404, 410):
        return "gone"
    return "ok" if 200 <= int(code or 0) < 300 else "error"


def make_keys() -> tuple[str, str]:
    """(public, private), base64url, for NIMROD_VAPID_PUBLIC / NIMROD_VAPID_PRIVATE. Run once by whoever runs the site."""
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives import serialization
    pk = ec.generate_private_key(ec.SECP256R1())
    raw = pk.private_numbers().private_value.to_bytes(32, "big")
    pub = pk.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    b = lambda x: base64.urlsafe_b64encode(x).rstrip(b"=").decode()
    return b(pub), b(raw)


if __name__ == "__main__":
    import sys
    if sys.argv[1:] == ["keys"]:
        pub, priv = make_keys()
        print(f"NIMROD_VAPID_PUBLIC={pub}\nNIMROD_VAPID_PRIVATE={priv}")
    else:
        print("py -3.13 webpush.py keys   - prints a new key pair for the site's environment")
