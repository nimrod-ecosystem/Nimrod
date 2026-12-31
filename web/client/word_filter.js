// word_filter.js - WHICH WORDS A SCREEN'S WORD GAMES MAY USE (2026-11-23). Data and pure functions, no DOM.
//
// Mike, 2026-11-23, on the word builder's first block list (which kept out coma, dementia and stroke): "Medical terms
// should not be blocked. I would just say block any racial slurs and the like. Have age settings for people that want
// things like swear words blocked." And: "The words we use will be used for multiple things."
//
// So there is ONE list of words that may be held back, in four kinds, read by every word game (today the word builder;
// Spelling and the others as they move to the shared words), and one screen setting that says which kinds are held back:
//
//   slur     ALWAYS held back, at every setting. Racial and ethnic slurs, and slurs about who somebody loves, their
//            gender or a disability. The accept list is built without them (web/tools/word_builder_lists.py reads this
//            block), so they are not even in the site's files as words to play.
//   swear    swearing and insults.                          held back at "everyone" (the default) and "children"
//   sexual   sexual words, and words for sexual violence.    held back at "everyone" (the default) and "children"
//   adult    drugs, weapons, killing and other violence.     held back at "children" only
//
// NOT ON ANY LIST, ON PURPOSE (Mike's ruling): illness, medicine and the body (coma, stroke, dementia, cancer, penis,
// vagina), death and dying (dead, funeral, grave), and ordinary words that have a rude second sense (grave, hang,
// screw, crack). A game cannot tell which sense was meant, and these are everyday words somebody may need.
// A WORD WITH TWO SENSES IS LISTED only when its rude sense is the one most people hear said aloud (pussy, cock, tit,
// rape): the game speaks a bonus word back, and a listener hears the word, not the sense. For the same reason nigg*
// also takes niggle and niggard: said by a synthetic voice, many listeners hear the slur. Spastic stays (a medical word).
//
// HOW A LIST IS READ: a word is on it when it IS one of the words, or STARTS with one marked '*'. A '*' is only used
// where nothing ordinary starts the same way (arse* would take arsenal and arsenic; psycho* would take psychology), and
// each one was checked against the accept list (web/tools/test_word_builder_lists.py).
//
// THE SETTING lives on the screen's own settings (the same document as "Lesson topics", lessons.js
// PROFILE_SETTINGS_KEY), on the This screen tab, because a word a game says aloud is heard by whoever is in the room,
// not only by whoever's profile is on the screen.
//
// AND PER PERSON (2026-12-23). Mike: "I would think the default would be per user, not per screen ... you would put this is a
// kid on that user." So a person can have a choice of their own, on their own row (`input-bindings`, the person level of every
// screen's settings): "This is a kid" (`kid`), which is "children", or a level picked for them (`wordLevel`, which wins over it:
// a teenager may be "everyone"). `personWordLevel` reads them. A person with neither follows the screen, as before. A screen may
// have a stricter choice of its own (row 2.913), which holds for everybody on it.
// WITH MORE THAN ONE PERSON PLAYING HERE (the screen's person and the Players tab's), the strictest counts: a kid picked to play
// on a grown-up's screen brings their own choice with them.
// WHAT IT IS NOT: a lock. Somebody who can open the menu can change it.

export const WORD_LEVEL_KEY = 'wordLevel';
export const WORD_LEVELS = Object.freeze(['adults', 'everyone', 'children']);
// THE DEFAULT: "adults" (every word but slurs). Mike, 2026-11-24: "Adults by default". Code had guessed "everyone" (a
// bonus word is said aloud to the room) and put it to him; his own words from the start were "for people that want
// things like swear words blocked", which is a choice somebody makes, not the default. A screen in a room with
// children picks "No swearing or sexual words" or "children" on This screen.
export const DEFAULT_WORD_LEVEL = 'adults';

const HELD = Object.freeze({
  adults: Object.freeze(['slur']),
  everyone: Object.freeze(['slur', 'swear', 'sexual']),
  children: Object.freeze(['slur', 'swear', 'sexual', 'adult']),
});

