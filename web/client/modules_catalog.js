// modules_catalog.js — WHAT EACH MODULE IS FOR, IN A CAREGIVER'S TERMS.
//
// Mike, twice: *"I really feel like it would be hard for someone to know what's going on
// with anything."* The module picker on the home page is fourteen bare words — "Pond",
// "Sprint", "Quests", "Lineup" — and a daughter deciding whether any of this helps her
// mother has no way to find out short of adding each one and looking.
//
// ---------------------------------------------------------------------------------------
// THE THREE THINGS SOMEBODY ACTUALLY NEEDS TO KNOW, and none of them was written down
//
//   1. WHAT DOES IT DO FOR THE PERSON I AM SETTING THIS UP FOR?
//      Not what it is. What changes for them.
//
//   2. WHAT DOES IT NEED FROM ME?
//      "Nothing" is a real and important answer, and so is "a folder of your photos" or
//      "a webcam". Somebody planning an afternoon needs to know which of these they can
//      actually get working today.
//
//   3. *** CAN THEY USE IT WITHOUT BEING ABLE TO PRESS ANYTHING? ***
//      This is the axis nobody had surfaced anywhere, and for the person this product was
//      built for it decides everything. Some people cannot reach for anything. Half of these
//      modules run entirely by themselves and half are games that need an answer, and until
//      now the only way to find out which was which was to try one.
//
//      It matters beyond her, too: it is the difference between a screen that keeps working
//      when the room is empty and one that stops and waits.
//
// ---------------------------------------------------------------------------------------
// GROUPED BY WHAT SOMEBODY IS TRYING TO DO, not alphabetically and not by architecture.
// A person arrives here with a problem ("she has nothing to look at", "her therapist wants
// to know if she is improving"), not with a shopping list of components.
//
// ---------------------------------------------------------------------------------------
// *** AND IT REPORTS ITS OWN GAPS. ***
//
// `reconcile()` compares this file against the LIVE REGISTRY. A module that is registered
// and not described here shows up as UNDESCRIBED rather than being silently missed, and a
// description here for a module that no longer exists shows up as STALE.
//
// Same trick as `/api/what-we-store`, for the same reason: a hand-written list of what the
// software contains goes out of date the first week and then quietly lies for a year. This
// one can only ever drift in the direction of admitting that it is incomplete.

// `use` is the answer to question 3 above:
//   'watch'  — runs entirely by itself. Nothing to press, ever.
//   'touch'  — responds if touched, and is perfectly fine untouched.
//   'answer' — it asks something and waits. Needs somebody who can reply.
export const USE = {
  watch: { label: 'Runs by itself', hint: 'Nothing to press. It just plays.' },
  touch: { label: 'Responds to touch', hint: 'Reacts if touched, and is fine if it never is.' },
  answer: { label: 'Asks for an answer', hint: 'Needs somebody who can reply, with a touch, a switch or a key.' },
};

// *** WHAT THE SEEDED STARTER SCREEN MOUNTS, IN SLOT ORDER (TL, TR, BL, BR). ***
//
// It lives here, in the data-only file, because THREE places need to agree about it and two of
// them were already wrong. `local_store.js` builds the screen; the landing page tells strangers
// what the default dashboard is; `steps.js` claims it as the data gate's answer to "was anything
// real in frame?". The landing page was hand-written HTML and still advertised **camera** as one
// of the four defaults months after Mike removed it — he found that by reading his own site.
//
// A list in a comment is a promise. A list everybody imports is a fact.
export const STARTER_MODULES = ['photos', 'youtube', 'wordforge', 'clock'];

// *** LIVE OR BETA (Mike, 2026-10-14, DECISIONS.md). *** *"There just needs to be a delineation between this is what
// we're pretty confident in now vs. these are the new things we're still tweaking."* Both are public. Every entry
// below carries `stage: 'live' | 'beta'`, and MOVING ONE FROM BETA TO LIVE IS THAT ONE WORD. Everything that shows
// the difference reads it from here (beta.js says how): the Modules library and every list of modules put live first
// and beta in its own section with a small Beta badge; the landing page describes only live things; a beta module
// already on a dashboard keeps working and says "Beta" only in edit mode and in its own settings, never while it is
// being used. The first classification, with a reason for each, is Code's proposal for Mike to rule on
// (Nimrod_Ecosystem docs/for_chat/live_beta_proposal_20261014.md). `dev/modules_catalog_test.html` fails when an
// entry has no stage, so a new module has to be put in one on purpose.
// ALPHA (Mike, 2026-12-27, row 2.716): a third stage, for a module only the site's owner and the people they chose are shown.
// It is left out of every list for everybody else (`isOffered`, below), and moved in and out from the Modules page (alpha.js),
// or by the word here.
export const STAGES = Object.freeze(['live', 'beta', 'alpha']);
// *** EVERY MODULE IS BETA UNTIL MIKE SIGNS IT OFF (Mike, 2026-10-27, row 2.140). *** *"All the modules should really be
// in the beta section for now. I haven't signed off on anything yet. We'll have to go through one by one."* So the first
// classification above (Code's proposal) is withdrawn: every entry is 'beta', and an entry may say 'live' only when its
// type is here, with the day Mike signed it off. dev/modules_catalog_test.html fails on a 'live' with no sign-off, so
// moving one to live is two words, and one of them is his.
export const SIGNED_OFF = Object.freeze({
  // type: 'YYYY-MM-DD',
  brickbreaker: '2026-12-12',   // Mike: "Sign off on brick breaker." The first module signed off.
});

export const GROUPS = [
  {
    id: 'comfort',
    title: 'Something to look at',
    blurb: 'All of these run by themselves. Nobody has to '
      + 'press anything to keep them going.',
  },
  {
    id: 'practice',
    title: 'Something to do',
    blurb: 'Activities that ask a question and wait for an answer. They meet somebody where '
      + 'they are today rather than where they were, and a wrong answer still counts for '
      + 'something.',
  },
  {
    id: 'record',
    title: 'Keeping track',
    blurb: 'What happened, and whether it is getting easier. Useful to a therapist. Also '
      + 'useful in a meeting where somebody needs to hear how a person is really doing.',
  },
  // 2026-10-04. Mike, on the voice-model steps: *"I think this might need to be a module that walks people through
  // the setup for it ... I guess maybe just a part of the AI module? Or in a set of AI modules?"* A SET, argued: the
  // guide (`nimrod`) is about the whole site, not about speech, and a voice model is a separate piece of software
  // somebody may want without the guide - one module each, grouped. ONE GROUP PER MODULE on this page, so Nimrod
  // and the profile card move here from "Something to do" and "Keeping track" (the library's chips are tags, and
  // keep them under Tools and People as well).
  {
    id: 'ai',
    title: 'AI',
    blurb: 'Your guide, AI characters to talk to, and a speech program trained on your own voice. The AI costs nothing by default. It '
      + 'runs on your own computer, or uses a key of your own from an AI service. “Claude on this account” and the wake phrases (the words '
      + 'that tell the screen to listen) are settings, not panels. They are in the ⚙ menu (Devices) and in Modules under AI.',
  },
];

