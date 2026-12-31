// nimrod_guide_data.js — NIMROD, THE GUIDE, AS DATA: a choose-your-own-adventure tree, and the pure
// functions that walk it. The module that draws it is modules/nimrod.js; the suite that checks it
// is dev/nimrod_guide_test.html. Nothing in here touches a page.
//
// Mike, 2026-10-02: *"It should probably be like a choose your own adventure. Hover over anything and
// Nimrod tells you what it does ... Nimrod being a new module that would pretty much be our equivalent of
// a help/wiki. Have him there to suggest things for you to do. Kind of like an NPC ... The rest of the
// choices throughout the whole Nimrod module should mostly be decision trees like that. Each choice you
// select gives you information and choices. You should be able to go backwards however much you want.
// Maybe have an optional view of it like a file tree that is on by default."*
//
// *** THE SHAPE. *** A node is { id, title, say, choices, acts? }:
//   say       what he says on arriving (read aloud through the output bus when the module's Read aloud
//             setting is on). Plain words; never "her screen", never a person's name (site copy rule).
//   choices   [{ key, label, to }] — every node has at least one, and every `to` is a node (the suite
//             checks both: "each choice you select gives you information and choices"). A choice may
//             point back up the tree ("Back to the start"); the walk is a history, so that is fine.
//   acts      what he can DO from here, each a button: open a settings tab, show a settings page, open
//             the switch list... `auto: true` runs it on arriving FORWARD (never on Back, so walking
//             back does not re-open things). Only `settings-page` acts are auto anywhere: they show a page
//             in the settings PANEL beside him, which takes nothing from anybody. Opening the settings
//             MENU (`menu-tab`) is never automatic, because the open menu takes the switch scan — a
//             switch user walking his choices would find the scan taken from under them.
//
// *** THE TOP OF THE TREE IS MIKE'S, IN HIS ORDER, with game/learning mode moved to A as he suggested
// ("This one should probably be moved up to A"). *** His opening offered A device, B theme, C album, D
// other modules; his second list (under "other modules") offered module, dashboard, scene, editing a
// module, AI, then game/learning mode. "Moved up to A" is read here BOTH ways, since both are cheap and
// either could be what he meant: game/learning is A in the opening AND A in the "other modules" list.
//
// *** 2026-10-03: THE PHOTO ALBUM LEAVES THE OPENING; SETTING UP YOUR AI TAKES ITS PLACE. *** Mike: "Now that
// photos aren't on the first dashboard. Setting that up shouldn't be one of the initial options. It should
// change to setting up your guide/AI." So D is "Set up your guide / AI" (a short flow: name, how it talks,
// connect it, say hello, you're set), and E is the thing he wants to do now, "Walk the site with your AI and
// take notes". WHERE THE ALBUM WENT, argued: FOR a "Pictures" entry under Devices or a new "Add things" node --
// neither exists, and a new node only to hold one choice is a level nobody needed. FOR "See some other
// modules" (chosen): it already says "pictures" first among the modules there, it is where somebody looking
// for something not on the first dashboard goes, and the album keeps its two children unchanged.
// WHY THE NOTES WALK IS IN THE OPENING AND NOT ONLY UNDER THE AI: it is the reason he is setting the AI up,
// and anybody trying the site out (a tester, a relative) has notes to give. Against: six choices, not five.
//
// *** THE AI SEAM (Mike: "The Nimrod module should probably be the AI module. You wire up whatever AI you
// want"). *** Not built. What IS built is the place it goes: `wordsFor(node, { source })` asks `source`
// first and falls back to the node's own words, so an AI that answers later replaces the words without
// the tree, the module or the suite changing. A source that throws, returns nothing or takes longer than
// it is allowed falls back too — a guide that waits on a model is a guide that says nothing.

// The ids the walk starts from, and what Back-to-the-start means.
export const GUIDE_ROOT = 'hello';

// Topics the guide SAYS on its bus. Written out (actions.js's habit: this file imports nothing it does not
// need) and checked against their owners by the suite.
export const GUIDE_TOPICS = Object.freeze({
  menuTab: 'menu/tab',                     // actions.js MENU_TAB_TOPIC: the settings menu, on a tab
  settingsPage: 'settings-module/open',    // modules/settings.js SETTINGS_OPEN_TOPIC: the settings PANEL, on a page
  switchModule: 'shell/switch-module',     // actions.js SWITCH_MODULE_TOPIC: the switch list
  host: 'shell/host',                      // shell_verbs.js SHELL_HOST: Home's own buttons (picker, examples...)
  dashboardGo: 'dashboard/go',             // dashboards.js DASHBOARD_GO_TOPIC: a ready-made dashboard
  gameMode: 'nimrod/game-mode',            // what a game-mode act says (unlocks.js's hook in modules/nimrod.js sets the mode)
  info: 'nimrod/info',                     // what the pointer or the scan is on, explained (hover_info.js)
  // HEARD, not said: "open your notes" from anywhere on the screen (a host's hotkey or bar button publishes
  // it; modules/nimrod.js opens its notes view). Payload: { open?: true, via?: 'key'|'bar'|... }.
  notes: 'nimrod/notes',
});
// The verbs a switch drives him with (actions.js MODULE_VERBS line, given to the coordinator).
export const GUIDE_VERB_TOPICS = Object.freeze({
  next: 'nimrod/next', prev: 'nimrod/prev', select: 'nimrod/select', back: 'nimrod/back',
});