// The lists. web/tools/word_builder_lists.py reads the `slur` block from this file by its name, so keep the shape:
// a name, a colon, a template string of words separated by spaces.
const LISTS = {
  slur: `
abo abos beaner beaners blackamoor* boche boches bohunk* chink chinks chinky coolie* cooly coon coons cripple cripples dago dagoes dagos darkey* darkie* darky dyke dykes dykey fag fags faggot* faggy fagot*
golliwog* gollywog* gook gooks greaseball* gyp gypper* gypped gypping gyps gypster* halfbreed* hebe hebes homo homos honkey* honkie* honky injun injuns jap japs jigaboo* kaffir* kafir* kike* kraut* lesbo* lez lezz* mick micks midget* mongolism* mongoloid* mulatto* nance nances
negro negroes negroid negroids nigg* octoroon* ofay* paki pakis peckerwood* picaninn* piccaninn* pickaninn* poof* poove* polack* quadroon* raghead* redskin* retard retards retarded sambo* shegetz* sheenie sheenies sheeny shiksa* shikse* spaz*
spic spick spicks spics spik spiks squaw squaws towelhead* trannie* tranny* wetback* whitey* wog wogs wop wops yid yids
`,
  swear: `
arse arses arsehole* ass asses asshole* bastard* bitch* bollock* bugger* bullshit* crap craps crapped crappy cunt*
damn damned damning damns dammit dick dicks dickhead* douche* dumbass* feck fecking fuck* goddam* hell hells
idiot* imbecil* jackass* moron* piss* psycho psychos scumbag* shit* skank* tosser* turd* twat* wank* whore* slut*
bimbo*
`,
  sexual: `
boner* boob boobs booby boobies clit clits cock cocks cum dildo* erotic* horny hooker* incest* lust lusts lusted
lustful lusty molest* orgasm* orgies orgy paedo* pecker* pedo pedos pedophil* porn* pube pubes pussy* rape raped
rapes raping rapist* schlong* seduc* sex sexed sexier sexiest sexing sexual* sexy smut* tit tits titties titty
`,
  adult: `
assassin* behead* bomb bombs bombed bombing bomber bombers bullet bullets cannabis cocaine corpse* decapitat* drug drugs
drugged genocide* grenade* gun guns gunfire gunman gunmen gunshot* heroin hitler* homicide* hostage* junkie junkies kush kill kills killed killer killers killing killings
marijuana massacre* meth murder* nazi* noose* opium pistol* rifle rifles shoot shooter* shooting shootings shoots
shotgun* slaughter* stab stabbed stabbing stabs strangl* suicide* terroris* tortur* uzi uzis weapon*
`,
};

function parse(text) {
  const exact = new Set();
  const starts = [];
  for (const w of String(text).split(/\s+/).filter(Boolean)) {
    if (w.endsWith('*')) starts.push(w.slice(0, -1)); else exact.add(w);
  }
  return Object.freeze({ exact, starts: Object.freeze(starts) });
}
const PARSED = Object.freeze(Object.fromEntries(Object.entries(LISTS).map(([k, v]) => [k, parse(v)])));
export const KINDS = Object.freeze(Object.keys(LISTS));

// WORDS A RESEARCH PACK MARKED (2026-11-24, note GN: the `content` column). A word in the words packs with `content: ['swear']`
// is held back as a listed one is, without anybody editing the lists above. Filled by shared_words.js as the packs arrive;
// the lists are read first, so a pack can add a kind to a word but never take one away.
const NOTED = new Map();
/** Mark `word` as `kind` (one of KINDS) because a research pack said so. Returns true when it was taken. */
export function noteContent(word, kind) {
  const w = String(word == null ? '' : word).toLowerCase().trim();
  if (!w || !KINDS.includes(kind)) return false;
  const was = NOTED.get(w);
  // A word marked twice keeps the stronger kind (the one held back at more settings).
  if (!was || KINDS.indexOf(kind) < KINDS.indexOf(was)) NOTED.set(w, kind);
  return true;
}
export function forgetNotedContentForTest() { NOTED.clear(); }

