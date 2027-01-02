"""register.py - THE REGISTER: every function, page route, module, bus word, research pack and firmware, read from the code.

Mike, 2026-12-11: "We should probably have some directory of functions ... always check there before creating a new
function. This should be accessible to everyone so they/their AI can use it to create modules etc." Then: "register yes".

WHY GENERATED, NOT KEPT BY HAND (argued in the private proposal of 2026-12-11): a list somebody has to remember to update
goes stale the first busy week, and a stale directory is worse than none, because people and their AIs trust it and write
a second copy of what it forgot. So nothing here is typed twice: a function's line is the comment above it in its own file,
a module's is its own registration, and the list is built again from the files every time the server starts.

What it reads (the public repo only; nothing private is ever under these folders):
  functions   every `export` in web/client (not dev/, not vendor/), its file and line, the first line of the comment above
              it, and the files that import it by name.
  routes      every route in web/server/app.py, with its handler and the first line of its docstring.
  modules     every registerModule(...) in web/client/modules, with the catalog's stage and one-line lead. Its type and
              title are followed to where they are written (a constant, an import, a shared manifest, a list in a loop);
              one that cannot be read is listed by unread_modules(), and test_register.py fails on it.
  bus_words   every exported *_TOPIC constant: the words modules use to talk to each other.
  research    the packs in web/client/research/index.json.
  firmware    web/client/firmware/manifest.json's builds.
  one_home    ONE_HOME below: jobs that have exactly one home, which test_one_version.py enforces.
  pieces      every drawing, 3D thing, person, outfit, movement, brick model, and ready-made sound, one row each, read from the shared
              files in PIECE_TABLES below. Put a new one in one of those files and --find has it; nobody adds it to a list.
  parts       PARTS below: the shared parts (timer, scoreboard, Start button, settings, pickers) under the everyday words
              somebody would search. The one list here typed by hand, because "timer" is not a word its code uses; the test
              fails when a file or a name in it no longer exists.

  py -3.13 web/server/register.py              (the whole register, as JSON, to stdout)
  py -3.13 web/server/register.py --find fullscreen
--find can go on to search things that are not in this repo (notes, a parts list): see more_places().
Served by the site at /api/register; read by people at /register.html.
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent
CLIENT = WEB / 'client'
APP = WEB / 'server' / 'app.py'
SCHEMA = 'nimrod.register.v1'

# ONE VERSION OF EACH FEATURE (Mike, 2026-12-11). A raw browser call (a regex) -> (its one home, relative to web/client, the
# job). Any other client file making the call fails test_one_version.py. To add a job: give it its home, move the callers
# to it, then add its row here. Kept here, not in the test, so the register and the check read one table.
ONE_HOME = {
    r'\.(?:webkit)?[Rr]equestFullscreen\b': ('fullscreen.js', 'entering full screen'),
    r'\.(?:webkit)?[Ee]xitFullscreen\b': ('fullscreen.js', 'leaving full screen'),
    r'[/\'"`]meanings/': ('word_meaning.js', 'reading what a word means'),
    r'[/\'"`]plain_meanings/': ('word_meaning.js', 'reading our own plain meanings of the common words'),
    r'[/\'"`]meanings_wiktionary/': ('word_meaning.js', 'reading what a word means from Wiktionary (share-alike: shown as a card, copied nowhere)'),
    r'[/\'"`]word_origins_wiktionary/': ('word_origin.js', 'reading where a word came from, from Wiktionary (share-alike: shown on a card, copied nowhere)'),
}

# THE SHARED PARTS, BY THE WORDS PEOPLE USE (Mike, 2026-12-24: "is there already a timer? Is there already a scoreboard? Okay,
# then I don't need to build a timer and a scoreboard"). The generated lists above know a part by its code name, and nobody
# searching for "scoreboard" thinks of score_source.js. Each row: the part, other words for it, its file, the names to import
# from it, and how to use it. test_register.py checks that every file and name exists. Lifted a new part out? Add its row.
PARTS = [
    # a room
    ('A module on a stage screen or in a spot', 'spot dock background screen stage swap place panel tv', 'arrangement.js', 'createArrangement', '`putInSpot(spot, id)` puts one of a dashboard\'s panels in a place the picture has for it (room_presets.js `spotsOf`: a module item with a `spot` name).'),
    ('Pictures or a video behind the panels', 'background slideshow photos wallpaper youtube video own behind full screen', 'room_presets.js', 'ROOM_PLACES', '`ownPictures` and `ownVideo`: one spot as big as the screen, behind the grid; home_profile.js `applyScene(..., { behind })` puts the panel in it.'),
    ('A line or bars over time, as a picture', 'chart graph line bars hours time small plot draw', 'chart_line.js', 'lineSvg', 'Give it { buckets: [{ label, value }] } and the size it is shown at. Say the same thing in words beside it.'),
    ('A day or an hour of the weather as a house', 'house houses weather forecast day hour week village cottage', 'weather_houses.js', 'dayHouseSvg DAY_HOUSES', 'The same size and words as weather_people.js dayPersonSvg, so either can stand in a row.'),
    ('Screens that act together', 'two screens both pis room group same time in step other screen follow share weather another', 'screens_together.js', 'openScreensTogether createTogether actsWith setActsWith', 'Ask one and the others in its group do it with it: `take`, then `start`, `at`, `end`. Only the one that was asked talks. What may be shared is WHAT in server/screens_together.py.'),
    ('The weather, told by people who walk onto the screen', 'weather forecast walk on ask tell show over screen overlay today week people characters', 'weather_walk.js', 'createWeatherWalk planWeather', 'Publish `weather/walk` ({ show: \'day\' or \'week\', or neither }). Over anything, and gone by itself; any press ends it.'),
    ('A number on anybody\'s clothes, and a person for each day', 'print number shirt jacket jersey score team outfit clothes dress weather day week forecast people person figure', 'weather_people.js', 'printOn', '`printOn(number, OUTFITS[id])` is SVG for figureBody\'s `print`: a patch sewn on the chest, in the top\'s own colors; `dressFor({ minC, maxC, icon })` is an outfit for a day (the rules: weather_clothes.js); `dayPersonSvg` is both, with the cloud, rain or snow over them'),
    ('Scrolling signs on the concert stage', 'sign scroll scrolling led ticker marquee stage time weather words', 'arrangement.js', 'createArrangement', '`setSigns({ shows, words })` puts the time, the weather, or typed words on them; the person\'s one message, which a Dial\'s sign shows too (or its own, `lights`), is sign_words.js, and its `signRows` are the rows that change it, on the menu\'s Theme tab, the background\'s card and the signs\' own; concert_stage.js draws them and `box.stageSign.cue` runs one from a start time.'),
    ('A module as a thing in a room', 'object furniture click open inside hold jar fridge window', 'room_things.js', 'THINGS createRoomThings heldBy', 'A piece with `holds: "<module type>"` (room_parts.js) opens that module there in the room.'),
    ('Nature sounds', 'rain waves birds crickets fire white noise background ambience', 'nature_player.js', 'createNaturePlayer', 'One of the ready mixes (nature_sounds.js MIXES) behind a game or a scene, with no panel.'),
    ('Two signs standing in a place, with your words on them', 'sign banner board lights snow stone chalkboard neon brass lives score hud written in the scene diegetic', 'place_signs.js', 'signsAt signsSvg signSvg signMade SIGN_KINDS', 'For the places in play_places.js, or a picture of your own ({ kind: \'chalk\' }). `signsAt` says where there is room; null means say it on the screen.'),
    ('Which moving scene goes behind a game or a song', 'scene backdrop background behind place theme song level name pick choose', 'scene_choice.js', 'pickScene sceneForSong sceneForName BACKDROPS', 'What a person chose, the song\'s or level\'s own, or the theme\'s. The scenes are livescene.js; this only says which.'),
    # what a game needs
    ('Start button and attract screen', 'begin play title demo autostart start screen', 'game_start.js', 'startOrWait autostartFields attractFields', 'When a game starts and what it shows until it does.'),
    ('Press, pause, motion loop and tidying up for a game', 'one button game start press key click loop frame animation clock reduced motion hide destroy', 'game_kit.js', 'createGameKit createGameLoop gameClock reducedMotionOf readSettings', 'A whole game\'s edges; the game keeps its rules and drawing. templates/one_button_game.js shows it. A game with its own way of pressing can take only the loop.'),
    ('Scoreboard', 'score points tally best leaderboard results', 'score_source.js', 'createScoreSource showOwnScore ownScoreField', 'Say the score; the Scoreboard module (modules/scoreboard.js) draws it. Do not draw a scoreboard in a game.'),
    ('A score a wire can start from', 'score scored out port send signal wire link node game', 'score_ports.js', 'scorePortsFor listenScores givesScore', 'Every game that says its score (score_source.js) can send it, and that somebody scored. A game does nothing for it.'),
    ('Points and rewards', 'coins money currency earn spend shop', 'points.js', 'balancesByCurrency planSpend', 'The one ledger of points.'),
    ('A game\'s own best scores and statistics', 'stats record high score history merge', 'kept_stats.js', 'keepStats', 'Saves without another copy lowering a number.'),
    ('Plays, kept for charts', 'history log what was played', 'plays.js', '', 'Every play in one shape, on the device that played it.'),
    ('Timer, countdown and stopwatch', 'clock pomodoro alarm seconds left time', 'modules/clock.js', 'fmtDuration', 'The Clock module has all three (modules/sprint.js is the focus timer): put it beside the game. A game that needs one inside itself should lift it out of here, not write another.'),
    ('Moving on after a wait', 'delay timer next continue advance auto', 'advance.js', 'createAdvance waitsForNext', 'Delay timer, then the verb, or wait for Next.'),
    ('Question and answer game', 'quiz trivia choices wrong right hint miss flow', 'quiz_view.js', 'quizModule', 'The whole host: screen, voice, switch, points. The rules are quiz_flow.js.'),
    ('Difficulty that adapts', 'level ladder rating easier harder', 'adaptive_play.js', 'adaptiveSettings', 'Players, turns, ratings and review.'),
    ('Whoever the screen is for', 'person changes handed over somebody else own row record progress late boot switch who', 'person_known.js', 'forWhoever followPerson personSources', 'A screen can learn late whose it is, or turn out to be somebody else\'s. forWhoever opens a person\'s record, and hands over when that changes, so one person\'s things are never kept as another\'s. An unlock gate does it by itself: createUnlockGate({ who: ctx }).'),
    ('Players', 'who is playing seats guest teams', 'player_picker.js', 'normalizeSeats seatName', 'One way to pick the players.'),
    ('The line that says how a game is going', 'status message words paused press to play news what a press does under the game', 'game_line.js', 'gameLine GAME_LINES', 'Give it what is true and the game\'s own words; it says which comes first. Waiting for Start is in it.'),
    ('Turns and rounds', 'whose turn next player order round take turns pass', 'turns.js', 'newTurns whoseTurn passTurn isLastTurn turnWords goodTurns', 'Three plain fields in a game\'s own data, so a kept game keeps its turn. Who follows whom, with teams, is teams.js.'),
    ('Playing together on two screens', 'multiplayer lobby remote turn invite', 'game_together.js', 'createTogether', 'The layer every turn game shares.'),
    ('Computer player', 'opponent bot agent demo player', 'game_agent.js', 'registerGameAgent', 'Something that plays a game: state in, action out.'),
    ('What to show next, and what somebody has been shown', 'randomizer random repeat seen again before history remember count last time shown', 'shown.js', 'createShown createShownByPlayer', 'The shared randomizer with a record on the person\'s own device: next(ids), then showed(id) once it is on the screen. Not for what makes sense in order.'),
    ('Did you know and History buttons between rounds', 'fact offer after an answer question round break interlude history button game', 'between_rounds.js', 'createFactOffer walkOffers OFFER_FIELD OFFERS topicsNear', 'For any game: an offer after its own Next, never in the way. A game drawn by quiz_view.js says facts: true and adds the row; any other draws stops() and gives press(key). The card is didyouknow.js mountNextFact.'),
    ('A star for something interesting, and more like it', 'rate rating star favorite like interesting more like this thumbs recommend not for me less dislike skip', 'stars.js', 'createStars STAR_FIELD starMode', 'One press stars the fact, saying, or question that is up, and its topic comes up a little more; Not for me, a little less. Kept on the person\'s own device. button(item) goes on the bar by panel_buttons.js.'),
    ('Shuffle and random picks', 'random mix order seed deal', 'rng.js', 'shuffle mulberry32 pick', 'Fair shuffle, seeded random, weighted pick.'),
    ('The next song in a shuffle', 'music band artist channel playlist song shuffle next least played', 'music_pick.js', 'createMusicPicker bandWeights leastPlayedFirst', 'The shared randomizer for songs and videos: every one once first, the band heard a lot lately a little less, and the counts from plays.js.'),
    ('Dice', 'die roll rolled sides spots', 'dice_face.js', 'rollDice rollWords dieHtml', 'Several at once, in more than one set. The panel is modules/dice.js. A real die, said aloud, is spoken_roll.js.'),
    ('How hard a game is', 'difficulty level levels easy medium hard starting', 'difficulty.js', 'difficulties watchDifficulty', 'A list of levels, the settings row, and following the person\'s own starting level (person_start.js) in games about what somebody knows.'),
    ('Save, Save as, and versions', 'save saved keep copy version versions history go back restore file project duplicate', 'save_as.js', 'createSaved readSaved', 'Numbered versions on this device and in the Nimrod folder under Projects. The Module Maker, talking boards, and the Synth bench use it, a module\'s named setup does through setup_versions.js, and a dashboard\'s Save puts its file in the folder with it. The buttons are save_as_view.js. A dashboard, a board, and a synth sound still have their own.'),
    ('The stages of a game', 'level levels stage next unlock progress campaign far', 'stages.js', 'createStages cleanStages', 'A list, picking one, going on to the next, and how far somebody got. Not how hard it is: that is difficulty.js.'),
    ('Bouncing: a ball and what it hits', 'bump collision collide hit box physics paddle rebound', 'bounce.js', 'touches bounceOff keepIn keepLively landsAt', 'Flat: is a ball touching a box, which way it comes off, and where it will come down. Brickbreaker uses it.'),
    ('A number kept in a range', 'clamp limit between least most 0 1 bound', 'clamp.js', 'clamp clamp01', 'And what it is when it is no number at all.'),
    ('Gliding back and forth, and stopping on a press', 'glide sweep one switch paddle crane moves by itself follow', 'glide.js', 'glide pressGlide follow', 'Between two ends, and toward where it is wanted when it sets off again. Brickbreaker\'s paddle.'),
    ('A field with a ball, a paddle, bricks, and blocks', 'moving things field bump game pieces rules pong breakout', 'game_field.js', 'createField fieldFace moveField', 'Says what bumped what and nothing else; rules do the rest (game_file.js). For the Game Maker.'),
    ('Walls of bricks somebody drew', 'brickbreaker level levels stage pattern grid', 'brick_walls.js', 'checkWalls OUR_WALLS stagesOf ownWalls', 'A set of walls as rows of letters, and what each kind of brick does. Drawn in the Module Maker (maker_walls.js).'),
    ('Nodes: the wires as a picture', 'graph wires boxes lines groups patch max unity blueprint', 'node_graph.js', 'openGraph graphOf placesOf grouped', 'Anything with ends and wires, as boxes and lines, in groups. Opens from the wires list (wires_panel.js). Its groups and places, made safe and kept, are graph_notes.js.'),
    ('What is inside a module', 'settings pieces face graph look inside open dissect', 'module_inside.js', 'insideOf insideLayer optionsOf', 'A module as boxes: its settings, the pieces of its face they belong to, and the wires that reach it.'),
    ('Panels in one place, as tabs', 'tab stack stacked behind front dock', 'panel_tabs.js', 'drawTabs', 'Several panels sharing a slot, one in front. layout.js keeps them (tabs), arrangement.js brings one forward.'),
    ('The small clock in a corner of one panel', 'clock corner module place strip room over bar', 'clock_place.js', 'createClockPlace clockOnOf clockOnOptions', 'Puts the corner clock over a strip the panel gives up, by measuring. The corner is arrangement.js SMALL_CLOCK_FIELD; the bar\'s rows are clock_section.js.'),
    ('The small clock in the scene', 'clock scene winter snowman snow time sign', 'scene_clock.js', 'wantSceneClock sceneHasClock createSceneClock', 'Seats a clock in a theme\'s own scene, and the corner clock hides while one is up. A row in PLACES gives a scene one; scene_clock_art.js is the snowman and keeps the minutes for any of them, scene_clock_sign.js the man with the sign in Cyberpunk.'),
    ('Panels that share the room by what is in them', 'auto size fit best give smart share equal portions height width arrange compact', 'panel_give.js', 'giveRoom shareOut watchRoom', 'Every dashboard nobody has sized has it. A module may say what it needs: room() beside its init, { least: [w, h], best: [w, h] } in pixels; one that says nothing is measured.'),
    ('Resizing the panels of a dashboard', 'split splitter divider dock edge drag column row width height', 'panel_lines.js', 'linesOf movedSizes drawLines', 'The edges between a layout\'s panels. Kept as the layout\'s own `sizes` (layout.js). Every dashboard has it. Nothing to call.'),
    ('Moving a piece of a module', 'face edit layout position size hide text readout drag', 'face.js', 'findPieces withFace keepFace', 'Where each piece of a panel is, how big, its turn, shown or hidden. Every module has it, through edit mode. Nothing to call.'),
    ('A circuit worked out, with a meter and faults to find', 'electronics electricity voltage volts multimeter measure breadboard wire led resistor broken puzzle', 'circuit_faults.js', 'makeFault worksAs meterReading', 'The solver is circuit.js `simulate` and `explain`; the page is electronics_view.js.'),
    ('Hearts, lives, and health in a game', 'hearts lives life health tries left', 'hearts.js', 'heartsOf changeHearts fillHearts heartsHtml', '{ left, most }. The panel is modules/hearts.js.'),
    ('What class somebody is: knight, bard, scout, healer, wizard', 'class character wizard bard knight role rpg dungeons dragons person extra button', 'person_class.js', 'watchClass keepClass classPage', 'Kept on the person (their avatar row), optional. watchClass(ctx, render).pick({ wizard: ... }) for a button only a wizard has; the list is player_classes.js.'),
    ('What level somebody is, from the games they finished', 'level xp experience points level up carry across games', 'player_level.js', 'levelIn openLevel pointsAt', 'Nothing of its own is kept: it reads what games report to unlocks.js. A new game counts with a line in FINISHED. Each level is one more point for player_stats.js.'),
    ('What somebody is good at: six stats, with points to move', 'stats strength dexterity skill points dungeons dragons character ability level', 'player_stats.js', 'cleanStats movePoint spreadFor statsAt statsHtml', 'Kept on the person beside their class, optional, null for none. A game reads avatars.get(id).playsStats, or the character from character_pick.js, and says what a point is worth. statsAt gives the same character at any level, for somebody met in a game.'),
    ('Who somebody will be in a game: their own character, or one for this game', 'character creator persona look avatar class pick player start page npc', 'character_pick.js', 'createCharacterPick', 'Draws the two buttons and the page on a game\'s start page with the game\'s own buttons, makes a new look in the Avatar maker, and keeps characters on the person. Brick Adventure and the party game use it. The data is characters.js.'),
    ('Pieces a module is built from', 'node piece block ins outs drawer graph', 'pieces.js', 'PIECES DRAWERS', 'Each small shared job, with what goes in and what comes out.'),
    ('Playing cards', 'deck suit card face', 'card_deck.js', '', 'Which deck a theme wears; the drawing is card_face.js.'),
    ('Bricks for games', 'block tile colours', 'brick_face.js', 'BRICK_FACE_CSS ensureBrickFaceStyle', 'The Nimrod brick, drawn flat.'),
    ('Words to type in time, a letter to each moment', 'typing type keyboard letters finger home row touch typist words', 'typed_words.js', 'spell wordNow wordsToType wordsWhole fingerOf HOME_KEYS', 'Spells any list of moments ({ ms }) in words, and says which finger has a letter. A word game that only takes letters wants game_typing.js.'),
    # sound and speech
    ('Short game sounds', 'beep tone click effect noise', 'game_tones.js', 'createGameTones', 'Synthesised sounds that respect the volume.'),
    ('A wired-up synth sound', 'synth synthesizer instrument note play cable cables patch filter envelope oscillator wobble lfo echo keyboard piano keys massive reaktor modular', 'synth_play.js', 'instrumentOf', 'A sound as plain data (synth.js) played as an instrument: play(ac, to, note). savedSounds in modules/synth.js reads a person\'s own.'),
    ('Piano keys to play a sound with', 'piano keyboard keys notes play letters octave touch switch instrument', 'piano_keys.js', 'bindPiano', 'Thirteen keys for finger, mouse, letters, or a switch. It says which note; synth_speaker.js plays it.'),
    ('A sound picked from a list, with three plain knobs', 'instrument instruments sounds preset presets kontakt pick hear bright brighter attack release', 'instruments.js', 'withFeel', 'The ready-made sounds by kind, what each plays to be heard, and brightness, start, and end for any synth sound.'),
    ('A MIDI keyboard, pads or controller', 'midi keyboard pads controller maschine launchpad native instruments note velocity sustain pedal web midi', 'midi_in.js', 'createMidiPlay', 'The button that turns it on in a panel, and its notes with how hard they were played. Asks nothing before that, and a held note ends when the device goes.'),
    ('Drum pads and kits, with any sound on a pad', 'drum drums pad pads kit kits sampler sample mpc maschine recording number pad numpad key keys hit', 'drum_kits.js', 'kitInstrument', 'Sixteen pads as plain data: a made hit, a note of an instrument, or a recording. It plays as live_song.js\'s kit, so it can be a song\'s drums.'),
    ('An instrument by its name', 'instrument sound name lookup phrase song kit ready mine voice tags range family fits', 'sound_names.js', 'instrumentFor', 'A saved name to an instrument that plays, with a default when it was deleted. soundFacts says what fits it: family, range, held, tags.'),
    ('A MIDI file, read into notes', 'midi file mid open import song notes tracks tempo standard kar ableton', 'midi_file.js', 'readMidi msOf isMidi MIDI_ACCEPT', 'Tracks of { at, long, midi, level } in beats, as a phrase has them (phrases.js), and the tempo through the whole file. midi_in.js is for a keyboard that is plugged in.'),
    ('A MIDI file as a song, with a tune to play', 'midi song melody bass chords drums level chart arrange own', 'midi_song.js', 'readMidiSong songOf topLine', 'Finds the tune, sorts the rest, and plays through live_song.js on our instruments.'),
    ('Nimrod\'s own songs', 'music tune background default song soundtrack level', 'game_songs.js', 'gameSongUrl GAME_SONGS', 'Written as notes in rhythm_tracks.js: a song added there is in every game and in the rhythm game.'),
    ('A song played live, part by part', 'music synth instrument sequencer tempo stems mute layer filter rhythm press note', 'live_song.js', 'createLiveSong voiceOf kitOf', 'Parts drop out, change instrument, or speed up while it plays. An instrument is one play() call.'),
    ('Background music any signal can change', 'music ambient stem stems phrase phrases melody generative adaptive signal wire filter tempo theme band loop arrange song timeline bar beat position playhead', 'band.js', 'createBand', 'Six parts that come, go, and change instrument while they go round. The phrases are phrases.js; modules/band.js gives each a setting, so automation.js rules work them. For a song laid out ahead: loop() at one beat until another, play({ from }), and heardBeat().'),
    ('Music under a game', 'background song soundtrack', 'game_music_host.js', 'gameMusicFields createGameMusicHost', 'The settings rows and the player.'),
    ('Which speaker sound comes out of', 'audio output volume', 'speakers.js', 'canChooseSpeaker', 'Play on: this device or another.'),
    ('Who may make sound now', 'duck mute audio volume overlap', 'audio_bus.js', 'createAudioBus', 'The arbiter: speech lowers music.'),
    ('Mute, solo, and the sound of each panel', 'mute hush solo volume mixer speaker noise quiet bar level meter where is a sound coming from', 'sound_section.js', 'createSoundSection soundRows meterAt', 'Has a row for everything that can sound, out of sight or not. Mute and solo are audio_bus.js\'s (mute, solo, sounding); a chime a module plays itself asks audio_bus.js\'s shortSoundLevel(ctx.audio) how loud.'),
    ('Keeping a panel\'s words clear of the floating bar', 'bar cover covers over under panel bottom room padding words answers floating lit light switch focus', 'bar_room.js', 'createBarRoom underBar createLightRoom', 'For what is read and answered at the bottom of a panel. A lit button needs nothing: the shell keeps every panel\'s light clear of the bar by itself (createLightRoom). The room stays while the bar is tucked away, so nothing moves under a press.'),
    ('The room a menu on the bar takes', 'bar menu open fold squeeze sliver over panel height scroll narrow phone', 'bar_menu.js', 'createBarMenu', 'Sound and Music use it: over the bottom of the panels, half of them at most, and it scrolls. The panels keep their size.'),
    ('The bar\'s full-width row, for a module\'s own choices', 'bar row picker choose menu open wide drop down list module own panel button', 'bar_row.js', 'createBarRow', 'A module asks for it: an item with row: true, and row(key, el), in panel_buttons.js createPanelButtons. Buttons only, for a switch.'),
    ('Keep the bar up: the pin', 'pin pinned keep bar open stay up hide tuck auto hide', 'bar_toggle.js', 'barPinnedFrom BAR_PIN_FIELD', 'The person\'s own choice, kept with the screen. For a moment only (a switch held, something walking on the bar), ask kiosk.js holdBar.'),
    ('The bar in the theme\'s colors', 'bar theme color colour look dark light contrast follow', 'bar_theme.js', 'watchBarTheme barColors', 'Measured before they are worn, else the dark look. Something new on the bar takes var(--bar-text, ...), var(--bar-edge, ...) and the rest from there, each with its dark color as the fallback.'),
    ('What the bar is made of in a theme', 'bar look skin texture material shape edge wood paper brass neon button theme eye candy', 'bar_looks.js', 'LOOKS wearLook second', 'A row per theme: a material (materials.js), and the edge and shape of its buttons. Still pictures, and a second color the bar\'s words were measured on.'),
    ('Tabs on the bar, and the place each button has', 'tab tabs bar place places button more line tooltip hover what is this hint explain dashboards list old bar', 'bar_tabs.js', 'createBarTabs pageOf barTabsFrom', 'Places the bar\'s own buttons (modules/transport_bar.js, kiosk.js): a new one goes on the bar as before, then in LAYOUT here, or it is hidden while the tabs are on.'),
    ('Music on the bar: a playlist, or a mood', 'music playlist favorite favourite spotify mood play stop bar button type', 'music_section.js', 'createMusicSection', 'Plays nothing itself: music/play (music_player.js) and mood/set (moods.js). The shell gives it the person\'s favorites.'),
    ('What is on the screen, saved as a PDF', 'pdf print export paper panel module', 'save_pdf.js', 'savePdf pdfChoices graphsIn pageFor', 'The browser\'s own print window, on a page cut to size, looking as it does on the screen. The buttons are pdf_section.js, on the bar. Put data-graph on a new kind of graph and it is offered by itself. health_pdf.js writes a PDF of words.'),
    ('A mixing board: a strip and a meter for each panel', 'mixer mixing board strip fader meter level loud volume mute solo', 'modules/mixing_board.js', 'meterAt', 'The bar\'s sound rows (sound_section.js soundRows, pressSound) staying open, with the kinds of sound (mixer.js) and a meter (mixer_fx.js listen). It keeps no volume of its own.'),
    ('Clips: loops started and stopped on the beat, by any button', 'clip clips launch launcher session loop loops hold scene row ableton', 'clips.js', 'clipsIn', 'band.js loop() plays a phrase round and round until told to stop. The panel is modules/clips.js. This lists the clips: the ready-made phrases and a person\'s own, which are kept in the shared sounds row.'),
    ('A song made of clips: which one plays from which bar', 'song songs arrange arranger arrangement clip clips bar bars track row daw ableton place cut again automation', 'songs.js', 'readSong putClip nextFree cutSpot putNumber comingUp soundingAt notesIn speedsOf', 'Data only, in beats. A song has its own copy of each clip. band.js is what sounds, and songs_kept.js keeps them: the open one, the others, and Undo.'),
    ('A Module Maker project as a file to give somebody', 'share project module give export import describe inside words', 'share_project.js', 'projectKind packProject unpackProject insideOf wordsIn aboutProject', 'The row for share_file.js. Models and sounds somebody made go with it, and what is in it is said first.'),
    ('A share file with other files beside it, in one zip', 'zip share models files bundle attach open', 'share_zip.js', 'makeShareZip openShareZip isZip', 'zip_store.js writes and zip_read.js reads. How much one from anybody may unpack to is held down.'),
    ('Drum pads that hold a recording, heard in a song, a clip, or a song part', 'song clips stems drum pads kit recording recordings clip sampler load', 'song_pads.js', 'createSongPads recordingsIn missingWords', 'drum_kits.js createClips reads them. They are on the device they were made on; missingWords says how many are not here.'),
    ('Your own videos cut, put after each other, and layered', 'video film movie clip clips cut trim edit editor layer overlay timeline premiere row picture in picture fade', 'film.js', 'readFilm putFile cutSpot trimStart trimEnd showingAt boxOf', 'Data only, in seconds. film_kept.js keeps them, and the panel is modules/video_maker.js.'),
    ('One file somebody picked, found again next time', 'file pick picker handle remember video picture sound device local folder reload', 'film_files.js', 'createFilmFiles kindOfFile lookInto', 'The file stays where it is, and nothing is copied or uploaded. A browser with no way back to a file has it until the page closes.'),
    ('Videos, pictures, and a song played together on one canvas', 'video play player canvas layers sync clock composite preview', 'film_play.js', 'createFilmPlayer', 'One clock, and the videos follow it. What is next is opened before it is due.'),
    ('A canvas and its sound as one video file', 'video export record save render mp4 webm mediarecorder capture', 'film_save.js', 'createFilmSave fileKind sizeOf', 'With what the browser has built in: it plays through once while it is recorded.'),
    ('How a maker\'s things are kept: the open one, the others, and Undo', 'keep kept save open undo redo others list book maker', 'kept_book.js', 'createBook thingsIn', 'Songs and the Video maker use it (songs_kept.js, film_kept.js). It gives save_as.js what that asks a host for.'),
    ('A drawing made of shapes, as data, and as an .svg', 'draw drawing svg vector shape shapes rectangle circle polygon group illustrator editor picture color', 'drawing.js', 'readDrawing addItems groupItems stretchItem orderItems drawingSvg', 'Data only. drawing_kept.js keeps them, and the panel is modules/drawing.js.'),
    ('The line of a shape as points and curves', 'path pen point points curve bezier line svg star polygon', 'draw_path.js', 'readLine writeLine moveLine evenShape movePoint bendPoint splitLine nearestOn', 'Reads every kind of curve an .svg has, and writes them all as one kind.'),
    ('A shader inside one shape of a drawing, and a still of one', 'shader shape still picture svg moving fill', 'drawing_shade.js', 'createShades shadeStill SHADES', 'shader_view.js runs it, with its flash limit.'),
    ('Any .svg opened as shapes that can be changed', 'svg open import file artwork edit convert', 'drawing_open.js', 'openSvg openArt leftWords', 'svg_sanitize.js reads it first. It says in words what it had to leave out.'),
    ('A song as a sound file, made without playing it', 'wav audio export bounce render offline mixdown save sound file', 'songs_sound.js', 'soundOfSong secondsOf', 'songs_play.js into an OfflineAudioContext, and recorder.js encodeWav.'),
    ('Writing a MIDI file: notes, instruments, and speeds as bytes', 'midi mid file write save export daw ableton logic notes', 'midi_write.js', 'writeMidi', 'The other way from midi_file.js readMidi, in the shape it gives. songs_midi.js makes a song of clips into one, and one into a song.'),
    ('A song of clips, played: from any beat, and changed while it goes', 'song play player playback jump arranger clips bars timeline start anywhere', 'songs_play.js', 'createSongPlayer', 'One for each panel that plays one of songs.js songs through band.js. A scene can have its own.'),
    ('Lullabies as notes', 'lullaby bedtime song twinkle brahms sleep night tune', 'lullabies.js', 'LULLABIES lullabyOf', 'Each has a tune and what goes under it, as phrases for band.js. The panel is modules/bedtime.js; bedtime/state says which lamps are lit.'),
    ('Knobs, faders, and buttons of real MIDI gear', 'midi mixer controller knob fader button studio desk hardware blind learn feedback motor', 'gear.js', 'controlOf createHold', 'A knob takes hold with no jump. The panel is modules/studio.js, with an OUT and an IN port for each control.'),
    ('News stories by topic and by name, from public feeds', 'news headlines feed feeds rss atom gdelt musicbrainz band releases topics', 'modules/news.js', 'askNews storyAllowed takeTurns', 'The stories are web/server/news_feeds.py: a fixed list of feeds whose terms allow it, and why Reddit is not one.'),
    ('How far one town is from another, or how far south of it, asked in words', 'geography map distance far south north east west miles city town question ask answer voice latitude', 'geo_answer.js', 'pictureAskFor findTown answerFor along between', 'No AI: the question is read, the town is looked up, and the distance is worked out. The panel is modules/ask_picture.js; the map is world_map.js.'),
    ('A small board somebody programs, on a USB cable: a Pico with MicroBlocks', 'pico picobricks microblocks usb serial board button light led robot sensor arduino microbit hardware wire', 'microblocks.js', 'createBoard broadcast readMessages', 'Broadcasts both ways, and found again when it is plugged back in. The panel is modules/pico.js, with an OUT and an IN port for each message. usb_setup.js openPort opens the port.'),
    ('What a wire end is called in one panel', 'wire port label name words end message rename', 'ports.js', 'nameEnds namedEnds', 'For a panel whose ports are places somebody names. A place with no name is not offered.'),
    ('Music in a mood somebody types, from game to game', 'mood sad happy calm music play feeling words background keep playing instrument join', 'moods.js', 'moodFor moodDoor joinMood', 'MOODS is the list, as plain data. Send mood/set { text }. A panel adds an instrument while it is open with joinMood. The player is mood_music.js, one for the page.'),
    ('Notes sent out to MIDI devices and music programs', 'midi out send notes ableton mixer synth cable channel', 'midi_out.js', 'createMidiSend', 'Off until somebody turns it on and picks a device. midi_in.js holds the permission. Every note is sent with its end.'),
    ('What music is doing, as values to wire: notes, loudness, filter, beats', 'music values loud loudness level notes beat bar filter light lights follow wire port', 'music_out.js', 'createMusicOut', 'The same OUT ports for every panel that plays with band.js, and a light cue (light_cues.js) as the source music.'),
    ('A song as stems: parts that come in and go out', 'stem stems song parts mix remix filter trumpet character near music game', 'stems.js', 'createStems', 'For a game: createStems, then part(id, { level, tone }) as often as it likes; nearness() turns a distance into a level. STEM_LIST is the catalog. The panel is modules/stems.js, and any panel may send stems/part.'),
    ('A note editor: a step grid and a piano roll', 'note editor notes grid step sequencer piano roll midi pattern', 'note_editor.js', 'createNoteEditor', 'One editor with two views of the same phrase (phrases.js). Every edit has a button, so no drag is needed.'),
    ('Whether games read aloud', 'speak voice quiet trivia questions person setting', 'game_voice.js', 'withGameVoice GAMES_ALOUD_FIELD', 'The person\'s one setting, off by default. Mark a game\'s own row `gameVoice: true` and it follows.'),
    ('Reading aloud', 'speak say voice text to speech tts', 'output.js', 'createOutputBus', 'A module calls ctx.output.say; voice.js is the only file that speaks.'),
    ('Spoken commands', 'listen microphone voice control speech recognition', 'input_speech.js', '', 'Voice as a device on the input bus; engines are speech_engines.js.'),
    ('A conversation with choices', 'dialogue dialog talk npc character branching tree story replies choose say back persona', 'conversation.js', 'createConversation checkConversation holdsWhen wordsNow readHeard carryOut listsOf', 'For any game or story: who says what, things to say back, what is remembered, a bag, saving, and one place for an AI (answer). Draws nothing. Written talks are in conversations/.'),
    ('Conversations from other programs', 'yarn spinner import export dialogue unity godot twine ink file', 'conversation_yarn.js', 'readYarn writeYarn', 'Reads and writes .yarn, and says by line what it can not read. talk_file.js opens one somebody chose and keeps it on their device.'),
    ('A talk with choices, taken apart', 'module maker edit change make conversation dialogue talk pages choices', 'maker_talk.js', 'TALKS eitherOf', 'For the Module Maker (maker_lists.js): each line, choice and person as a thing to change. Played by Adventure (ctx.givenTalk).'),
    ('A person\'s own words for things to say back', 'reply words own custom answers person setting messages communication board', 'reply_words.js', 'watchReplyWords replyWordsPage', 'Kept on the person, not on a panel. options() goes into repliesTo; null means not known yet, so offer nothing.'),
    ('Things to say back', 'suggested replies smart reply quick answer response tree predict communication board aac message', 'response_tree.js', 'repliesTo REPLY_PLACES optionsAt', 'Somebody said this, so here are things to say, with their own words for any place. No AI, on this device. Messages and the AAC board use it.'),
    ('Conversation mode', 'hands free keep talking no wake word phrase listen', 'input_speech.js', 'CONVERSATION_TOPIC', 'On screen: listening_cue.js. A panel that takes any sentence sets talks: true.'),
    ('A dice roll said aloud', 'real dice rolled spoken voice number board game', 'spoken_roll.js', 'createRollListener', 'Who rolled what, from a sentence. No AI.'),
    ('Hold a button and say a command', 'push to talk press to talk phone microphone walkie talkie', 'hold_to_talk.js', 'mountHoldToTalk', 'Off until turned on, per device. The microphone is on only while held; attachSpeech hear() does the rest.'),
    ('Ask a follow-up question about what is showing', 'ask question answer ai follow up more about word fact bar voice type phone', 'ask_about.js', 'whoCanAnswer askAbout', 'The window is talk_note.js, on the bar. A module marks what a question may carry: data-note-item, data-note-source, data-note-text. Mark only what everybody can see.'),
    ('Leave a comment on what is showing', 'note feedback comment dictate talk tell the team report owner', 'talk_note.js', 'mountNoteButton mountTalkNote whatShows', 'The site\'s owner only; the same window asks a question (ask_about.js). Goes to the team room. A module marks the item on show with data-note-item; nothing else of a panel\'s words is sent.'),
    ('Let an AI, or all of them, into the team room', 'team room key connect connection claude ai let in stop access', 'team_connections.js', 'mountTeamConnections', 'The site\'s owner only, on /handoffs.html. One switch for a connection; one AI at a time is team_room.js. Rules: server/team_connections.py.'),
    ('Say a choice to press it', 'voice spoken choices buttons game left right bare word', 'spoken_choices.js', 'pressSpoken', 'Reads the buttons drawn. A picture gives its words with data-say. Conversation mode.'),
    ('Microphone', 'record listen mic', 'mic_owner.js', 'createMicOwner', 'One microphone, one owner.'),
    ('Which microphone, and why it is not working', 'choose pick test check mic microphone blocked busy silent permission', 'mic_choice.js', 'openMicTester',
     'One choice for calls, spoken commands and the intercom on a device. A page with no screen opens with openChosen; micProblem has the words.'),
    ('Camera', 'webcam photo video', 'camera_owner.js', 'createCameraOwner', 'One camera, one owner.'),
    # what somebody presses
    ('Buttons', 'button press touch style large', 'buttons.css', '', 'The class n-btn (is-go, is-soft, is-strong, is-game...): size, colour and focus ring are done, on every page. The Start button is gs-btn in game_start.js; word-game answers are wg-btn in modules.css.'),
    ('Looking at a 3D thing from outside', '3d view controls camera orbit rotate pan slide zoom flat map edges turn top bottom front side center blender tinkercad godot', 'orbit3d.js', 'createOrbit flatView VIEWS LOOK_TOPIC', 'Mouse, fingers, keys, buttons, a switch and spoken words move the eye; your page draws. Inside a room: look_around3d.js.'),
    ('Handles on a thing in a 3D picture', 'gizmo handles drag move turn rotate scale size arrows transform blender cad drop builder', 'handles3d.js', 'attachHandles3d', 'Arrows, a turn knob, and a size knob; dragged or pressed. Your page decides what a change means. In a flat room: room_handles.js.'),
    ('What a handle means for a thing in a room', 'gizmo handles drag move turn size steps snap wall floor world place maker', 'world_handles.js', 'askOf canOf middleOf PRESS', 'Turns what handles3d.js says into a change to a thing in a place (world_place.js), on the floor or on a wall.'),
    ('A brick model to look at from anywhere', 'model window viewer turn rotate zoom finished build show steps preview', 'brick_model_window.js', 'mountModelWindow createBrickEye', 'Shows a brick build and does not change it; turns on orbit3d.js, and can show some of its parts.'),
    ('So many of each brick', 'box of pieces kit limited count left supply level lesson places', 'build_levels.js', 'kitOf kitLeft limitPieces placesFor lessonOf', 'Works out the pieces, the places, and the steps from any brick build, and holds a builder to its pieces.'),
    ('What a model is, and is made of', 'tag tags label metadata floor wall ground grass wood walkable walk find replace search kind', 'model_tags.js', 'IS readTags nearest pieceTags tagged', 'Each model and piece keeps `is`, `of` (a material), and sometimes `walk` in its own data. tag_find.js finds by them and says how each is walked on; place_rules.js is find and replace in a house somebody built. A new model needs both words: model_tags_test.html asks.'),
    ('Finding the way somewhere', 'path pathfinding navigation navmesh route patrol guard walk around obstacle sidewalk shortest way character npc', 'walk_ways.js', 'groundFor wayTo reachFrom', 'Where somebody of a size can stand among boxes, and the best way there; a path tagged cheaper is preferred. place_ways.js does it in a house, through its doors. place_routes.js keeps routes, and says where somebody on one is at any moment. walker.js moves a player.'),
    ('One switch walking through controls', 'scan scanning switch highlight step select', 'control_walk.js', 'createControlWalk bindWalk', 'One walk through a panel\'s controls.'),
    ('A panel that shrinks a little to fit', 'scroll bar overflow too tall smaller compress size scale zoom fit box', 'fit_box.js', 'keepFitted fitNow', 'module.js does it for every module it mounts. `fit: false` in a manifest: one that measures by the pixel under a finger.'),
    ('The site under the browser\'s own translation', 'translate translation language Spanish Chrome Google flicker words keep notranslate', 'browser_translate.js', 'newWords keepWords pageTranslated KEEP_WORDS', 'A panel that sets the same words many times a second asks `newWords(el, words)` first, so a translated page does not flicker. Add a word game to KEEP_WORDS.'),
    ('The bar under a screen', 'transport pause play next back skip toolbar', 'transport_bar.js', '', 'Its buttons are bus words in shell_verbs.js; a module does not draw its own.'),
    ('A panel\'s own buttons on the bar', 'lend settings quick hotkey picked selected module transport previous next hide', 'panel_buttons.js', 'createPanelButtons PANEL_BUTTONS_FIELD', 'Say what the buttons are and what a press does. They are on the bar while the panel is the picked one, and on the panel where no bar can carry them.'),
    ('A game\'s own buttons on the bar', 'choices change mark transport full screen covers text switch scan one list phone', 'panel_buttons.js', 'createMarkedButtons', 'Mark a button in the game\'s HTML with data-bar. The bar carries it while the game fills the screen, and a switch still walks it.'),
    ('Hardware buttons for what is on the bar', 'first 8 eight number buttons byte button turn change shows', 'bar_numbers.js', 'createBarNumbers', 'Bind shell/bar-button-1 to 8 and shell/bar-turn (actions.js). Nothing to do in a module.'),
    ('A name anything in a made module can call', 'custom verb function call define rewind node graph wire maker', 'maker_names.js', 'cleanNames addName findName callName', 'An ordinary wire ends on it and starts from it. A name Nimrod has already (Rewind) answers that verb in the module, from the bar, a switch, or a voice: maker_play.js ownVerbsOf says which, and any module may say so with ownVerbs and pressVerb.'),
    ('What went along the wires, one step at a time', 'history happened trace debug step through log signals replay back look wire', 'maker_trace.js', 'createTrace stepWords', 'Give its carry to createLinkRunner as onCarry. Each step keeps the numbers and how everything was just after, so the page can show that moment.'),
    ('Something built, as a module of its own', 'made save as module panel publish prefab instance dashboard', 'maker_made.js', 'makeMade readMade listMade forPanel createMadeRows', 'A copy, on the login (server/made_modules.py), or beside the projects signed out. The panel is modules/made.js. forPanel gives it an id of its own, so two on one page do not hear each other.'),
    ('Playing what was built', 'walk play keys lock wheels dial flash ask first', 'maker_play.js', 'createPlaying', 'The ways to walk, a lock\'s wheels, the keys, and the note before something that can flash. The Module Maker and modules/made.js both use it.'),
    ('How a number gets from one moment to the next', 'keyframe key ease easing between value automation fade ramp', 'time_keys.js', 'valueAt heldAt putIn dropFrom easeIn cleanTracks', 'No clock and no unit: maker_timeline.js counts seconds with it, and songs.js beats.'),
    ('Numbers that change over time', 'timeline keyframe keyframes animate automation after effects fade seconds track line ease moment happens cutscene cue', 'maker_timeline.js', 'cleanLine valueAt heldAt putKey dropKey easeKey addMoment momentsIn slowFor', 'Seconds, and what a number is at which one, and what happens then; straight from one to the next, eased, or held with less motion. slowFor keeps it under the screen\'s flash limit. maker_timeline_view.js draws it. By the hour of the day, or as a wave: automation.js.'),
    ('One of our people with a 3D body', 'cast character king queen jack 3d body person round movement cutout', 'cast_body.js', 'bodyNode posed stand hasBody', 'The same people, clothes, joints, and movements as cast_paper.js, in the round. A thing called cast:<id> has one when its `look` is `body`. Paper is the default.'),
    ('One of our people as a paper figure in a 3D room', 'cast character king queen jack nimrod figure cutout 3d person movement', 'cast_paper.js', 'paperNode frameOf PAPER', 'cast.js draws them and motion_kit.js moves them. A thing in a place called cast:<id> (world_things.js).'),
    ('A song in a scene, played and stopped by a wire or the line of time', 'music song scene background play stop loudness fade cutscene soundtrack', 'maker_music.js', 'createMusic withSong cleanSongs endOfSongs musicFor', 'The song is songs.js and the player songs_play.js. A project holds a copy of each song.'),
    ('One of somebody\'s drawings hung on a wall, or stood up in a room', 'drawing picture frame hang wall stand cutout art poster room place thing', 'maker_drawings.js', 'withDrawing withDrawings drawnNode pictureOf cleanDrawings', 'A project holds a copy of each drawing. A thing in a place called drawing:<id> (world_things.js).'),
    ('A color, two colors, a material, a shader, or a drawing as the background of any box', 'background paint fill pattern gradient shader color behind panel dashboard', 'fill_paint.js', 'createPaints veilFor gradientCss', 'put(box, fill) and put(box, null). veilFor says how much of the surface color words need over it.'),
    ('A color, a material, a shader, or a drawing behind a whole dashboard', 'background dashboard behind paint color pattern shader drawing wallpaper', 'place_paint.js', 'createPlacePaint wordsOn tintOf', 'A place (room_presets.js ownPaint), kept as scene.paint. It says to kiosk.css how much of the theme color the panels in front need.'),
    ('Materials that move: grass, stripes, water, embers', 'moving material shader animated texture pattern graph node editor glow wind grass stripes water embers letters', 'moving_stuff.js', 'RECIPES recipeFor sourceOf movingBook', 'Each is boxes and wires that become a shader, and opens in node_graph.js. Anything that can run a shader can have one: fill_paint.js put(box, { kind: \'shader\', of: \'grass\' }).'),
    ('A sign in a background that says Do not disturb while it is on', 'do not disturb dnd sign background scene stage dungeon dragon castle sync in step sleeping asleep gold treasure heap dungeonWall sleepingDragon goldHeap', 'dnd_behind.js', 'signSpot dressSigns wearDnd inStep', 'A scene puts signSpot(kind, style) in its markup once. The screen wears the mark; the words, the picture, and the timing are in one place. dnd_dungeon.js is the picture with the dragon.'),
    ('What is behind one panel, chosen in its settings', 'background panel behind color pattern shader drawing', 'panel_behind.js', 'behindOf behindFields pickBehind', 'panel_theme.js draws it, in the layer behind the panel.'),
    ('A talk with choices in a scene, and the time waiting for it', 'conversation dialogue cutscene talk scene timeline pause', 'maker_talking.js', 'createTalking withTalk cleanTalks endOfTalks', 'The rules are conversation.js. A project holds a copy of each talk.'),
    ('Who walks where, and moves how, at which second', 'cutscene scene character walk movement timeline actor', 'maker_people.js', 'workOut whereIs movesFor putDoing', 'Each walk is a route gone once (place_routes.js). Where they are comes from the second alone.'),
    ('A camera that goes from view to view over time', 'cutscene scene shot cut glide pan zoom camera timeline eye', 'maker_camera.js', 'viewAt cleanViews putView', 'A view is where orbit3d.js had the eye. It cuts, or goes round from one to the next (orbit3d.js mixEye), and only cuts with less motion.'),
    ('What a 3D picture says until it can be drawn', 'loading waiting opening black canvas first time shader compile room', 'scene_wait.js', 'waitCss waitWords', 'Put it in the panel\'s style, and set data-wait="1" while scene.render() gives false.'),
    ('A guide to making something, one step at a time', 'guided start tutorial walkthrough teach steps clock module maker', 'maker_guide.js', 'GUIDES guideSays mountGuide', 'Each step says when it is done from the project itself, so somebody can do them their own way. The site\'s own tour is tour.js.'),
    ('The bar of a made module', 'transport bar buttons choose order customize node graph maker', 'maker_bar.js', 'cleanBar addButton mountBar', 'A list of buttons, each an end of a wire. It draws them and createMarkedButtons puts them on the bar. maker_bar_view.js is where somebody adds one, and a name.'),
    ('Pause and hold', 'stop wait held', 'held.js', 'createHeldSignal', 'Somebody stopped this, and it is waiting for them.'),
    ('Yes or no question', 'confirm dialog alert prompt are you sure popup', 'ask_in_place.js', 'confirmInPlace promptInPlace', 'Asked where the press was, not in a browser box.'),
    ('Full screen', 'fullscreen maximise expand', 'fullscreen.js', 'toggleFullscreen', 'The one way in and out.'),
    # settings and choosing
    ('A module\'s setup, as a to-do list', 'setup steps first open onboarding wizard connect install get started checklist', 'setup_steps.js', 'mountSetupSteps createSetupMarks', 'A module says its steps as data (`setup` on its manifest). It shows them before anybody starts, and can add them to the to-do list.'),
    ('Settings menu', 'options preferences setup configure panel', 'settings.js', 'mountSettings', 'A module declares its settings as data and draws none of them.'),
    ('A module\'s settings', 'fields options toggle slider dropdown kinds', 'settings_fields.js', 'KINDS LEVELS', 'The kinds of row a setting can be; ready groups are setting_kits.js.'),
    ('Choosing one of many', 'dropdown select list picker menu', 'choice_picker.js', 'mountChoicePicker openChoiceDialog', 'A list you can see.'),
    ('Choosing a picture', 'photo image upload file picker', 'picture_picker.js', 'mountPicturePicker openPictureDialog', 'One picker, every place that asks for a picture.'),
    ('Fridge, magnets, jar and music box drawings', 'fridge magnet jar slip music box crank drum comb smudge drawing picture', 'jam_objects.js', 'MAGNETS letterMagnet fridgeDoorSvg noteSvg jarSvg MUSIC_BOXES boxSvg', 'Smudge\'s drawings, as strings. The rooms\' pieces of them are in room_parts.js.'),
    ('The site\'s own drawings', 'art artwork emoji emojis sticker stickers clip art icon picture', 'artwork.js', 'artSource artFor artUrl', 'Every drawing there is, by name, for the picture picker (builtIn). In a message one is written :cupcake: (art_words.js).'),
    ('A thing by name, in the theme\'s own kind', 'object catalog tree scenery plant name kind look seed random theme', 'named_objects.js', 'namedInner namedSvg namedKinds NAMED', 'outdoor/plant/tree gives the theme\'s tree, and a seed picks among a theme\'s kinds. Trees only so far.'),
    ('A greeting card', 'card birthday occasion send postcard', 'greeting_cards.js', 'cardHtml faceOf dressCards', 'What a card is and how it is drawn, where it is made and in a message. What may be sent is server/cards.py.'),
    ('Choosing a color', 'colour palette swatch', 'color_picker.js', 'mountColorPicker', 'One reusable piece.'),
    ('Search, sort and filter', 'find box list table', 'sort_filter.js', 'sortFilter searchBoxHTML filterWith', 'For every long list.'),
    ('Settings kept only while the page is open', 'memory state row store temporary', 'memory_state.js', 'memoryState noEvents', 'What ctx.state is for a module shown inside a page: nothing is saved.'),
    # looks
    ('Themes and colors', 'dark light contrast look', 'theme.js', 'THEMES resolveThemeId', 'Use its CSS variables, not colors of your own.'),
    ('Somebody\'s avatar', 'face person portrait picture', 'avatar_display.js', 'avatarHtml createAvatarCache', 'Wherever a name is shown.'),
    ('Ready-made characters', 'people cast suspects faces', 'character_pool.js', 'drawCharacters poolSvg', 'For games and stories.'),
    ('What stands in a theme\'s scene: a set', 'set concert office town stage scene background theme place what is in it extra', 'scene_sets.js', 'SETS setsFor setIn setSpot setField', 'One list of sets, and where each can stand in a theme. A theme gives a spot; a menu reads the list. The people in one are sent by scene_people.js.'),
    ('Instruments and stage gear, flat', 'guitar bass drums drum kit keyboard piano microphone speaker loudspeaker truss lamp light stage concert band music instrument', 'stage_kit.js', 'STAGE_THINGS guitar truss stack lamp', 'Each by itself, or at a place in a bigger picture. In 3D they are in props3d_music.js.'),
    ('What a room in each theme is made of', 'indoor inside room wall floor trim cloth lamp light material theme colors office', 'scene_inside.js', 'insideOf INSIDE', 'Materials by name for a room that stands in any theme: a set such as the office takes its walls, floor, and light from here.'),
    ('Any drawing as sprites', 'pixel pixels pixel art sprite sprites retro 8-bit 16-bit old game dots blocky', 'sprites.js', 'spriteOf spriteFrom', 'Turns a drawing there already is into big square dots, with a clear ground and an edge if asked. Nothing is drawn again for it.'),
    ('3D people', 'person people body figure character avatar 3d pose band singer', 'cast_body.js', 'bodyNode posed stand', 'Anybody in cast.js, or any look and outfit from character_kit.js, in the round, in the poses and movements the flat ones have. Something worn or held goes with them.'),
    ('3D furniture and things', 'asset pool props office school computer screen monitor whiteboard filing cabinet water cooler coffee machine printer flowers basket divider model chair table door window curtains clock lamp candle fireplace shelf chest cupboard furniture tree pine guitar bass drums drum kit keyboard piano violin instrument microphone speaker 3d', 'props3d.js', 'table armchair door windowed chest cupboard bookcase candle fireplace', 'The pool of 3D things for ANY room: look here before making one, and put a new one here. Magic things are props3d_magic.js, instruments props3d_music.js, things for an office or a school props3d_office.js; scene3d.js draws them.'),
    ('What a thing is made of', 'material texture surface pattern bump shine finish wood oak metal steel gravel stone carpet cloth fur matte paint seamless tile feathers fish scales wool shell bone skin straw fruit bread food', 'materials.js', 'dress material3d materialPaint material tileOf FAMILIES', 'One list, flat, in an SVG drawing, or in 3D: dress(element, \'oak\'), materialPaint(\'oak\', id), or part(shape, await material3d(\'oak\')). Look at them on /materials.html. A theme or a person may change the color.'),
    ('How a material behaves', 'physics material rubber bouncy bounce restitution slippery friction grip ice heavy weight density loud sound collision hit walk ground floor drop dropped fall break wet rain soak feathers scales food bread fruit', 'physics_materials.js', 'behavior meet soaked inWords BEHAVIORS', 'One list for every game, apart from how it looks: behavior(\'oak\') is wood, behavior(\'oak\', { acts: \'rubber\' }) looks like oak and bounces, meet(a, b) is what two do when they touch, and soaked(b) is it wet. The words are glTF\'s and OpenUSD\'s.'),
    ('A file to give somebody', 'share sharing export save as file send friend download open package mod give game', 'share_file.js', 'makeShare readShareFile', 'One format for anything made here. A new kind is a row in KINDS, with a checker that refuses whatever is not on its list.'),
    ('Keeping a model somebody brought in', 'model import keep store device indexeddb mine my models', 'models_kept.js', 'myModels', 'myModels.add(files) keeps a person\'s own models in this browser, never on our server. In a place one is mine:<id>, and world_things.js draws it like any other thing.'),
    ('A list of the movements somebody brought in', 'animation movement library list picture preview mine yours device bvh glb', 'moves_kept.js', 'myMoves', 'await myMoves(): each { id, name, words, tags, long, draw(host, { still }) }, read on the person\'s own device. The site\'s own are motion_kit.js MOTIONS.'),
    ('Moving a model somebody brought in', 'animation movement retarget rig skeleton bvh motion capture mocap walk cycle mixamo vrm pose character', 'model_moves.js', 'moverOf readBvh canMove frontOf', 'moverOf(model, n, from) puts a movement of one person-shaped model, or of a .bvh file, on another, matched by the VRM joint names. Our own flat drawn people are motion_kit.js.'),
    ('Bringing in a model', 'import model 3d glb gltf obj stl vrm blender godot rig skeleton bones animation clip mixamo character', 'model_import.js', 'readModels partsOf poseAt', 'readModels(files) reads a .glb, .gltf, .obj, or .stl on the person\'s own computer: its shapes, pictures, skeleton, and movements. partsOf(model, poseAt(model, clip, seconds)) goes to scene3d.js. Nothing is sent anywhere.'),
    ('Bringing in a material', 'import material blender glb gltf pbr texture normal map roughness humble bundle library ambientcg poly haven zip', 'material_import.js', 'readMaterials', 'readMaterials(files) reads a .glb, or a zip or folder of a material\'s pictures, and addMaterial (materials.js) puts each on the list. Its head says what does not carry over from Blender.'),
    ('A safe\'s dial', 'safe combination lock crack dial knob turn numbers', 'safe_dial.js', 'startDial turnDial setDial dialFeels dialPicture', 'Turned to a number, set, and on to the next, with a needle and words at a right one. An escape room puzzle (kind safe) and a Module Maker lock (kind dial) both use it.'),
    ('The Dial\'s knob in a game', 'dial knob turn rotary encoder hardware borrow lend real', 'knob_lend.js', 'borrowKnob offerKnob', 'What is open on the screen takes the M5Stack Dial\'s turns, press and hold for a while; otherwise they walk the Dial\'s menu.'),
    ('Looking around a 3D room', 'turn left right step back camera view walk room 3d', 'look_around3d.js', 'createLook3d', 'Views as data; turning, stepping up to something and back. Knows no game.'),
    ('One inventory, for every game and shelf', 'inventory bag items carry carrying backpack hold holds holder collection unlocks unlocked loot things songs bricks', 'inventory.js', 'createBag addShelf createCarried', 'A game hands over what somebody carries with createBag, and modules/inventory.js shows it on any dashboard or a phone, with a button to use a thing. A new kind of thing to hold is one addShelf (inventory_shelves.js). Do not draw a bag in a game.'),
    ('Data on any drawing', 'data hat show visualize visualization number drive picture art count size color state stage represent translator signal notification', 'data_hat.js', 'wear wearAll shownValue WAYS', 'Give any drawing with x, y and scale a hat ({ from, way, in, out }) and wear() says what to draw. art_shows.js says what each drawing can show by itself (candles, rows of a wall), and living_village.js is the first place that uses both. Do not write what a number does to a picture inside a module.'),
    ('Puzzles a person keeps', 'unlock puzzle secret hidden hide lock bookshelf clock piano bells escape room earned', 'kept_puzzles.js', 'books clock piano bells', 'A puzzle solved in an escape room, used with an answer of the person\'s own to open a module (modules/puzzle_lock.js). For fun, not security. A new one is a row here.'),
    ('Would a scene work if it were real', 'check scene room level castle village path road door window overlap float sense practical', 'makes_sense.js', 'roomProblems villageProblems laneProblems placeProblems LOOK_FOR', 'Roads reach doors, nothing covers a window, things stand on something. Lists what is odd; stops nobody. LOOK_FOR is what a person looks at.'),
    ('A place somebody builds', 'house home room rooms wall door floor level world map castle furnish decorate wallpaper build window view sky lamp light button tint hue port', 'world_place.js', 'starterHouse readPlace doorsOf addThing modelOf', 'One letter map gives the house in bricks and its rooms at full size. world_plan.js moves walls, rooms, and doors. world_things.js is what can go in, brick models too; world_room3d.js makes a room a scene; window_view.js paints the sky and weather outside a window; world_ports.js says what a room, a door, or a thing can send and take.'),
    ('Movement of characters', 'animation animate motion move walk run jump drink wave nod dance thumbs up check watch smile yawn gesture emote rig skeleton pose layer blend', 'motion_kit.js', 'MOTIONS motionCss layerMotions motionTiming partsOf', 'One pool (MOTIONS; most are in motion_library.js), one format, for people, the cat, and village pieces. figureSvg(look, { motion: \'walk\', layers: [\'thumbsUp\'], speed, start, clock }) plays two at once, each person in their own time. A new movement goes in the pool, not in a module.'),
    ('Movements to look through', 'animation motion movement library browse list gallery pick choose saved id another device', 'movement_list.js', 'ourMovements myMovements movementById MOVEMENT_GROUPS', 'Look at them on /movements.html, or at one on /movements.html?id=walk. For a list or a picker: rows of { id, name, words, tags, long, draw }, ours and the ones kept on this device. movementById(id) finds a saved one, or has the words for one that is on another device.'),
    ('How things arrive on a page', 'animation animate transition effect fade rise slide grow pop stretch highlight text come move in enter reveal reduced motion preset combination page turn screen change loop sway drift bob float glow twinkle flame breathe spin scene', 'page_motion.js', 'PAGE_EFFECTS PAGE_LOOPS PAGE_PRESETS effectRule loopRule arrive ensurePageMotion prefersStill', 'One pool for words, cards, and panels. loopRule(selector, \'sway\', { from, to, ms }) is for what goes on and on in a scene: sway, drift, bob, glow, swell, spin. arrive(el, \'textIn\') plays a ready-made combination on something just drawn: textIn, cardIn, screenIn, next, back. effectRule(selector, \'rise\', { ms, far }) is the CSS, and keeps to reduced motion by itself. A new effect goes in the pool, not in a page.'),
    ('What a button does when it is pressed', 'click sound tick press feel tap feedback button animation move push haptic', 'press_feel.js', 'attachPressFeel PRESS_MOVE_FIELD PRESS_SOUND_FIELD canBeSeen', 'One listener for a whole screen, so a button needs nothing of its own. Two settings of the screen: the movement (on) and the click (off). One press moves and sounds once, however many clicks it makes.'),
    ('Flashing kept safe', 'flash blink strobe photosensitive', 'flash_limit.js', 'flashLimit', 'One setting, one helper.'),
    ('Text made safe for the page', 'escape html esc', 'esc.js', 'esc', 'The shared esc(); many files still have their own.'),
    # notices, words, files
    ('Lights that follow something', 'home assistant bulb lamp floodlight spotlight color sync wiz brmesh', 'light_cues.js', 'createLightCues LIGHT_CUE_TOPIC', 'Publish a color on `lights/cue`; the person picks which light follows.'),
    ('A camera that starts blurred', 'blur drop in privacy frosted video call', 'blurred_start.js', 'createBlurredStart blurTrack', 'Blurred before it leaves this device.'),
    ('Groups of the people you are connected with', 'family friend doctor invite permission group tag default call message', 'connection_groups.js', 'mountGroupsEditor mountGroupChoice groupButtons', 'What an invite to somebody in a group starts with. The rules are the server\'s connection_groups.py.'),
    ('Whom a page can ring', 'call list people connected shared intercom check in who may', 'callable.js', 'callablePeople', 'Your people and the screens shared with you, each person once, with the id that rings.'),
    ('Notices on a screen', 'toast message alert banner notification', 'live_notices.js', 'noticeStack', 'One place; messages between people are notify.js.'),
    ('What a word means', 'dictionary definition meaning', 'word_meaning.js', 'lookUp tellMeaningShown', 'And showing it in another panel.'),
    ('Which words a game may use', 'word list filter rude', 'word_filter.js', '', 'Shared lists are shared_words.js.'),
    ('Charts and graphs', 'chart plot bar line pie numbers table', 'modules/charts.js', 'barSvg lineSvg pieSvg tableHtml', 'Give it rows and it draws them; a game that shows a chart uses these.'),
    ('Timeline', 'time line history dates years events when', 'modules/timeline.js', 'mountTimeline', 'Dated rows on one line, with zoom, inside any box; the Timeline module is the panel.'),
    ('A color and a sign for each part of history', 'timeline kind category subject legend icon colour', 'time_look.js', 'TIME_KINDS timeKind markWords roomBeside', 'Checked for color blindness next to each other; the sign says it too.'),
    ('A castle wall of Nimrod bricks where each brick is a thing', 'timeline data brick building wall castle', 'time_wall.js', 'placeBricks wallSize wallSvg brickFace', 'The colors are the caller\'s (colourOf), so it is not only for history.'),
    ('Tables of data', 'data table csv rows columns numbers', 'data_table.js', '', 'Reads and checks a table; the Data manager module picks which one is shown.'),
    ('What played most, and when', 'count rank top week plays', 'play_charts.js', 'topPlays', 'Questions asked of the plays, answered as rows to draw.'),
    ('Folders and files a person picks', 'file folder save import export directory', 'user_folders.js', 'pickRoot ensureTree', 'The one storage root; writing is fs_sink.js.'),
    ('QR code', 'scan phone link', 'qr.js', '', 'Self-contained, no outside service.'),
    ('Ask for more', 'request more questions packs', 'ask_more.js', 'askButton openAskMore', 'The button and its small form.'),
]

# A MODULE MAKING ITS OWN VERSION OF A PART (Mike, 2026-12-24: "if every single module uses its own buttons and its own
# settings"). Unlike ONE_HOME these jobs already have copies, so they cannot be refused outright: today's are listed in
# web/tools/known_copies.json, and test_one_version.py fails on one that is not. The list is meant to get shorter.
# Each row: the job -> (what a copy looks like, the files that may, which folder it is asked of ('' = all of web/client)).
# It catches these shapes and no others; two features doing one job with different code are for a reader (find_copies.py).
OWN_COPY = {
    'a button style of its own': (r'\.[\w-]*btn[\w-]*\s*\{[^}]*min-height', ('buttons.css', 'game_start.js'), ''),
    'a choice box of its own': (r'<select\b', ('choice_picker.js',), 'modules/'),
    'a slider of its own': (r'type="range"', ('settings.js',), ''),
    'a search box of its own': (r'type="search"', ('sort_filter.js',), ''),
    'a color picker of its own': (r'type="color"', ('color_picker.js',), ''),
    'a yes or no box from the browser': (r'\b(?:window|globalThis)\.(?:confirm|alert|prompt)\(', ('ask_in_place.js',), ''),
    'a shuffle of its own': (r'\b(?:const|function)\s+shuffled?\b', ('rng.js',), ''),
    'a clamp01 of its own': (r'\b(?:const|function)\s+clamp01\b', ('clamp.js', 'lut.js'), ''),   # lut.js runs it for every point of a color table
    'an esc() of its own': (r'\b(?:const|function)\s+(?:esc|escapeHtml|escHtml|escapeHTML)\b', ('esc.js', 'quiz_flow.js'), ''),
    'speaking without the output bus': (r'\bspeechSynthesis\b|\bSpeechSynthesisUtterance\b', ('voice.js',), ''),
    'a sound maker of its own': (r'\bcreateOscillator\(', ('game_tones.js', 'live_song.js', 'synth_play.js'), ''),   # live_song.js plays through game_tones.js's way to the speaker
    'opening the microphone or camera itself': (r'\bgetUserMedia\(', ('mic_owner.js', 'camera_owner.js', 'mic_choice.js'), ''),
    'a settings store in memory of its own': (r'\bfunction\s+mem(?:ory)?(?:State|Row)\b', ('memory_state.js',), ''),
    'a motion loop of its own': (r'\bfunction\s+(?:ensureLoop|startLoop)\b', ('game_kit.js',), ''),
    'asking about reduced motion itself': (r"typeof ctx\.reducedMotion === 'boolean'", ('game_kit.js',), 'modules/'),
    'deciding itself whether a game starts': (r'\bif \(shouldAutostart\(|\baskAgainWhenAnswered\(', ('game_start.js',), ''),
    'asking for a folder itself': (r'\bshowDirectoryPicker\b', ('user_folders.js', 'fs_sink.js'), ''),
}

EXPORT = re.compile(r'^export\s+(?:default\s+)?(?:(async\s+)?function\*?\s+(\w+)|(?:const|let|var)\s+(\w+)|class\s+(\w+))')
TOPIC = re.compile(r'''^export\s+const\s+(\w+_TOPIC)\s*=\s*['"]([^'"]+)['"]''')
IMPORT_NAMED = re.compile(r'''import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]''', re.S)
IMPORT_DYNAMIC_NAMED = re.compile(r'''\{([^}=]*)\}\s*=\s*await\s+import\(\s*['"]([^'"]+)['"]\s*\)''', re.S)
ROUTE = re.compile(r'''^@app\.(get|post|put|delete|patch|websocket)\(\s*["']([^"']+)["']''')
DEF = re.compile(r'^(?:async\s+)?def\s+(\w+)\s*\(')
REGISTER = re.compile(r'^[ \t]*registerModule\(', re.M)
FIELD = lambda k: re.compile(k + r'''\s*:\s*(['"])((?:\\.|(?!\1).)*)\1''', re.S)
F_TYPE = FIELD('type')
F_STAGE, F_LEAD = FIELD('stage'), FIELD('lead')
COMMENT_LINE = re.compile(r'^\s*(?://+|/\*\*?|\*/?)\s?(.*?)\s*(?:\*/)?\s*$')


# THE SHARED PIECES, ONE BY ONE (Mike, 2027-01-02: "make sure you're checking to make sure that that asset doesn't already exist. But
# then when you do have to make something ... it should be added to that common pool"). PARTS names the files of them; until now a
# search for "sofa" or "street lamp" found no drawing, because a drawing is a row inside a table and not an export of its own.
# Each row: file, table, what its rows are. The rows are read from the file, so a piece added to a table is found at once.
# A NEW TABLE of drawings needs a row here; test_register.py names one that has none.
PIECE_TABLES = [
    ('room_parts.js', 'FURNITURE', 'furniture, drawn flat'),
    ('theme_kits.js', 'KIT', 'furniture of one theme, drawn flat'),
    ('village_kit.js', 'PIECES', 'village and castle, drawn flat'),
    ('play_places.js', 'SCENERY', 'scenery, drawn flat'),
    ('play_places.js', 'PLACES', 'a whole place, made of scenery'),
    ('roadside_art.js', 'ROADSIDE_PIECES', 'roadside, drawn flat'),
    ('roadside.js', 'TREES', 'a kind of tree'), ('roadside.js', 'BUSHES', 'a kind of bush'), ('roadside.js', 'LAMPS', 'a kind of street lamp'),
    ('roadside.js', 'FENCES', 'a kind of fence'), ('roadside.js', 'MAILBOXES', 'a kind of mailbox'), ('roadside.js', 'BENCHES', 'a kind of bench'),
    ('roadside.js', 'SIGNS', 'a kind of sign'),
    ('props_kit.js', 'PROPS', 'something to hold, drawn flat'),
    ('stage_kit.js', 'STAGE_THINGS', 'an instrument or stage gear, drawn flat'),
    ('count_objects.js', 'OBJECTS', 'something to count, drawn flat'),
    ('play_pieces.js', 'PLAY_PIECES', 'a game piece, drawn flat'),
    ('artwork.js', 'PICTURES', 'a picture, drawn flat'), ('artwork.js', 'MORE_PICTURES', 'a picture, drawn flat'),
    ('jam_objects.js', 'MAGNETS', 'a fridge magnet, drawn flat'), ('jam_objects.js', 'MUSIC_BOXES', 'a music box, drawn flat'),
    ('brick_adventure_art.js', 'THINGS', 'something for a board, drawn flat'),
    ('aac_themed.js', 'PIECES', 'a talk board symbol in a theme'), ('aac_themed.js', 'ACCENTS', 'a small touch on a talk board symbol'),
    ('world_things.js', 'THINGS', '3D, ready to put in a place'),
    ('stranded_buildings.js', 'STRANDED_BUILDINGS', 'a building, in 3D'),
    ('brick_model_plans.js', 'PLANS', 'a model in Nimrod bricks'),
    ('materials.js', 'BUILDING', 'a material'), ('materials.js', 'SIMPLE', 'a material'),
    ('cast.js', 'CAST', 'a person'),
    ('character_kit.js', 'OUTFITS', 'clothes for a person'), ('cat_kit.js', 'CAT_OUTFITS', 'clothes for Nimrod the cat'),
    ('motion_kit.js', 'MOTIONS', 'a movement'), ('motion_library.js', 'MOTION_LIBRARY', 'a movement'),
    ('synth.js', 'READY', 'an instrument sound'),
    ('place_signs.js', 'MADE', 'a sign on posts'), ('livescene.js', 'OVERLAYS', 'something that moves over a scene'),
    # Drawn inside one file and used by nobody else yet. Found, so nobody draws them twice; export the table to use one.
    *[(rel, table, 'drawn flat, in this file only so far (export it to use it)') for rel, table in (
        ('whodunit.js', 'PICTURES'), ('game_pieces.js', 'DRAWN'), ('modules/the_pass.js', 'DRAW'), ('ai_office.js', 'F'), ('office_room.js', 'TOOL'),
        ('indoor_scenes.js', 'SCENES'), ('adventures/castle.js', 'ART'), ('adventures/library.js', 'ART'), ('adventures/mill.js', 'ART'), ('adventures/road.js', 'ART'))],
]
# What somebody would type, where the piece's own name and words do not say it: (file, id) -> words. A file Design sends whole keeps its
# words here. (2027-01-02: two planners looking for a teapot nearly had one drawn. It is on the tea tray.)
PIECE_WORDS = {
    ('theme_kits.js', 'teaSet'): 'teapot tea pot cup', ('theme_kits.js', 'teaTray'): 'teapot tea pot cup',
    ('room_parts.js', 'bookshelf'): 'bookcase', ('room_parts.js', 'sofa'): 'couch',
}
# 3D things are functions, one each: any export that takes `o = {}` in a file of this name, so a new such file needs no row.
PIECE_FILES_3D = 'props3d*.js'
# Tables with a drawing in each row that are not pieces for anybody to use again, and why. The same check reads this.
NOT_PIECES = {
    ('ai_office.js', 'PROGRESS'): 'how far along work is, in one module', ('ai_office.js', 'SHARED'): 'one module\'s room', ('ai_office.js', 'BREAK'): 'one module\'s room',
    ('brick_builder.js', 'EXAMPLES'): 'brick builds: found as brick models', ('brick_builds.js', 'BRICK_BUILDS'): 'pictures of two brick builds',
    ('brick_drop.js', 'SHAPES'): 'a game\'s shapes', ('brick_sets.js', 'SETS'): 'sets to buy', ('build_it.js', 'LEVELS'): 'levels', ('build_it.js', 'TARGETS'): 'levels',
    ('circuit.js', 'EXAMPLES'): 'circuits', ('circuit.js', 'PATH_REAL'): 'circuits', ('dnd_art.js', 'DND_THEMES'): 'one sign in each theme: its part is found',
    ('maker_guide.js', 'GUIDES'): 'lessons', ('maker_puzzles.js', 'STARTS'): 'starting projects', ('modules/ask_ball.js', 'BALL_DICE'): 'words',
    ('modules/fill_plate.js', 'PLAY_LABELS'): 'words', ('page_motion.js', 'PAGE_PRESETS'): 'how a page moves: its part is found',
    ('room_parts.js', 'WALL_FINISHES'): 'a room\'s own choices', ('screen_lock.js', 'LOCKED_PAGE'): 'one page', ('task_cues.js', 'CUES'): 'which cue a theme uses',
    ('town.js', 'PARK_SCENES'): 'recipes of village pieces', ('town.js', 'SIL'): 'small outlines of room_parts.js furniture', ('town.js', 'FINISH'): 'patterns on those',
    ('cat_kit.js', 'CAT_HATS'): 'halves of CAT_OUTFITS', ('cat_kit.js', 'CAT_NECK'): 'halves of CAT_OUTFITS', ('cat_kit.js', 'CAT_BODY'): 'halves of CAT_OUTFITS',
    ('bar_looks.js', 'SPOTS'): 'dots on the bar', ('brain_banks.js', 'SHAPE_PATHS'): 'plain shapes in a question', ('dial_screens.js', 'ICON'): 'a device\'s own icons',
    ('status_icons.js', 'G'): 'icons: their file is found', ('task_cues.js', 'ICON'): 'icons', ('notify_art.js', 'MESSENGER'): 'who brings a message, one to a theme',
    ('livescene.js', 'GROUND_THEMES'): 'colors', ('office_room.js', 'PLACE'): 'one module\'s room', ('rooms3d/made.js', 'LOOK'): 'props3d.js things, placed',
    ('playing_cards.js', 'EMBLEM'): 'the cards\' own: the deck is found', ('playing_cards.js', 'PATTERN'): 'the cards\' own: the deck is found',
}


def client_js():
    for p in sorted(CLIENT.rglob('*.js')):
        rel = p.relative_to(CLIENT).as_posix()
        if rel.startswith('dev/') or rel.startswith('vendor/') or '/vendor/' in rel:
            continue
        yield rel, p


def _read(p):
    try:
        return p.read_text(encoding='utf-8')
    except (OSError, UnicodeDecodeError):
        return ''


def comment_above(lines, i):
    """The first line of the comment block right above line i (0-based), plain. '' when there is none."""
    block = []
    j = i - 1
    while j >= 0 and COMMENT_LINE.match(lines[j]) and lines[j].strip().startswith(('//', '/*', '*')):
        block.append(lines[j])
        j -= 1
    for raw in reversed(block):
        text = COMMENT_LINE.match(raw).group(1).strip(' *-')
        if text and not set(text) <= set('-=*/'):
            return text[:200]
    return ''


def _resolve(from_rel, spec):
    if not spec.startswith('.'):
        return None
    base = (CLIENT / from_rel).parent
    try:
        return (base / spec).resolve().relative_to(CLIENT.resolve()).as_posix()
    except ValueError:
        return None


def _names(group):
    out = []
    for part in group.split(','):
        part = part.strip()
        if not part:
            continue
        out.append(re.split(r'\s+as\s+|\s*:\s*', part)[0].strip())
    return out


def functions():
    found, uses = [], {}
    for rel, p in client_js():
        text = _read(p)
        lines = text.splitlines()
        for i, line in enumerate(lines):
            m = EXPORT.match(line)
            if m:
                name = m.group(2) or m.group(3) or m.group(4)
                kind = 'function' if m.group(2) else ('class' if m.group(4) else 'value')
                if kind == 'value' and re.match(r'^export\s+(?:const|let|var)\s+\w+\s*=\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*=>|\w+\s*=>)', line):
                    kind = 'function'
                found.append({'name': name, 'kind': kind, 'file': rel, 'line': i + 1, 'about': comment_above(lines, i)})
        for rx in (IMPORT_NAMED, IMPORT_DYNAMIC_NAMED):
            for m in rx.finditer(text):
                target = _resolve(rel, m.group(2))
                if target:
                    for n in _names(m.group(1)):
                        uses.setdefault((target, n), set()).add(rel)
    for f in found:
        f['used_by'] = sorted(uses.get((f['file'], f['name']), ()))
    return found


TABLE = re.compile(r'^(?:export )?const (\w+) = (?:Object\.freeze\()?([{\[])\s*(?://.*)?$')
TABLE_ROW = re.compile(r'''^  (?:(['"]?)([\w$-]+)\1: |\[(['"])([\w-]+)\3, )''')
ROW_LATER = re.compile(r'^([A-Z][A-Z_0-9]*)\.(\w+) = ')
ROW_NAME = re.compile(r'''\b(?:label|name): ?(?:(['"`])((?:\\.|(?!\1).)*)\1|([A-Z][^\n`'"]*))''')
ROW_WORDS = re.compile(r'''\b(?:words|tags|is|group|theme|world|role|set): ?(\[[^\]]*\]|'[^']*'|"[^"]*")''')
ROW_DRAWN = re.compile(r'\b(?:svg|draw|render|make|parts)\s*[:(]|<(?:path|rect|circle|ellipse|g)\b')
THING_3D = re.compile(r'^export (?:function (\w+)\(o = \{\}\)|const (\w+) = \(o = \{\}\) =>)')


def _plain(name):
    """officeChair -> office chair, tall-clock -> tall clock: what somebody would type."""
    return re.sub(r'[-_]+', ' ', re.sub(r'(?<=[a-z0-9])(?=[A-Z])', ' ', name)).lower()


def tables(rel):
    """{table: [(id, line, its text)]} of a file: each `const NAME = {` and its rows two spaces in, and a row given later (`NAME.id = `)."""
    lines, out, now, i = _read(CLIENT / rel).splitlines(), {}, None, 0
    for i, line in enumerate(lines):
        m = TABLE.match(line)
        if m:
            now = out.setdefault(m.group(1), [])
            continue
        m = ROW_LATER.match(line)
        if m and m.group(1) in out:
            now = None
            out[m.group(1)].append([m.group(2), i + 1, line])
            continue
        if line[:1] in ('}', ']'):
            now = None
        elif now is not None:
            m = TABLE_ROW.match(line)
            if m:
                now.append([m.group(2) or m.group(4), i + 1, line])
            elif now:
                now[-1][2] += '\n' + line
    return out


def pieces():
    """Every shared piece: { piece, id, words, file, line, about }. See PIECE_TABLES."""
    found, read = [], {}
    for rel, table, what in PIECE_TABLES:
        for pid, line, text in read.setdefault(rel, tables(rel)).get(table, []):
            m = ROW_NAME.search(text)
            name = (m.group(2) or m.group(3) or '').strip() if m else ''
            words = ' '.join(re.sub(r'''[\[\]'",]+''', ' ', w).strip() for w in ROW_WORDS.findall(text))
            found.append({'piece': name or _plain(pid).capitalize(), 'id': pid, 'words': ' '.join(f"{_plain(pid)} {words} {PIECE_WORDS.get((rel, pid), '')}".split()), 'file': rel, 'line': line,
                          'about': f'{what}: {table}.{pid}'})
    for p in sorted(CLIENT.glob(PIECE_FILES_3D)):
        lines = _read(p).splitlines()
        for i, line in enumerate(lines):
            m = THING_3D.match(line)
            if m:
                pid = m.group(1) or m.group(2)
                found.append({'piece': _plain(pid).capitalize(), 'id': pid, 'words': _plain(pid), 'file': p.name, 'line': i + 1,
                              'about': f'3D: {pid}(). {comment_above(lines, i)}'.strip()})
    return found


def unlisted_tables():
    """[(file, table, how many rows)]: a table with a drawing in most of its rows that is in neither PIECE_TABLES nor NOT_PIECES."""
    known = {(rel, table) for rel, table, _ in PIECE_TABLES} | set(NOT_PIECES)
    return [(rel, table, len(rows)) for rel, _ in client_js() for table, rows in tables(rel).items()
            if (rel, table) not in known and rows and sum(bool(ROW_DRAWN.search(r[2])) for r in rows) * 2 > len(rows)]


def bus_words():
    out = []
    for rel, p in client_js():
        for i, line in enumerate(_read(p).splitlines()):
            m = TOPIC.match(line)
            if m:
                out.append({'name': m.group(1), 'word': m.group(2), 'file': rel, 'line': i + 1})
    return out


def routes():
    lines = _read(APP).splitlines()
    out = []
    for i, line in enumerate(lines):
        m = ROUTE.match(line)
        if not m:
            continue
        handler, about = '', ''
        for j in range(i + 1, min(i + 12, len(lines))):
            d = DEF.match(lines[j].strip())
            if d:
                handler = d.group(1)
                nxt = lines[j + 1].strip() if j + 1 < len(lines) else ''
                if nxt.startswith(('"""', "'''")):
                    about = nxt.strip('"\' ')[:200]
                break
        out.append({'method': m.group(1).upper(), 'path': m.group(2), 'handler': handler, 'line': i + 1, 'about': about})
    return out


