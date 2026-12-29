// intercom_approvals.js — WHO MAY OPEN THE INTERCOM INTO A ROOM (row 2.44).
//
// The room's approved list (`intercomAllowed` on the person's row, read by intercom.js at every offer).
// Only whoever owns the person can write that row (the server's `owned_person` check on person state),
// so the list is controlled by the person or their guardian, exactly as chat's note on the row asked.
//
// SHOWN HERE, GIVEN WITH AUTO ANSWER (Mike, 2026-12-29: dropping in, checking in, and the intercom are one permission). This
// block had its own ticks; two places to tick one permission would let them disagree. It now lists who may, by the same
// rule the server and the room check (screen_permissions.js `permsFor(...).intercom`), and says where to change it. The older
// list still counts until Auto answer is set for that person (server/screen_access.py argues it).

import { isoWords } from './date_words.js';
import { normalizeAllowed } from './intercom.js';
import { permsFor, LISTS_NOT_READ } from './screen_permissions.js';

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const shortName = (account) => String(account || '').split('@')[0] || String(account || '');

/**
 * Candidates, from the owner and the grants. Pure.
 * [{ account, suggested, note, current: bool }]
 */
export function approvalCandidates({ owner = null, grants = [], allowed = [], now = new Date().toISOString() } = {}) {
  const out = [];
  if (owner) out.push({ account: owner, suggested: 'You', note: 'you (you own these screens)', current: true });
  for (const g of grants || []) {
    if (!g || g.subject_kind && g.subject_kind !== 'account') continue;
    const account = String(g.subject_id || '');
    if (!account || out.some((x) => x.account === account)) continue;
    const live = !g.expires_at || String(g.expires_at) > now;
    out.push({ account, suggested: (g.label || '').trim().slice(0, 60) || shortName(account),
               note: live ? (g.expires_at ? `may use these screens until ${isoWords(g.expires_at)}` : 'may use these screens')
                 : 'their permission to use these screens has ended',
               current: live });
  }
  for (const a of normalizeAllowed(allowed)) {
    if (!out.some((x) => x.account === a.account)) {
      out.push({ account: a.account, suggested: a.name, note: 'no longer allowed to use these screens', current: false });
    }
  }
  return out;
}

export function mountIntercomApprovals(root, {
  personName = '',
  state,                        // the person's row: { get(), subscribe?(fn) }
  loadGrants = async () => [],  // () => [{ subject_id, subject_kind, label, expires_at }]
  whoami = async () => null,    // () => the signed-in account (the owner)
  now = () => new Date().toISOString(),
  known = () => true,           // false: the lists could not be read (screen_permissions.js LISTS_NOT_READ)
} = {}) {
  if (!root) throw new Error('mountIntercomApprovals: a root element is required');
  if (!state) throw new Error('mountIntercomApprovals: the person’s row is required');
  let grants = [];
  let owner = null;
  let destroyed = false;
  const rowNow = () => state.get?.() || {};
  const allowed = () => normalizeAllowed(rowNow().intercomAllowed);
  // Who may now: only somebody who can still reach the screens (the server asks for that too).
  const who = () => approvalCandidates({ owner, grants, allowed: allowed(), now: now() })
    .filter((c) => c.current && permsFor(rowNow(), c.account, owner, { reach: true }).intercom === true);

  function render() {
    if (destroyed) return;
    const may = who();
    root.innerHTML = `
      <div class="ia">
        <h2 class="r-h2">Who may open the intercom into ${esc(personName || 'this room')}</h2>
        <p class="h-hint">For the people here, the intercom opens by itself. It goes with “Auto answer”, which you tick for one
          person at a time in the list of who may call. For anyone else who may call, it rings, and opens only if somebody
          in the room presses Answer. It carries sound only, unless the screen’s intercom settings allow video. The
          room hears a chime and their name first, the screen shows who it is the whole time, and the room can end it with
          one press.</p>
        ${!known() ? `<p class="h-hint" data-not-read>${esc(LISTS_NOT_READ)}</p>` : may.length ? `<ul class="r-list ia-list">${may.map((c) => `<li data-account="${esc(c.account)}">
            <b>${esc(c.account)}</b> <span class="h-hint">(${esc(c.note)})</span></li>`).join('')}</ul>`
        : '<p class="h-hint" data-nobody>Nobody.</p>'}
      </div>`;
  }

  const offSub = typeof state.subscribe === 'function' ? state.subscribe(() => render()) : null;
  render();
  const ready = (async () => {
    try { owner = await whoami(); } catch { owner = null; }
    try { grants = (await loadGrants()) || []; } catch { grants = []; }
    render();
  })();

  return {
    ready,
    render,
    allowed,
    destroy() { destroyed = true; try { offSub?.(); } catch { /* gone */ } root.innerHTML = ''; },
  };
}