/** Which kind a word is ('slur', 'swear', 'sexual', 'adult'), or null for an ordinary word. The lists, then what a pack marked. */
export function kindOf(word) {
  const w = String(word == null ? '' : word).toLowerCase();
  if (!w) return null;
  for (const k of KINDS) {
    const p = PARSED[k];
    if (p.exact.has(w) || p.starts.some((s) => w.startsWith(s))) return k;
  }
  return NOTED.get(w) || null;
}

/**
 * Is an item marked with these kinds held back on a screen at `level`? The research packs' `content` column (a fact about a
 * massacre is `adult`), read with the same screen row as the words, so one setting covers everything a screen says. PURE.
 */
export function contentHeld(kinds, level = DEFAULT_WORD_LEVEL) {
  const list = (Array.isArray(kinds) ? kinds : kinds ? [kinds] : []).filter((k) => KINDS.includes(k));
  if (!list.length) return false;
  const held = HELD[WORD_LEVELS.includes(level) ? level : DEFAULT_WORD_LEVEL];
  return list.some((k) => held.includes(k));
}

/** A stored value as one of WORD_LEVELS; anything else (absent, old, hand-edited) is the default. PURE. */
export function wordLevelFrom(values) {
  const raw = values && values[WORD_LEVEL_KEY];
  return WORD_LEVELS.includes(raw) ? raw : DEFAULT_WORD_LEVEL;
}

/** Marks somebody as a kid, on their own row. */
export const KID_KEY = 'kid';
/** One person's own choice from their row, or null: they have none, and follow the screen. PURE. */
export function personWordLevel(row) {
  const raw = row && row[WORD_LEVEL_KEY];
  return WORD_LEVELS.includes(raw) ? raw : row && row[KID_KEY] === true ? 'children' : null;
}
/** What the games may use for the people playing: each one's own choice and the screen's; the strictest of them. PURE.
 *  (row 2.913, 2026-12-31) The screen's counts beside a person's own, where a person's used to replace it: a word a game says
 *  aloud is heard by the whole room, and a screen nobody set is 'adults', which holds nothing back. */
export function wordLevelFor(screen, rows = []) {
  const all = [screen, ...rows.map((r) => personWordLevel(r) || screen)];
  return all.reduce((a, b) => (WORD_LEVELS.indexOf(b) > WORD_LEVELS.indexOf(a) ? b : a));
}

/** true when a game on a screen at `level` must not use `word` (ask for it, accept it, or say it). PURE. */
export function heldBack(word, level = DEFAULT_WORD_LEVEL) {
  const k = kindOf(word);
  if (!k) return false;
  const held = HELD[WORD_LEVELS.includes(level) ? level : DEFAULT_WORD_LEVEL];
  return held.includes(k);
}

/** The words a game at `level` may use, in their order. PURE. */
export function allowedWords(words, level = DEFAULT_WORD_LEVEL) {
  return (words || []).filter((w) => !heldBack(w, level));
}

/** The screen's settings row, written to the same document as "Lesson topics" (This screen tab). */
export const WORD_LEVEL_FIELD = Object.freeze({
  key: WORD_LEVEL_KEY, label: 'Words the games may use', kind: 'choice', default: DEFAULT_WORD_LEVEL, level: 'standard',
  options: [
    { value: 'adults', label: 'Every word but slurs (adults)' },
    { value: 'everyone', label: 'No swearing or sexual words' },
    { value: 'children', label: 'Also none about drugs, weapons or violence (children)' },
  ],
  note: 'Slurs are never used. Words about illness, the body and death are ordinary words and always count. '
    + 'The word games and Did you know read this. A person can have their own choice, on the People tab.',
});