def _field(rx, text):
    m = rx.search(text)
    return m.group(2).replace("\\'", "'") if m else ''


# -- reading a registration. Not a JavaScript engine: strings joined with +, constants, imports, `...SHARED` and
# `for (const x of LIST)`, which is every way a module in this folder names itself (2026-12-22).
SKIP = re.compile(r'''//[^\n]*|/\*.*?\*/|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`''', re.S)
STRING = re.compile(r'''(['"`])(.*)\1\Z''', re.S)
WANTED = ('type', 'title', 'description')    # the rest of a manifest (its settings above all) is long and not listed


def _pieces(text, sep=',', start=0, first=False):
    """`text` split on `sep` outside strings, comments and brackets, comments dropped; it ends at an unmatched bracket.
    `first` stops at the first piece: without it, a whole module file is read to find its name."""
    out, cur, depth, i = [], '', 0, start
    while i < len(text):
        m = SKIP.match(text, i)
        if m:
            cur += ' ' if m.group(0).startswith(('//', '/*')) else m.group(0)
            i = m.end()
            continue
        c = text[i]
        depth += (c in '([{') - (c in ')]}')
        if depth < 0:
            break
        if c == sep and depth == 0:
            out.append(cur.strip())
            cur = ''
            if first and out[0]:
                break
        else:
            cur += c
        i += 1
    return [x for x in out + [cur.strip()] if x]


