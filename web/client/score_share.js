// score_share.js — "SHARE GAME SCORES" (beta): the window behind the button on a connected person's card (modules/people.js,
// row 2.727). One switch for each game, off until pressed; the rules are the server's (web/server/score_pass.py).
//
// SAVED AT ONCE, unlike ai_share.js: that one spends money, so its ticks are read together and agreed to once. This is undone by
// the same press.

import { INVITE_STYLE } from './claim.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const SCORE_SHARE_WORDS = Object.freeze({
  button: (on) => `Share game scores: ${on ? 'on' : 'off'}`,
  short: 'Beta. Press to choose the games',
  title: (name) => `Share game scores with ${name || 'them'} (beta)`,
  lead: (name) => `You see each other’s average and best for a game once you have both turned it on. The scores pass when either of you plays: `
    + `they wait on this site until ${name || 'the other person'} next plays, then they are deleted here and kept on your own devices.`,
  game: (title) => `Share my ${title} scores`,
  both: (name) => `${name || 'They'} shared theirs too, so you will see each other’s.`,
  theirs: (name) => `${name || 'They'} shared theirs. Turn this on to see them.`,
  waiting: (name) => `Waiting for ${name || 'them'} to turn it on too.`,
  neither: 'Neither of you shares this one.',
  failed: 'That did not work just now. Try again in a little while.',
});

/** What is said under a game's switch. PURE. */
export function stateWords(g, name) {
  const W = SCORE_SHARE_WORDS;
  if (g.mine) return g.theirs ? W.both(name) : W.waiting(name);
  return g.theirs ? W.theirs(name) : W.neither;
}

/**
 * The window. `person` { id, name }; `me`: which of your own people (their scores), yourself when ''; `client` claim.js's
 * createClaimsClient (scores, setScores). Returns { ready, destroy, __probe }.
 */
export function mountScoreShare(host, { person, me = '', client, onChange = null } = {}) {
  const W = SCORE_SHARE_WORDS;
  const doc = host.ownerDocument;
  let games = null;
  let said = '';
  let busy = false;
  let torn = false;
  const style = doc.createElement('style');
  style.textContent = INVITE_STYLE;
  const box = doc.createElement('div');
  box.className = 'cl-box';
  box.setAttribute('data-score-share', person?.id || '');
  host.append(style, box);

  function render() {
    if (torn) return;
    box.innerHTML = `<p>${esc(W.lead(person?.name))}</p>${(games || []).map((g) => `<div class="cl-share">
      <label class="cl-opt"><input type="checkbox" data-score-game="${esc(g.id)}"${g.mine ? ' checked' : ''}> <span class="cl-h">${esc(W.game(g.title))}</span></label>
      <p class="cl-lead" data-score-state>${esc(stateWords(g, person?.name))}</p></div>`).join('')}
      <p class="cl-say" role="status" data-score-say>${esc(said || (games ? '' : 'Checking…'))}</p>`;
  }
  function take(r) {
    if (r?.status === 200 && r.body?.games) { games = r.body.games; said = ''; return true; }
    said = r?.body?.text || (typeof r?.body?.detail === 'string' ? r.body.detail : W.failed);
    return false;
  }
  async function load() {
    try { take(await client.scores(person.id, me)); } catch { said = W.failed; }
    render();
  }
  async function onInput(e) {
    const id = e.target?.dataset?.scoreGame;
    if (!id || !games) return;
    if (busy) { render(); return; }
    busy = true;
    const want = games.filter((g) => (g.id === id ? e.target.checked : g.mine)).map((g) => g.id);
    let ok = false;
    try { ok = take(await client.setScores(person.id, want, me)); } catch { said = W.failed; }
    busy = false;
    if (torn) return;
    render();
    box.querySelector(`[data-score-game="${CSS.escape(id)}"]`)?.focus();
    if (ok) onChange?.();
  }
  box.addEventListener('change', onInput);
  render();
  const ready = load();
  return {
    ready,
    destroy() { torn = true; box.removeEventListener('change', onInput); style.remove(); box.remove(); },
    __probe: () => ({ games: games ? games.map((g) => ({ ...g })) : null, said }),
  };
}