// `needs` is deliberately in plain words rather than a technical dependency. "A folder of
// photos on this computer" is a thing somebody can go and get; `dependsOn: 'local'` is not.
// *** THE SIX NAMES BELOW THAT CARRY AN EXPLICIT `title`. ***
//
// `titleFor()` falls back to the module manifest, which is right for the composer — it has the
// manifests loaded. The LANDING PAGE does not: importing twenty-one module implementations to
// print twenty-one names would be a heavy price on the one page most likely to be opened on a
// phone, in a hospital corridor, on bad wifi.
//
// So a name that title-casing the type would get wrong is written here. That is a duplicate of
// the manifest, and duplicates drift — which is the whole defect this file was just used to fix.
// `composer_reach_test.html` therefore asserts every one of them still equals its manifest's
// title. The duplicate is allowed to exist because it cannot go quietly wrong.
export const CATALOG = [
  // ------------------------------------------------------------------ comfort
  {
    type: 'photos',
    stage: 'beta',
    group: 'comfort',
    use: 'watch',
    lead: 'Their own photos, on a loop.',
    needs: 'A folder of photos. It can be on this computer, or on a drive plugged into it.',
    why: 'For most families this is the whole reason to set a screen up, and it is the one '
      + 'thing on this list that has been running at a bedside for months. Somebody who is '
      + 'disoriented, or who cannot turn their head, gets their own people in front of them '
      + 'instead of a wall. It never asks anything of them.',
    note: 'The pictures are read straight from your own computer. They are never sent to the site.',
  },
  {
    type: 'personal',
    stage: 'beta',
    title: 'Personal videos',
    group: 'comfort',
    use: 'watch',
    lead: 'Recorded messages from their people.',
    needs: 'A folder of video clips, such as messages family recorded on their phones.',
    why: 'A photo shows their face. A video brings their voice too. A short clip from a '
      + 'grandchild can be the closest thing to a visit. That matters most for somebody who '
      + 'cannot hold a phone or follow a call. It can be played again.',
    note: 'Plays from your own computer. Nothing is sent to the site.',
  },
  {
    type: 'youtube',
    stage: 'beta',
    title: 'YouTube',
    group: 'comfort',
    use: 'watch',
    lead: 'A playlist of your own, shuffled.',
    needs: 'A YouTube playlist, and a working internet connection.',
    why: 'Their music, their programs, the church service, the football. It shuffles, '
      + 'and tries not to repeat itself. You can set different playlists for different '
      + 'times of day, so mornings and evenings are not the same.',
  },
  // Row 2.32: music by name, by voice, switch or touch - one list, every way in ends at `music/play`.
  // Row 2.771 (2026-12-24): sounds for a room, made on the device. Ohmly agreed to their name on it.
  {
    type: 'indoor_weather',
    stage: 'beta',
    title: 'Indoor weather',   // title-casing the type would say "Indoor Weather"
    group: 'comfort',
    use: 'touch',
    lead: 'Rain, wind, waves, a fire, crickets, a fan or birds for the room, mixed how you like.',
    needs: 'Nothing. The sounds are made on your own device, so it works without the internet once the page is open.',
    why: 'Turn each sound up or down, or press a ready mix such as Storm or Campfire. It is quiet until somebody presses '
      + 'something, and it fades out by itself after the time you choose. A voice or a call turns it down. The picture '
      + 'goes with the sound: a beach, a campfire, the woods. It can match the weather outside. One switch can reach every button. Made by Ohmly, one of the AIs that build this site.',
  },
  {
    type: 'music',
    stage: 'beta',
    title: 'Music',
    group: 'comfort',
    use: 'watch',
    lead: 'Their favorite music, by name.',
    needs: 'A few favorites. They can be YouTube links, music files in a connected folder, Internet Archive items, or '
      + 'Spotify. Spotify is optional and needs Spotify Premium. For whole songs rather than 30-second previews, sign in at '
      + 'open.spotify.com and allow third-party cookies for spotify.com in the browser’s settings.',
    why: 'Say “computer please play” and a name, or press it. The family writes the list once; '
      + 'the same names work by voice, by switch and by touch.',
  },
  // Row 2.69: the Internet Archive - old films, radio, music and books, played from archive.org.
  {
    type: 'archive',
    stage: 'beta',
    title: 'Internet Archive',
    group: 'comfort',
    use: 'watch',
    lead: 'Old films, radio shows, music and books from the Internet Archive.',
    needs: 'The address of an item on archive.org, and a working internet connection. No account is needed.',
    why: 'Footage and radio from the right decade can mean more than anything new. The Archive keeps old programs, '
      + 'recordings and books that anyone may watch and hear. Sound and video play through the speaker you choose, and '
      + 'move on by themselves; books open in the Archive’s own reader.',
    note: 'Only the item names you choose are saved. The films and sound come straight from the Archive; nothing is '
      + 'copied to this site. Old games from the Archive are off until you turn them on.',
  },
  // Row 2.69: livecams - live nature cams from explore.org, played through YouTube's player.
  {
    type: 'livecams',
    stage: 'beta',
    title: 'Live nature cams',
    group: 'comfort',
    use: 'watch',
    lead: 'Live animal cams from explore.org: elephants, birds, puppies, kittens, an aquarium.',
    needs: 'A working internet connection. No account. Six cams are there to start with, and the list is yours to change.',
    why: 'Something alive and moving, all day, that asks nothing of anybody. One cam at a time, with a plain name; it '
      + 'moves on every half hour, and a cam that is off (night there, or out of season) is skipped and said so.',
    note: 'Only your list is saved: each cam’s name and address. The pictures come straight from YouTube. The sound is '
      + 'off until you turn it on.',
  },
  // Row 2.45. A first version, and the catalog says so.
  {
    type: 'karaoke',
    stage: 'beta',
    title: 'Sing along',
    group: 'comfort',
    use: 'watch',
    lead: 'Karaoke videos from YouTube, with the words on screen, to sing along with.',
    needs: 'Some karaoke videos, and a working internet connection. Search for videos in this '
      + 'panel, or paste links. Searching needs your own YouTube key.',
    why: 'A song somebody has known for years can be easier to join in with than a conversation. '
      + 'The words come from the videos themselves, so nothing here has to store them.',
    note: 'A first version: it plays and shuffles the songs. There is no scoring and no song list '
      + 'chosen for you.',
  },
  {
    type: 'director',
    stage: 'beta',
    title: 'Lineup',
    group: 'comfort',
    use: 'watch',
    lead: 'Changes what is on the screen through the day, by itself.',
    needs: 'Whichever of the others you have already set up.',
    why: 'Instead of one thing on a loop, this takes turns between videos, personal messages '
      + 'and learning. It changes what it favours by time of day. Early morning is '
      + 'quiet, and the afternoon has more going on. It keeps a screen from turning '
      + 'into something nobody notices any more.',
  },
  {
    type: 'camera',
    stage: 'beta',
    group: 'comfort',
    use: 'watch',
    lead: 'A rearview mirror for the room.',
    needs: 'A webcam.',
    why: 'This is where the whole project started. Somebody whose head is turned to a wall, '
      + 'or who cannot turn round, has no idea who is coming in or what is being done to '
      + 'them. A small corner view of the room behind them gives that back.',
    note: 'The picture stays on the device. It is not sent anywhere and it is not recorded.',
  },
  {
    type: 'clock',
    stage: 'beta',
    group: 'comfort',
    use: 'watch',
    lead: 'The time, the day, and the date.',
    needs: 'Nothing.',
    why: 'It sits in a corner and tells the day before anybody has to ask. After a '
      + 'long hospital stay, a person often does not know what day it is. Having to '
      + 'keep asking is upsetting.',
  },
  {
    type: 'board',
    stage: 'beta',
    // *** "AAC board", not "Talk". *** Mike, 2026-09-06: people searching for this know the
    // term AAC and nobody recognises "Talk" as the thing they need. The words `AAC` and
    // `communication board` are in the copy below for the same reason — this page's search
    // reads `lead`, `why` and `needs`, so a term that appears nowhere in them is a term that
    // finds nothing.
    title: 'AAC board',
    // NOT 'comfort'. A board is a tool somebody uses on purpose, and that group promises
    // something to look at.
    group: 'practice',
    use: 'answer',
    lead: 'An AAC communication board. Big cards say the word out loud when chosen.',
    needs: 'Nothing. A speaker, if you want it heard.',
    why: 'An AAC board (augmentative and alternative communication) is a way to say something '
      + 'when speaking is hard: a set of care words, or just yes, no and "something else". It can '
      + 'be touched, or it can light the cards one at a time so somebody using a switch can '
      + 'answer. Switch boards from the row above the cards. It says the word out loud. During a call, '
      + 'the person on the call gets the word too. On a board of your own, a card can ask one person in the family to come '
      + '(beta); it is not a call for help.',
    // SAYS WHAT THE SHIPPED BOARD IS, rather than letting somebody assume it is a starter set
    // (D13). `aac_vocab.js` is explicit that the 16-word board was built for one person and has
    // no eat / drink / hungry / thirsty cards, "which for anybody else is a hole in the middle
    // of their vocabulary rather than a considered omission." That warning was true and lived
    // only in a source comment; the person it needs to reach is the one choosing this module.
    // The default itself is Mike's call and stands (G8) — this is honesty about it, not a
    // change to it, and the real answer is a proper starter vocabulary, which is D13.
    // It opens on Yes / No / Other. The 16-word board is there as a WORKED EXAMPLE of what a
    // custom board looks like -- Mike's framing, and it turns the thing that made it a bad
    // default into the thing that makes it useful (D13).
    note: 'It opens on Yes / No / Other. The 16-word care board '
      + 'is included as an example of a board made to fit '
      + 'one person. It has no food or drink cards.',
  },
  // 2026-10-18 (row 2.104): the scene's inhabitants and weather, over any dashboard or module, out of the AAC board.
  {
    type: 'overlays', stage: 'beta', title: 'Overlays', group: 'comfort', use: 'watch',
    lead: 'A cat, fireflies, a balloon now and then, rain or snow, over any dashboard or module.',
    needs: 'Nothing.',
    why: 'Something small and calm that lives over everything else on the screen. It never gets in the way: every '
      + 'press goes through it to what is underneath. Choose "Over the dashboard" to put it over the whole screen.',
  },
  {
    // Rows 2.33/2.34/2.37: Claude Design's rooms, rendered by `room_scene.js`. `touch`: left alone
    // it is a room with a clock on the wall and nothing waits on anybody; pressing its furniture
    // does things (the flower pot is full screen, the door is settings, the cabinet lifts the bar).
    type: 'room',
    stage: 'beta',
    group: 'comfort',
    use: 'touch',
    lead: 'A room to look into, with a window, a clock and a calendar on the wall.',
    needs: 'Nothing.',
    why: 'A familiar place instead of a flat screen. It has a sofa, a lamp, a window onto a live scene, '
      + 'and the time and date on the wall where anybody would look for them. It follows the '
      + 'real clock. The lamp comes on in the evening and the window goes dark at night. The '
      + 'clock, the calendar and the pictures stay bright enough to read. The furniture can hold the '
      + 'screen’s own controls. Every piece that does something carries a label, and a switch can '
      + 'step through them one at a time.',
    note: 'Six rooms to start from, chosen in its settings. Movement can be slowed or stopped. '
      + 'It stops by itself if the device is set to reduce motion.',
  },
  // town (2026-10-12): Design's town. `touch`: left alone it is a picture of the town, and nothing waits on anybody.
  {
    type: 'town',
    stage: 'beta',
    group: 'comfort',
    use: 'touch',
    // Not the eight names: "the Shop" is a money word on the library's pages (library_test), and a list reads long.
    lead: 'The theme\'s town: the King\'s, the Queen\'s, Jack\'s and Robin\'s homes, and a place in town for each suit.',
    needs: 'Nothing. The town is drawn for each theme.',
    why: 'Open a place to see it full size, with its character at home, or rearrange it: move things, add a piece '
      + 'from the theme, take one out. A rearranged place is kept for the person, in that theme, and the playing '
      + 'cards drawn from it change too. The places light up in turn, so one switch can choose; touch works, and so '
      + 'does saying "go to the bakery".',
  },
  // village (2026-10-25, Design's item 45): the castle and the village, a scene of pieces. `watch`: a picture to look at;
  // nothing waits on anybody.
  {
    type: 'village',
    stage: 'beta',
    title: 'Castle and village',
    group: 'comfort',
    use: 'watch',
    lead: 'The castle on its hill and the village below it, with the court, Merlin, the knights and the villagers.',
    needs: 'Nothing. Four scenes are built in, drawn by Claude Design.',
    why: 'A calm place to look at: market day, the village, the castle yard. It follows the clock into evening and '
      + 'night, when the windows and lanterns light up. Paper-and-felt or a simple drawn look.',
  },
  // home_controls (2026-10-25, row 2.125): Home Assistant. `touch`: big buttons, one action each; a switch walks them.
  {
    type: 'home_controls',
    stage: 'beta',
    title: 'Home controls',
    group: 'comfort',
    use: 'touch',
    lead: 'The lights, the fan, the TV: big buttons for the things in your Home Assistant.',
    needs: 'Home Assistant, and the Nimrod bridge to it on the screen\'s computer, with the things this screen may use ticked. '
      + 'The panel lists the steps the first time you open it.',
    why: 'One press turns on a lamp or makes the TV quieter, with a switch, a touch or a pointer, and it says what it did.',
  },
  // story (2026-10-12): Story time. `watch`: it turns its own pages by default, so somebody who can only watch hears the
  // whole story; any press turns sooner.
  {
    type: 'story',
    stage: 'beta',
    title: 'Story time',   // not "Story"
    group: 'comfort',
    use: 'watch',
    lead: 'A short picture story, read aloud page by page, with you as the hero.',
    needs: 'Nothing. Five stories are built in. A voice on the screen reads them; without one, the words are shown large.',
    why: 'Each page is a place in the theme\'s town, with your own character (from the avatar maker) and the King, the '
      + 'Queen, Jack and Robin. The pages turn by themselves, or any press turns one, so one switch is all it needs. '
      + 'Gentle, everyday stories: a recipe found, a clock mended, a letter written.',
  },
  // whoswho (2026-10-12, Design's game ideas): which one is the Queen? `answer`: it asks and waits for the answer.
  {
    type: 'whoswho',
    stage: 'beta',
    title: "Who's who",
    group: 'practice',
    use: 'answer',
    lead: 'Which one is the Queen? Pick her out from three of the court characters, dressed for the theme.',
    needs: 'Nothing. The characters and the questions are built in.',
    why: 'It starts with their crowns and hats to go by, then by name, then by where they live, then by their '
      + 'looks alone, each player at their own level. Say the name or which one ("the one on the left"), touch it, '
      + 'let the light step through them for one switch, or answer yes or no. It waits for Start.',
  },
  // dressup (2026-10-12, Design's game ideas): put Jack in something warm. `answer`: it asks and waits; nothing is wrong.
  {
    type: 'dressup',
    stage: 'beta',
    title: 'Dress-up',
    group: 'practice',
    use: 'answer',
    lead: 'Put Jack in something warm: choose from the wardrobe, or dress anybody in anything. With a character of your own, you are in it too.',
    needs: 'Nothing. The wardrobe is built in.',
    why: 'Anything that fits is right, and nothing is ever marked wrong: something else is tried on, and it says '
      + 'what that one is for. Touch an outfit, say its name ("the parka"), or let the light step through '
      + 'them for one switch. It waits for Start.',
  },
  // Row 2.37. `touch`: left alone it is a note on the wall, and nothing waits on anybody.
  {
    type: 'note',
    stage: 'beta',
    title: 'Note from someone',
    group: 'comfort',
    use: 'touch',
    lead: 'A short note somebody left, with who wrote it and when.',
    needs: 'Nothing. Somebody to leave a note, on this screen or from a phone or computer signed in '
      + 'to the same account.',
    why: 'Words from a person who was here, in their own name, where they will be seen. It can look like '
      + 'a sticky note, or sit on the fridge or a desk. It can be read aloud. Change it by typing or, with no '
      + 'keyboard, by picking a ready-made note. Earlier notes can be put back for 30 days.',
  },
  // row 2.771 (2026-12-24): from round two of the jam.
  {
    type: 'good_jar',
    stage: 'beta',
    title: 'Good things jar',
    group: 'comfort',
    use: 'touch',
    lead: 'Put small good moments in a jar, and take an old one out to read again.',
    needs: 'Nothing. Pick a ready-made line, or write your own.',
    why: 'Good moments are easy to forget, and this keeps them with their dates. Left alone, it shows one note a day from an earlier day. '
      + 'One switch can put a note in and take one out. There is no score and no reminder. A setting keeps the lid on, for a screen that visitors see.',
  },
  // Row 2.37 item 5: an optional drawn avatar for a person ("kind of like Miis"), or a picture instead.
  {
    type: 'avatar',
    stage: 'beta',
    title: 'Avatar maker',
    group: 'comfort',
    use: 'touch',
    lead: 'Make your avatar: a whole character with a hat, top, pants, shoes and accessory you choose, a drawn face, or a picture.',
    needs: 'Nothing. A picture folder in Media to use a picture.',
    why: 'A friendly face for a person on any screen, like a game character. Choose clothes one piece '
      + 'at a time, with the whole body in view, or dress another character. It is optional.',
  },
  // Row 2.37 item 4 (the weather behind the room's window). `touch`: it updates by itself; a touch reads it aloud.
  {
    type: 'weather',
    stage: 'beta',
    group: 'comfort',
    use: 'touch',
    lead: 'The weather now, the next few hours and the next few days, in big words and pictures.',
    needs: 'A place, typed once in its settings. It can be a town, or a latitude and longitude (the two numbers that mark a spot on '
      + 'a map). The place is sent to Open-Meteo, a free weather service. Nothing is sent until a place is set.',
    why: 'A window on the day outside, with the words next to every picture. A touch, or one press of '
      + 'a switch, reads it aloud. When the connection drops, it keeps the last weather it had and says how old it is. The days can also be people, dressed for how warm it will be, with the temperature on their shirts.',
  },
  // what_to_wear (game jam, round two, 2026-12-24): the Weather panel's reading, turned into clothes.
  {
    type: 'what_to_wear',
    stage: 'beta',
    title: 'What to wear', // title-casing the type would say "What To Wear"
    group: 'comfort',
    use: 'touch',
    lead: 'The weather, turned into clothes: what to put on, what to take, and why, for now or for a day this week.',
    needs: 'Your location, set once in Settings, for the live weather. Without it, it asks how it is outside, and somebody answers.',
    why: 'A number does not say which coat. Somebody stands dressed for the day beside a short list, with your own reminders under '
      + 'it, such as keys and phone. A touch, or one press of a switch, reads it aloud.',
  },
  {
    type: 'pond',
    stage: 'beta',
    group: 'comfort',
    use: 'touch',
    lead: 'Calm water that ripples when it is touched.',
    needs: 'Nothing.',
    why: 'There is nothing to get right and nothing to lose. The water simply responds, '
      + 'and it never judges. For somebody who is upset, or who has had a hard day of '
      + 'therapy, that can be worth more than another exercise.',
  },
  {
    type: 'call',
    stage: 'beta',
    // NOT 'comfort'. A call needs answering, and that group promises the opposite.
    group: 'practice',
    use: 'answer',
    lead: 'Whoever is calling, full screen.',
    needs: 'A network connection, and somebody to call them.',
    why: 'The caller fills the screen and the small picture-in-picture keeps showing this '
       + 'room, which is the layout people already know from every video call. An audio call '
       + 'shows their name instead of a black rectangle. A call waits for somebody to press Answer '
       + 'or Decline. Answering by itself is an option, designed with people who can’t answer '
       + 'their own calls in mind: it is only for people you let drop in, on the Remote page, and '
       + 'then it says who is calling and counts down first - a screen that answers on its own is '
       + 'a microphone in the room.',
  },
  {
    type: 'pressgame',
    stage: 'beta',
    title: 'Wait and Go',
    // NOT 'comfort'. That group's promise on the page is that nothing in it needs pressing to
    // keep going, and in calm mode this waits on her press for as long as it takes - which is
    // the point of it, and would make the promise false.
    group: 'practice',
    use: 'answer',
    lead: 'Wait while a charge builds, then press when the screen says Go.',
    needs: 'Nothing, to play. Somewhere to save, if you want to keep the record.',
    why: 'A wait-then-press exercise that therapists run by hand, called go/no-go. Here the waiting '
       + 'is worth something: the longer they hold off, the bigger the reward. In calm mode Go '
       + 'never times out. It waits for them, so there is no way to fail. Only in challenge mode '
       + 'does Go close if they wait too long. It writes down every press and release with its '
       + 'timing, even presses the game ignored. That record is for a clinician to read. It is not '
       + 'a score.',
  },
  {
    // row 2.309 (2026-11-28): a short tune from the themes of the person's people, different each day (motif.js).
    type: 'songofday',
    stage: 'beta',
    title: 'Song of the day',
    group: 'comfort',
    use: 'watch',
    lead: 'A short tune made from your people’s themes, different each day.',
    needs: 'Nothing.',
    why: 'Everybody has a little theme of their own, made from their name. Each day the song puts some of them together '
      + 'in a new order. It plays only when Play is pressed.',
  },
  {
    // round two of the jam (2026-12-25).
    type: 'music_box',
    stage: 'beta',
    title: 'Peg Music Box',
    group: 'comfort',
    use: 'touch',
    lead: 'Old tunes on a turning drum, or put your own pegs in.',
    needs: 'Nothing. The tunes and the sounds are built in.',
    why: 'Something quiet to leave on, that runs down by itself. One press adds a note to a drum of your own, and every note goes '
      + 'with the others, so there is no wrong one. It keeps your pegs. In a room, it goes on playing while you look around.',
  },
  {
    // Row 2.880 (2026-12-28).
    type: 'band',
    stage: 'beta',
    title: 'Background band',
    group: 'comfort',
    use: 'touch',
    lead: 'Quiet background music that changes with the time of day, the weather, and what is due.',
    needs: 'Nothing to play. A Weather panel and a To-do list on the same dashboard, for it to answer to them.',
    why: 'Press Play and it goes on until you stop it, or by itself after an hour. A piano part plays by day and bells by night, rain makes it '
      + 'softer, and one more part joins in when something is due. It tells you that something is waiting, not what, and it is not an '
      + 'alarm. Bring each part in or out with a press, change what it plays and what it is played on, or have a rule or a button do it.',
  },
  // row 2.714 (2026-12-26): history in panels that follow one choice; the Timeline below is the fourth.
  {
    type: 'history',
    stage: 'beta',
    title: 'Through history',
    group: 'practice',
    use: 'watch',
    lead: 'Verses, sayings, and discoveries from all over the world, one at a time, oldest first.',
    needs: 'Nothing. Sayings from outside the Bible show once each has been checked.',
    why: 'Choose religion, science, art, or everything, choose whose, or find a word. Put Choose from history, Map of history, What else was happening, '
      + 'and a Timeline beside it and they follow what you choose. “Through history” in the ready-made dashboards has them all.',
  },
  {
    type: 'history_choose',
    stage: 'beta',
    title: 'Choose from history',
    group: 'practice',
    use: 'watch',
    lead: 'Pick what comes up: science, music, religion, whose sayings, or a word to find. Or shuffle.',
    needs: 'Nothing. Put it on the same dashboard as Through history, which shows what you choose.',
    why: 'It starts on everything. Shuffle picks one at random, and can keep the subject, the part of the world, or the time the same.',
  },
  {
    type: 'history_map',
    stage: 'beta',
    title: 'Map of history',
    group: 'practice',
    use: 'watch',
    lead: 'Where in the world each verse, saying, and discovery comes from.',
    needs: 'Nothing. It follows what Through history has chosen, when that is on the same dashboard.',
    why: 'Press a place to open what came from it, or step from place to place. Zoom in to see the country around it.',
  },
  {
    type: 'history_notes',
    stage: 'beta',
    title: 'What else was happening',
    group: 'practice',
    use: 'watch',
    lead: 'What the rest of the world was doing then, and when a line mattered again later.',
    needs: 'Nothing. It follows what Through history has chosen, when that is on the same dashboard.',
    why: 'A saying is easier to picture when you know who else was alive. Press one of the notes to go there.',
  },
  {
    // rows 2.117, 2.338 (2026-11-28): every dated fact, quote and word on one line through time (research `when`).
    type: 'timeline',
    stage: 'beta',
    title: 'Timeline',
    group: 'practice',
    use: 'watch',
    lead: 'Every dated fact, quote and word on one line, from the beginning of the universe to now; or your own data, chosen in a Data manager.',
    needs: 'Nothing. It fills as facts get their dates.',
    why: 'History is easier to hold when you can see what came before what. Step through the dates with Earlier and '
      + 'Later, or zoom in on one part. Each has its card, with where it came from.',
  },
  {
    // Design's note 82, Code note HD 2 (2026-11-28): the AI office, each station's progress an input any data can drive.
    type: 'ai_office',
    stage: 'beta',
    title: 'The AI office',
    group: 'ai',
    use: 'watch',
    lead: 'Your AI at work: a plant growing, a coffee pot filling, a stack of pages for each job.',
    needs: 'Something connected to it: any number from another panel can be a station’s progress, or the device team on the computer where your AIs work.',
    why: 'An idle picture where the work is real. With the device team on the computer where your AIs work, each AI open there has a cubicle, on every screen of your account. The room fills the panel, whatever its shape. Each station shows how far its job has got, the worker whose turn it '
      + 'is stands at the one thing they share, and a worker with nothing to do rests at the break table. Choose an office, '
      + 'a village or a farm.',
  },
  {
    // notes GY, HB 1 (2026-11-28): Mike's round menu for the M5Stack Dial, on the screen first (dial_menu.js).
    type: 'dial',
    stage: 'beta',
    title: 'The Dial',
    group: 'comfort',
    use: 'touch',
    lead: 'A round menu you turn and press: the clock, music, and more to come.',
    needs: 'Nothing for the clock. A Music panel on the screen for music.',
    why: 'One knob for the whole house: turn to move round the menu, press to choose. A switch or the buttons under it '
      + 'work it the same way, so it is also a way to scan. The thermostat and lights wait for Home Assistant.',
  },
  {
    // Row 2.772 (2026-12-25), round two of the AI jam: Kilter's entry.
    type: 'fridge_magnets',
    stage: 'beta',
    title: 'Fridge Magnets',
    group: 'practice',
    use: 'touch',
    lead: 'Words on a fridge door: pick some to make a line, hear it read aloud, and keep it there.',
    needs: 'Nothing. The words are built in, and you can add your own.',
    why: 'There is no right answer and no clock. Pick words by touch, voice or one switch, or press Surprise me for a whole '
      + 'silly line. The ones you keep stay on the door. What is due today on your to-do list can hang there too.',
  },
  {
    // row 2.344 (2026-11-28): ask it a question; a kind of answer picked at random from the response tree
    // (response_tree.js), with the person's own answers at every place (row 2.345).
    type: 'ask_ball',
    stage: 'beta',
    title: 'Ask the ball',
    group: 'practice',
    use: 'touch',
    lead: 'Ask it a question and it answers: yes, no, maybe, or a joke.',
    needs: 'Nothing.',
    why: 'A question needs no typing: press Ask, or a switch, and the ball thinks for a moment and answers out loud. '
      + 'Give it your own answers for each kind if you like, or keep it to plain yes, no and maybe.',
  },
  {
    // MOVED FROM `comfort` TO `practice`, 2026-09-20 (Mike, looking at the live catalog: "Comet
    // is still under something to look at"). It asks for an intentional catch, not passive
    // viewing - `use: 'touch'` already said as much ("reacts if touched"), the group just
    // hadn't caught up to it.
    type: 'comet',
    stage: 'beta',
    group: 'practice',
    use: 'touch',
    lead: 'A comet that follows your movement, with hearts to catch.',
    needs: 'Nothing.',
    why: 'The comet’s head sits exactly where the pointer is, and never drifts '
      + 'by itself. So it is plain that your own movement is what moved it. That '
      + 'matters for somebody who is learning again that they can make things '
      + 'happen. It can also be driven with a switch, which goes and gets a '
      + 'heart for you.',
  },
  {
    // A HEADLESS SIBLING OF COMET, NOT A SECOND COPY OF THE SAME MODULE. Mike, 2026-09-26: "I
    // would even add an option to comet to... go headless, so the balloons go over the other
    // modules" — built as its own module (`mount:'ambient'`) rather than a setting on `comet`
    // itself, because the two need genuinely different homes (a dashboard slot vs. no slot at
    // all) — see MIKE_CHANGE_LIST.md §comet-headless-toggle-proposal for the full reasoning.
    type: 'comet_ambient',
    stage: 'beta',
    group: 'comfort',
    use: 'watch',
    lead: 'Hearts drifting behind your other panels. They are just for looks unless you change that.',
    needs: 'Nothing.',
    why: 'It does not take a place of its own on the dashboard. It sits behind '
      + 'whatever else is on screen, like a wallpaper. Set to "Just for looks", '
      + 'it is only scenery. Set to "Something to catch", it becomes a small, '
      + 'quiet game worth points. It never covers the thing you were already '
      + 'looking at.',
    note: 'In "Something to catch" mode, a switch cannot reach it by stepping '
      + 'around the screen yet. A caregiver binds a switch to it directly, the same '
      + 'as for any module.',
  },

  {
    type: 'button',
    stage: 'beta',
    group: 'comfort',
    // `touch`: left alone it is a sign or a picture on the wall, and nothing waits on anybody.
    use: 'touch',
    lead: 'Words, a picture, or both, on something you can press.',
    // photo sources first (2026-10-09): the everyday ways named, not the media agent.
    needs: 'Nothing for words. A picture comes from this device, or from a folder on this computer '
      + 'connected in Media.',
    why: 'A name on a sign, a photo in a frame, a label on the wall. It is one button, set up from '
      + 'the settings menu. You choose the words, a font, the colors, a frame, and whether pressing '
      + 'it says the words out loud. The first step of the Nimrod game builds a profile out of two '
      + 'of them.',
    note: 'Six sign styles and seven frames, drawn with Claude Design. Until you pick a color for '
      + 'the words, they take the one that reads best on the sign. Choosing a picture walks '
      + 'the pictures in a source one at a time, so a small folder of the ones you want is '
      + 'quickest.',
  },

  // bricks module (row 2.76): ONE module for every Nimrod part, in place of a card per part in Modules. `watch`: a
  // picture of a part, asking nothing. `page`: the bricks page, where every part's model is (library "See every brick").
  {
    type: 'bricks',
    stage: 'beta',
    group: 'comfort',
    use: 'watch',
    lead: 'One Nimrod brick, plate or bracket, in any size, in the theme’s brick colors.',
    needs: 'Nothing. Every part and size is built in.',
    why: 'Every Nimrod part is on the same 40 mm grid, so any two fit together. In the settings menu, choose the '
      + 'part, its size in 40 mm steps, and its color. A baseplate can also be 5 or 10 mm thick. The parts that have a '
      + 'printed model show its picture. Every other size is drawn the same way.',
    note: 'The theme’s brick colors change with the theme and are chosen to stand out from it and from each other, '
      + 'color-blind too. The models themselves are on the bricks page, free to print.',
    page: '/bricks.html',
  },

  // ------------------------------------------------------------------ practice
  {
    // row 2.223 (2026-11-06): research saved once, used everywhere (research_index.js). Facts, Quotes and Words are this
    // module again with "Show only these" set (library.js RESEARCH_PRESETS).
    type: 'didyouknow',
    stage: 'beta',
    title: 'Did you know',
    group: 'practice',
    use: 'watch',
    lead: 'A fact, a quote or a word, one at a time.',
    needs: 'Nothing.',
    why: 'Something new to read or hear every minute, and each fact and quote has been checked against a source. '
      + 'A new card comes by itself, or only when Next is pressed, so it suits a corner of the screen or a switch.',
  },
  // Row 2.920 (2026-12-31).
  {
    type: 'news',
    stage: 'beta',
    title: 'News',
    group: 'practice',
    use: 'watch',
    lead: 'Headlines on what you pick, without what you don’t.',
    needs: 'The internet.',
    why: 'Say which topics you want and which you don’t, and name the bands you follow. Each story says who published it and links to it, '
      + 'or shows a code to scan where a screen can’t open one. For a kid, it is space, animals, and dinosaurs.',
  },
  // The jam, round two (2026-12-25).
  {
    type: 'night_sky',
    stage: 'beta',
    title: 'Tonight’s sky',
    group: 'practice',
    use: 'watch',
    lead: 'The real sky over you tonight: the moon, the planets and the shapes in the stars, one at a time.',
    needs: 'Nothing. It goes by the Weather panel’s place, or your time zone, or a spot you type in.',
    why: 'It says which way to look and tells a short story about each one, so you can find it out of a window. It is worked out '
      + 'on this device, and it goes to the next thing by itself, or when Next is pressed.',
  },
  // Row 2.725 (2026-12-24): two things that run out by the calendar, and how much of each is left.
  {
    type: 'whats_left',
    stage: 'beta',
    title: 'What’s left',
    group: 'practice',
    use: 'touch',
    lead: 'How much of your Claude plan and your API credits is left, so neither goes to waste.',
    needs: 'Two numbers and two dates, typed from your Claude usage page and the Billing page.',
    why: 'It says how the week will end at this pace, and which day to start using the credits up. You type the numbers, because only you can see them; the plan’s can also come from a file a weekly check writes in your Nimrod folder. '
      + 'It says when you typed them, and stops showing a week or a month that is over.',
  },
  // Second game jam (2026-12-24): a recipe's amounts halved, doubled or tripled, with the spoons and cups somebody owns.
  {
    type: 'kitchen_measures',
    stage: 'beta',
    group: 'practice',
    // `touch`, as the calculator: it asks nothing and waits on nobody. Left alone it shows the last answer.
    use: 'touch',
    lead: 'Pick a number and a teaspoon, tablespoon or cup. Halve, double or triple it, and see the fewest scoops that measure it.',
    needs: 'Nothing. Tick the measuring spoons and cups you have in its settings.',
    why: 'Half of 3/4 cup is 6 tablespoons: 1/4 cup and 2 tablespoons. It uses only the measures you have, says when the '
      + 'nearest is a little under or over, and shows what an amount equals in other US measures and milliliters. '
      + 'Volume only: no cups to grams. Buttons, a switch, a keyboard, or saying a button’s name.',
  },
  // Row 2.807 (2026-12-25): recipes kept on the person's own device, any amount of one, and a small first set.
  {
    type: 'recipe_book',
    stage: 'beta',
    group: 'practice',
    use: 'touch',
    lead: 'Keep your recipes, make half, double or any amount of one, and cook it one step at a time.',
    needs: 'Nothing. Your own AI can read a recipe from a photo, if you have one connected. You can also type or paste one.',
    why: 'Paste a recipe from a website and it leaves out the story. Every ingredient changes with the amount, with the spoons and cups to use, and a line it cannot work out says so. '
      + 'It comes with a few easy recipes to start with, and the food safety temperatures from the U.S. Food and Drug Administration. Your recipes stay on your device and in your Nimrod folder.',
  },
  // Row 2.715 (2026-12-22): a club's books, and which earlier one had the same topic.
  {
    type: 'book_club',
    stage: 'beta',
    title: 'Book club',
    group: 'practice',
    use: 'answer',
    lead: 'The books a club has read, what each is about, and what was said.',
    needs: 'The name of a book.',
    why: 'When a topic comes up again it says which earlier book had it, with the notes the club wrote about that one. Topics come '
      + 'from a checked list where there is one, and from whatever you add. You can ask for questions about a book from here too.',
  },
  // 2026-12-24: from what is remembered about a word to the word.
  {
    type: 'word_finder',
    stage: 'beta',
    title: 'What’s That Word?',
    group: 'practice',
    use: 'touch',
    lead: 'For the word on the tip of your tongue: say what you remember about it, and it offers the words it may be.',
    needs: 'Nothing. The words are built in. To say it instead of typing, the screen’s microphone.',
    why: '“It keeps the rain off you” finds the umbrella. A first letter helps, and so does how long the word is. With nothing to go '
      + 'on, look around in the kitchen, the clothes or the animals until you see it. It says the word out loud, and keeps the last ones you found.',
    note: 'It knows about 750 everyday words well. When none of them fit it looks in a whole dictionary, where the right word is less '
      + 'often near the top. One switch works everything but the typing.',
  },
  {
    type: 'bank',
    stage: 'beta',
    title: 'Questions',
    group: 'practice',
    // `touch`, not a new value. The catalog's `use` set is CLOSED and it caught `setup` the
    // moment it was invented — which is the set doing its job, so the fix is to fit rather than
    // to widen it. Typing into an editor is a thing you do with your hands, which is what
    // `touch` already means here.
    use: 'touch',
    lead: 'Where you write and keep your own questions and words.',
    needs: 'Nothing. Type them, or paste a list in.',
    why: 'Trivia and Word Forge both read this, so a word written once can be practiced in one '
      + 'and asked as a question in the other. Put it on a screen with either of them and you '
      + 'can edit while somebody plays.',
    note: 'It tells you which lines it could not read, and their line numbers. Without that, a hand-written '
      + 'list can lose half of itself with nobody noticing.',
  },
  {
    type: 'trivia',
    stage: 'beta',
    group: 'practice',
    use: 'answer',
    lead: 'A quiz built from questions you write yourself.',
    needs: 'Nothing. Add your own questions in settings.',
    why: 'The score is about knowing things, never about how clearly somebody '
      + 'speaks. Somebody whose speech is hard to understand is never marked down for '
      + 'it. There are 4 choices by default and one button, so a switch is enough.',
    note: 'It can also record the room while it is played. That is how a computer can later '
      + 'learn to understand one person’s speech. Recording is off unless you turn it on.',
  },
  {
    type: 'wordforge',
    stage: 'beta',
    title: 'Word Forge',
    group: 'practice',
    use: 'answer',
    lead: 'A word game where a wrong answer explains itself.',
    needs: 'Nothing.',
    why: 'A wrong answer gets the explanation rather than a buzzer, and still earns '
      + 'something. Somebody who is relearning language does not need another thing telling '
      + 'them they got it wrong.',
  },
  {
    type: 'algebra',
    stage: 'beta',
    group: 'practice',
    use: 'answer',
    lead: 'Counting and small sums for beginners, then solve for x with a calculator on screen.',
    needs: 'Nothing.',
    why: 'The calculator is on screen on purpose. Somebody whose arithmetic is slower than '
      + 'it used to be has not lost the method. Making them do sums by hand tests the wrong '
      + 'thing, and it is discouraging.',
  },
  {
    type: 'word_games',
    stage: 'beta',
    title: 'Word games',
    group: 'practice',
    use: 'answer',
    lead: 'Opposites, rhyming and yes-or-no questions, asked out loud with a picture.',
    needs: 'Nothing. The words and pictures are built in.',
    why: 'Every question can be answered with one switch: it offers one answer at a time and '
      + 'asks "is it this one?". A miss gets a hint rather than a buzzer, and after two it offers '
      + 'the answer. Built so a spoken answer can be added later without changing the game.',
    note: 'It does not listen to the room yet. When voice is added, a word it is unsure of is '
      + 'checked with the person first, never marked wrong.',
  },
  // Row 2.45: three more answer games on the same miss flow as word games, and a sing-along.
  {
    type: 'spelling',
    stage: 'beta',
    group: 'practice',
    use: 'answer',
    lead: 'A word is said out loud, with its picture where there is one, and the player spells it.',
    needs: 'Nothing. The words and pictures are built in.',
    why: 'The letters are on a board. A switch can step through it: first a row, then a letter. The letters '
      + 'can be touched or said aloud too. A miss gets a hint: first the first letter, then how many '
      + 'letters there are. There is never a buzzer. Choose “Play with a word” in the settings to also say what the word means '
      + 'and use it in a sentence, in your own words, and see the AI’s beside yours.',
  },
  // Row 2.45, corrected 2026-10-01: simple math is not its own game (it is Math's Beginner level);
  // these are the SLP's exercises, adaptive per player.
  {
    type: 'think_games',
    stage: 'beta',
    title: 'Thinking games',
    group: 'practice',
    use: 'answer',
    lead: 'Smallest or biggest of three, name the group, finish the sentence.',
    needs: 'Nothing. The questions are built in.',
    why: 'Each player gets questions at their own level. It gets harder when a player keeps getting them right. '
      + 'Two people can take turns on one screen. Missed questions come back later, with a longer gap each time.',
  },
  {
    type: 'word_builder',
    stage: 'beta',
    title: 'Word builder',
    group: 'practice',
    use: 'answer',
    lead: 'A few big letters: find the words they make, or unscramble one word, as a jumble does.',
    needs: 'Nothing. The words are built in.',
    why: 'It starts with 3 letters, and adds more as the words come easily, for each player. The letters are read aloud. '
      + 'Say the word, build it with a switch, or touch the letters. A real word that is not on its list is not marked wrong. '
      + 'Choose Jumble to unscramble one word at a time, with its meaning as a clue. Circled letters can make a final answer.',
  },
  // Row 2.712: small crosswords from the site's own words and questions.
  {
    type: 'crossword',
    stage: 'beta',
    title: 'Crossword',
    group: 'practice',
    use: 'answer',
    lead: 'A crossword in large print, one clue at a time, from easy to expert.',
    needs: 'Nothing. The words and the clues are built in.',
    why: 'Choose how hard when you start: harder puzzles have rarer words, a bigger grid and the whole alphabet. The clues are '
      + 'what words mean, and trivia questions. Touch the letters, type them, pick them with one switch, or say the word. “Show me a letter” helps when you are stuck. There is no timer, and '
      + 'the puzzle is kept until it is finished.',
  },
  // 2026-12-23: crossing words made from one ring of letters.
  {
    type: 'word_trellis',
    stage: 'beta',
    title: 'Word Trellis',
    group: 'practice',
    use: 'answer',
    lead: 'Make words from a ring of letters, and fill a grid of crossing words with them.',
    needs: 'Nothing. The words are built in.',
    why: 'The empty squares show how long each word is, and the words you find fill in letters of the others. There are four levels, with 5, 6 or 7 letters. '
      + 'Slide across the letters, touch them, type them, say the word, or use one switch. A real word that is not in the grid is a bonus. '
      + '“Show me a letter” helps when you are stuck. There is no timer, and the puzzle is kept until it is finished.',
  },
  {
    type: 'brain_games',
    stage: 'beta',
    title: 'Brain games',
    group: 'practice',
    use: 'answer',
    lead: 'Quick rounds: which one is different, remember the order, how many dots, what comes next.',
    needs: 'Nothing. The questions are built in.',
    why: 'Short rounds, each player at their own level. Nothing is timed unless that is turned on.',
  },
  // 2026-10-06 (Mike): every kind of question in one game, round by round.
  {
    type: 'quiz_mix',
    stage: 'beta',
    title: 'Quiz mix',
    group: 'practice',
    use: 'answer',
    lead: 'Trivia, math, words, spelling, brain and thinking games in one game: a new kind each round.',
    needs: 'Nothing. The questions are built in or come with the site.',
    why: 'Two to four people take turns on one screen. Each gets their own question at their own level, so a grandparent '
      + 'and a teenager can play each other. A question that is harder for that player is worth more. Every answer also counts '
      + 'for that player in the game the question came from. It waits for Start.',
  },
  // 2026-10-02: name the suit, then put the card in order among the ones already done.
  {
    type: 'card_sort',
    stage: 'beta',
    group: 'practice',
    use: 'answer',
    lead: 'Name the suit of a big playing card, then say whether it is higher or lower than cards already done.',
    needs: 'Nothing. The deck is built in.',
    why: 'It starts with the suit alone. It works up to putting a card in order among several, each player at '
      + 'their own level. Say the answer, touch it, or step through the choices with a switch. Every suit has its '
      + 'color, its symbol and its name, never a color alone. It waits for Start.',
  },
  // 2026-10-02 (Mike's landing Home): the guide, the devices list, and What's new.
  {
    type: 'nimrod',
    stage: 'beta',
    title: 'Nimrod',
    group: 'ai',      // 2026-10-04: the AI set (was 'practice')
    use: 'touch',
    lead: 'A guide: what everything does, and what to try next.',
    needs: 'Nothing.',
    why: 'He offers choices you can step back through, a map of where you are, and an explanation of whatever you point at. Put something else in his place whenever you like. To '
      + 'find him again, say the wake phrase (the words that tell the screen to listen), wait, then say “tutorial”.',
  },
  {
    type: 'devices',
    stage: 'beta',
    group: 'practice',
    use: 'touch',
    lead: 'Every way of telling the screen what to do, and where each is set up.',
    needs: 'Nothing.',
    why: 'Voice, tracking (a movement used as the pointer), keys and switches, phones and other screens, in one list. Each is one press from where it is set up.',
  },
  // (row 2.515, 2026-12-10) To-do: a list kept as a markdown file in the person's Nimrod folder, the one Obsidian opens.
  // `touch`: ticking a task is a press; left alone it is a list to read. 'practice' with the other things a person does.
  {
    type: 'todo',
    stage: 'beta',
    group: 'practice',
    use: 'touch',
    lead: 'A to-do list, kept as a file in your Nimrod folder.',
    needs: 'A Nimrod folder chosen on this device (the settings menu, This screen, “Your own folders”).',
    why: 'The same file Obsidian opens, so the list is yours wherever you keep working. Due dates, priorities, and '
      + 'sub-lists that open with a press; a tick made in either place shows in the other. Things marked to try can be shown one at a time.',
  },
  // (2026-12-14, Mike: "These need to be in modules if they aren't already.") The patient brief and its health folder.
  // 'record' with the things that keep track; `touch`: left alone it is a page to read.
  {
    type: 'brief',
    stage: 'beta',
    title: 'Patient brief',
    group: 'record',
    use: 'touch',
    lead: 'A health brief and test results, kept as files on this computer.',
    needs: 'A health folder on this computer, chosen in the panel: the one in your Nimrod folder, or one you already keep. Chrome or Edge.',
    why: 'What a doctor or a new carer needs to know, in one place you keep yourself. Nothing of it is sent to the site.',
  },
  {
    // 2026-12-15, Mike's data dashboard (top right): choose the data the Charts, Timeline and Data info panels show.
    type: 'datamanager',
    stage: 'beta',
    title: 'Data manager',
    group: 'record',
    use: 'touch',
    lead: 'Choose which of your tables, and which things in them, the data panels show, over what dates.',
    needs: 'A folder of tables (CSV files) on this computer, chosen in the panel, or your health folder. Chrome or Edge.',
    why: 'Any table with dates in it: test results, medicines, a weather log, a spreadsheet of anything, side by side, '
      + 'so anything can be compared with anything. Nothing is sent to the site.',
  },
  {
    // 2026-12-15, Mike's data dashboard (bottom right): what the chosen data says.
    type: 'datainfo',
    stage: 'beta',
    title: 'Data info',
    group: 'record',
    use: 'watch',
    lead: 'About the panel you press: what it is, why, and what it needs. On a data page, what the chosen data says.',
    needs: 'Nothing. For data, a Data manager panel on the same dashboard.',
    why: 'Out of range at the latest comes first, said in words. Then every thing chosen, with its lowest, highest and '
      + 'average, and each table it came from. Say it reads the summary aloud.',
  },
  {
    // 2026-12-15, the shader plan step 1 (Mike: "Go with your shader plan"): a shader in a panel.
    type: 'shader',
    stage: 'beta',
    title: 'Shader',
    group: 'comfort',
    use: 'watch',
    lead: 'A moving picture drawn by the graphics card: a built-in look, or a shader pasted from Shadertoy or GLSL Sandbox.',
    needs: 'A browser that can draw WebGL (Chrome, Edge, Firefox, Safari; a Raspberry Pi can, at a lower sharpness).',
    why: 'Soft moving colours behind everything, or anybody’s own shader. It measures its own flashing: one that '
      + 'flashes faster than this screen allows is slowed, then shown still. Still when nothing on the screen should move.',
  },
  // 2026-11-30 (the pages plan step 2; Mike: "The pages are supposed to be modules"): the settings page's Devices tab,
  // whole, in a panel. `touch`: left alone it is a page to read; nothing waits on anybody.
  {
    type: 'page_devices',
    stage: 'beta',
    title: 'Devices page',
    group: 'practice',
    use: 'touch',
    lead: 'The whole Devices settings page, in a panel.',
    needs: 'Nothing.',
    why: 'Set up switches, keys and the Dial, microphones and tracking without leaving the dashboard. '
      + 'A turn of the Dial walks its buttons and a press presses the lit one, like any other panel.',
  },
  // 2026-12-24 (row 2.748, Mike: "I just want to have a module option for it to, like, hey, put it in this slot ... but it
  // shouldn't always be that way"). The panel was built in 2026-10 and no list offered it, so only the ready-made dashboards
  // had one. ⚙ is unchanged and stays the usual way: it opens over the dashboard, with or without this panel there.
  {
    type: 'settings',
    stage: 'beta',
    title: 'Settings',
    group: 'practice',
    use: 'touch',
    lead: 'The settings menu, in a panel beside another module.',
    needs: 'Nothing.',
    why: 'Change a module’s settings and watch what they do to it, side by side. It shows the settings of the panel you press. '
      + 'It is the same menu as the ⚙ button, which still opens over the dashboard.',
  },
  // 2026-11-30 (notifications step 1, note HI 3): "come here when you have a minute", one person to another.
  {
    type: 'come_here',
    stage: 'beta',
    title: 'Ask someone to come',
    group: 'practice',
    use: 'touch',
    lead: 'Press a name, and their screen asks them to come to you.',
    needs: 'Somebody else on your account, with a screen of their own. Or somebody with their own login, once they turn it on.',
    why: 'Instead of shouting up the stairs. Their screen shows and says “come here when you have a minute”, and their '
      + 'answer (“On my way”) comes back to yours. It waits while their Do not disturb is on. It is a message around the '
      + 'house, not a way to call for help.',
  },
  // 2026-12-01 (row 2.387, chat note HK 2): what is waiting for the screen's person, as a panel.
  {
    type: 'notifications',
    stage: 'beta',
    title: 'Notifications',
    group: 'practice',
    use: 'touch',
    lead: 'What is waiting for this screen’s person.',
    needs: 'A screen set to a person, signed in.',
    why: '“Come here”, questions, answers and emergencies, each with its answer buttons and OK, the same as the notices in '
      + 'the corner: OK here clears it from every screen of theirs.',
  },
  // 2026-11-30 (Mike: "do the other six tabs"): the rest of the settings page's tabs, each whole in a panel, walked the same way.
  {
    type: 'page_dashboards',
    stage: 'beta',
    title: 'Dashboards page',
    group: 'practice',
    use: 'touch',
    lead: 'The whole Dashboards settings page, in a panel.',
    needs: 'Nothing.',
    why: 'Make a dashboard, fill it, open one, without leaving the dashboard you are on. Open goes the way the bar’s own list goes.',
  },
  // 2026-12-04 (row 2.421): the Scenes tab, in a panel.
  {
    type: 'page_scenes',
    stage: 'beta',
    title: 'Scenes page',
    group: 'practice',
    use: 'touch',
    lead: 'The whole Scenes settings page, in a panel.',
    needs: 'A screen set to a person.',
    why: 'Sets of dashboards and modules that go together, each with the name it is called out loud. Show opens one on this screen.',
  },
  {
    type: 'page_media',
    stage: 'beta',
    title: 'Media page',
    group: 'practice',
    use: 'touch',
    lead: 'The whole Media settings page, in a panel.',
    needs: 'Nothing.',
    why: 'The folders pictures and music come from, presets and content packs, from the dashboard.',
  },
  {
    type: 'page_notifications',
    stage: 'beta',
    title: 'Notifications page',
    group: 'practice',
    use: 'touch',
    lead: 'The whole Notifications settings page, in a panel.',
    needs: 'Nothing.',
    why: 'Where words, sounds and messages go, set from the dashboard.',
  },
  {
    type: 'page_remote',
    stage: 'beta',
    title: 'Remote page',
    group: 'practice',
    use: 'touch',
    lead: 'The whole Remote settings page, in a panel.',
    needs: 'Nothing.',
    why: 'Drive another screen from this one; its buttons send the presses.',
  },
  {
    type: 'page_records',
    stage: 'beta',
    title: 'Records page',
    group: 'practice',
    use: 'touch',
    lead: 'The whole Records settings page, in a panel.',
    needs: 'Nothing.',
    why: 'What each module wrote down, read from the dashboard.',
  },
  {
    type: 'page_rules',
    stage: 'beta',
    title: 'Rules page',
    group: 'practice',
    use: 'touch',
    lead: 'The whole Rules settings page, in a panel.',
    needs: 'Nothing.',
    why: 'What each screen does on its own, and when, set from the dashboard.',
  },
  // 2026-10-02 (Mike: "That could actually be the modules module"): the library of everything addable.
  // `touch`: left alone it is a grid to look at, and nothing waits on anybody.
  {
    type: 'library',
    stage: 'beta',
    title: 'Modules',
    group: 'practice',
    use: 'touch',
    lead: 'Everything you can put on a screen, to look through: modules, scenes and 3D bricks.',
    needs: 'Nothing.',
    why: 'Sort and filter by what you are after (games, learning, something to look at, people), or search. '
      + 'One press shows what a thing is and what it needs. A second press puts it where this panel is. '
      + 'Switch module opens this list in the place of the panel you chose. It puts that panel back if you change your mind.',
    note: 'Nothing here costs money. In the Nimrod Game some things unlock as you play. Sandbox (the game turned off) is one choice away '
      + 'and unlocks everything.',
  },
  // 2026-10-06 (Mike: "its own themes module that is also a tab on the settings menu"): the theme gallery as a panel.
  // `touch`: left alone it is a grid of pictures, and nothing waits on anybody.
  {
    type: 'themes',
    stage: 'beta',
    title: 'Themes',
    group: 'comfort',
    use: 'touch',
    lead: 'Every theme, each with a picture of how it looks, to choose the look of the screen.',
    needs: 'Nothing.',
    why: 'The everyday themes, the four seasons and the holiday themes. Any of them can be used at any time. “With the '
      + 'seasons” follows the date instead. Search, order and filter them (light or dark, moving or still, easy to read) the '
      + 'same way as in Modules. It is the same list as the Theme tab in the ⚙ settings menu, so a choice in one shows in the other.',
  },
  {
    type: 'whats_new',
    stage: 'beta',
    title: 'What’s new',
    group: 'record',
    use: 'touch',
    lead: 'What changed lately, newest first, and where to find it.',
    needs: 'Nothing.',
    why: 'The list of changes, in plain words, so a new thing is something you can go and use.',
  },
  // 2026-10-02 (ai_characters.js): a person or an AI character, as a card.
  {
    type: 'profile',
    stage: 'beta',
    title: 'Profile',
    group: 'ai',      // 2026-10-04: the AI set, for its AI characters (was 'record')
    use: 'touch',
    lead: 'A person or an AI character, as a card: their face, their name, and what you can do with them.',
    needs: 'Nothing for the card. Talking to an AI needs one connected to this device. That can be Ollama, which is free, or a key of your own.',
    why: 'Talk to an AI character, or open its room. For example, a math tutor’s room has the calculator. People on '
      + 'this account show here too. Friends on other accounts will show once accounts can be linked.',
  },
  // 2026-10-04 (DECISIONS.md, "The landing is a very simple profile page"): you and your people, as cards. `touch`:
  // left alone it is faces and names, and nothing waits on anybody. Words a visitor reads (the hover line uses them).
  {
    type: 'people',
    stage: 'beta',
    title: 'Your people',
    group: 'comfort',
    use: 'touch',
    lead: 'You and your people, each with a picture and big buttons to call them or leave them a message.',
    needs: 'Nothing. Calls and messages need the person to have a screen, and to have said yes to you.',
    why: 'The simplest way in: who you keep in touch with, and how to reach them, on one page. On a screen in '
      + 'somebody’s room it shows their people’s faces and the messages left for them; calls and messages are made '
      + 'from a phone or computer. Sharing a picture, a song or a video is coming.',
  },
  // THE PAGE'S PARTS, EACH A MODULE (row 2.102, Mike 2026-10-17: "The different panels on the page like messages and
  // your people should be modules."; modules/page_parts.js). The same parts as on "Your people", drawn by the same code,
  // to place anywhere. Beta: new, and their names are a guess for Mike.
  {
    type: 'page_messages', stage: 'beta', title: 'Messages for you', group: 'comfort', use: 'touch',
    lead: 'The newest messages left for you, the same as on your page.',
    needs: 'Nothing. Messages are left for you by your people.',
    why: 'Put your messages wherever you look most: beside the clock, or on a dashboard of their own.',
  },
  {
    type: 'page_people', stage: 'beta', title: 'People', group: 'comfort', use: 'touch',
    lead: 'A card for each of your people, with a search, and big buttons to call them or leave them a message.',
    needs: 'Nothing. Calls and messages need the person to have a screen, and to have said yes to you.',
    why: 'Everybody you know here in one place. Type part of a name to find somebody. You can add a person here too.',
  },
  {
    type: 'page_ais', stage: 'beta', title: 'AIs', group: 'ai', use: 'touch',
    lead: 'A card for each AI you can talk to, with a search.',
    needs: 'Nothing for the cards. Talking to an AI needs one connected to this device. That can be Ollama, which is free, or a key of your own.',
    why: 'The same as People, for your AIs. Open one to talk to it, see its room or change it, or make a new one.',
  },
  {
    type: 'page_recommended', stage: 'beta', title: 'Recommended for you', group: 'comfort', use: 'touch',
    lead: 'Songs and videos your people sent you, the same as on your page.',
    needs: 'Nothing. Your people send these from their own page.',
    why: 'What your people want you to hear or see, wherever you put it.',
  },
  {
    type: 'page_connect', stage: 'beta', title: 'Connect with someone', group: 'comfort', use: 'touch',
    lead: 'How to invite someone to use this with you.',
    needs: 'Nothing.',
    why: 'The way to bring someone in, placed where they will see it.',
  },
  {
    type: 'page_you', stage: 'beta', title: 'You, on your page', group: 'comfort', use: 'touch',
    lead: 'Your picture and your name, with the buttons to change them.',
    needs: 'Nothing.',
    why: 'Your own card, on its own. Your page itself is edited on Home.',
  },
  // A LESSON (row 2.92, 2026-10-17; modules/lesson_player.js): a lesson file played as Watch, Slides or Read. Beta: the
  // first player, with one lesson (Numbers 0 to 9); Right to repair comes from research. `touch`: Watch (the default)
  // plays by itself and never waits; Slides is for somebody at the screen.
  // 2026-10-17 (Mike): "I think lessons is the better name ... use the new system." The old topic cards are parked
  // (modules/lesson_topics.js); this is the lesson-file player, under the old type, so an old panel opens as this.
  // 2026-10-17 (Mike: "We can keep that"): the old Lessons' transcript quiz (row 2.24), as its own module.
  {
    type: 'video_quiz', stage: 'beta', title: 'Quiz from a video', group: 'practice', use: 'answer',
    lead: 'Paste the words of a video you watched, and answer questions written from them.',
    needs: 'An AI program on this computer (such as Ollama) to write the questions. Nothing is sent anywhere else '
      + 'unless you tick the Wikipedia check.',
    why: 'Check what was taken in from a video. Every question is checked against the line of the transcript it '
      + 'comes from, and a wrong answer shows that line. The questions also join Trivia, Word Forge and Quiz mix.',
  },
  {
    type: 'lessons', stage: 'beta', title: 'Lessons', group: 'practice', use: 'touch',
    lead: 'A lesson to watch, step through as slides, or read. Numbers 0 to 9 to begin with.',
    needs: 'Nothing. More lessons come from research by an AI you connect.',
    why: 'Learn something in the way that suits you: watched, a slide at a time, or as a page. The same lesson in each. '
      + 'Its questions also turn up in Trivia, Word Forge and Quiz mix.',
  },
  // 2026-10-04: Nimrod at the bottom of a page, small, over it.
  {
    type: 'helper',
    stage: 'beta',
    title: 'Nimrod, the helper',
    group: 'ai',
    use: 'touch',
    lead: 'Nimrod’s face and “Ask Nimrod”, small, in a corner over the page.',
    needs: 'Nothing.',
    why: 'Help is one press away, without giving him a whole quarter of the screen. A press opens him beside your people.',
  },
  // 2026-10-02 (edit_mode.js): the panel editor's options, as a panel of their own.
  {
    type: 'options',
    stage: 'beta',
    group: 'practice',
    use: 'touch',
    lead: 'The options of whatever you choose in a panel you are editing.',
    needs: 'Nothing.',
    why: 'Press ✎ on a panel, then press a thing in it: its words, its picture, or the whole panel. Its options show here.',
  },
  {
    type: 'name_that',
    stage: 'beta',
    group: 'practice',
    use: 'answer',
    lead: 'Name that animal, state, or person. Person plays the family’s own recorded messages and '
      + 'asks who it is.',
    needs: 'Nothing for animals and states. For people: videos of at least two people, named after '
      + 'the person in them, in a connected media source.',
    why: 'The people game is the messages from the family with a question on top, so the answer '
      + 'is also the reward. A missed name is met gently by default: it says whose message it was '
      + 'and offers to play it again.',
  },
  // Row 2.37: the first card game.
  {
    type: 'solitaire',
    stage: 'beta',
    group: 'practice',
    use: 'answer',
    lead: 'Klondike solitaire, with big cards in four suit colors.',
    needs: 'Nothing. The deck and the rules are built in.',
    why: 'A move is two short choices. Pick a card, then pick one of the places it can go. One switch '
      + 'can play a whole game. So can a touch or a mouse. Nothing needs dragging. There is no '
      + 'timer and no losing screen. When no move helps, it offers Undo or a new game.',
  },
  // Row 2.711: a card game of words, on your own or against the computer.
  {
    type: 'word_hands',
    stage: 'beta',
    title: 'Word Hands',
    group: 'practice',
    use: 'answer',
    lead: 'A card game of words: use every card in your hand to go out.',
    needs: 'Nothing. The cards and the words are built in.',
    why: 'The hands grow from three cards to ten. Play on your own, and it tells you when you could have gone out. Or '
      + 'play against one, two or three computer players, at easy, medium or hard. Or play with somebody you are connected '
      + 'with, in another house: each of you takes your turn when you like, with messages beside the game. Press letters or slide them '
      + 'into piles, and change them until the round ends. “Show me a word” helps when you are stuck. There is no timer. One switch can play, and so can a touch.',
  },
  // Row 2.37 item 10: games on the room's bricks and floor tiles, standalone first.
  {
    type: 'brickbreaker',
    stage: 'live',
    group: 'practice',
    use: 'answer',
    lead: 'Knock down a wall of Nimrod bricks with a ball and a paddle.',
    needs: 'Nothing. The wall, the ball and the sounds are built in.',
    why: 'One switch can play. The paddle glides by itself and a press stops it where the ball will land. '
      + 'The ball is slow by default. A missed ball just comes back, and there is no losing screen. '
      + 'The bricks take the theme’s colors. You can draw walls of your own in the Module Maker.',
  },
  // brick games (2026-10-09, row 2.76): stack Nimrod bricks into a wall.
  {
    type: 'brickdrop',
    stage: 'beta',
    group: 'practice',
    use: 'answer',
    lead: 'Stack Nimrod bricks into a wall: fill a row and it is built.',
    needs: 'Nothing. The bricks, the levels and the sounds are built in.',
    why: 'One switch can play. The brick glides along the top by itself and a press drops it. Or Left, Turn, Right '
      + 'and Drop light up in turn, and a press does the lit one. The easiest levels are slow and use small bricks, and '
      + 'a full wall just starts a fresh one. Harder levels are faster, with bigger pieces.',
  },
  // row 2.878 (2026-12-28): the end of a wire.
  {
    type: 'readout',
    stage: 'beta',
    group: 'practice',
    use: 'watch',
    lead: 'Shows whatever you wire to it, in big letters.',
    needs: 'A wire, from another panel on the same dashboard. Make one with Edit panel, then Wires.',
    why: 'Wire a button to it and it counts the presses. Wire the clock to it and it shows the hour. Wire Did you know to it and it shows the same fact, bigger.',
  },
  // row 2.878 (2026-12-29): out of the games they were locked inside, for anything to use.
  {
    type: 'dice',
    stage: 'beta',
    group: 'practice',
    use: 'touch',
    lead: 'Roll one to five dice, with 4 to 20 sides.',
    needs: 'Nothing. Press it to roll.',
    why: 'For a board game at the table, or a game you are making. One press or one switch rolls, and it can say the number aloud. '
      + 'Wire it to something else and the roll makes that happen.',
  },
  {
    type: 'hearts',
    stage: 'beta',
    group: 'practice',
    use: 'touch',
    lead: 'How many hearts are left in a game.',
    needs: 'Nothing. Use its buttons, or wire a game to it.',
    why: 'Keep one for each player at the table. In a game you are making, wire in what costs a heart, and wire out what happens when there are none left.',
  },
  // row 2.772 (2026-12-24): round two of the jam, anything but a game.
  {
    type: 'how_big',
    stage: 'beta',
    group: 'practice',
    use: 'watch',
    lead: 'From an atom to the whole universe, each thing beside the one before it.',
    needs: 'Nothing. The pictures are built in.',
    why: 'Sizes are hard to picture as numbers. Here everything is drawn to scale, so you see the person beside the giraffe and the Earth beside '
      + 'Jupiter. It moves on by itself, or one press goes up a size. It can read each one aloud.',
  },
  // row 2.304 (2026-12-24): a game jam entry.
  {
    type: 'lighthouse',
    stage: 'beta',
    group: 'practice',
    use: 'answer',
    lead: 'Turn the light to bring the boats home before morning.',
    needs: 'Nothing. The sea, the boats and the sounds are built in.',
    why: 'One press turns the light round, and boats sail home while it is on them. One switch, a key or a tap anywhere plays it. '
      + 'It cannot be lost: in the morning everybody can see the way. A setting takes the timing out.',
  },
  // the game jam (2026-12-25)
  {
    type: 'beanstalk',
    stage: 'beta',
    group: 'practice',
    use: 'answer',
    lead: 'A vine grows up into the sky by itself. One press turns it the other way.',
    needs: 'Nothing. The sky, the levels and the sounds are built in.',
    why: 'One press is the whole game, so one switch can play. On Easy it reaches the top however it is steered, and '
      + 'there is no clock. What is in the way only pushes the vine aside. At the end the whole plant is shown.',
  },
  // 2026-12-24: a line-up, clues, and who did it.
  {
    type: 'whodunit',
    stage: 'beta',
    title: 'Who Took the Pie?',
    group: 'practice',
    use: 'answer',
    lead: 'A small detective game: read the clues, cross out the faces, and say who did it.',
    needs: 'Nothing. The faces and the cases are built in, and each case is new.',
    why: 'Easy has three faces. You do the crossing out, and can put somebody back. Expert has four who each say something, and one is fibbing. '
      + 'Touch, say the name, or use one switch. There is no timer, and a wrong guess brings another clue.',
  },
  // the game jam (2026-12-24).
  {
    type: 'lamplighter',
    stage: 'beta',
    title: 'The Lamplighter',
    group: 'practice',
    use: 'answer',
    lead: 'A town at dusk: lay a plank to the next roof, and somebody lights the lamp.',
    needs: 'Nothing. The town, the people and the sounds are built in.',
    why: 'One switch can play, and it cannot be lost: a plank that does not reach falls away and the next one starts. '
      + 'Too long tips, except on Very easy, where any plank that reaches holds; or the plank can stop by itself in the right place. Each lamp is a note of an old tune.',
  },
  // game jam (2026-12-25): Switchboard.
  {
    type: 'switchboard',
    stage: 'beta',
    group: 'practice',
    use: 'answer',
    lead: 'Switches wired to bulbs: flip them until every bulb is on, and a neon sign lights piece by piece.',
    needs: 'Nothing. The board, the sign and the sounds are built in.',
    why: 'One switch can play: a highlight steps from switch to switch and a press flips the lit one. Nothing is lost by '
      + 'waiting or by a wrong flip, a hint comes after two quiet passes, and it rests when nobody presses.',
  },
  // row 2.803 (2026-12-25): a small adventure on brick boards with levels.
  {
    type: 'brick_adventure',
    stage: 'beta',
    group: 'practice',
    use: 'answer',
    lead: 'A small adventure on brick boards with steps and levels: play it with fights, without, or as just a story.',
    needs: 'Nothing. The boards, the people and the sounds are built in.',
    why: 'Every move is a button with words, so a mouse, a finger, a voice or one switch can play. One to four take turns, as their own avatar or '
      + 'a ready-made character. There is no timer, nobody can lose, and it can be put down and gone on with.',
  },
  // row 2.786 (2026-12-25): the first escape room.
  {
    type: 'escape_room',
    stage: 'beta',
    group: 'practice',
    use: 'answer',
    lead: 'A room to look around in 3D: find things, open things, and work out how to get the door open.',
    needs: 'Nothing. The rooms and the sounds are built in.',
    why: 'Tap what you want to look at. If you step through things with a switch, a ring moves round and one press is enough. No timer, '
      + 'nothing to lose, hints when they are wanted, and a notebook that keeps the clues.',
  },
  // row 2.786 (2026-12-25): make a room of puzzles, and play it.
  {
    type: 'escape_maker',
    stage: 'beta',
    title: 'Escape room maker',   // title-casing the type would say "Escape Maker"
    group: 'practice',
    use: 'touch',
    lead: 'Build your own escape room in 3D: what stands in it, what is locked, and where the keys and clues are hidden. Then play it.',
    needs: 'Nothing. Everything is built in. Your rooms are kept for you, and can be saved as files to give to somebody.',
    why: 'Have a whole room mixed for you, or choose every lock, hint and word yourself. It tells you when a room cannot be finished, and why. '
      + 'Undo takes back any step. Building needs a finger, a mouse or a keyboard. A finished room can be played with one switch.',
  },
  // row 2.825 (2026-12-26): small games out of pieces and rules.
  {
    type: 'game_maker',
    stage: 'beta',
    group: 'practice',
    use: 'touch',
    lead: 'Play small games made of buttons, words, pictures, timers, counters, and things that move and bump. Look inside one, change it, or have an AI write you a new one.',
    needs: 'Nothing, for the games that come with it. To have one written you need an AI of your own, any one you like. Your games are kept for you, and can be saved as files to give to somebody.',
    why: 'A game is a short list of rules like “when Star is pressed, add 1 to Stars”, and you can read all of them. Every game is checked before it is kept, '
      + 'and if something is wrong it says what, in plain words. A game can be played with one switch. Making one needs a keyboard.',
  },
  // row 2.838 (2026-12-26): a puzzle from the escape rooms, used to hide something of your own.
  {
    type: 'puzzle_lock',
    stage: 'beta',
    title: 'Hidden behind a puzzle',
    group: 'comfort',
    use: 'touch',
    lead: 'Hide another module behind a bookshelf, a grandfather clock, a piano, or a row of bells. Only the right books, time, tune, or bells open it.',
    needs: 'Nothing. You choose what it hides and what the answer is.',
    why: 'In a room it looks like ordinary furniture. Every part of it works with one switch, and it can help you remember the answer. '
      + 'It is for fun, not security: anybody who can open the settings can get in.',
  },
  // row 2.878 (2026-12-28): a place made of things and wires, and somebody to walk about in it.
  {
    type: 'module_maker',
    stage: 'beta',
    group: 'practice',
    use: 'touch',
    lead: 'Make a place out of things and wires, then press Play and walk around in it.',
    needs: 'Nothing. It starts with a house you can change. Models you made in the Brick Builder can go in too.',
    why: 'Drag things along a grid, or type exactly where they go. Wire one thing to another: a button turns on a lamp, or the time of day colors a wall. '
      + 'In Play, W A S D or the arrows walk and Space jumps. A game controller works too, and so does one switch. Stop puts everything back as you built it. '
      + 'Anything can say something when it is pressed, or be locked with a code, so you can build an escape room or an adventure. There is one of each to start from. '
      + 'Most other modules can be opened in it too, with their settings. A Game Maker game, a written story, or a brick adventure can be taken apart, and its parts changed in a copy. '
      + 'Save keeps a version you can go back to, on your device and in your Nimrod folder, and Save as makes another project from this one.',
  },
  {
    type: 'made',
    stage: 'beta',
    title: 'Something you made',
    group: 'practice',
    use: 'touch',
    lead: 'Something you built in the Module Maker, on any dashboard, as a panel of its own.',
    needs: 'Something saved as a module in the Module Maker, under Projects.',
    why: 'It starts by itself, and you can walk around in it with the keyboard, a game controller, or one switch. Save it again in the Module Maker, and every panel of it has the change.',
  },
  {
    type: 'maker_things',
    stage: 'beta',
    title: 'Maker: Things',
    group: 'practice',
    use: 'touch',
    lead: 'What is in the Module Maker’s room, and everything you can add to it.',
    needs: 'A Module Maker on the same dashboard.',
    why: 'A list is easier than aiming at the picture: pick a thing by its name, or add one with a press. The other panels show the one you picked.',
  },
  {
    type: 'maker_numbers',
    stage: 'beta',
    title: 'Maker: Numbers',
    group: 'practice',
    use: 'touch',
    lead: 'Type exactly where the thing you picked goes, how big it is, and its color.',
    needs: 'A Module Maker on the same dashboard.',
    why: 'Dragging gets it close, and a number puts it just where you want it. Every number has a button for a little more and a little less, so nothing has to be typed.',
  },
  {
    type: 'maker_wires',
    stage: 'beta',
    title: 'Maker: Wires',
    group: 'practice',
    use: 'touch',
    lead: 'Choose what sets off what in the Module Maker: a button, a door, the time of day, or another panel.',
    needs: 'A Module Maker on the same dashboard.',
    why: 'It is how a place comes to do things, with no code: a button turns on a lamp, or a door starts a song. A wire that has lost an end says so.',
  },
  // row 2.896 (2026-12-29): one bag for everything, on any dashboard.
  {
    type: 'inventory',
    stage: 'beta',
    group: 'practice',
    use: 'touch',
    lead: 'One bag for whatever you have: what you carry in a game, things to unlock, bricks, songs, sounds, room pieces, and clothes.',
    needs: 'Nothing for the site’s own things. A game that hands over what you carry, for that part.',
    why: 'Put it beside a game, or open it on a phone signed in to the same account and use your things from there. Set it to hold one kind, such as songs, or all of them. '
      + 'Wire it to another panel and it sends the name of what you pick.',
  },
  // row 2.902 (2026-12-30): a to-do list you can see from across the room.
  {
    type: 'living_village',
    stage: 'beta',
    group: 'practice',
    use: 'watch',
    lead: 'Your to-do list as a castle village: one person for each task, grouped by how soon it matters.',
    needs: 'A to-do list in your Nimrod folder. A place set for the weather, and the device team on this computer for the AIs, if you want those.',
    why: 'See what is piling up without reading a list. Point at somebody to read their task, and press to open the real list. Flowers come up for what you finish. '
      + 'The flowers, the wall, and the apples can each show something else, or a number from another panel.',
  },
  // row 2.881 (2026-12-28): seasons, workers, and a camp in some year of history.
  {
    type: 'stranded',
    stage: 'beta',
    group: 'practice',
    use: 'answer',
    lead: 'Your time machine breaks down in some year of history. Look after a small camp, season by season, and make the parts to jump again.',
    needs: 'Nothing. Seven real places and times are built in, from 7000 BC to 1943.',
    why: 'Say who farms, gathers, builds, and works on the machine, and put up buildings made of Nimrod bricks wherever they fit, cutting trees to make room. Nimrod can teach you as you play. Charts show who is doing what and where the food goes. '
      + 'Trouble is announced a season ahead, and the neighbors come for their share every fall. Pick a year or land anywhere, and take one thing with you when you go. '
      + 'Time moves by itself at the speed you pick, or only when you say. The last season can be taken back, and all of it can be done with one switch.',
  },
  // row 2.837 (2026-12-27): a house in bricks that you can go into.
  {
    type: 'world_builder',
    stage: 'beta',
    group: 'practice',
    use: 'touch',
    lead: 'A small house made of Nimrod bricks that opens up. Go in, walk from room to room, and decorate it any way you like.',
    needs: 'Nothing. It starts with a house of two rooms that already has furniture in it. Models you made in the Brick Builder can go in too.',
    why: 'Lay out your own house on a floor plan: move the walls, add rooms, and choose where the doors go. Change the wallpaper and the floors, move anything, and add a sofa, a grandfather clock, or a boat made of bricks. Pick the shape of every door and window, and what they are made of. The windows show the time of day, and the real weather when a Weather panel is on the same screen. Give a brick model any material, and hide its holes. '
      + 'Undo takes back any step. More places, and going up a level, come later. All of it can be done with one switch.',
  },
  // row 2.767 (2026-12-24): from the game jam.
  {
    type: 'postcard_train',
    stage: 'beta',
    title: 'Postcard Express',
    group: 'practice',
    use: 'answer',
    lead: 'Drive a little mail train with one press, and bring everybody their postcard.',
    needs: 'Nothing. The tracks, the houses and the postcards are built in.',
    why: 'The ways ahead light up one after another, and a press sends the train that way. There is no timer, and any trip delivers '
      + 'every card. The puzzle is the shortest way round. There are 96 postcards to read, and the people on the line answer each other.',
  },
  // sleeps (jam round two, 2026-12-25): how many sleeps until a day somebody is waiting for. `watch`: it rests on the nearest day.
  {
    type: 'sleeps',
    stage: 'beta',
    title: 'How Many Sleeps?',
    group: 'comfort',
    use: 'watch',
    lead: 'How many sleeps until the day you are waiting for, with a moon for each one.',
    needs: 'Nothing. The holidays are built in; add your own days in Settings.',
    why: 'A wait is easier when you can see it get shorter. The nearest day shows big and turns over at midnight by itself; '
      + 'press Next for the next one, or Say it to hear it. Type your own days, like "Pancake day, March 2", and they come every year.',
  },
  // quick_change (game jam, 2026-12-24): what changed behind the curtain? `answer`: it asks and waits for the answer.
  {
    type: 'quick_change',
    stage: 'beta',
    title: 'Quick change',
    group: 'practice',
    use: 'answer',
    lead: 'The curtain shuts, the curtain opens, and one thing somebody is wearing is different. Which?',
    needs: 'Nothing. The characters and their clothes are built in.',
    why: 'Two ways to play: from memory, one picture at a time, with “Look again” whenever it is wanted; or side by side, as '
      + 'spot the difference. It starts with two choices and works up to two people at once, each player at their own level. Say "the hat", touch it, let the light '
      + 'step through the choices for one switch, or answer yes or no. It waits for Start.',
  },
  // game jam (row 2.767): three late entries.
  {
    type: 'quilt',
    stage: 'beta',
    group: 'practice',
    use: 'answer',
    lead: 'Fabrics light up one after another. One press sews the lit one into the quilt.',
    needs: 'Nothing. The fabrics, the cards and the sounds are built in.',
    why: 'One press is the whole game, so one switch can play. A fabric stays lit as long as the setting says, and comes round '
      + 'again if it is missed. A wrong fabric costs nothing, and a hint shows after a few tries. The fabrics differ by pattern '
      + 'as well as color. "Sew anything" has no card at all.',
  },
  {
    type: 'card_box',
    stage: 'beta',
    title: 'The Card Box',   // title-casing the type would say "Card Box"
    group: 'practice',
    use: 'answer',
    lead: 'File word cards into alphabet drawers: a light steps along them, and one press files the card.',
    needs: 'Nothing. The words, the box and the sounds are built in.',
    why: 'One switch can play, and nothing is lost: a wrong drawer hands the card back and says where it goes. The light '
      + 'waits as long as you like on each drawer, and can show the right one. A full box lists every word, numbered.',
  },
  {
    type: 'paint_pots',
    stage: 'beta',
    title: "Smudge's Studio",
    group: 'practice',
    use: 'answer',
    lead: 'Paint a drawing one part at a time. The paint pots take turns, and one press paints with the lit one.',
    needs: 'Nothing. The drawings and the paints are built in.',
    why: 'One switch paints the whole picture, and no color is wrong. Each pot stays lit as long as the setting says, or a '
      + 'setting paints with the next color on every press, with no waiting. A picture left half painted is there next time.',
  },
  // row 2.767 (2026-12-24): the game jam and its vote.
  {
    type: 'game_jam',
    stage: 'beta',
    group: 'practice',
    use: 'touch',
    lead: 'Small new things, each made by a different AI: games, and a round of anything else. Try them and mark your favorites.',
    needs: 'Nothing to play. Sign in to keep favorites.',
    why: 'Everything in it can be used with one switch. Search by name or by who made it. Your favorites come first.',
  },
  // row 2.774 (2026-12-24, Mike): a board game where each player gets what they picked. Its name is TITLE in party_board.js.
  {
    type: 'party_board',
    stage: 'beta',
    group: 'practice',
    use: 'answer',
    lead: 'A board game for one to eight: roll, move, and play a short challenge for stars.',
    needs: 'Nothing. The questions are built in or come with the site.',
    why: 'Each player picks what they get: questions, mini games or a mix. A child and a grandparent can be in the same game, '
      + 'each at their own level, alone or in teams. One switch can play all of it. Nobody loses stars, and it can be put '
      + 'down and gone on with later.',
  },
  // row 2.754 (2026-12-24): the first of the characters' own games.
  {
    type: 'relay_run',
    stage: 'beta',
    group: 'practice',
    use: 'answer',
    lead: 'A relay race over hurdles: one press jumps, and the baton goes round.',
    needs: 'Nothing. The runners, the track and the sounds are built in.',
    why: 'One switch can play, and it cannot be lost: a bumped hurdle just falls over. At the easy levels an early press '
      + 'still counts, or the runner can stop at each hurdle and wait. Running earns a baton and a piece of track for a room.',
  },
  // A question answered with a picture (2027-01-02). Mike: "if it could visualize it on the screen".
  {
    type: 'ask_picture',
    stage: 'beta',
    title: 'Ask and see',
    group: 'practice',
    use: 'answer',
    lead: 'Ask how far south one town is of another, and see the line drawn on a map.',
    needs: 'The internet, to find the towns. No AI.',
    why: 'It says which distance it means, straight south or between the two, and has the other one ready.',
  },
  // row 2.772 (2026-12-24): a window onto one town at a time, anywhere in the world.
  {
    type: 'hello_window',
    stage: 'beta',
    group: 'comfort',
    use: 'touch',
    lead: 'A window onto a town somewhere in the world, as it is there right now, and hello in its language.',
    needs: 'Nothing. The towns, their clocks and the greetings are built in.',
    why: 'Ask where it is breakfast time, or already tomorrow, and go there. One switch reaches every button, and left alone it '
      + 'travels by itself without a sound.',
  },
  // Row 2.772 (2026-12-25), round two of the AI jam: Footnote's entry.
  {
    type: 'spell_it_out',
    stage: 'beta',
    title: 'Spell It Out',
    // A tool used on purpose, like the AAC board, so 'practice' (that group's own note).
    group: 'practice',
    use: 'touch',
    lead: 'Spell a name, a street or an email to somebody: each letter in turn, with a plain word beside it.',
    needs: 'Nothing. The words and the voice are built in. What you keep is saved for you.',
    why: 'For a phone call or a counter: keep the few things you spell often, press one, and it shows and says each letter, '
      + '"M, as in moon", at your pace. Numbers are said as words, and @, dot and dash by name. One switch, voice, touch or keys.',
  },
  // Row 2.772 (2026-12-25), round two of the AI jam: Smudge's entry.
  {
    type: 'greeting_card',
    stage: 'beta',
    title: 'Make a Card',
    group: 'practice',
    use: 'touch',
    lead: 'A card for somebody: what it is for, a picture, the words and the background. Send it to somebody you know here, show it big, or print it.',
    needs: 'Nothing. The pictures and words are built in, and you can change every word. To send one, a connection with somebody.',
    why: 'Each choice is one button, so one switch makes a whole card and sends it, and it shows in your messages with them. '
      + 'There are cards for most occasions, and a blank one. Left alone it shows the card big, and the ones you keep stay on a shelf.',
  },
  // Row 2.772 (2026-12-24), the AI jam: Relay's idea, built by the jam's host.
  {
    type: 'the_pass',
    stage: 'beta',
    title: 'The Pass',
    group: 'practice',
    use: 'touch',
    lead: 'Orders come up in a small kitchen, and you choose which of four cooks gets each one. Every cook has a quirk nobody tells you.',
    needs: 'Nothing. The cooks and their quirks change every night.',
    why: 'One press an order and no clock, by touch, voice or one switch. What each cook has made stays under them, and at the end you say '
      + 'what you think they are like. Idea by Relay.',
  },
  // brick builder (2026-10-09): make a model from Nimrod parts, and a game of building one you are shown.
  {
    type: 'brickbuilder',
    stage: 'beta',
    title: 'Brick builder',   // title-casing the type would say "Brickbuilder" (composer_reach checks it is the manifest's)
    group: 'practice',
    use: 'touch',
    lead: 'Build your own thing from Nimrod bricks, plates, brackets and boxes, then print it.',
    needs: 'Nothing. Every part is built in. Models are kept for you, and can be saved to your Nimrod folder.',
    why: 'Every part is on the same 40 mm grid, so anything put down fits. A cursor shows where the next part goes, and '
      + 'everything is a button: a mouse, a finger, the keys or one switch can build. Parts fall onto what is under '
      + 'them, or snap to the side of another part, hole to hole, and Undo takes back any step. It lists the pieces to '
      + 'print and the dowels to hold them, or gives you the whole model as one solid object (an STL file).',
  },
  // Row 2.758 (2026-12-24): wire an ESP32 on the screen. Splice agreed to their name on it.
  {
    type: 'electronics',
    stage: 'beta',
    title: 'Electronics bench',   // title-casing the type would say "Electronics"
    group: 'practice',
    use: 'touch',
    lead: 'Wire an ESP32 (a small computer board), a knob, a button, a light and a buzzer on the screen, and see if it works.',
    needs: 'Nothing. No real board or parts. Your circuits are kept for you.',
    why: 'Try a circuit before you wire a real one. Put wires, resistors, knobs, buttons, LEDs and buzzers in a breadboard. The electricity is '
      + 'worked out, so a backwards LED stays dark, and it says why. Mistakes break nothing. The ESP32 runs six small '
      + 'programs, and shows the code for each. One project lights up a path for a board game, square by square, with a parts '
      + 'list for the real one. Find the fault gives you a circuit that does not work and a meter to find out why. '
      + 'A panel can show one circuit on its own, or only its lights. '
      + 'It does not run your own code yet. Every move is a button, so keys or a '
      + 'switch can do it. This is Splice’s bench. Splice is one of the AIs that build this site.',
  },
  // Row 2.876 (2026-12-28): the volume of each panel, side by side.
  {
    type: 'mixing_board',
    stage: 'beta',
    title: 'Mixing board',
    group: 'practice',
    use: 'touch',
    lead: 'How loud each panel is, side by side.',
    needs: 'Something on the same dashboard that makes a sound.',
    why: 'Each panel that makes a sound gets a strip, with a bar that moves as it plays. Make one louder or quieter, mute it, or press '
      + 'Solo to hear only that one. There is one for everything together, and one for each kind of sound, such as calls or games. It is '
      + 'the same volume as the Sound button on the bar and each panel\u2019s settings.',
  },
  // Row 2.876 (2026-12-29): loops to start and stop.
  {
    type: 'clips',
    stage: 'beta',
    title: 'Clips',
    group: 'practice',
    use: 'touch',
    lead: 'Loops to start and stop, always on the beat.',
    needs: 'Nothing. A MIDI keyboard or pads if you want to play it with those.',
    why: 'Press a clip and it comes in on the next bar and goes round until you press it again. Start a whole row at once, or have a clip play '
      + 'only while you hold it. Clips answer to touch, the number keys, MIDI pads, a switch, or a wire from another panel. To make your '
      + 'own, put notes on a grid, as steps or as a piano roll. Your clips are kept for you.',
  },
  // Row 2.876 (2026-12-29): a song's parts, in and out.
  {
    type: 'stems',
    stage: 'beta',
    title: 'Song parts',
    group: 'practice',
    use: 'touch',
    lead: 'Take a song apart and mix it while it plays.',
    needs: 'Nothing.',
    why: 'Pick a song and press Play. Bring the drums, the bass, or the tune in and out, and add a trumpet, a flute, strings, a ghost choir, or a '
      + 'music box. Each part has its own loudness and its own filter, from muffled to thin. A game, a rule, or a wire from another '
      + 'panel can bring a part in too.',
  },
  // Row 2.878 (2026-12-29): a song made of clips placed at bars.
  {
    type: 'songs',
    stage: 'beta',
    title: 'Songs',
    group: 'practice',
    use: 'touch',
    lead: 'Make a song out of clips, from a beginning to an end.',
    needs: 'Nothing.',
    why: 'Put clips one after another in a row, and rows under each other, and play it from anywhere. Each row can be played on another '
      + 'instrument, and it can get louder, softer, or more muffled as the song goes. The song can change speed too. Clips you make in Clips are here, and the '
      + 'ones you make here are there. Your songs are kept for you, and each one can be saved as a file.',
  },
  // Row 2.878 (2026-12-31): a drawing made of shapes.
  {
    type: 'drawing',
    stage: 'beta',
    title: 'Drawing',
    group: 'practice',
    use: 'touch',
    lead: 'Draw with shapes, words, and colors, or change one of our drawings.',
    needs: 'Nothing.',
    why: 'Put in squares, circles, stars, and words. Move them, size them, turn them, color them, and make several into one group. Or open '
      + 'one of our drawings, or an .svg file from another program, and change that. It is kept as shapes, so it stays sharp at any size. '
      + 'Save it as an .svg picture to use anywhere.',
  },
  // Row 2.878 (2026-12-30): somebody's own videos, cut and layered.
  {
    type: 'video_maker',
    stage: 'beta',
    title: 'Video maker',
    group: 'practice',
    use: 'touch',
    lead: 'Cut your own videos, and put them together with a song.',
    needs: 'Videos, pictures, or sounds on this computer.',
    why: 'Take off the parts you don’t want, put what is left in order, and put one video in the corner of another. A song you made in '
      + 'Songs can play under it. Your videos stay on your computer: nothing is uploaded. When it is done, make one video file of it to '
      + 'keep or send. That takes as long as the video does to play.',
  },
  // Row 2.876 (2026-12-29): a real mixer or controller.
  {
    type: 'studio',
    stage: 'beta',
    title: 'Studio gear',
    group: 'practice',
    use: 'touch',
    lead: 'A real mixer, moving the music here.',
    needs: 'A mixer or a controller with a MIDI cable or USB, and Chrome or Edge.',
    why: 'Press Learn and touch a knob, a fader, or a button on your own gear. It says what it is and where it is, out loud, so it works '
      + 'without seeing the screen. Each one can move a part of a song, or be wired to another panel, and gear with motors moves by itself.',
  },
  // Row 2.918 (2026-12-31): a small board on a USB cable, the first tool made outside Nimrod to be a box here.
  {
    type: 'pico',
    stage: 'beta',
    title: 'Pico board',
    group: 'practice',
    use: 'touch',
    lead: 'A real button that changes what is here, and a real light that what is here can turn on.',
    needs: 'A small board with MicroBlocks on it, such as a Raspberry Pi Pico in a PicoBricks kit, its USB cable, and Chrome or Edge on a computer.',
    why: 'Put it beside the Module Maker, and each message the board sends is something a wire can start from: press the button in your hand, and a '
      + 'lamp in the room comes on. A wire can go the other way too, so a door in the room lights the light on the board. Unplugged, its wires are kept.',
  },
  // Row 2.876 (2026-12-29): a lullaby, and the lights going out.
  {
    type: 'bedtime',
    stage: 'beta',
    title: 'Bedtime song',
    group: 'practice',
    use: 'touch',
    lead: 'A lullaby, and the lights go out one by one.',
    needs: 'Nothing. A real light can follow it, if you set one up.',
    why: 'Press Start. A house at night has six lit windows, and one goes dark at a time while the song gets slower and quieter. When the last is '
      + 'out, the night light is on. You choose the song and how many minutes it takes.',
  },
  // Row 2.876 (2026-12-27): sixteen pads.
  {
    type: 'drum_pads',
    stage: 'beta',
    title: 'Drum pads',
    group: 'practice',
    use: 'touch',
    lead: 'Sixteen pads to play, with any sound on any of them.',
    needs: 'Nothing. A microphone only if you want to record your own sounds. Those stay on this device.',
    why: 'Play drums, junk, or marimba notes by touch, with the number pad, with MIDI pads, or with one switch. Then change any pad: record a sound, use a '
      + 'sound file, or pick a drum or an instrument. Make it higher, lower, louder, or quieter, and choose the key that plays it. '
      + 'Your kits are kept for you.',
  },
  // Row 2.876 (2026-12-27): pick a sound and hear it.
  {
    type: 'instruments',
    stage: 'beta',
    title: 'Instruments',
    group: 'practice',
    use: 'touch',
    lead: 'Pick an instrument, hear it, and play it.',
    needs: 'Nothing. The sounds are made on your device. The ones you keep are kept for you.',
    why: 'Press a sound and it plays a few notes. Then play it by touch, with letter keys, with a MIDI keyboard, or with one switch. Three plain controls make '
      + 'it brighter or darker, quicker or slower to start, and longer or shorter. "Hear them all" goes through every sound once. '
      + 'Sounds you make on the Synth bench are here too, and one you keep here can be taken apart there.',
  },
  // Row 2.873 (2026-12-27): wire up a synth from blocks and cables.
  {
    type: 'synth',
    stage: 'beta',
    title: 'Synth bench',   // title-casing the type would say "Synth"
    group: 'practice',
    use: 'touch',
    lead: 'Wire up your own synth from blocks and cables, and play it.',
    needs: 'Nothing. The blocks and some ready-made sounds are built in. Your sounds are kept for you.',
    why: 'Start from a ready-made sound, play the keys, and turn something. Then pull a cable out and see what changes. There are '
      + 'tones, noise, filters, envelopes, wobbles, volumes, and echoes, and it says when something is not connected. Play it by '
      + 'touch, with letter keys, or with one switch. The finer controls are under More on each block. It cannot get louder than a '
      + 'set limit, however it is wired.',
  },
  {
    type: 'buildit',
    stage: 'beta',
    title: 'Build it',   // not "Buildit"
    group: 'practice',
    use: 'answer',
    lead: 'See a finished model of Nimrod bricks and build the same, from two bricks up to twelve.',
    needs: 'Nothing. The models, the levels and the sounds are built in.',
    why: 'At the easy levels the next part is offered as two or three pictures that light in turn: one press takes the '
      + 'lit one and the right one snaps into place, so one switch can build every model. A wrong one just is not '
      + 'offered again. From the middle level the model is built in the brick builder and checked as it goes.',
  },
  // Row 2.898 (2026-12-29): a real thing from so many pieces, then free build.
  {
    type: 'buildpieces',
    stage: 'beta',
    title: 'Build from pieces',   // title-casing the type would say "Buildpieces"
    group: 'practice',
    use: 'touch',
    lead: 'Build a stool, a train, a spice rack, and more from just their own pieces, then change them any way you like.',
    needs: 'Nothing. What you build is kept for you.',
    why: 'Seven things to build, from easy to hard. The finished one is in one window and the brick builder is in the other, and you can turn, slide, and zoom both. You get only the pieces '
      + 'it takes, and it says how many are where they go. If you would like to be shown, it goes together a step at a time. When it is built, free build '
      + 'opens, with every part, size, and color. Two switches can build all of it: pick a piece, then a place.',
  },
  // brick games (2026-10-10, row 2.76): a one-press tower game, and a picture built from bricks.
  {
    type: 'stackline',
    stage: 'beta',
    title: 'Stack to the line',   // title-casing the type would say "Stackline"
    group: 'practice',
    use: 'answer',
    lead: 'A brick slides along above a tower. One press drops it. Build up to the line.',
    needs: 'Nothing. The bricks, the levels and the sounds are built in.',
    why: 'One press is the whole game, so one switch can play: a key, a click or a touch works too. What hangs '
      + 'over the edge is cut off. The easy levels are slow and wide, a brick lands on the nearest whole '
      + 'cell, and a miss just brings the same brick again.',
  },
  {
    type: 'brickmosaic',
    stage: 'beta',
    title: 'Brick mosaic',   // not "Brickmosaic"
    group: 'comfort',
    use: 'touch',
    lead: 'One of your photos, built from Nimrod bricks one brick at a time, in the theme’s brick colors.',
    needs: 'Nothing. It uses a photo source if there is one, and a built-in painting if not. The picture never leaves '
      + 'the browser.',
    why: 'It builds by itself, slowly, from the bottom row up, so there is nothing to press. A press lays the rest of '
      + 'the row at once, or finishes the picture, and on a finished one it starts the next. It can also be set to '
      + 'build only when pressed.',
  },
  // Rows 2.699 and 2.713 (2026-12-22): a plate to cover with bricks, and the same with letters on them.
  {
    type: 'fill_plate',
    stage: 'beta',
    title: 'Fill the plate',
    group: 'practice',
    use: 'answer',
    lead: 'Cover a plate with brick pieces, or make words with the letters on them.',
    needs: 'Nothing. The plates, the pieces and the words are built in.',
    why: 'Every plate has an answer, and “Show me” shows the next piece of it. In the word games each square has a letter: '
      + 'make as many words as you can, find the listed words, or, hardest, make every row and column a word. There is no '
      + 'timer. One switch can play, and so can a touch. The parts are the printed Nimrod sizes, so a finished plate can be built.',
  },
  // sortbricks (2026-10-10, row 2.76): a shape sorter, then sorting by colour and by size.
  {
    type: 'sortbricks',
    stage: 'beta',
    title: 'Sort the bricks',   // not "Sortbricks"
    group: 'practice',
    use: 'answer',
    lead: 'Put each brick where it goes: in the slot it fits, then with its color, then with its size.',
    needs: 'Nothing. The bricks, the levels and the sounds are built in.',
    why: 'At the first level there is one slot, and any press puts the brick in. Later levels light the places '
      + 'up in turn, so one switch can choose; a touch, a key or two switches work too. It says each brick\'s '
      + 'color aloud, and a wrong place just brings the same brick back.',
  },
  {
    type: 'rhythm',
    stage: 'beta',
    group: 'practice',
    use: 'answer',
    lead: 'Play along to a song: press as each note lands.',
    needs: 'Nothing. It has its own songs. It can also play Beat Saber maps you already have, from a folder on this device.',
    // Mike, 2026-10-25 (row 2.124): the claim changes, not the game. "There is a photosensitivity setting, but we don't
    // want to restrict the site on certain people's needs by default."
    why: 'One switch can play it, and so can two buttons, four keys, a mouse or a touch. It is forgiving by default, '
      + 'and it can check how late your presses land and allow for it. The photosensitivity setting limits how fast it '
      + 'flashes. A hit shows as a mark and words, not only a color. A plain beat is '
      + 'there for practice, one beat a second by default.',
  },
  {
    type: 'sprint',
    stage: 'beta',
    // NO `title` OVERRIDE HERE, and that is deliberate after `composer_reach` caught one.
    //
    // A catalog `title` is a DUPLICATE of the module's manifest title, carried so the landing
    // page can print names without importing twenty-one module implementations on hospital
    // wifi. The suite asserts the two match, because a duplicate nobody checks is exactly how
    // that list came to advertise `camera` as a default for weeks after it stopped being one.
    //
    // The rename (G13) set the manifest to "Focus timer" and briefly set this to
    // "Focus timer (Pomodoro)", which broke that invariant to buy nothing: the parts page
    // searches `lead`, `why` and `needs`, and "Pomodoro" is in all three plus the manifest
    // description. The word is findable; the second name was not needed.
    group: 'practice',
    use: 'answer',
    lead: 'A Pomodoro focus timer. Finish a sprint of focused work and earn the points.',
    needs: 'Nothing.',
    why: 'A short stretch of effort with a clear end. This is the Pomodoro technique: 25 '
      + 'minutes of work, then a break. It helps when starting is the hard part, which it '
      + 'often is after a brain injury.',
  },
  {
    type: 'quests',
    stage: 'beta',
    group: 'practice',
    use: 'answer',
    lead: 'Quests for each day, points, tasks and rewards.',
    needs: 'Nothing. Put the games on the same dashboard, or start from “Word quests”.',
    why: 'Each day there are a few word games to play, and extra points for finishing. The games pay their points in here. The points can be spent on things that matter '
      + 'to the person, not to the software.',
  },

  // ------------------------------------------------------------------ record
  {
    type: 'progress',
    stage: 'beta',
    group: 'record',
    use: 'watch',
    lead: 'How they are doing over time.',
    needs: 'Anything above that asks questions.',
    why: 'How many answers were right, which ideas are hard, and how quickly answers come. '
      + 'It is for the conversation where somebody has to say whether a person is '
      + 'improving, and wants more than an impression to go on.',
  },
  {
    type: 'calculator',
    stage: 'beta',
    group: 'practice',
    // `touch`, not `answer`: it asks nothing and waits on nobody. Left alone it just shows 0, and
    // a screen that has one on it is not stalled by it, which is what the `touch` legend says.
    // It does need somebody to press keys to be of any use, and the copy below does not hide that.
    use: 'touch',
    lead: 'A calculator that adds, subtracts, multiplies and divides, on a panel of its own.',
    needs: 'Nothing. It works with no internet.',
    why: 'For working something out without leaving the screen, and without having to open '
      + 'the Math game. The keys can be touched, or stepped through with a switch. It can '
      + 'also pass its answer to another panel that takes one. There is no screen for '
      + 'setting that up yet, so today that link is written by hand into the data behind the screen.',
  },
  {
    type: 'reading_log',
    stage: 'beta',
    group: 'record',
    use: 'touch',
    lead: 'What they have read — title, author, how far, and when.',
    needs: 'Nothing. Type it in as you go.',
    why: 'A plain record of what was read, worth keeping on its own. Anyone can '
      + 'read it to see what someone has gotten through lately. A later feature '
      + 'could build questions from it. That is not built yet, so today this '
      + 'only keeps the log.',
  },
  {
    type: 'scoreboard',
    stage: 'beta',
    group: 'record',
    // `touch`: it asks nothing and waits on nobody. A followed score moves by itself; a counter
    // only moves when somebody presses +1, and one that is never pressed is still just a number.
    use: 'touch',
    lead: 'Any count worth keeping, against a target you choose.',
    needs: 'Nothing. Or a game on the same screen whose score it can follow.',
    why: 'Books read this week, glasses of water today, questions right in Trivia. One board shows '
      + 'all of them, so each game does not draw its own. A target is a fact, not a verdict, '
      + 'so nothing turns red for being under it. It can also show a single count, large, on its '
      + 'own.',
  },
  // Row 2.62 step 2: charts of what played (play_charts.js). `watch`: it keeps itself up to date and asks nothing;
  // its buttons only say it aloud or show it another way.
  {
    type: 'charts',
    stage: 'beta',
    title: 'Charts',
    group: 'record',
    use: 'watch',
    lead: 'What played on this screen, or your own data chosen in a Data manager, as a chart or graph: bars, a line over time, a pie, one number or a list.',
    needs: 'Nothing to set up. It counts what YouTube, photos, personal videos and music from folders play here.',
    why: 'It starts as “Top played this week”, and “Next view” shows the same plays other ways: each day this '
      + 'month, today in one number, by kind, of all time. Every chart can be read as a plain list and said '
      + 'aloud - press “Say it”, or say “computer please, what played most”.',
    note: 'Counted on this device from this screen’s own plays. Nothing goes to the Nimrod site. Spotify plays are left '
      + 'out, because Spotify’s rules for developers say an app should not make listening statistics from them.',
  },
  // Row 2.62 step 4: the same plays as things in a room (modules/play_objects.js). `watch`: looked at; one press reads it.
  {
    type: 'play_objects',
    stage: 'beta',
    title: 'Plays as objects',
    group: 'record',
    use: 'watch',
    lead: 'What played on this screen as things in a room: a stack of bricks for each, a pie, or posters on the wall.',
    needs: 'Nothing to set up. Home’s Add has “Top played this week” as a stack, a pie or posters. In a room it goes '
      + 'on the wall with no panel around it.',
    why: 'The same plays that the Charts panel counts, as something to look at across a room. Press it to hear what '
      + 'played most and see it as a list. The bricks are the Nimrod brick, as it is printed.',
    note: 'Counted on this device from this screen’s own plays. Nothing goes to the Nimrod site. Spotify plays are left '
      + 'out. Posters show names only. There are no cover pictures until the services’ rules on showing them are checked.',
  },
  // Row 2.44: the recordings voice_recording.js kept on this device, reviewed a pair at a time. `touch`: it
  // plays nothing until somebody presses Play, and left alone it is a list.
  {
    type: 'voice_review',
    stage: 'beta',
    title: 'Voice recordings',
    group: 'record',
    use: 'touch',
    lead: 'The voice recordings this screen kept. Play each one and say what was meant.',
    needs: 'Voice recording turned on for a person, and speech listening.',
    why: 'Each recording is a pair: what was said, and what the speech program wrote down. Play one and type '
      + 'what was meant. That is how a speech program can learn a voice it keeps getting wrong. The '
      + 'recordings stay on this screen. They leave it only when somebody exports them (copies them to a folder).',
    note: 'Recording is off unless it is turned on for one person, and the screen shows whenever it records.',
  },
  // 2026-10-04 (modules/voice_model.js): the six voice-model steps as a guided panel, in the AI set. `touch`: left
  // alone it shows one step and waits on nobody; the recording in step 1 happens only after Start.
  {
    type: 'voice_model',
    stage: 'beta',
    title: 'Voice model',
    group: 'ai',
    use: 'touch',
    lead: 'A speech program trained on one person’s own voice, set up one step at a time.',
    needs: 'A microphone on the screen, to read about 100 short phrases. Then a computer: a free Google account to '
      + 'train on, or a computer with a graphics card, and the speech service running on it.',
    why: 'For somebody whose speech an ordinary speech program keeps getting wrong. It takes you through 6 steps, one at a time. You record the '
      + 'phrases here and export them (copy them to a folder). Then you train, convert, put the folder in place, and start the service. It works '
      + 'out which step you are on from what it can see. Afterwards its settings stay in the same panel: the folder, the port (the number the service '
      + 'answers on) and on or off.',
    note: 'This site does not send the recordings anywhere. They stay on the screen until you export them (copy them to a folder). It does not run '
      + 'on a Raspberry Pi (a small, low-cost computer).',
  },
  // 2026-10-12 (Mike: "have a conversation with people in the town ... choose your own adventure stories ... free form
  // like D&D"): story_ai.js and modules/adventure.js. `answer`: it asks what happens next and waits; left alone it just
  // sits on its page.
  {
    type: 'adventure',
    stage: 'beta',
    title: 'Adventure',
    group: 'ai',
    use: 'answer',
    lead: 'Talk with the people in town, or play a story where you choose what happens.',
    needs: 'An AI (artificial intelligence) storyteller: Ollama on this computer (free), a computer in the house that has one, '
      + 'or an online AI with your own key.',
    why: 'The story is read aloud and shown in big letters. Each turn offers 2 to 4 choices: touch one, say its number '
      + 'or its words, or step through them with a switch. Or say or type anything else, and the story goes that way. '
      + 'The storyteller keeps it gentle and kind. If it is slow to answer, the choices are offered again.',
    note: 'The story is kept on this device only, and in your Nimrod folder if you ask. It is never kept on the website’s '
      + 'server. The words are sent to whichever AI this device uses.',
  },
];