def _const(rel, name, seen=()):
    """(file, expression) a name stands for: a const in this file, or the one it imports. None when neither is found."""
    if (rel, name) in seen:
        return None
    text = _read(CLIENT / rel)
    m = re.search(r'^(?:export\s+)?(?:const|let)\s+' + re.escape(name) + r'\s*=\s*', text, re.M)
    if m:
        return rel, (_pieces(text, ';', m.end(), first=True) or [''])[0]
    for m in IMPORT_NAMED.finditer(text):
        for part in _pieces(m.group(1)):
            theirs, _, ours = part.partition(' as ')
            if (ours or theirs).strip() == name:
                target = _resolve(rel, m.group(2))
                return _const(target, theirs.strip(), (*seen, (rel, name))) if target else None
    return None


def _value(rel, expr, names):
    """What an expression in a registration is: a string, a dict or a list; None for anything else (a function, a number)."""
    expr = expr.strip()
    parts = _pieces(expr, '+')
    if len(parts) > 1:
        got = [_value(rel, x, names) for x in parts]
        return ''.join(got) if all(isinstance(x, str) for x in got) else None
    m = STRING.match(expr)
    if m:
        return re.sub(r'\\(.)', r'\1', m.group(2))
    m = re.match(r'Object\.freeze\(', expr)
    if m:
        return _value(rel, expr[m.end():-1], names)
    if expr.startswith('['):
        return [_value(rel, x, names) for x in _pieces(expr[1:])]
    if expr.startswith('{'):
        out = {}
        for part in _pieces(expr[1:]):
            if part.startswith('...'):
                more = _value(rel, part[3:], names)
                out.update(more if isinstance(more, dict) else {})
                continue
            m = re.match(r'''(['"]?)(\w+)\1\s*:\s*(.*)''', part, re.S)
            if m and m.group(2) in WANTED:
                out[m.group(2)] = _value(rel, m.group(3), names)
        return {k: v for k, v in out.items() if v is not None}
    m = re.match(r'(\w+)(?:\.(\w+))?\Z', expr)
    if not m:
        return None
    if m.group(1) in names:
        base = names[m.group(1)]
    else:
        home = _const(rel, m.group(1))
        base = _value(home[0], home[1], {}) if home else None
    return (base.get(m.group(2)) if isinstance(base, dict) else None) if m.group(2) else base