// What an act may be. A closed set, so the suite can say an act is wrong rather than a press doing nothing.
export const ACT_KINDS = Object.freeze(['menu-tab', 'settings-page', 'switch', 'host', 'tutorial', 'link', 'game-mode', 'guide']);
// A `guide` act is one of his OWN views, not a message on the bus: `do` says which (modules/nimrod.js).
// 'wrap' (2026-10-07, row 2.54): wrap up a walkthrough (walkthrough_wrap.js). 'walkstart': mark where a walkthrough
// starts, so the wrap-up can offer "since you started" (nothing is sent; it only keeps the time on the person's record).
export const GUIDE_DOS = Object.freeze(['talk', 'notes', 'wrap', 'walkstart']);
// *** A NODE MAY CARRY A FORM (2026-10-03, "Set up your guide / AI"). *** `form` names what modules/nimrod.js
// draws between his words and the choices. A choice with `keep: true` keeps what is in the form as it goes on
// ("Next"); a choice without it ("Skip this step") goes on and keeps nothing. Every step can be skipped, and
// a form sends nothing anywhere by being shown: only its own buttons (Look for Ollama, Say hello) do.
export const FORM_KINDS = Object.freeze(['ai-name', 'ai-persona', 'ai-connect', 'ai-origins', 'ai-hello']);
// The settings PANEL's own pages (modules/settings.js). `type:<module>` = that module's settings page.
// 'sc-game' is the "Nimrod Game" page (unlocks.js draws it; modules/settings.js lists it).
export const SETTINGS_PAGES = Object.freeze(['sc-theme', 'sc-mode', 'sc-device', 'sc-game']);
// The modes (unlocks.js reads this list: one list, two files).
export const GAME_MODES = Object.freeze(['game', 'sandbox', 'learning', 'learning-off']);  // What a game-mode act sets: game on / off (sandbox), learning on / off (unlocks.js GAME_ACTS).
// *** MIKE'S WORDS, KEPT EXACT IN MEANING: "When introducing points say that they have no real world value and
// we do not sell any form of coins or other microtransactions." *** One sentence, said wherever points are
// introduced (node A, the points node, the Nimrod Game page); the suites check it is present verbatim.
export const POINTS_DISCLAIMER = 'Points have no real-world value, and we do not sell any form of coins or other microtransactions.';

// ---------------------------------------------------------------------------------------------------
// THE DEVICES, as data: shared by the guide's "Set up a device" branch and the devices module, so the two
// can never describe the same thing differently. `tab`: the settings menu's tab it lives on, if any.
// `href`: the page that sets it up (opened in a new tab: a screen nobody is at must not navigate away).
// ---------------------------------------------------------------------------------------------------
export const DEVICE_KINDS = Object.freeze([
  Object.freeze({ id: 'voice', label: 'Voice commands', lead: 'Say “computer please”, wait, then say what you want.',
    say: 'You can talk to the screen. Say “computer please”, then a command: “next”, “go home”, “play music”. '
      + 'Every command it knows is listed on the voice commands page. Listening is off until somebody turns it '
      + 'on in the settings menu, and the screen shows when it is listening.',
    tab: 'voice', href: '/voice_commands.html', hrefLabel: 'Every voice command' }),
  Object.freeze({ id: 'tracking', label: 'Tracking', lead: 'Your head, your eyes, a face gesture or a marker, as a pointer.',
    say: 'Tracking lets a movement be the pointer: a head, a gaze, a face gesture, or a marker somebody wears. '
      + 'Each one is calibrated once, on the Devices tab of My dashboards, and then works on every screen.',
    tab: 'devices', href: '/home.html', hrefLabel: 'My dashboards: Devices' }),
  Object.freeze({ id: 'keys', label: 'Mouse, keyboard and switches', lead: 'Which key, button or switch does what.',
    say: 'A mouse and a keyboard work as they always do. A switch, a game controller or any key can be given a '
      + 'job: next, back, select, or one of yours. Bindings belong to the person, so they follow you to every '
      + 'screen. Set them up on the Devices tab of My dashboards. The settings menu’s Devices tab shows what '
      + 'each one does right now.',
    tab: 'devices', href: '/home.html', hrefLabel: 'My dashboards: Devices' }),
  // (row 2.443) The Nimrod controllers (the dual buttons, the Dial): set up over the USB cable, add_device.html.
  Object.freeze({ id: 'controllers', label: 'Buttons and dials', lead: 'A Nimrod controller, set up over its USB cable.',
    say: 'A Nimrod controller, like the Yes and No buttons or the Dial, is set up from a computer. Plug it in with its '
      + 'USB cable, open the add a device page, choose your Wi-Fi and type its password. The page adds it to your account, '
      + 'and then you choose on the device whose screens it works on. The buttons also work on their own, with no Wi-Fi.',
    tab: null, href: '/add_device.html', hrefLabel: 'Add a device over USB' }),
  Object.freeze({ id: 'phones', label: 'Phones', lead: 'A phone as a microphone, a remote, or for a call.',
    say: 'A phone can be the microphone in the room. A phone close by often hears far better than a microphone across the '
      + 'room. A phone can also control a screen from somewhere else, or call it. None of that needs an app. It is a web page.',
    tab: null, href: '/phone_mic.html', hrefLabel: 'Use this phone as a microphone' }),
  Object.freeze({ id: 'computers', label: 'Computers, and screens in other rooms', lead: 'Another screen, set up from here.',
    say: 'Some screens have nobody signed in, like one in another room. To set one up, the screen shows a code '
      + 'and you type that code here. After that it comes back by itself whenever it restarts.',
    tab: null, href: '/pair.html', hrefLabel: 'Set up a screen somewhere else' }),
]);

const devNode = (d) => ({
  id: `dev-${d.id}`, title: d.label, say: d.say,
  choices: [
    { key: 'A', label: 'Another kind of device', to: 'devices' },
    { key: 'B', label: 'Back to the start', to: GUIDE_ROOT },
  ],
  acts: [
    ...(d.tab ? [{ kind: 'menu-tab', tab: d.tab, label: 'Open the settings menu on Devices' }] : []),
    { kind: 'link', href: d.href, label: d.hrefLabel },
  ],
});

// ---------------------------------------------------------------------------------------------------
// THE TREE.
// ---------------------------------------------------------------------------------------------------
const BACK_TO_START = { label: 'Back to the start', to: GUIDE_ROOT };
const withKeys = (choices) => choices.map((c, i) => ({ key: String.fromCharCode(65 + i), ...c }));

// Mike's own words, with the four in his order. Only said where it is true (the dashboard the site lands on);
// anywhere else he introduces himself with `INTROS` instead. 2026-10-02 evening: "Profile (I know I said photos
// before. Changing it.)" -- so the first of the four is "your profile" now, not "pictures".
// (Site text second pass 2026-10-13: the rewrite's version of this, row tf08b6022, was not taken - these are Mike's
// own words, checked word for word by nimrod_guide_test, as on 2026-10-10.)
export const LANDING_INTRO = 'Hi, I’m Nimrod. I’m here to show you around and help out whenever you want. '
  + 'This is your default home dashboard. You will be able to modify it however you want. It currently has '
  + 'four modules: your profile, settings, devices, and me, Nimrod. You can feel free to mess around with anything '
  + 'you want as we go through. Would you like to:';

