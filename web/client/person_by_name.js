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

const EVERYONE = new Set(['everybody', 'everyone', 'all of them', 'them all', 'the whole house', 'all']);
const ANYONE = new Set(['', 'somebody', 'someone', 'anybody', 'anyone', 'people', 'them']);
export const isEveryone = (name) => EVERYONE.has(plainWords(name));
/** No name at all: "ask about do not disturb", "ask somebody to come". */
export const isAnyone = (name) => ANYONE.has(plainWords(name));

// Letters added, dropped or changed between two words, stopping at more than one.
function oneLetterOff(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}

/**
 * A name written down one letter off ("Robyn", "Robins"), when exactly one person fits. Only names of five letters or more: with
 * four, "Erin" and "Eric" are two people. Ask `personByName` first, among EVERYBODY known, so a real name is never taken for another's. PURE.
 */
export function personSoundingLike(name, people) {
  const want = plainWords(name);
  if (want.length < 5) return null;
  const hits = (Array.isArray(people) ? people : []).filter((p) => p && p.id
    && [plainWords(p.name), plainWords(p.name).split(' ')[0]].some((n) => n.length >= 5 && n[0] === want[0] && oneLetterOff(n, want)));
  return hits.length === 1 ? hits[0] : null;
}

const list = (names) => (names.length < 3 ? names.join(' or ') : `${names.slice(0, -1).join(', ')}, or ${names[names.length - 1]}`);

/**
 * WHOM A SPOKEN COMMAND MEANS, ONE RULE FOR ALL OF THEM (Mike, 2026-12-31: with one person in the house to ask, "it shouldn't matter if
 * I say ask everyone or ask him"). `able`: the people who can be asked; `known`: everybody this account knows, for "has their own login".
 *   a name        that person                       `{ people: [p] }`
 *   everyone      all of them                       `{ people: [...] }`
 *   nobody named  the only one there is; with more than one, `{ why: 'which', say }`, which asks for a name
 * Else `{ why: 'nobody' | 'unknown' | 'theirs', person? }`. A NAME NOBODY HERE HAS IS NOBODY, even with only one person to ask: the
 * speaker said whom they meant, and "ask the nurse" must not reach somebody else. PURE.
 */
export function whoIsMeant(name, able, known = able) {
  const can = (able || []).filter((p) => p && p.id);
  if (isEveryone(name)) return can.length ? { people: can } : { why: 'nobody' };
  if (isAnyone(name)) {
    if (can.length === 1) return { people: can };
    return can.length ? { why: 'which', say: `Whom should I ask? Say it again with a name: ${list([...can.map((p) => p.name || 'somebody'), 'everyone'])}.` } : { why: 'nobody' };
  }
  const p = personByName(name, can);
  if (p) return { people: [p] };
  const theirs = personByName(name, known);
  if (theirs) return { why: 'theirs', person: theirs };
  const near = personSoundingLike(name, can);
  return near ? { people: [near] } : { why: 'unknown' };
}
