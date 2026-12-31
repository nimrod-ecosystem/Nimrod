// person_by_name.js: WHO A SPOKEN NAME MEANS (out of intercom_ask.js, 2026-12-30, so that asking somebody to come does not read the
// intercom's files too: the early talking board sends that before the dashboard's files are here). PURE.

/** What was said, as plain words: small letters, no punctuation. */
export const plainWords = (s) => String(s || '').toLowerCase().replace(/[-–—]/g, ' ').replace(/[^a-z0-9\s']/g, ' ').replace(/\s+/g, ' ').trim();

/** The person a spoken name means, among `people` ([{ id, name }]): whole name, then first word. Null when none or two. PURE. */
export function personByName(name, people) {
  const want = plainWords(name);
  if (!want) return null;
  const list = (Array.isArray(people) ? people : []).filter((p) => p && p.id);
  const whole = list.filter((p) => plainWords(p.name) === want);
  if (whole.length === 1) return whole[0];
  const first = list.filter((p) => plainWords(p.name).split(' ')[0] === want);
  return first.length === 1 ? first[0] : null;
}