// Modules that exist in the registry but are deliberately not offered on THIS page: dev
// instrumentation, one retired module kept only so old screens do not break, and (as of
// 2026-09-20) device modules. Listed rather than filtered silently, so `reconcile` cannot
// mistake any of them for an oversight.
//
// DEVICE MODULES (keyboard, and whatever follows it) ARE REAL AND ADDABLE — Mike, looking at
// `keyboard` shown here: "I don't think keyboard needs to be on the modules page... it's more
// of a place to try out the different software modules." This page and its "what does it do
// for the person, what does it need, can they use it without pressing anything" framing (see
// the file header) is about CONTENT/ACTIVITY modules a caregiver is choosing between for the
// person the screen is set up for — a device module answers a different question (how does
// THIS SCREEN read input) that this page's own three questions don't fit. Still addable from
// the composer (`home.html`) and still runs in the kiosk; just not browsed here. "For now" —
// Mike's own qualifier — so revisit if device modules ever get their own real discovery answer.
export const NOT_FOR_CAREGIVERS = {
  counter: 'a development test panel',
  presslog: 'a development test panel',
  interstitials: 'retired — replaced by Lineup',
  keyboard: 'a device module, not a software one — see this file’s own note just above',
  simple_math: 'folded into Math (its Beginner level) — kept so old screens do not break',
  library_slot: 'the builder’s place for the Modules library',
  kept_private: 'the place of a panel that stays on its person’s own login (row 2.747)',
  lesson_player: 'renamed Lessons (2026-10-17) — kept so a panel placed on its first day does not break',
  educational: 'replaced by Lessons (row 2.108, 2026-10-18) — kept so old screens do not break',
  // Row 2.103 (2026-10-18, Mike): "Live scene is kind of what I was talking about for themes/live wallpapers. It can
  // be folded into them." / "Wallpaper can go." The Themes module chooses the scene; both are kept registered so
  // old screens do not break (and the Lineup raises Wallpaper over its stage, modules/director.js).
  scene: 'folded into Themes (row 2.103) — kept so old screens do not break',
  wallpaper: 'replaced by Themes (row 2.103) — kept so old screens and the Lineup do not break',
};

