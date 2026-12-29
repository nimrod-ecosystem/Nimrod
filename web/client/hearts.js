// hearts.js — HEARTS: how many tries, or how much health, somebody has left (row 2.878, beta).
//
// Mike, 2026-12-29: "hearts is something we would need for everything. I think you're talking about like a life system, like how much health you have."
//
// Checked first (register.py --find hearts lives health; the repo): Brick Adventure counts and draws hearts inside its own rules, and Brickbreaker counts "balls left".
// Neither could be used by anything else. Hearts here are { left, most } and nothing more: what costs one, and what happens at none, is the game's own to say.
// Every change gives a NEW one, so a game can keep it in its own saved row. The panel that shows them is modules/hearts.js. (health.js is something else: is a panel working.)
export const HEARTS_MOST = 10;      // more than ten in a row can't be counted at a glance
export const HEARTS_START = 3;      // what most games with hearts give

const whole = (v, dflt) => { const n = Math.round(Number(v)); return v != null && v !== '' && Number.isFinite(n) ? n : dflt; };
/** Any saved or asked-for hearts, made whole and in range. Full when it does not say how many are left. PURE. */
export function heartsOf({ left, most } = {}) {
  const m = Math.min(HEARTS_MOST, Math.max(1, whole(most, HEARTS_START)));
  return { left: Math.min(m, Math.max(0, whole(left, m))), most: m };
}
/** `by` below nothing loses some, above gives some back. Never under none, or over the most. PURE. */
export function changeHearts(h, by) { const now = heartsOf(h); return heartsOf({ most: now.most, left: now.left + whole(by, 0) }); }
export const fillHearts = (h) => heartsOf({ most: h?.most });
export const heartsWords = (h) => { const { left, most } = heartsOf(h); return `${left} of ${most} ${most === 1 ? 'heart' : 'hearts'}`; };
/** In a row, full ones first. An empty one is an outline, so it is never told by color alone. */
export const heartsHtml = (h) => { const { left, most } = heartsOf(h); return `<span class="nh" role="img" aria-label="${heartsWords({ left, most })}">${'♥'.repeat(left)}${'♡'.repeat(most - left)}</span>`; };
