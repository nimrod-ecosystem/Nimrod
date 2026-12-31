// callable.js: WHOM A PAGE THAT RINGS SCREENS LISTS, each person once, under your own name for them.
//
//   mine    /api/people rows ({ id, name, reach }): `reach` is where they can be reached (the server's claims.reach_id),
//           which for somebody with their own login is a person on THEIR login
//   shared  /api/drive/shared rows ({ person_id, name, connected }): whose screens this login may reach
//
// Somebody you are connected with has a card here AND a row in `shared`. Listed from both they were there twice, and
// the card's own id rang nobody. So a card that reaches another login is listed only when that login lets you call, once,
// by the name on the card, and with the id that rings.

/** [{ id, name }] in the order of your people, then anybody else shared with you. PURE. */
export function callablePeople(mine, shared) {
  const lent = (Array.isArray(shared) ? shared : []).filter((p) => p && p.person_id);
  const out = [];
  const add = (id, name) => { if (id && !out.some((x) => x.id === id)) out.push({ id, name }); };
  for (const p of Array.isArray(mine) ? mine : []) {
    if (!p || !p.id) continue;
    const reach = p.reach || p.id;
    if (reach === p.id || lent.some((s) => s.person_id === reach)) add(reach, p.name || 'My screen');
  }
  for (const s of lent) add(s.person_id, s.name || 'A shared screen');
  return out;
}