def registrations():
    """Every registerModule(...) in modules/: (file, line, [what it registers]). One in a loop registers several."""
    for p in sorted((CLIENT / 'modules').glob('*.js')):
        rel, text = p.relative_to(CLIENT).as_posix(), _read(p)
        for m in REGISTER.finditer(text):
            manifest = (_pieces(text, ',', m.end(), first=True) or [''])[0]
            line = text.count('\n', 0, m.start()) + 1
            rounds = [{}]
            if m.group(0)[:1].isspace():          # indented: inside the loop right above it
                loop = list(re.finditer(r'^for \(const (\w+) of (\w+)\) \{', text[:m.start()], re.M))
                if loop:
                    var, items = loop[-1].groups()
                    rounds = [{var: x} for x in _value(rel, items, {}) or []]
            rows = [_value(rel, manifest, names) for names in rounds]
            yield rel, line, [r if isinstance(r, dict) else {} for r in rows]


def modules():
    catalog = _read(CLIENT / 'modules_catalog.js')
    stage, lead = {}, {}
    for block in re.split(r'\n\s*\{\s*\n', catalog):
        t = _field(F_TYPE, block)
        if t and t not in stage:
            stage[t] = _field(F_STAGE, block)
            lead[t] = _field(F_LEAD, block)
    out = []
    for rel, line, rows in registrations():
        for r in rows:
            t = r.get('type')
            if t:
                out.append({'type': t, 'title': r.get('title', ''), 'about': r.get('description', '')[:240],
                            'stage': stage.get(t) or 'beta', 'lead': lead.get(t, ''), 'file': rel, 'line': line})
    return out