// What he says first, by where he is. A dashboard says which with its guide's `intro` state (dashboards.js
// records seed it); a guide added anywhere else has none and gets the plain one.
export const INTROS = Object.freeze({
  landing: LANDING_INTRO,
  tutorial: 'Hi, I’m Nimrod. This is the tutorial dashboard. I live here with the settings, in the bottom two places, so you can always find us. '
    + 'To find us, say the wake phrase (the words that tell the screen to listen), wait, then say “tutorial”. Or choose it from your dashboards. '
    + 'Everything here is safe to try. Would you like to:',
  plain: 'Hi, I’m Nimrod. I’m here to show you around and help out whenever you want. Point at anything and '
    + 'I will tell you what it does. Would you like to:',
});
export const introFor = (key) => INTROS[key] || INTROS.plain;

const NODES = [
  {
    id: GUIDE_ROOT, title: 'Hi, I’m Nimrod', say: LANDING_INTRO,
    choices: withKeys([
      { label: 'Play it as a game, learn with it, or both', to: 'mode' },
      { label: 'Set up a device', to: 'devices' },
      { label: 'Set your theme, and learn about the settings', to: 'theme' },
      { label: 'Set up your guide / AI', to: 'ai-setup' },
      { label: 'Walk the site with your AI and take notes', to: 'notes-walk' },
      { label: 'See some other modules', to: 'other' },
    ]),
  },

  // ---- A. game or learning mode. The mechanics are unlocks.js; modules/nimrod.js hands `game-mode` acts
  // and every forward step to its hook (a new step pays, once, in game or learning mode). Every node here
  // shows the "Nimrod Game" page in the settings PANEL by itself (a settings-page act, which takes nothing
  // from anybody); if no panel answers, the hook suggests the settings menu or the tutorial — the two acts
  // on `mode` below (Mike: "If it's closed suggest opening it again or going to the tutorial dashboard").
  {
    id: 'mode', title: 'Game and learning',
    say: 'You can use the site as a game, for learning, or both: they are two switches, each on or off. The game '
      + 'puts a scoreboard on your dashboard and gives you points for doing things, starting with this tour. '
      + 'Learning adds a second kind of points, School points, for the tour and your lessons, kept apart from '
      + `the game’s. ${POINTS_DISCLAIMER} With the game on, not everything you can build with is unlocked at the `
      + 'start. That is only for the game’s sake: turning the game off is sandbox mode, and sandbox mode unlocks '
      + 'everything; you can also unlock things one at a time, free or with your points. Nothing already on your '
      + 'screen is ever locked away. The game’s settings open beside me.',
    choices: withKeys([
      { label: 'Turn the game on', to: 'mode-game' },
      { label: 'Turn learning on', to: 'mode-learning' },
      { label: 'Sandbox: game off, everything unlocked', to: 'mode-sandbox' },
      { label: 'What are points for?', to: 'points' },
      BACK_TO_START,
    ]),
    acts: [
      { kind: 'settings-page', page: 'sc-game', label: 'Show the game settings', auto: true },
      { kind: 'menu-tab', tab: 'screen', label: 'Open the settings menu (This screen: Nimrod Game)' },
      { kind: 'tutorial', label: 'Go to the tutorial dashboard' },
    ],
  },
  {
    id: 'mode-game', title: 'The game',
    say: 'With the game on you earn game points for what you do here, this tour included. Each new step pays once. A '
      + '“Nimrod Game” card on the scoreboard keeps the score. The things you can build with unlock as you go. That is '
      + 'only for the game. Sandbox mode (the game turned off) or a single unlock opens anything sooner. With learning '
      + 'off, every point you earn is a game point. Press Turn the game on to begin.',
    choices: withKeys([
      { label: 'Learning too', to: 'mode-learning' },
      { label: 'Sandbox instead', to: 'mode-sandbox' },
      { label: 'What are points for?', to: 'points' },
      BACK_TO_START,
    ]),
    acts: [
      { kind: 'settings-page', page: 'sc-game', label: 'Show the game settings', auto: true },
      { kind: 'game-mode', mode: 'game', label: 'Turn the game on' },
    ],
  },
  {
    id: 'mode-learning', title: 'Learning',
    say: 'Learning adds a second kind of points. With it on, the tour and the lessons pay School points. They are kept apart '
      + 'from the game points, and the scoreboard shows both. It works with the game on or off. In sandbox (the game '
      + 'turned off) you still earn School points, and nothing is locked. Lesson topics can open as you go (Quest) or all '
      + 'at once. That is a separate setting, on the settings panel’s Lesson topics page.',
    choices: withKeys([
      { label: 'The game too', to: 'mode-game' },
      { label: 'What are points for?', to: 'points' },
      BACK_TO_START,
    ]),
    acts: [
      { kind: 'settings-page', page: 'sc-game', label: 'Show the game settings', auto: true },
      { kind: 'game-mode', mode: 'learning', label: 'Turn learning on' },
      { kind: 'game-mode', mode: 'learning-off', label: 'Turn learning off' },
      { kind: 'settings-page', page: 'sc-mode', label: 'Show the lesson-topic setting' },
    ],
  },
  {
    id: 'mode-sandbox', title: 'Sandbox',
    say: 'Sandbox is the game turned off: everything you can build with is unlocked. Games still pay points as '
      + 'they always have; the tour pays only when the game or learning is on. If learning is on it keeps working '
      + 'in sandbox. Nothing you have already unlocked is lost if you turn the game back on.',
    choices: withKeys([
      { label: 'Turn the game on', to: 'mode-game' },
      BACK_TO_START,
    ]),
    acts: [
      { kind: 'settings-page', page: 'sc-game', label: 'Show the game settings', auto: true },
      { kind: 'game-mode', mode: 'sandbox', label: 'Turn the game off (sandbox)' },
    ],
  },
  {
    id: 'points', title: 'Points',
    say: `Points keep score of what you do: a game finished, a lesson watched, a step of this tour. ${POINTS_DISCLAIMER} `
      + 'They cannot be bought, sold or cashed in. With the game on they unlock things to build with, and the scoreboard '
      + 'shows them. With learning on, the tour and lessons pay School points. That is a second kind of points, kept '
      + 'apart from the game points. With learning off, every point is a game point.',
    choices: withKeys([
      { label: 'The game', to: 'mode-game' },
      { label: 'Learning', to: 'mode-learning' },
      BACK_TO_START,
    ]),
  },

  // ---- B. devices ---------------------------------------------------------------------------------
  {
    id: 'devices', title: 'Set up a device',
    say: 'A device is anything you use to tell the screen what to do, or that it talks through. The devices '
      + 'panel lists them too. Which kind?',
    choices: withKeys([
      ...DEVICE_KINDS.map((d) => ({ label: d.label, to: `dev-${d.id}` })),
      BACK_TO_START,
    ]),
    acts: [{ kind: 'menu-tab', tab: 'devices', label: 'Open the settings menu on Devices' }],
  },
  ...DEVICE_KINDS.map(devNode),

  // ---- C. theme and the settings ------------------------------------------------------------------
  {
    id: 'theme', title: 'Your theme',
    say: 'Your theme is the colors and the look of everything: the background, the panels and the words. The '
      + 'settings beside me are open on Theme. Each theme shows a picture of how it looks. The seasons and the '
      + 'holidays are there too. Pick one and the whole dashboard changes. There are many more settings in the '
      + 'settings menu, in tabs: sound, display, theme, devices, people. Point at any setting and I will tell you '
      + 'what it does.',
    choices: withKeys([
      { label: 'Show me the settings menu’s tabs', to: 'settings-tabs' },
      { label: 'Make the panels see-through or solid', to: 'look' },
      BACK_TO_START,
    ]),
    acts: [
      { kind: 'settings-page', page: 'sc-theme', label: 'Show the themes', auto: true },
      { kind: 'menu-tab', tab: 'theme', label: 'Open the settings menu on Theme' },
    ],
  },
  {
    id: 'settings-tabs', title: 'The settings menu',
    say: 'The settings menu opens from the gear on the bar. Its first tab is the panel you picked. Then come Accessibility, Sound, Calls, Display, Theme, Devices '
      + 'and People. At the top, “Settings for” chooses which panel. “How much this menu shows” keeps the settings you rarely need out of the '
      + 'way until you want them. With a switch, you step through the tabs from the Tab row. By voice, say the wake phrase (the words '
      + 'that tell the screen to listen), wait, then say “next tab”.',
    choices: withKeys([
      { label: 'Accessibility, and a bigger cursor', to: 'tab-access' },
      { label: 'Sound', to: 'tab-audio' },
      { label: 'Calls', to: 'tab-calls' },
      { label: 'Display', to: 'tab-display' },
      { label: 'Theme', to: 'theme' },
      { label: 'Devices', to: 'devices' },
      { label: 'People', to: 'tab-people' },
      BACK_TO_START,
    ]),
    acts: [{ kind: 'menu-tab', tab: 'module', label: 'Open the settings menu' }],
  },
  {
    id: 'tab-audio', title: 'Sound',
    say: 'The Sound tab has the master volume, how loud each kind of sound is, and what a hidden panel does with '
      + 'its sound: keep playing, go quiet, or ask.',
    choices: withKeys([{ label: 'Another tab', to: 'settings-tabs' }, BACK_TO_START]),
    acts: [{ kind: 'menu-tab', tab: 'audio', label: 'Open the Sound tab' }],
  },
  {
    id: 'tab-access', title: 'Accessibility',
    say: 'The Accessibility tab starts with the big cursor: whether it shows, and its size, shape and color. If you use a mouse, choose '
      + '“always”. Under it are movement and flashing, how you choose things, subtitles, and making the room louder. A section’s name opens it.',
    choices: withKeys([{ label: 'Another tab', to: 'settings-tabs' }, BACK_TO_START]),
    acts: [{ kind: 'menu-tab', tab: 'access', label: 'Open the Accessibility tab' }],
  },
  {
    id: 'tab-calls', title: 'Calls',
    say: 'The Calls tab says what happens when somebody calls: how the call opens, what other sound does during it, and its subtitles. '
      + 'Do not disturb is there too.',
    choices: withKeys([{ label: 'Another tab', to: 'settings-tabs' }, BACK_TO_START]),
    acts: [{ kind: 'menu-tab', tab: 'calls', label: 'Open the Calls tab' }],
  },
  {
    id: 'tab-display', title: 'Display',
    say: 'The Display tab has the panel backgrounds and the space between panels. It also has the slow drift that '
      + 'protects a screen left on all day from burn-in (a still picture leaving a mark). The theme has a tab of its own, next to it.',
    choices: withKeys([{ label: 'Another tab', to: 'settings-tabs' }, BACK_TO_START]),
    acts: [{ kind: 'menu-tab', tab: 'display', label: 'Open the Display tab' }],
  },
  {
    id: 'tab-people', title: 'People',
    say: 'The People tab says who the screen is for right now, and who may talk to it from a phone.',
    choices: withKeys([{ label: 'Another tab', to: 'settings-tabs' }, BACK_TO_START]),
    acts: [{ kind: 'menu-tab', tab: 'people', label: 'Open the People tab' }],
  },
  {
    id: 'look', title: 'See-through or solid',
    say: 'Each panel can sit on a solid card, a see-through one, or nothing at all. That way a moving scene or a '
      + 'room shows behind it. It is on the Display tab, as “Panel backgrounds”.',
    choices: withKeys([{ label: 'Back to your theme', to: 'theme' }, BACK_TO_START]),
    acts: [{ kind: 'menu-tab', tab: 'display', label: 'Open the Display tab' }],
  },

  // ---- D. set up your guide / AI (2026-10-03): name, how it talks, connect, hello, set ----------------
  // Each step is a node with a form (FORM_KINDS); "Next" keeps what is in it, "Skip this step" keeps nothing.
  // Nothing is sent anywhere by arriving: only "Look for Ollama on this computer" and "Say hello" call out.
  {
    id: 'ai-setup', title: 'Set up your guide / AI',
    say: 'Let’s set up your AI: the guide you can talk to, typed or spoken. Four short steps: its name, how it '
      + 'talks, which AI answers, and a hello to check it works. Every step can be skipped, and nothing is sent '
      + 'anywhere until you press a button that says so.',
    choices: withKeys([
      { label: 'Start: give it a name', to: 'ai-name' },
      { label: 'Skip to connecting it', to: 'ai-connect' },
      BACK_TO_START,
    ]),
  },
  {
    id: 'ai-name', title: 'Its name', form: 'ai-name',
    say: 'What would you like to call your AI? Nimrod is fine, and any other name is yours to choose. It is kept '
      + 'with you, so it follows you to every screen.',
    choices: withKeys([
      { label: 'Next: how it talks', to: 'ai-persona', keep: true },
      { label: 'Skip this step', to: 'ai-persona' },
      BACK_TO_START,
    ]),
  },
  {
    id: 'ai-persona', title: 'How it talks', form: 'ai-persona',
    say: 'If you like, describe how it should talk, in your own words: “cheerful and brief”, or “like a ship’s '
      + 'captain”. Leave it empty and it is a patient, cheerful guide.',
    choices: withKeys([
      { label: 'Next: connect it', to: 'ai-connect', keep: true },
      { label: 'Skip this step', to: 'ai-connect' },
      BACK_TO_START,
    ]),
  },
  {
    id: 'ai-connect', title: 'Connect it', form: 'ai-connect',
    say: 'Which AI answers? The free way is Ollama, a program that runs AI on your own computer. Press “Look for Ollama '
      + 'on this computer” and I will check, once. Or use an online AI that works with the OpenAI API (the way one program '
      + 'talks to another), free or with your own key. A key stays in this browser and goes only to that address. Or, '
      + 'if your account has its own Claude key saved on the Claude settings page, choose “Claude, on this account”. Then '
      + 'the key stays on the site’s server, never in this browser, and a daily spending limit stops it.',
    choices: withKeys([
      { label: 'Next: say hello', to: 'ai-hello', keep: true },
      { label: 'Skip this step', to: 'ai-hello' },
      { label: 'Why can’t the website reach it?', to: 'ai-blocked' },
      BACK_TO_START,
    ]),
  },
  {
    id: 'ai-blocked', title: 'When the website cannot reach it', form: 'ai-origins',
    say: 'Ollama only answers the websites it has been told to answer. A page from this computer itself (an '
      + 'address starting http://127.0.0.1 or http://localhost) is allowed already. For a website, add its address '
      + 'to Ollama’s OLLAMA_ORIGINS setting and restart Ollama. The exact lines are below. Some browsers, Chrome '
      + 'among them, also ask once whether this website may reach devices on your network. Choose Allow.',
    choices: withKeys([
      { label: 'Back to connecting it', to: 'ai-connect' },
      BACK_TO_START,
    ]),
  },
  {
    id: 'ai-hello', title: 'Say hello', form: 'ai-hello',
    say: 'Press “Say hello” and your AI answers, so you know it works. That is the first thing sent to it.',
    choices: withKeys([
      { label: 'Next: you’re set', to: 'ai-done' },
      { label: 'Skip this step', to: 'ai-done' },
      { label: 'Back to connecting it', to: 'ai-connect' },
    ]),
  },
  {
    id: 'ai-done', title: 'You’re set',
    say: 'You’re set. Press “Talk to” at the bottom of my panel whenever you want to talk, typed or spoken. '
      + 'Anything it wants to do is a button you press first. You can change all of this later, under “About” when '
      + 'you talk. Would you like to walk the site with it and take notes?',
    choices: withKeys([
      { label: 'Walk the site with your AI and take notes', to: 'notes-walk' },
      BACK_TO_START,
    ]),
    acts: [{ kind: 'guide', do: 'talk', label: 'Talk to it now' }],
  },

  // ---- E. walk the site with your AI and take notes (2026-10-03). THE HOW-TO, short on purpose. ---------
  {
    id: 'notes-walk', title: 'Going through the site with your AI',
    say: 'Go anywhere on the site and say what you think. Press Talk and tell your AI, typed or spoken. Press Make '
      + 'a note. It turns what you said into a few short lines to fix and save. Or write one yourself under Notes. '
      + 'Each note keeps the time, the dashboard, the panel you had picked and the page. Notes opens from the bottom '
      + 'of my panel, or with the N key. Copy all notes, or save them as a file, to paste anywhere. Nothing is sent '
      + 'anywhere by itself.',
    choices: withKeys([
      { label: 'Set up your AI first', to: 'ai-setup' },
      { label: 'See it as someone new', to: 'someone-new' },
      { label: 'When you are done: wrap up the walkthrough', to: 'walk-wrap' },
      BACK_TO_START,
    ]),
    acts: [
      { kind: 'guide', do: 'walkstart', label: 'Start a walkthrough now' },
      { kind: 'guide', do: 'notes', label: 'Open my notes' },
      { kind: 'guide', do: 'talk', label: 'Talk to my AI' },
    ],
  },
  // ---- the end of the walk (2026-10-07, row 2.54): the notes are cleaned up (Corpus Desk's dial, clean_up.js) and
  // approved one by one; the AI sorts them; then you go through the lists together, one line at a time, and save it
  // as a file. modules/nimrod.js draws it (walkthrough_wrap.js).
  {
    id: 'walk-wrap', title: 'Wrap up the walkthrough',
    say: 'When you are done, the AI on this computer cleans up your notes from the walk. You choose how much: from '
      + 'word for word to one line each. You see each cleaned note beside your own words. Use it, change it, or keep '
      + 'yours. Then it sorts them into 3 lists: for chat, for Code and for Design. Each line says which note it came '
      + 'from. We go through the lists together: keep, change, move or drop. Your notes stay exactly as you wrote them. '
      + 'At the end, save it as a file in a folder you pick. Only the notes you choose are sent, only when you press, '
      + 'and to Claude only if you choose it.',
    choices: withKeys([
      { label: 'Back to walking the site', to: 'notes-walk' },
      BACK_TO_START,
    ]),
    acts: [
      { kind: 'guide', do: 'wrap', label: 'Wrap up the walkthrough' },
      { kind: 'guide', do: 'notes', label: 'Open my notes' },
    ],
  },
  // ---- "Try it as someone new" (2026-10-04, try_new.js): under the walk, not on the first question, so the
  // landing's first choices are unchanged. The link opens My dashboards (its sidebar has the button); on a SCREEN
  // it is that address and a code to scan, like every link here (modules/nimrod.js, page_links.js).
  {
    id: 'someone-new', title: 'See it as someone new',
    say: 'You can see the site the way somebody new does, as often as you like. On My dashboards, press “Try it '
      + 'as someone new”. It adds a test person to your account and opens this page as their first visit: no tour, no '
      + 'points, no Home, the usual settings. Your own things are not touched, and your notes still go to your notes. '
      + '“Start over” makes the test person new again. “Back to me” brings you back.',
    choices: withKeys([
      { label: 'Back to walking the site', to: 'notes-walk' },
      BACK_TO_START,
    ]),
    acts: [{ kind: 'link', href: '/home.html', label: 'My dashboards: Try it as someone new' }],
  },

  // ---- a photo album (under "other modules" since 2026-10-03: photos are not on the first dashboard) ----
  {
    id: 'album', title: 'A photo album',
    say: 'Your pictures come from a folder. It can be on this computer, or on a drive plugged into it. Or it can come from the Nimrod helper’s '
      + 'media agent (it reads a folder of photos and videos). They are never sent to the site. The pictures panel’s settings choose which folder, '
      + 'as “Photos from”, and which album in it. They are open beside me.',
    choices: withKeys([
      { label: 'How do I connect a folder?', to: 'album-connect' },
      { label: 'How fast the pictures change', to: 'album-speed' },
      { label: 'Other modules', to: 'other' },
      BACK_TO_START,
    ]),
    acts: [{ kind: 'settings-page', page: 'type:photos', label: 'Show the pictures’ settings', auto: true }],
  },
  {
    id: 'album-connect', title: 'Connecting a folder',
    say: 'Folders are connected once, on the Media tab of My dashboards. After that, every pictures panel can '
      + 'choose one, and an album inside it.',
    choices: withKeys([{ label: 'Back to the album', to: 'album' }, BACK_TO_START]),
    acts: [{ kind: 'link', href: '/home.html', label: 'My dashboards: Media' }],
  },
  {
    id: 'album-speed', title: 'How fast they change',
    say: 'The pictures panel’s “Change photo every” sets how long each picture stays, from 4 seconds to a '
      + 'minute. A new pictures panel starts at the speed of the one already there.',
    choices: withKeys([{ label: 'Back to the album', to: 'album' }, BACK_TO_START]),
    acts: [{ kind: 'settings-page', page: 'type:photos', label: 'Show the pictures’ settings', auto: true }],
  },

  // ---- checking trivia questions (2026-10-04): the review page had no link (page_links.js) ------------------
  // Under "other modules", beside the album: it is one module's business. The link opens /reviews.html in a new
  // tab; on a screen the guide shows its address and a code to scan instead (modules/nimrod.js).
  {
    id: 'reviews', title: 'Checking trivia questions',
    say: 'New trivia questions wait to be checked before anybody plays them. Check them by playing. In a Trivia '
      + 'panel’s settings, turn on “Include unreviewed questions”, then play. Playing a question through passes it. '
      + 'Marking one “that one is wrong” keeps it out for good. The review page lists the packs waiting, how far each '
      + 'has got, and every question marked wrong, with its note.',
    choices: withKeys([
      { label: 'Other modules', to: 'other' },
      BACK_TO_START,
    ]),
    acts: [{ kind: 'link', href: '/reviews.html', label: 'Questions waiting for review' }],
  },

  // ---- E. other modules ---------------------------------------------------------------------------
  {
    id: 'other', title: 'Other modules',
    say: 'There are lots of other modules: pictures, games, videos, music, a clock, the weather, an AAC board and more. AAC is augmentative and alternative '
      + 'communication: ways to say something when speaking is hard. Try replacing your profile with something else. Pick it, then press Switch '
      + 'module. You can replace any module whenever you want, including me. Do you want to change:',
    choices: withKeys([
      { label: 'Play it as a game, learn with it, or both', to: 'mode' },
      { label: 'A module', to: 'change-module' },
      { label: 'A dashboard', to: 'change-dashboard' },
      { label: 'A scene (a collection of dashboards)', to: 'change-scene' },
      { label: 'How a module works (editing a module)', to: 'edit-module' },
      { label: 'Connect the AI of your choice', to: 'ai' },
      { label: 'Pictures: choose a photo album', to: 'album' },
      { label: 'Trivia: check its questions', to: 'reviews' },
      BACK_TO_START,
    ]),
    acts: [
      // The profile, top left on the landing (2026-10-02 evening) and on the tutorial (2026-10-04, which had the
      // pictures there until then; nimrod_guide_test checks both records). On a dashboard with no profile the
      // Switch falls back to the chosen panel (modules.html openSwitch), so the button still does something there.
      { kind: 'switch', type: 'profile', label: 'Replace the profile' },
      { kind: 'host', act: 'picker', label: 'See every module' },
    ],
  },
  {
    id: 'change-module', title: 'Changing a module',
    say: 'To change a module, pick it (Panel on the bar, or point at it), then press Switch module. The new one takes exactly its place and nothing '
      + 'else moves. Undo puts the old one back. Any module can be changed, me included. If you change me for something else, you can find '
      + 'me again by voice. Say the wake phrase (the words that tell the screen to listen), wait, then say “tutorial”.',
    choices: withKeys([
      { label: 'A dashboard instead', to: 'change-dashboard' },
      { label: 'The tutorial dashboard', to: 'tutorial' },
      BACK_TO_START,
    ]),
    acts: [
      { kind: 'switch', type: 'profile', label: 'Switch module' },
      { kind: 'host', act: 'picker', label: 'See every module' },
    ],
  },
  {
    id: 'change-dashboard', title: 'Changing a dashboard',
    say: 'A dashboard is one screenful: the modules on it, where they sit, and what is behind them. Change this '
      + 'one with the edit bar (Scene, Add, Change), or start another from a ready-made one. Your dashboards are '
      + 'one press away from the Dashboards button on the bar.',
    choices: withKeys([
      { label: 'A scene (a collection of dashboards)', to: 'change-scene' },
      { label: 'The tutorial dashboard', to: 'tutorial' },
      BACK_TO_START,
    ]),
    acts: [{ kind: 'host', act: 'examples', label: 'Open the Dashboards page' }],
  },
  {
    id: 'change-scene', title: 'Scenes',
    say: 'A scene is a collection of dashboards you can move between. A door in a room, a picture frame or '
      + 'a button can open another dashboard. Back and Home always bring you back. The map of your '
      + 'dashboards shows what opens what.',
    choices: withKeys([
      { label: 'A dashboard', to: 'change-dashboard' },
      BACK_TO_START,
    ]),
    acts: [{ kind: 'menu-tab', tab: 'screen', label: 'Open the map (This screen tab)' }],
  },
  {
    id: 'edit-module', title: 'Editing a module',
    say: 'Every module has its own settings. Pick it and open the settings menu: the first tab is that module. '
      + 'Point at a setting and I will tell you what it does. A change you make here waits for Save.',
    choices: withKeys([
      { label: 'Changing a module for another', to: 'change-module' },
      BACK_TO_START,
    ]),
    acts: [{ kind: 'menu-tab', tab: 'module', label: 'Open this module’s settings' }],
  },
  {
    id: 'ai', title: 'Your own AI',
    say: 'I can be your AI. Press “Talk to” at the bottom of my module to talk things over, typed or spoken. The button carries '
      + 'your AI’s name once you give it one. Connect whichever AI you like: one that runs free on your own computer, a free '
      + 'online one, or one you use with your own key. It can go through this guide with you. Anything it wants to do '
      + 'is a button you press first.',
    choices: withKeys([
      { label: 'Set it up, step by step', to: 'ai-setup' },
      { label: 'Walk the site with it and take notes', to: 'notes-walk' },
      { label: 'Other modules', to: 'other' },
      BACK_TO_START,
    ]),
  },
  {
    id: 'tutorial', title: 'The tutorial dashboard',
    say: 'There is a tutorial dashboard you can always go to. It keeps me and the settings in its bottom two places, so you can always find us. To go there, '
      + 'say the wake phrase (the words that tell the screen to listen), wait, then say “tutorial”. Or choose it from your dashboards.',
    choices: withKeys([
      { label: 'Changing a module', to: 'change-module' },
      BACK_TO_START,
    ]),
    acts: [{ kind: 'tutorial', label: 'Go to the tutorial' }],
  },
];

