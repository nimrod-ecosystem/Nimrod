// turn_client.js — GAMES IN TURNS WITH SOMEBODY ON YOUR PAGE, for whichever game panel plays one (row 2.717). The site
// keeps the game and deals the cards (web/server/turn_games.py says why); this asks for it and sends the moves.

import { createSiteFeed, sendToSite } from './site_feed.js';

const base = (pid) => `/api/people/${encodeURIComponent(pid)}/turn-games`;

/**
 * `personId()` whose games; `watching()` the id of the game somebody can see now (no "your turn" notice is sent about it);
 * `onChange({ games, people, why })` each time the site answers.
 */
export function createTurnClient({ personId, user = null, news = null, watching = () => '', onChange, fetchImpl }) {
  const pid = () => { try { return personId() || ''; } catch { return ''; } };
  const opts = { user, ...(fetchImpl ? { fetchImpl } : {}) };
  const feed = createSiteFeed({ ...opts, news, onData: onChange,
    path: () => (pid() ? base(pid()) : ''),
    url: () => { const w = watching(); return pid() ? `${base(pid())}${w ? `?watching=${encodeURIComponent(w)}` : ''}` : ''; } });
  return {
    read: feed.read,
    start: (withId, { game, points, lastHand }) => sendToSite('POST', base(pid()), { with_id: withId, game, points, last_hand: lastHand }, opts),
    move: (g, what) => sendToSite('POST', `${base(pid())}/${encodeURIComponent(g.id)}/move`, { version: g.version, ...what }, opts),
    end: (id) => sendToSite('DELETE', `${base(pid())}/${encodeURIComponent(id)}`, undefined, opts),
    destroy: feed.destroy,
  };
}
