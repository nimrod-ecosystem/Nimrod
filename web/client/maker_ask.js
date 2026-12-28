// maker_ask.js — "BUILD YOUR OWN", IN ANY GAME: opens the Module Maker with a starting scene for that game (row 2.878).
//
// Mike, 2026-12-27: "the build your own option on that just takes you over to the game maker module and has it with a prefab of an escape room", "so that
// we're not building a separate level editor or anything for any game". A game calls `buildYourOwn` with its word and says nothing about how it is made.
// In a file of its own so a game does not fetch the maker.
//
// WHAT WAS ASKED IS HELD IN THIS TAB, not in the person's kept rows: it is a press, and it is over once the maker has opened. It has to outlive a page,
// because where there is no screen to open it on (the Modules page), the maker's own page is gone to.
import { SPEECH_OPEN_TOPIC } from './input_speech.js';

export const MAKER = 'module_maker';
export const MAKER_ASK_TOPIC = 'maker/start';
const KEY = 'nimrod-maker-start';
const OLD_MS = 120000;                // two minutes: a page that never opened does not start a room the next day
let here = null;

/** `room`: a room somebody made, to be copied into the maker. It goes along with the press, so one changed a second ago is the one that comes. */
export function askFor(kind, now = Date.now(), room = null) {
  here = { kind: String(kind), at: now, ...(room ? { room } : {}) };
  try { sessionStorage.setItem(KEY, JSON.stringify(here)); } catch { /* no storage: this page still knows */ }
}
/** What was asked for, once: a word maker_puzzles.js STARTS knows, { room }, or null. */
export function takeAsk(now = Date.now()) {
  let got = here;
  try { got = got || JSON.parse(sessionStorage.getItem(KEY) || 'null'); sessionStorage.removeItem(KEY); } catch { /* as above */ }
  here = null;
  return got && typeof got.kind === 'string' && now - got.at < OLD_MS && now >= got.at ? (got.room ? { room: got.room } : got.kind) : null;
}
/** Open the maker with `kind`. `goTo(url)` is for a page that is not a screen. */
export function buildYourOwn(kind, { bus, source, backTo, goTo, room = null }) {
  askFor(kind, Date.now(), room);
  let taken = false;
  try { bus?.publish?.(SPEECH_OPEN_TOPIC, { module: MAKER, place: 'full', source, backTo, claim: () => { taken = true; } }); } catch (err) { console.error('build your own', err); }
  if (!taken) { goTo(`/modules.html?m=${MAKER}&from=${encodeURIComponent(source)}`); return; }
  // One that is open already does not open again, so it is told.
  try { bus.publish(MAKER_ASK_TOPIC, { kind }); } catch (err) { console.error('build your own', err); }
}
