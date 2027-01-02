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

/**
 * A name as it SOUNDS, for one written down as other words: "ask her" is how a small model may write "Esker" (a made-up
 * name; Mike, 2027-01-01: two computers did not take "ask <name> about do not disturb", which came out as "ask ask her about ..."). Words are
 * run together, letters that share a sound become one, an "h" inside is dropped, and (`loose`) every vowel is the same. Equal or not: no
 * score, so nothing to tune. English spelling, so a rough stand-in. PURE.
 */
export function soundOf(text, loose = true) {
  const word = (w) => {
    let s = w.replace(/'/g, '').replace(/^kn/, 'n').replace(/^wr/, 'r').replace(/^x/, 's').replace(/^y(?=[aeiou])/, 'Y');
    if (s.length > 3) s = s.replace(/([^aeiou])e$/, '$1');
    return s.replace(/sch/g, 'sk').replace(/tch/g, 'C').replace(/ch(?=[rl])/g, 'k').replace(/ch/g, 'C').replace(/sh/g, 'S').replace(/th/g, 'T').replace(/ph/g, 'f')
      .replace(/(?!^)gh/g, '').replace(/wh/g, 'w').replace(/ck/g, 'k').replace(/qu/g, 'kw').replace(/c(?=[eiy])/g, 's').replace(/[cq]/g, 'k').replace(/x/g, 'ks').replace(/z/g, 's');
  };
  const s = plainWords(text).split(' ').map(word).join('').replace(/(?!^)h/g, '').replace(/ee|e[iy]|y/g, 'i');
  return (loose ? s.replace(/[aeiou]+/g, 'a') : s).replace(/(.)\1+/g, '$1');
}
const startsWithVowel = (w) => /^[aeiou]/.test(w);
// After "her" or "his", these do not say whose: "ask her about", and what "about" is heard as. Anything else does ("her teacher").
const LINK = /^(?:about|a|boat|bout|bud|but|if|for|whether|and|or|to|that|the|do)$/;

/**
 * The people whose name SOUNDS like words in `words` (a list). Three consonants or more in the name once the vowels are all one, as "Lee", "Lou",
 * and "Leah" are not one person; a shorter name only when everything heard is that name spelled another way ("Cate", "Kate").
 * ONE WORD THAT STARTS WITH ANOTHER VOWEL IS ANOTHER NAME ("Ember" is not "Amber"), unless it starts with "ask", which no name here does and
 * the command does. PURE.
 */
function peopleSounding(words, people) {
  const all = words.join(' '), long = (s) => s.replace(/a/g, '').length >= 3, noR = (s) => s.replace(/ar$/, 'a');
  const first = (n) => words.length > 1 || /^ask/.test(all) || !startsWithVowel(all) || n[0] === all[0];
  const fits = (n) => {
    const name = soundOf(n);
    if (n.length >= 3 && all.length >= 3 && words.length === 1 && soundOf(n, false) === soundOf(all, false)) return true;
    if (!long(name)) return false;
    // All of it, and then an "r" at the end that many people do not say may be missing ("ask a").
    if (first(n) && noR(name) === noR(soundOf(all))) return true;
    for (let i = 0; i < words.length; i += 1) for (let k = 1; k <= 3 && i + k <= words.length; k += 1) {
      const part = words.slice(i, i + k), next = words[i + k];
      if (/^(?:her|his|my|our|their|your)$/.test(part[k - 1]) && next && !LINK.test(next)) continue;      // "ask her teacher"
      if (k === 1 && startsWithVowel(part[0]) && part[0][0] !== n[0] && !/^ask/.test(part[0])) continue;
      if (soundOf(part.join(' ')) === name) return true;
    }
    return false;
  };
  return words.length ? people.filter((p) => [plainWords(p.name), plainWords(p.name).split(' ')[0]].some((n) => n && fits(n))) : [];
}

/** "Ask" written down twice, the first one wrong: "as ask her", "asked ask her". The second may be the start of a name. PURE. */
export const askTwice = (t) => t.replace(/^(?:as|asks|asked|task) (?=ask)/, 'ask ');

const NOT_THEM = /\b(?:nurse|doctor|aide|helper|carer|caregiver|mom|mum|mommy|dad|daddy|mother|father|grandma|grandpa|police|friend|sister|brother|wife|husband|boss|dog|cat)\b|\w's? \w*(?:room|screen|house)\b/;

/**
 * Everybody whose name stands INSIDE what was heard, with something else beside it: "robin bud" is "robin about" heard wrong (Mike,
 * 2026-12-31: told it did not know who that was, he had to ask six times). Whole words first; only with none, a word a letter or two off.
 * Nobody for "robin's nurse", who is somebody else. `sounding`: the people whose name may also be what other words SOUND like (`soundOf`).
 * Only for words that stand where a name does, never a whole sentence: "ask her about ..." is often just that. PURE.
 */
export function peopleInside(said, people, sounding = []) {
  const t = plainWords(said);
  if (!t || NOT_THEM.test(t)) return [];
  const list = (Array.isArray(people) ? people : []).filter((p) => p && p.id && plainWords(p.name));
  // A whole name first, and its words are used up: "robin hill" is not the other Robin too.
  const whole = list.filter((p) => ` ${t} `.includes(` ${plainWords(p.name)} `)), used = new Set(whole.flatMap((p) => plainWords(p.name).split(' ')));
  const heard = t.split(' ').filter((w) => !used.has(w));
  const exact = [...whole, ...list.filter((p) => !whole.includes(p) && heard.includes(plainWords(p.name).split(' ')[0]))];
  if (sounding.length) {
    // "Ask her and Lee" is two people, so the words left over are listened to as well.
    const taken = new Set(exact.map((p) => plainWords(p.name).split(' ')[0])), like = peopleSounding(heard.filter((w) => !taken.has(w)), list.filter((p) => !exact.includes(p) && sounding.some((x) => x?.id === p.id)));
    if (like.length) return [...exact, ...like];
  }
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
 *   sounds like one  "ask her": Esker, when only that name sounds like it; two of them, as above
 *   nobody named  the only one there is; with more than one, `{ why: 'which', say }`, which asks for a name
 * Else `{ why: 'nobody' | 'unknown' | 'theirs', person? }`. A NAME NOBODY HERE HAS, WITH ONE PERSON TO ASK, IS TAKEN AS THEIRS HEARD
 * WRONG (Mike, 2026-12-31): the screen says whom it asked, and they are asked a question, so a wrong guess costs little. "The nurse" or
 * "my doctor" is not a name heard wrong, and reaches nobody else. `sounding`: whose names may be listened for by sound (not the screen's own
 * person, who would not ask themselves). PURE.
 */
export function whoIsMeant(name, able, known = able, sounding = [...(able || []), ...(known || [])]) {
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
  const inside = peopleInside(name, [...can, ...(known || []).filter((k) => k && !can.some((c) => c.id === k.id))], sounding || []);
  if (inside.length === 1) return can.includes(inside[0]) ? { people: inside } : { why: 'theirs', person: inside[0] };
  if (inside.length > 1) return { why: 'which', say: `Whom should I ask? Say it again with one name: ${list(inside.map((x) => x.name))}.` };
  const said = plainWords(name);
  // "Ask, ask her": nobody's name sounds like it, so it was "ask" said twice.
  if (/^ask /.test(said) && isAnyone(said.slice(4))) return whoIsMeant(said.slice(4), able, known);
  return can.length === 1 && said.split(' ').length <= 2 && !SOMEBODY_ELSE.test(said) ? { people: can } : { why: 'unknown' };
}