export const GUIDE_NODES = Object.freeze(Object.fromEntries(NODES.map((n) => [n.id, Object.freeze(n)])));

// ---------------------------------------------------------------------------------------------------
// WHAT IS WRONG WITH A TREE, as sentences (empty = valid). The suite runs it over GUIDE_NODES.
// `knownTypes` (optional): registered module types, for `type:` settings pages and switch acts.
// `menuTabs` (optional): the settings menu's tab ids (actions.js MENU_TAB_IDS).
// ---------------------------------------------------------------------------------------------------
export function treeProblems(nodes = GUIDE_NODES, { root = GUIDE_ROOT, knownTypes = null, menuTabs = null } = {}) {
  const out = [];
  const ids = Object.keys(nodes || {});
  if (!nodes || !nodes[root]) return [`no root node "${root}"`];
  for (const id of ids) {
    const n = nodes[id];
    if (!n || n.id !== id) { out.push(`node ${id} is filed under the wrong id`); continue; }
    if (typeof n.title !== 'string' || !n.title.trim()) out.push(`${id}: no title`);
    if (typeof n.say !== 'string' || !n.say.trim()) out.push(`${id}: says nothing`);
    if (/\bher screen|cici/i.test(`${n.title} ${n.say}`)) out.push(`${id}: site copy names a person or says "her screen"`);
    const ch = Array.isArray(n.choices) ? n.choices : [];
    if (!ch.length) out.push(`${id}: no choices (every choice gives information AND choices)`);
    const keys = new Set();
    for (const c of ch) {
      if (!c || typeof c.label !== 'string' || !c.label.trim()) out.push(`${id}: a choice with no label`);
      if (!c || !nodes[c.to]) out.push(`${id}: choice "${c?.label}" leads to ${c?.to}, which is not a node`);
      if (c?.key) { if (keys.has(c.key)) out.push(`${id}: key ${c.key} twice`); keys.add(c.key); }
      if (c?.keep && !n.form) out.push(`${id}: choice "${c.label}" keeps a form, but there is no form here`);
    }
    if (n.form != null && !FORM_KINDS.includes(n.form)) out.push(`${id}: form ${n.form} is not one of ${FORM_KINDS.join('/')}`);
    for (const a of Array.isArray(n.acts) ? n.acts : []) {
      if (!a || !ACT_KINDS.includes(a.kind)) { out.push(`${id}: an act of unknown kind ${a?.kind}`); continue; }
      if (typeof a.label !== 'string' || !a.label.trim()) out.push(`${id}: a ${a.kind} act with no label`);
      if (a.kind === 'menu-tab' && (!a.tab || (menuTabs && !menuTabs.includes(a.tab)))) out.push(`${id}: menu tab ${a.tab} is not a tab`);
      if (a.kind === 'settings-page') {
        const p = String(a.page || '');
        const ok = SETTINGS_PAGES.includes(p) || (p.startsWith('type:') && (!knownTypes || knownTypes.has(p.slice(5))));
        if (!ok) out.push(`${id}: settings page ${p} does not exist`);
      }
      if (a.kind === 'menu-tab' && a.auto) out.push(`${id}: opening the settings MENU by itself would take the switch scan`);
      if (a.kind === 'switch' && knownTypes && a.type && !knownTypes.has(a.type)) out.push(`${id}: switch names ${a.type}, not a module`);
      if (a.kind === 'link' && !/^\/[a-z0-9_./-]*$/i.test(String(a.href || ''))) out.push(`${id}: link ${a.href} is not a page on this site`);
      if (a.kind === 'game-mode' && !GAME_MODES.includes(a.mode)) out.push(`${id}: game mode ${a.mode} is not one of ${GAME_MODES.join('/')}`);
      if (a.kind === 'guide' && !GUIDE_DOS.includes(a.do)) out.push(`${id}: guide act ${a.do} is not one of ${GUIDE_DOS.join('/')}`);
      if (a.auto && a.kind !== 'settings-page') out.push(`${id}: only a settings-page act may run by itself`);
    }
  }
  // Everything reachable from the root: a node nobody can get to is a page nobody will read.
  const seen = new Set([root]);
  const queue = [root];
  while (queue.length) {
    const n = nodes[queue.shift()];
    for (const c of n?.choices || []) if (nodes[c.to] && !seen.has(c.to)) { seen.add(c.to); queue.push(c.to); }
  }
  for (const id of ids) if (!seen.has(id)) out.push(`${id} cannot be reached from ${root}`);
  return out;
}