def unread_modules():
    """Every registerModule(...) whose type or title could not be read, as file:line. The register would miss these."""
    return [f'{rel}:{line}' for rel, line, rows in registrations()
            if not rows or any(not r.get('type') or not r.get('title') for r in rows)]


def research():
    try:
        d = json.loads(_read(CLIENT / 'research' / 'index.json') or '{}')
    except ValueError:
        return []
    out = []
    for name in d.get('packs') or []:
        n = name if isinstance(name, str) else (name.get('file') or name.get('id') or '')
        kind = n.split('__', 1)[0] if '__' in n else ''
        out.append({'pack': n, 'kind': kind, 'file': f'research/{n}'})
    return out


def firmware():
    try:
        d = json.loads(_read(CLIENT / 'firmware' / 'manifest.json') or '{}')
    except ValueError:
        return []
    rows = d.get('targets') or d.get('builds') or (d if isinstance(d, list) else [])
    return [{'id': r.get('id', ''), 'label': r.get('label', ''), 'chip': r.get('chip', ''), 'version': r.get('version') or d.get('version', '')}
            for r in rows if isinstance(r, dict)]


def one_home():
    return [{'job': what, 'home': home, 'call': rx} for rx, (home, what) in ONE_HOME.items()]


def parts():
    return [{'part': part, 'words': words, 'file': file, 'names': names.split(), 'about': how} for part, words, file, names, how in PARTS]


