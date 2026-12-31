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
const ANYONE = new Set(['', 'somebody', 'someone', 'anybody', 'anyone', 'people', 'them', 'him', 'her', 'he', 'she']);
export const isEveryone = (name) => EVERYONE.has(plainWords(name));
/** No name at all: "ask about do not disturb", "ask somebody to come". "Her" and "him" too: a small model writes a short name down as one
 *  ("ask her about do not disturb", Mike, 2026-12-31, in a room with two Pis). */
export const isAnyone = (name) => ANYONE.has(plainWords(name));

// How many letters differ (added, dropped, or changed).
function lettersOff(a, b) {
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/**
 * A name written down a letter or two off ("Robyn", "Robbins"), when exactly one person fits: the same first letter, a name of five
 * letters or more (with four, "Erin" and "Eric" are two people), and four or more heard. Ask `personByName` first, among EVERYBODY
 * known, so a real name is never taken for another's. PURE.
 */
export function personSoundingLike(name, people) {
  const want = plainWords(name);
  if (want.length < 4) return null;
  const hits = (Array.isArray(people) ? people : []).filter((p) => p && p.id
    && [plainWords(p.name), plainWords(p.name).split(' ')[0]].some((n) => n.length >= 5 && n[0] === want[0] && lettersOff(n, want) <= 2));
  return hits.length === 1 ? hits[0] : null;
}

const NOT_THEM = /\b(?:nurse|doctor|aide|helper|carer|caregiver|mom|mum|mommy|dad|daddy|mother|father|grandma|grandpa|police|friend|sister|brother|wife|husband|boss|dog|cat)\b|\w's? \w*(?:room|screen|house)\b/;

/**
 * Everybody whose name stands INSIDE what was heard, with something else beside it: "robin bud" is "robin about" heard wrong (Mike,
 * 2026-12-31: told it did not know who that was, he had to ask six times). Whole words first; only with none, a word a letter or two off.
 * Nobody for "robin's nurse", who is somebody else. PURE.
 */
export function peopleInside(said, people) {
  const t = plainWords(said);
  if (!t || NOT_THEM.test(t)) return [];
  const list = (Array.isArray(people) ? people : []).filter((p) => p && p.id && plainWords(p.name));
  // A whole name first, and its words are used up: "robin hill" is not the other Robin too.
  const whole = list.filter((p) => ` ${t} `.includes(` ${plainWords(p.name)} `)), used = new Set(whole.flatMap((p) => plainWords(p.name).split(' ')));
  const heard = t.split(' ').filter((w) => !used.has(w));
  const exact = [...whole, ...list.filter((p) => !whole.includes(p) && heard.includes(plainWords(p.name).split(' ')[0]))];
  if (exact.length) return exact;
  return [...new Set(heard.map((w) => personSoundingLike(w, list)).filter(Boolean))];
}

// "The nurse", "my doctor", "mom": somebody in particular who is not on this account, not a name heard wrong.
const SOMEBODY_ELSE = /^(?:the|a|an|my|our|your|his|her|their) |^(?:nurse|doctor|aide|helper|carer|caregiver|mom|mum|mommy|dad|daddy|mother|father|grandma|grandpa|police|computer|nimrod)$/;

const list = (names) => (names.length < 3 ? names.join(' or ') : `${names.slice(0, -1).join(', ')}, or ${names[names.length - 1]}`);

/**
 * WHOM A SPOKEN COMMAND MEANS, ONE RULE FOR ALL OF THEM (Mike, 2026-12-31: with one person in the house to ask, "it shouldn't matter if
 * I say ask everyone or ask him"). `able`: the people who can be asked; `known`: everybody this account knows, for "has their own login".
 *   a name        that person                       `{ people: [p] }`
 *   everyone      all of them                       `{ people: [...] }`
 *   a name and more  "robin bud": the one person named in it (`peopleInside`); two of them, `{ why: 'which', say }`
 *   nobody named  the only one there is; with more than one, `{ why: 'which', say }`, which asks for a name
 * Else `{ why: 'nobody' | 'unknown' | 'theirs', person? }`. A NAME NOBODY HERE HAS, WITH ONE PERSON TO ASK, IS TAKEN AS THEIRS HEARD
 * WRONG (Mike, 2026-12-31): the screen says whom it asked, and they are asked a question, so a wrong guess costs little. "The nurse" or
 * "my doctor" is not a name heard wrong, and reaches nobody else. PURE.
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
  const inside = peopleInside(name, [...can, ...(known || []).filter((k) => k && !can.some((c) => c.id === k.id))]);
  if (inside.length === 1) return can.includes(inside[0]) ? { people: inside } : { why: 'theirs', person: inside[0] };
  if (inside.length > 1) return { why: 'which', say: `Whom should I ask? Say it again with one name: ${list(inside.map((x) => x.name))}.` };
  const said = plainWords(name);
  return can.length === 1 && said.split(' ').length <= 2 && !SOMEBODY_ELSE.test(said) ? { people: can } : { why: 'unknown' };
}
