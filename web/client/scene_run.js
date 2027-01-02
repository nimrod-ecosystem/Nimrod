// scene_run.js: THIS SCREEN'S PART OF A SCENE THAT SETS SEVERAL AT ONCE (2027-01-02, beta). The press and who may make it are
// web/server/scene_start.py's; the scene is scenes.js's. This asks the site for this screen's part, does it, and says how it went.
//
// Mike, 2027-01-02: "I had it set like my desktop and the computer's out in [another] room to a different dashboard and maybe even different
// music ... it could also control the lights".
//
// *** A SCREEN THAT IS PLAYING SOMETHING OR IN USE IS LEFT AS IT IS, *** and the page that asked says so, with "Change it anyway". FOR changing it:
// somebody pressed Bedtime and means it. AGAINST, and it wins: whoever is at that screen did not press anything, and changing a dashboard stops
// its music. A call, an unlocked screen, a recording, or a question waiting for somebody is never changed, whatever the scene says:
// nothing here could put that back. A recording and a question are asked about by themselves, because `hold` is the first reason found, and
// an open menu comes before them.
// A TALKING BOARD counts as in use even with nobody pressing it. It may be somebody's voice.
// The screen it was pressed on is not "in use" because of the press.
//
// MUSIC ONLY WHERE THE SCENE PICKED IT, and only through a Music panel on that dashboard. None there: it says so. Opening one over the
// dashboard was the other way, and it would take the switch from whoever is there.
//
// ACROSS A PAGE LOAD: changing dashboard loads the page again, so what is left to do is kept in this tab (sessionStorage) and done by the page
// that opens. Which press this browser has answered is kept for all its tabs (localStorage), so two dashboards open in one browser do not both
// take it; the one in sight goes first.
//
// THE LIGHTS go through whichever screen can reach Home Assistant. Two may: turning off a light that is off changes nothing.

export const SCENE_NOW_URL = '/api/me/scene-start';
const KEY = 'nimrod:scene-start';
// How long a dashboard is given to have its Music panel up with the person's list, as the bar's Music gives one (music_section.js OPENING_MS),
// twice over for a page that has only just opened on a Pi; then how long a song has to start. HIDDEN_MS: a tab nobody sees lets one in sight go first.
// LIGHTS_MS: how long the dashboard waits for the lights, so that the page does not go while they are being sent. Several times what a hub takes.
export const PANEL_MS = 30000, PLAY_MS = 15000, LIGHTS_MS = 4000, ASK_MS = 500, HIDDEN_MS = 1500;
/** Never changed, whatever the scene says. */
export const HARD = Object.freeze(['call', 'intercom', 'checkin', 'unlocked', 'recording', 'gone']);

/** Why this screen stays as it is: 'call' | 'question' | 'board' | 'use' | 'playing', or '' to go ahead. PURE. */
export function heldBy({ hold = null, recording = false, question = false, playing = false, board = false } = {}, { own = false, anyway = false } = {}) {
  if (recording || HARD.includes(hold)) return 'call';
  if (question) return 'question';
  if (anyway) return '';
  if (own && ['input', 'menu', 'library'].includes(hold)) hold = null;      // the press itself
  if (board && !own) return 'board';
  if (playing) return 'playing';
  return hold ? 'use' : '';
}

/**
 *   ask() -> the site's { screen?, lights? }; tell(body) -> say how it went
 *   state() -> { hold, recording, question, playing, board } now (heldBy)
 *   board() -> the dashboard showing; go(id) -> change it (the page may load again, and this one end); mayGo(id) -> '' | 'locked' | 'kept'
 *   bus         the screen's, for the Music panel
 *   lights(items) -> { ok, of }, or null where there is no Home Assistant
 *   canSound() -> may this page make sound with nobody pressing it: where it may not, a song that "plays" is silent, so it says so
 *   session, local   where the two notes above are kept
 * Returns { look, destroy }.
 */