def build():
    return {
        'schema': SCHEMA,
        'about': 'Everything Nimrod is built from, read from its own code. Search it before making something new: if a job '
                 'already has a home, use it. parts lists the shared parts by everyday words; one_home the jobs that must have '
                 'exactly one home.',
        'pieces': pieces(), 'functions': functions(), 'routes': routes(), 'modules': modules(), 'bus_words': bus_words(),
        'research': research(), 'firmware': firmware(), 'one_home': one_home(), 'parts': parts(),
    }


_CACHE = None


def cached():
    """The register, built once per server start (the files do not change under a running server)."""
    global _CACHE
    if _CACHE is None:
        _CACHE = build()
    return _CACHE


def _stamp():
    """Which files the register is read from, and when each last changed, as one short word. Another word: read them all again."""
    h = hashlib.sha256(str(WEB).encode())
    want = [(APP.parent, ('.py',)), (CLIENT, ('.js', '.json'))]
    for top, ends in want:
        for folder, inside, names in os.walk(top):
            inside[:] = [d for d in inside if d not in ('dev', 'vendor', '__pycache__', '.venv', 'node_modules')]
            with os.scandir(folder) as here:      # a file's size and time come with the listing on Windows: no file is opened
                for f in sorted((e for e in here if e.name.endswith(ends)), key=lambda e: e.name):
                    s = f.stat()
                    h.update(f'{f.path}|{s.st_size}|{s.st_mtime_ns}\n'.encode())
    return h.hexdigest()