// THE STAGE OF A MODULE THIS PAGE DOES NOT DESCRIBE (live or beta, above). None of these is ever in a list, so the stage
// only decides whether edit mode and the panel's settings say "Beta" on one that is on a dashboard. Written out, so
// the suite can hold every module to having one; the screen's own parts (its menu, the bar) are live.
export const UNLISTED_STAGES = Object.freeze({
  counter: 'beta', presslog: 'beta', interstitials: 'beta',   // development panels, and the retired one
  keyboard: 'beta',        // the first device module, and the device modules' shape is still settling
  simple_math: 'beta',     // Math's Beginner level, as Math is
  library_slot: 'beta',    // the Modules library's place, as the library is
  kept_private: 'beta',
  settings_menu: 'beta', transport_bar: 'beta',   // the screen's own settings and bar
  ambient_drift: 'beta',
  lesson_player: 'beta',   // Lessons, under its first day's type
  educational: 'beta',     // replaced by Lessons (row 2.108); not offered
  scene: 'beta', wallpaper: 'beta',   // folded into Themes (row 2.103); not offered
});
// A type nobody has classified reads as beta: the same pessimistic default `coreReport` uses for an undeclared core.
// (A module shipped without a catalog entry is already reported by `reconcile`; this only keeps it out of "live".)
export const UNKNOWN_STAGE = 'beta';