/** The same for one person, on their own row (the People tab; a person's card on Your people has the kid row). */
export const PERSON_WORD_FIELDS = Object.freeze([
  Object.freeze({ key: KID_KEY, label: 'This is a kid', kind: 'toggle', default: false, level: 'standard', onLabel: 'Yes', offLabel: 'No',
    note: 'Yes: the games leave out swearing, sexual words, and words about drugs, weapons or violence for them, on every screen of theirs.' }),
  Object.freeze({ key: WORD_LEVEL_KEY, label: 'Words the games may use for them', kind: 'choice', default: '', level: 'standard',
    options: [{ value: '', label: 'The usual: every word but slurs, or the children’s one for a kid' }, ...WORD_LEVEL_FIELD.options],
    note: 'When several people play here, or this screen has a choice of its own, the strictest counts.' }),
]);

/**
 * The live handle a game holds: `{ load, get, subscribe, destroy }`, over the screen's settings document (the shape
 * lessons.js `createQuestMode` has). Without `makeState` (a page with no screen behind it) it is the default, fixed.
 * `who`: the panel's ctx, for the choices of the people playing (`personId`, `personKnown`, `screenPlayers`, `makePersonState`).
 */
export function createWordLevel({ makeState, key = 'settings', who = null } = {}) {
  let state = null;
  try { state = typeof makeState === 'function' ? makeState(key) : null; } catch { state = null; }
  const people = new Map();      // person id -> their row's handle, or null
  const told = new Set();
  const offs = [];
  let dead = false;
  const tell = () => { if (!dead) for (const fn of [...told]) { try { fn(); } catch (err) { console.error('word level: listener', err); } } };
  function open(id) {
    if (people.has(id)) return;
    let h = null;
    try { h = who.makePersonState(id, 'input-bindings') || null; } catch { h = null; }
    people.set(id, h);
    if (!h) return;
    try { offs.push(h.subscribe?.(tell)); } catch { /* read once is still right */ }
    Promise.resolve().then(() => h.load?.()).then(() => { if (dead) return; h.startPolling?.(); tell(); }).catch(() => { /* the screen's choice stands */ });
  }
  // Who is playing now. The screen may not know its person yet, and the players can change, so it is asked each time.
  function rows() {
    if (dead || typeof who?.makePersonState !== 'function') return [];
    const ids = new Set();
    try { if (who.personId) ids.add(who.personId); } catch { /* not known yet */ }
    try { for (const s of who.screenPlayers?.seats?.() || []) if (s?.kind === 'person' && s.id) ids.add(s.id); } catch { /* none picked */ }
    for (const id of ids) open(id);
    return [...ids].map((id) => { try { return people.get(id)?.get?.() || null; } catch { return null; } });
  }
  if (who) {
    try { offs.push(who.personKnown?.subscribe?.(() => { rows(); tell(); })); } catch { /* asked at the next get */ }
    try { offs.push(who.screenPlayers?.subscribe?.(() => { rows(); tell(); })); } catch { /* the same */ }
  }
  return {
    // Loaded once, then kept current the way Lesson topics is (lessons.js createQuestMode's startPolling), so a change in
    // the menu reaches a game already open at its next set.
    load: async () => {
      try { await state?.load?.(); } catch { /* the default stands */ }
      try { state?.startPolling?.(); } catch { /* read once is still right */ }
      rows();
    },
    get: () => {
      let screen = DEFAULT_WORD_LEVEL;
      try { screen = wordLevelFrom(state?.get?.() || {}); } catch { /* the default */ }
      return wordLevelFor(screen, rows());
    },
    subscribe: (fn) => {
      told.add(fn);
      let off = null;
      try { off = state?.subscribe?.(fn); } catch { off = null; }
      return () => { told.delete(fn); try { off?.(); } catch { /* gone */ } };
    },
    destroy: () => {
      dead = true;
      told.clear();
      for (const f of [() => state?.destroy?.(), ...offs, ...[...people.values()].map((h) => () => h?.destroy?.())]) { try { f?.(); } catch { /* gone */ } }
    },
  };
}