def kept(place=None):
    """The register for the command line: the last one it made, unless a file has changed since (2027-01-02: reading a thousand files
    took 6 to 40 seconds a search, and a slow search gets skipped). One small file for each copy of the repo, in the computer's temporary folder.
    A file that cannot be read or written only means the slow way."""
    place = Path(place or tempfile.gettempdir()) / f"nimrod-register-{hashlib.sha256(str(WEB).encode()).hexdigest()[:12]}.json"
    stamp = _stamp()
    try:
        was = json.loads(place.read_text(encoding='utf-8'))
        if was['stamp'] == stamp:
            return was['register']
    except (OSError, ValueError, KeyError, TypeError):
        pass
    reg = build()
    try:
        part = place.with_suffix(f'.{os.getpid()}')      # written whole, then moved: two searches at once never read half of one
        part.write_text(json.dumps({'stamp': stamp, 'register': reg}, ensure_ascii=False), encoding='utf-8')
        part.replace(place)
    except OSError:
        pass
    return reg


def searches(args):
    """['lamp,', 'arm', 'chair'] -> [['lamp'], ['arm', 'chair']]: a comma starts another search, so several things take one run."""
    return [s.split() for s in ' '.join(args).split(',') if s.strip()]


SHOW_EACH = 25      # lines for each thing when several are asked for: one screen. Asked for alone, a thing shows everything.