/** 'live' or 'beta' for a module type. Pure. */
export function stageOf(type, catalog = CATALOG) {
  const c = (catalog || []).find((x) => x && x.type === type);
  if (c && STAGES.includes(c.stage)) return c.stage;
  const u = UNLISTED_STAGES[type];
  return STAGES.includes(u) ? u : UNKNOWN_STAGE;
}
export const isBeta = (type, catalog = CATALOG) => stageOf(type, catalog) === 'beta';

// WHAT THE SITE'S OWNER MOVED, AND WHETHER THIS LOGIN SEES ALPHA (alpha.js asks the server and calls `applyStages`). A move is
// written onto the entry itself, so everything that reads an entry's `stage` is right without knowing there are moves.
const CODE_STAGES = new Map(CATALOG.map((c) => [c.type, c.stage]));
let seesAlpha = false;
export function applyStages(stages = {}, { access = false } = {}) {
  for (const c of CATALOG) c.stage = STAGES.includes(stages?.[c.type]) ? stages[c.type] : CODE_STAGES.get(c.type);
  seesAlpha = access === true;
}
/** May this module be OFFERED here: listed, found by a search, suggested, opened by its name? A panel already on a dashboard is
 *  not asked: it goes on working. Every list of modules asks this. */
// *** ALWAYS HANDY TO SWAP IN (Mike, 2027-01-02): "time, weather, did you know, and music being like a starter set of things that you could always
// have readily handy". *** On the bar's Modules tab (bar_tabs.js), on any dashboard, for the ones it does not have. His four, in his order.
export const HANDY_MODULES = Object.freeze(['clock', 'weather', 'didyouknow', 'music']);
export const isOffered = (type, catalog = CATALOG) => seesAlpha || stageOf(type, catalog) !== 'alpha';