// ---------------------------------------------------------------------------------------------------
// THE TREE VIEW ("like a file tree", on by default). Each node's PLACE in the tree is where it is first
// reached from the root, breadth first (a node offered in two places — game mode — lives under the first).
// The view shows the root's children, and opens every node on the way to where you are, like a file
// explorer with that folder open. Pressing a row goes there (it is a choice like any other).
// ---------------------------------------------------------------------------------------------------
export function treeParents(nodes = GUIDE_NODES, root = GUIDE_ROOT) {
  const parent = { [root]: null };
  const queue = [root];
  while (queue.length) {
    const id = queue.shift();
    for (const c of nodes[id]?.choices || []) {
      if (nodes[c.to] && !(c.to in parent)) { parent[c.to] = id; queue.push(c.to); }
    }
  }
  return parent;
}

/** Root first, `id` last: where `id` sits in the tree. Unknown -> [root]. */
export function treePath(id, nodes = GUIDE_NODES, root = GUIDE_ROOT) {
  const parent = treeParents(nodes, root);
  if (!(id in parent)) return [root];
  const out = [];
  for (let at = id; at != null; at = parent[at]) out.unshift(at);
  return out;
}

/** The rows of the tree view: [{ id, title, depth, current, open, hasChildren }]. */
export function treeRows(currentId, nodes = GUIDE_NODES, root = GUIDE_ROOT) {
  const parent = treeParents(nodes, root);
  const kids = (id) => (nodes[id]?.choices || []).map((c) => c.to).filter((to) => parent[to] === id);
  const onPath = new Set(treePath(currentId, nodes, root));
  const rows = [];
  const walk = (id, depth) => {
    const open = onPath.has(id);
    const children = kids(id);
    rows.push({ id, title: nodes[id].title, depth, current: id === currentId, open: open && children.length > 0, hasChildren: children.length > 0 });
    if (open) for (const k of children) walk(k, depth + 1);
  };
  walk(root, 0);
  return rows;
}