def _nearness(kind, r, words):
    """How close a hit is to what was asked, smallest first. A part or a module NAMED by the word is the answer; one that only
    mentions it in its description is not (2026-12-29: `--find chart` began with a record of plays, and `--find timeline`
    never reached the Timeline module near the top, so a game drew charts of its own)."""
    name = str(r.get('part') or f"{r.get('title', '')} {r.get('type', '')}").lower() if kind in ('parts', 'modules') else ''
    if kind == 'parts':
        if name.startswith(words[0]) and all(w in name for w in words):
            return 0
        if all(w in name for w in words):
            return 1
        said = r['words'].lower().split()
        if not all(w in f"{name} {r['words']}".lower() for w in words):
            return 4
        # A row's words are written most usual first, so an earlier one is closer: "graph" is Charts before it is the wiring of a
        # made module. A fraction, so it only orders rows within this step.
        return 2 + next((i for i, w in enumerate(said) if words[0] in w), len(said)) / (len(said) + 1)
    if kind == 'modules' and all(w in name for w in words):
        return 3
    if kind == 'pieces':      # named by it, then only described by it; both before the functions
        said = f"{r['piece']} {_plain(r['id'])}".lower()
        return 3.5 if all(re.search(r'\b' + re.escape(w), said) for w in words) else 4.5
    return 5


def find(reg, words):
    words = [w.lower() for w in words]
    # "timers" finds "timer": the plain word is searched, and any word containing it still matches.
    words = [w[:-1] if len(w) > 3 and w.endswith('s') and not w.endswith('ss') else w for w in words]
    hits, drawn = [], {(r['file'], r['line']) for r in reg.get('pieces', ())}
    for kind, rows in sorted(reg.items(), key=lambda kv: kv[0] != 'parts'):      # the shared parts first: they are the answer
        if not isinstance(rows, list):
            continue
        for r in rows:
            if kind == 'functions' and (r['file'], r['line']) in drawn:      # a 3D thing is a piece already: once is enough
                continue
            blob = ' '.join(str(v) for v in r.values()).lower()
            if all(w in blob for w in words):
                hits.append((kind, r))
    return sorted(hits, key=lambda h: _nearness(*h, words))      # a stable sort: the order above holds inside each step


def line_of(kind, r):
    where = r.get('file') or r.get('path') or r.get('home') or ''
    return (f"{kind:10} {r.get('part') or r.get('piece') or r.get('name') or r.get('type') or r.get('job') or r.get('pack') or r.get('id')}  {where}"
            f"{':' + str(r['line']) if r.get('line') else ''}  {r.get('about', '')[:100]}")


MORE = 'nimrod-register-more'


def more_places(root=WEB.parent):
    """The scripts --find runs after its own search, so one command also finds what somebody keeps outside this repo.

    One path to a line in this clone's own `.git/info/nimrod-register-more`, a file git never commits (the name check's list
    sits beside it). Each script is given the words and prints what it found. With no such file, --find is the code alone.
    Only the command line does this: the site's /api/register never reads the file or runs anything."""
    try:
        common = subprocess.run(['git', '-C', str(root), 'rev-parse', '--git-common-dir'], capture_output=True, text=True, check=True)
        lines = (Path(root) / common.stdout.strip() / 'info' / MORE).read_text(encoding='utf-8').splitlines()
    except (OSError, subprocess.CalledProcessError):
        return []
    return [Path(x.strip()) for x in lines if x.strip() and not x.lstrip().startswith('#')]


def find_more(words, root=WEB.parent):
    for script in more_places(root):
        if not script.is_file():
            print(f'(not searched: a script named in .git/info/{MORE} is not there)')
            continue
        sys.stdout.flush()
        if subprocess.run([sys.executable, str(script), *words]).returncode:
            print(f'(a script named in .git/info/{MORE} stopped with an error, so what is above may not be everything)')


if __name__ == '__main__':
    # Windows prints in the computer's old code page, which has no minus sign or tick: --find stopped on them.
    sys.stdout.reconfigure(encoding='utf-8')
    reg = kept()
    if len(sys.argv) > 2 and sys.argv[1] == '--find':
        asked = searches(sys.argv[2:])
        for words in asked:
            hits = find(reg, words)
            if len(asked) > 1:
                print(f"\n=== {' '.join(words)}: {len(hits) or 'nothing'} in the code"
                      + (f', the nearest {SHOW_EACH} (search for it alone to see all)' if len(hits) > SHOW_EACH else ''))
                hits = hits[:SHOW_EACH]
            for kind, r in hits:
                print(line_of(kind, r))
        find_more(sys.argv[2:])
    else:
        json.dump(reg, sys.stdout, ensure_ascii=False, indent=1)