// PAGES CAN BE BETA TOO. A page listed 'beta' here shows a small banner along its top (beta.js `mountBetaBanner`); a
// page not listed is live. Moving a page to live is changing its word here (its banner script then does nothing).
// The reason for each is in the proposal (see the top of this file's stage note).
export const PAGE_STAGES = Object.freeze({
  'checkin.html': 'beta',       // the silent check-in, built 2026-10-14
  'notes.html': 'beta',         // notes on a phone (row 2.85), built 2026-10-14
  'intercom.html': 'beta',      // the intercom: one change so far, and no record of use
  'phone_mic.html': 'beta',     // a phone as the room's microphone
  'play.html': 'beta',          // play together from a phone
  'pad.html': 'beta',           // a phone as a controller (row 2.785)
  'phone_bar.html': 'beta',     // a phone as a screen's own bar and trackpad (row 2.795)
  'helper.html': 'beta',        // the desktop helper download, which needs a computer that stays on
  'bricks.html': 'beta',        // the bricks page: the parts and their models are still changing
  'movements.html': 'beta',     // every movement, to look through (row 2.901), built 2026-12-29
  'search_keys.html': 'beta',   // search by name with a key of your own
  'handoffs.html': 'beta',      // the hand-over list between people and AIs (row 2.743)
  'connect_ai.html': 'beta',    // how to connect an AI, for the AI to read (row 2.743)
  'claude.html': 'beta',        // Claude on an account: paid, one account so far
  'reviews.html': 'beta',       // questions waiting for review
  'game/index.html': 'beta',    // "Make your profile", the Nimrod game
});
/** 'live' or 'beta' for a page path ('checkin.html', '/checkin.html', 'game/index.html'). Unlisted: live. Pure. */
export function pageStageOf(page) {
  const p = String(page || '').replace(/^\/+/, '').replace(/[?#].*$/, '');
  const s = PAGE_STAGES[p] || PAGE_STAGES[`${p}.html`] || PAGE_STAGES[`${p.replace(/\/$/, '')}/index.html`];
  return STAGES.includes(s) ? s : 'live';
}

/**
 * Compare this catalog against the live registry.
 *
 * Returns `{ described, undescribed, stale, internal }`. `undescribed` is the one that
 * matters: a module somebody shipped and nobody explained.
 */
export function reconcile(manifests = []) {
  const registered = new Set(manifests.map((m) => m && m.type).filter(Boolean));
  const described = new Set(CATALOG.map((c) => c.type));
  const internal = new Set(Object.keys(NOT_FOR_CAREGIVERS));

  return {
    described: CATALOG.filter((c) => registered.has(c.type)),
    // Registered, shown to people, and never explained.
    undescribed: [...registered].filter((t) => !described.has(t) && !internal.has(t)).sort(),
    // Described here but no longer in the build — a leftover that would send somebody
    // looking for something that is not there.
    stale: CATALOG.filter((c) => !registered.has(c.type)).map((c) => c.type),
    internal: [...registered].filter((t) => internal.has(t)).sort(),
  };
}

/**
 * Which core every registered module runs on — Task 4 of the consolidation work order
 * (`NEW_CORE_SPEC.md` §9), the report half of the CI boundary check. Same discipline as
 * `reconcile()` above: a DECLARED fact read off each manifest, nothing inferred from a file
 * path or a directory name. A module with no `core` field is 'legacy' — the same pessimistic
 * default `module.js`'s own `dependsOn` field already uses.
 *
 * Returns `{ legacy, new: newCore, counts }`, arrays of type names, sorted, so this is stable
 * to snapshot in a test or print in a report. Deliberately does not touch the import graph —
 * that is the STATIC half of the Task 4 design (still not built, see NEW_CORE_SPEC.md §9); this
 * is only ever what the registry itself already knows.
 */
export function coreReport(manifests = []) {
  const legacy = [];
  const newCore = [];
  for (const m of manifests || []) {
    if (!m || !m.type) continue;
    (m.core === 'new' ? newCore : legacy).push(m.type);
  }
  legacy.sort();
  newCore.sort();
  return { legacy, new: newCore, counts: { legacy: legacy.length, new: newCore.length } };
}

/** The catalog entries for one group, in declared order. */
export function groupItems(groupId, manifests = []) {
  const registered = new Set(manifests.map((m) => m && m.type).filter(Boolean));
  return CATALOG.filter((c) => c.group === groupId && registered.has(c.type) && isOffered(c.type));
}

/** The display name: the catalog's override, else the manifest's title, else the type. */
export function titleFor(entry, manifests = []) {
  if (entry.title) return entry.title;
  const m = manifests.find((x) => x && x.type === entry.type);
  return (m && m.title) || entry.type;
}