// ---------------------------------------------------------------------------------------------------
// THE WALK: a history, so Back goes back any number of steps, exactly the way you came.
// ---------------------------------------------------------------------------------------------------
export function createGuideNav({ nodes = GUIDE_NODES, root = GUIDE_ROOT, start = null } = {}) {
  let stack = [nodes[start] ? start : root];
  const here = () => stack[stack.length - 1];
  return {
    current: () => nodes[here()],
    id: here,
    /** Every step taken, root first (what Back walks). */
    history: () => [...stack],
    depth: () => stack.length - 1,
    canBack: () => stack.length > 1,
    /** Go to a node: by a choice, a tree row or a jump. Returns the node, or null (and stays) if unknown. */
    go(id) {
      if (!nodes[id]) return null;
      if (id !== here()) stack.push(id);
      return nodes[id];
    },
    /** Choose the current node's choice by index or by key ('A'...). */
    choose(which) {
      const ch = nodes[here()]?.choices || [];
      const c = typeof which === 'number' ? ch[which] : ch.find((x) => x.key === which);
      return c ? this.go(c.to) : null;
    },
    /** Back `n` steps (default 1), never past the start. Returns the node you are on. */
    back(n = 1) {
      const k = Math.max(0, Math.min(stack.length - 1, Math.floor(Number(n) || 0)));
      if (k) stack = stack.slice(0, stack.length - k);
      return nodes[here()];
    },
    /** Start over: the walk is just the root again. */
    restart() { stack = [root]; return nodes[root]; },
  };
}

