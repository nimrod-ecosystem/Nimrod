# Building a game: start from the one-button template

> Copy one file, change three names, add six lines elsewhere, and your game is on a screen.

## The template

`web/client/templates/one_button_game.js` is a whole game, small on purpose: a dot goes round a ring, and one press
while the dot is in the gold gap scores. A miss costs nothing. Its suite, `web/client/dev/one_button_template_test.html`,
proves it still works as the site changes, so what you copy is known to run.

It is on no screen. Nothing on the site imports it, and its suite checks that.

The rule for a game made from it is the template's own: **it plays with one button.** One press, from any input, is the
whole game.

## Make your own

1. Copy the template to `web/client/modules/<your_type>.js`. Change `GAME` (lower case, letters, digits and `_`),
   `TITLE` and `SCORE_LABEL`. The type is saved on people's screens, so it never changes once anybody uses it.
2. `web/client/kiosk.js`: add `import './modules/<your_type>.js';` beside the other games, so a screen can mount it.
3. `web/client/actions.js`, `MODULE_VERBS`: one line, the template's `VERBS` with your type. This is how a switch, a
   key or a spoken "select" reaches your game; without it a switch press reaches nothing.
4. `web/client/modules_catalog.js`: an entry (copy `stackline`'s), so the game is offered to add. Its `group` picks its
   shelf in the library; `web/client/library.js` `MODULE_CATEGORIES` only if it belongs on another one too.
5. `web/client/health.js`: `<your_type>: { idle: true }` if your game comes to rest when nobody plays, so a still game is
   not reported as stalled.
6. Copy the template's suite to `web/client/dev/<your_type>_test.html`: change what it imports, set `FILE` to
   `modules/<your_type>.js` and `ON_A_SCREEN` to `true`. Add the name to `web/client/dev/suite_list.js`.

Then run it: `web/server/.venv/Scripts/python.exe web/tools/run_suite.py <your_type> imports`. With `ON_A_SCREEN` on, it
checks steps 2 to 5 and says which is missing.

**Why step 3 is a separate file, not your module's manifest.** `MODULE_VERBS` is one table on purpose: the input router,
the scanning order and an audit all read it, and the audit is how a communication board nobody's switch could reach was
found once. A
second place for the same fact would be a second place to forget.

## Copy your game, import the rest

What you copy is what makes your game yours: its rules, its drawing, its words. Everything a small game does the same as
every other is imported, so a fix to it reaches your game too:

- **`game_kit.js`**: waiting for Start, every way to press (a click, a touch, Enter, Down, a switch, a word), Escape and
  Back, the motion loop, the sounds, the line of words and the score, hiding and tidying up. `createGameKit` is all of it. A
  game with its own way of pressing can take only the pieces it wants (`createGameLoop`, `gameClock`, `reducedMotionOf`,
  `readSettings`).
- **Buttons**: class `gs-btn` for Start, `gs-btn gs-small` or `n-btn is-game` for the others. Size, colour and focus ring
  are done.
- **Choices said aloud**: while your game is the one in front, a choice on it can be said by its label or the words on it
  (`spoken_choices.js`). A choice that is only a picture gives its words with `data-say="left"`, or `"left|west"` for two.
  A game that listens for a list of words (`speech/grammar`, in `input_speech.js`) adds `several: true` to take a run of
  them said in one breath, "right, left, right"; it gets them whole and uses them one after another.
- **Somebody to talk to**: `conversation.js` has who says what, the things to say back, what is remembered, and saving, and it
  draws nothing. Write the talk as a `.yarn` file (`conversations/jack.yarn` is one) and read it with `conversation_yarn.js`.
- **Anything else**: `web/server/register.py --find <words>` says whether it is already built. `test_one_version.py` points
  out a new copy of a part that exists.

## The house rules, which the template already follows

Keep them in your game. Each is argued in the file named.

- **One press, any input.** A switch's select, Enter or Down with the panel focused, a click or touch anywhere on it, and
  an on-screen button. Not Space: that is the screen's own Pause / Play.
- **It waits for Start, saying nothing** (`game_start.js`). A game that starts by itself talks to an empty room.
- **No sound before the first press, and every sound through the screen's audio bus** (`game_tones.js`,
  `audio_bus.js`), or it plays over a call.
- **A game nobody is playing comes to rest** after a while with no press, and the next press only wakes it. Something that
  starts on its own has to end on its own; nobody may be there to stop it.
- **Nothing blocks.** A paused or waiting game is a still picture, never a screen only an answer can leave.
- **Reduced motion is honoured.** The template steps its dot instead of gliding it; the movement is the game, so it is not
  removed.
- **Every number somebody might want different is a setting**, declared as data in the manifest, durations in
  milliseconds with keys ending `Ms` (`settings_audit.js` refuses others).
- **Theme roles only in the CSS** (`var(--text)`, `var(--accent)` and so on), so every theme and its contrast checks
  apply.
- **A module talks to the world only through `ctx`** (`module.js`): its mount, its bus, its state.

## Documenting it

Add `docs/modules/<your_type>.md` from `_TEMPLATE.md`.
