# Connecting a device Nimrod does not know: writing a driver

Nimrod reaches lights, plugs, fans, TVs, scenes, thermostats, locks and covers through **Home Assistant**, which already
speaks to most brands. If your device is in Home Assistant, you do not need anything on this page: set up the bridge
(`docs/home-assistant-plan.md`) and tick the device.

Nimrod has **no direct drivers of its own** for individual brands, on purpose (one route to maintain, and Home
Assistant's is far wider than ours could be). If your device is not in Home Assistant and you want it on a Nimrod
screen anyway, this page is the one place that says how to plug a driver in. It is written so you can hand it to an AI
assistant of your own and have it walk you through the work: everything it needs to know about Nimrod's side is here.

## The one rule: a driver is a bridge on the screen's own computer

A Nimrod screen is a web page. It never talks to a device, and never to Home Assistant. It talks to a small program on
**its own computer**, at `http://127.0.0.1:<port>`, and that program talks to the device. The Home Assistant bridge is
one such program (`web/kiosk_installer/deploy/nimrod-ha-bridge.py`, port 8766). **A driver for another brand is a
program that answers the same requests**, the same way. The page cannot tell the difference: the Home controls panel
(`web/client/modules/home_controls.js`, the one panel that controls things today) works with it unchanged.

Why it is built this way, so your driver keeps the same promises:

- The page is loaded over HTTPS. Most home devices answer on plain HTTP on the home network, which a browser will not
  call from an HTTPS page. A page may call its own computer's `127.0.0.1`, so the bridge sits there.
- **Secrets stay on that computer.** Your device's password, token or key lives in a file only that user can read. It is
  never sent to the page, never to Nimrod's server, and never back to anybody (show at most its first and last four
  characters).
- **The page calls the bridge only when the screen's launcher says where it is** (`haBridge=<address>` in the screen's
  address), because without the browser's local-network policy the first call puts a permission box on the screen, and a
  screen's person may not be able to answer it. Your driver uses the same switch: give it a free port and launch the
  screen with `haBridge=http://127.0.0.1:<port>`. (One bridge per screen today: a driver that should sit beside Home
  Assistant answers for its own devices and passes the rest on to the Home Assistant bridge.)

## What the driver must answer

JSON over HTTP on `127.0.0.1` only. Answer requests from the Nimrod site's origin only, and send the CORS headers the
Home Assistant bridge sends (read `do_OPTIONS` there). Every answer is `{ "ok": true, ... }` or
`{ "ok": false, "reason": "<words a person can read>" }`; never a bare error.

| Request | Body | Answer |
|---|---|---|
| `GET /ha/status` | | `{ ok, connected, url, token: "abcd…wxyz", allowDoors, chosen: { <entity_id>: <label>, ... } }` |
| `POST /ha/connect` | `{ url, token }` | checks it can reach your device or hub with them, then keeps both: `{ ok, url, token: "abcd…wxyz" }` |
| `POST /ha/forget` | | forgets the address, the secret and the ticks: `{ ok }` |
| `POST /ha/settings` | `{ allowDoors, climateMin, climateMax, climateStep }` | the screen's own choices, kept with the rest |
| `GET /ha/entities` | | every thing it could control: `{ ok, entities: [<thing>, ...] }` |
| `POST /ha/choose` | `{ entity_id, on, label? }` | ticks a thing for this screen (with the person's own name for it), or unticks it: `{ ok, chosen }` |
| `GET /ha/states` | | the ticked things as they are now: `{ ok, states: [<thing>, ...] }` |
| `POST /ha/call` | `{ entity_id, action }` | one of that thing's actions, ticked things only: `{ ok, entity_id, action }` (`unchanged: "<why>"` when nothing moved) |

Not connected yet, every request but status answers `409 { ok: false, reason: "not connected" }`; a thing not ticked,
`403`; an action the thing does not have, `400`.

**A thing** is one flat row (the bridge's `entity_row`):
`{ entity_id, domain, name, state, ticked, label, actions: [...] }`, plus, where they apply, `brightness`; for a
`media_player` its `title` and `artist`; for a `climate` its numbers `now`, `target`, `low`, `high`, `min`, `max` and what
it is `doing` (Home Assistant's `hvac_action` word). Send only what the screen shows: nothing else of the device's.

**Names.** `entity_id` is `<domain>.<your own id>` (for example `light.desk_lamp`). The `domain` says what kind of
thing it is and so which buttons a screen shows:

| domain | actions a screen may send |
|---|---|
| `light` | `on`, `off`, `toggle`, `brighter`, `dimmer` |
| `fan`, `switch` | `on`, `off`, `toggle` |
| `media_player` | `on`, `off`, `louder`, `quieter`, `pause`, `next`, `previous` |
| `scene` | `on` |
| `climate` | `warmer`, `cooler` (one step from its target now) |
| `lock` | `lock`, `unlock` (only with "Allow doors and locks" on) |
| `cover` | `open`, `close`, `stop` (only with "Allow doors and locks" on) |

`state` is a short word, as Home Assistant uses them (`on`, `off`, `playing`, `paused`, `locked`, `open`). The screen
turns a row into words (`web/client/home_assistant.js`, `stateWords`), so use those words where they fit.

**Keep these defaults** (each argued in the Home Assistant bridge's header): control only ticked things; doors, locks and
covers only when "Allow doors and locks" is on; no action outside the list; give up on a device after 5 seconds and say
so; listen nowhere but `127.0.0.1`.

## How to know it works

1. The Home Assistant bridge's own tests (`web/kiosk_installer/deploy/test_ha_bridge.py`) run against a pretend Home
   Assistant (`web/tools/pretend_home_assistant.py`). Copy the tests, point them at your driver, and make them pass.
2. On the screen: add a **Home controls** panel. Your ticked things should show with their states in words and the
   buttons above; a press should change the device and the panel should say what it did.

## Working through it with an AI

Give your assistant this page, `nimrod-ha-bridge.py`, and your device's own documentation (its local API, if it has one).
Ask it to write a program that answers the table above for your device, keeps the secret in a file only you can read,
and passes the copied tests. A device with no local interface at all (cloud only) can still be done the same way, but it
then depends on that company's servers, and it stops when they do.