// ---------------------------------------------------------------------------------------------------
// THE WORDS, and THE AI SEAM. `source(node, info)` may return a string or a promise of one; anything else,
// a throw, or no answer within `waitMs` falls back to the node's own words. 1500 ms, argued: long enough
// for a local model's first sentence on a desktop, short enough that a person pressing a choice is not
// left looking at the old words wondering whether the press landed. A setting when there is an AI to wait
// for (it is the AI task's to add).
// ---------------------------------------------------------------------------------------------------
export const AI_WAIT_MS = 1500;
export async function wordsFor(node, { source = null, intro = null, waitMs = AI_WAIT_MS, info = {} } = {}) {
  if (!node) return '';
  const own = node.id === GUIDE_ROOT ? introFor(intro) : node.say;
  if (typeof source !== 'function') return own;
  try {
    const timeout = new Promise((res) => { setTimeout(() => res(null), Math.max(0, waitMs)); });
    const said = await Promise.race([Promise.resolve(source(node, { intro, ...info })), timeout]);
    return typeof said === 'string' && said.trim() ? said.trim() : own;
  } catch { return own; }
}

/**
 * What an act SAYS on the bus: [{ topic, payload }] (a link says nothing: it is an anchor). The tutorial
 * says two things because two different hosts answer it: a real screen goes to the ready-made dashboard
 * (`dashboard/go`, kiosk.js), and Home, whose embedded screen has no other dashboards, tries it on its stage
 * (`shell/host` tutorial, modules.html). Each host ignores the one it does not answer.
 */
export function actMessages(a) {
  if (!a) return [];
  switch (a.kind) {
    case 'menu-tab': return [{ topic: GUIDE_TOPICS.menuTab, payload: { tab: a.tab } }];
    case 'settings-page': return [{ topic: GUIDE_TOPICS.settingsPage, payload: { page: a.page } }];
    case 'switch': return [{ topic: GUIDE_TOPICS.switchModule, payload: { type: a.type || null } }];
    case 'host': return [{ topic: GUIDE_TOPICS.host, payload: { act: a.act } }];
    case 'tutorial': return [
      { topic: GUIDE_TOPICS.dashboardGo, payload: { prebuilt: 'tutorial' } },
      { topic: GUIDE_TOPICS.host, payload: { act: 'tutorial' } },
    ];
    case 'game-mode': return [{ topic: GUIDE_TOPICS.gameMode, payload: { mode: a.mode } }];
    default: return [];
  }
}