export function createSceneRun({ ask, tell, state, board, go, mayGo = () => '', bus, lights = async () => null, canSound = async () => true, session = null, local = null, hidden = () => false,
  wait = (ms) => new Promise((r) => { setTimeout(r, ms); }), now = () => Date.now() } = {}) {
  let dead = false, running = null, again = false;
  const read = (s, k) => { try { return JSON.parse(s?.getItem(k) || 'null'); } catch { return null; } };
  const write = (s, k, v) => { try { if (v) s?.setItem(k, JSON.stringify(v)); else s?.removeItem(k); } catch { /* not kept: at worst it is done twice */ } };
  const say = async (body) => { try { await tell(body); } catch (err) { console.error('scene: telling the site', err); } };
  /** This press is this tab's to do. Once for each browser. */
  const claim = (kind, n) => {
    const had = read(local, KEY) || {};
    if (had[kind] === n) return false;
    write(local, KEY, { ...had, [kind]: n });
    return true;
  };

  function names() {
    let got = null;
    const off = bus.subscribe('music/here', (p) => { got = Array.isArray(p?.names) ? p.names : []; });
    try { bus.publish('music/who', { source: 'scene' }); } finally { off?.(); }
    return got;
  }
  async function playList(name) {
    const end = now() + PANEL_MS;
    let got = names();
    while (!dead && !got?.includes(name) && now() < end) { await wait(ASK_MS); got = names(); }
    if (dead) return '';
    if (!got) return 'none';
    if (!got.includes(name)) return 'missing';
    let last = null;
    const off = bus.subscribe('music/now', (m) => { last = m || null; });
    try {
      bus.publish('music/play', { name, source: 'scene' });
      const till = now() + PLAY_MS;
      while (!dead && !last?.playing && !last?.message && now() < till) await wait(ASK_MS);
    } finally { off?.(); }
    if (!last?.playing || last.paused) return 'failed';
    return (await canSound()) ? 'playing' : 'blocked';
  }
  async function finish(p, did) {
    write(session, KEY, null);
    const music = p.stop ? 'stopped' : '';
    if (p.stop) bus.publish('music/stop', { source: 'scene' });
    await say({ n: p.n, did, music });
    if (p.play) await say({ n: p.n, did, music: await playList(p.play) });
  }
  async function mine(p) {
    const left = read(session, KEY);
    if (left?.n === p.n) { await finish(p, !p.dash || board() === p.dash ? left.did : 'failed'); return; }
    if (hidden()) await wait(HIDDEN_MS);
    if (dead || !claim('screen', p.n)) return;
    const why = heldBy(state(), p) || (p.dash && p.dash !== board() ? mayGo(p.dash) : '');
    if (why) { await say({ n: p.n, did: why }); return; }
    if (!p.dash || p.dash === board()) { await finish(p, 'same'); return; }
    write(session, KEY, { n: p.n, did: 'shown' });
    let went = null;
    try { went = await go(p.dash); } catch (err) { console.error('scene: changing the dashboard', err); }
    if (dead) return;
    if (board() === p.dash) await finish(p, 'shown');
    else if (!went) { write(session, KEY, null); await say({ n: p.n, did: 'failed' }); }
    // else the page is opening again, and that one goes on from the note
  }
  async function light(l) {
    if ((read(local, KEY) || {}).lights === l.n) return;
    const got = await lights(l.items);
    if (got && claim('lights', l.n)) await say({ n: l.n, lights_ok: got.ok, lights_of: got.of });
  }
  async function once() {
    let got = null;
    try { got = await ask(); } catch { return; }          // offline: the next word from the site asks again
    if (dead || !got) return;
    const lit = got.lights ? light(got.lights) : null;
    if (lit && got.screen) await Promise.race([lit.catch(() => {}), wait(LIGHTS_MS)]);
    await Promise.all([lit, got.screen && !dead ? mine(got.screen) : null]);
  }
  return {
    /** Asked when the page opens and when the site says so. One at a time; a word that comes meanwhile is looked at after. */
    look() {
      if (dead) return Promise.resolve();
      if (running) { again = true; return running; }
      running = (async () => { do { again = false; try { await once(); } catch (err) { console.error('scene', err); } } while (again && !dead); running = null; })();
      return running;
    },
    destroy() { dead = true; },
  };
}

/** The lights of a scene, through this computer's Home Assistant client (home_assistant.js): only what this screen may use. null: none here. */
export async function runLights(client, items) {
  if (!client?.usable) return null;
  const st = await client.states();
  if (!st?.ok) return null;
  const have = new Map((st.states || []).map((t) => [t.entity_id, t]));
  const mine = items.filter((x) => (have.get(x.id)?.actions || []).includes(x.do));
  if (!mine.length) return null;
  const did = await Promise.all(mine.map((x) => client.call(x.id, x.do)));
  return { ok: did.filter((r) => r?.ok).length, of: items.length };
}
