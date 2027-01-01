// player_classes.js — THE CLASSES SOMEBODY CAN BE: a knight, a bard, a scout, a healer, a wizard, or none (row 2.890, beta). Data and plain functions only.
//
// Mike, 2026-12-30: "make it so, okay, this follows me no matter what game I play ... you can switch it within the module", and "some random module here or
// there has like, okay, well, the wizard has this button".
//
// Checked first (register.py --find class, character, wizard; the repo): nothing had one. A person's look, difficulty, and reading aloud are already kept on
// the person, and this goes the same way: on their avatar's row, because it is who they are in a game, and every game with players reads that row already
// (avatar_display.js). person_class.js reads and keeps it.
//
// NOBODY HAS TO HAVE ONE, and nobody is asked. WHAT A CLASS IS WORTH IS EACH GAME'S OWN TO SAY, as with hearts: here is only who they are. RULE FOR A GAME:
// nothing anybody needs is only for one class. A class gives a different button, or a little help, and somebody with none can do everything.
// OUR OWN WORDS, and none from a published game's rules. FIVE, argued: enough that four players can each be something else, few enough for one switch.
export const PLAYS_AS = 'playsAs';      // the key on the avatar's row
export const CLASSES = Object.freeze([
  { id: 'knight', name: 'Knight', about: 'Brave, and good with a shield.', carries: 'a wooden sword' },
  { id: 'bard', name: 'Bard', about: 'Good at talking to anybody.', carries: 'a lute' },
  { id: 'scout', name: 'Scout', about: 'Notices things, and has careful hands.', carries: 'a lantern' },
  { id: 'healer', name: 'Healer', about: 'Kind, and good at looking after people.', carries: 'a full satchel' },
  { id: 'wizard', name: 'Wizard', about: 'Knows some magic. Most of it works.', carries: 'a wand' },
].map(Object.freeze));
export const classOf = (id) => CLASSES.find((c) => c.id === id) || null;
/** The class on somebody's avatar row, or ''. Anything that is not one of ours is none. PURE. */
export const classIn = (row) => classOf(row?.[PLAYS_AS])?.id || '';
/** "a wizard", or '' for none. */
export const aClass = (id) => { const c = classOf(id); return c ? `a ${c.name.toLowerCase()}` : ''; };
