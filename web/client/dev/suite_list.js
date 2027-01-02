// suite_list.js - WHICH dev/*_test.html SUITES `run_all.html` RUNS, WHICH IT DOES NOT AND WHY,
// AND THE CHECK THAT KEEPS THE TWO HONEST.
//
// *** WHY THIS FILE EXISTS: THE HAND LIST DRIFTED BY 45 SUITES AND NOTHING NOTICED. ***
//
// `run_all.html` used to carry its own `const SUITES = [...]`. On 2026-09-30 it named 103 suites
// while 148 `*_test.html` files sat on disk - `auth`, `bus`, `keyboard`, `points`, `word_games`
// and forty more had never once run on that page. None had been left out on purpose (`git log -G`
// over the page's history shows every one of the 45 was simply never added). The page even said
// so in prose ("hand-kept and is missing suites"), and prose is not a check.
//
// So the list lives here, beside the reasons for everything NOT on it, and `suiteListProblems()`
// fails whenever a suite exists that is in neither, a name is in both, or a listed name has no
// file. `run_all.html` runs that check before it runs anything, and `suite_list_test.html` runs it
// as an ordinary suite - so `run_suite.py` and CI (which walks `dev/*_test.html`) catch it too.
//
// ADDING A SUITE: put its name in SUITES. If it genuinely cannot run on that page, put it in
// EXCLUDED with a one-line reason instead - "needs X that is not normally running", not "flaky".

// Every *_test.html in this folder that `run_all.html` runs.
export const SUITES = [
  // 2026-12-24: thirteen suites that were on disk and never added here, found by suite_list_test.
  'ccda', 'data_dashboard', 'device_targets', 'fullscreen', 'lesson_tutor', 'push_notices', 'routine', 'scene_behind', 'shader',
  'status_light', 'light_cues', 'todo', 'todo_md', 'unit_host',
  'materials',    // row 2.834: what a thing is made of, on an element, in a drawing, and in 3D
  'verse_more',   // row 2.714: more about the verse of the day
  'way_back',   // row 2.894: from a page of the site, back to the dashboard it was opened from
  'alpha',   // row 2.716: modules only some logins are shown
  'score_pass',   // row 2.727: game scores passed between two connected people
  'release',   // row 2.154 (2026-10-31): one version name, said the same everywhere
  'adulting', 'aim', 'cursor_drive', 'algebra', 'calc', 'calculator', 'calculator_link', 'link_runner', 'ports', 'maker_names', 'bank', 'board', 'board_editor', 'camera', 'clock', 'clock_hud_contrast', 'comet', 'layers', 'packs', 'pack_reviews', 'review_points', 'ask_more', 'book_club', 'word_finder', 'whats_left', 'composer', 'connections', 'controls_view', 'demo_strip',
  'composer_reach', 'device_pick', 'director', 'drive',
  'educational', 'events', 'fs_sink', 'health', 'home', 'input', 'input_runtime', 'inputs', 'interstitials',
  'input_dwell', 'input_scan', 'longpress',
  'kiosk', 'arrangement', 'placement', 'dashboard_stage4', 'dashboards', 'dashboard_nest', 'edit_mode', 'map_editor',
  // row 2.145 step 1 (2026-10-31): the one editor -- a scene tree and an inspector over what edit mode edits.
  'editor',
  // row 2.145 step 3 (2026-10-31): the one editor's words -- text nodes in its tree; `?wording=1` is the editor, Words shown.
  'editor_words',
  // row 2.145 step 4 (2026-10-31): the one editor over any other page of the site -- its parts and their words (`?wording=1`).
  'page_editor',
  // row 2.145 step 5 (2026-10-31): the site default and a person's own -- what is changed from it, and putting it back.
  'site_defaults', 'video_quiz', 'live_settings', 'local_store', 'media', 'media_sources', 'media_stall',
  // corner on hover (2026-10-09): a panel's ⤢ / ✎ corner shows only where somebody is pointing (panel_corners.js).
  'panel_corners',
  'marker', 'mic_owner', 'modules_catalog', 'output',
  'output_panel',
  'output_remote', 'pair', 'pairing', 'panel_buttons', 'panel_fit', 'panel_gap', 'people', 'personal', 'photos', 'pond',
  'sound_section',   // the sound of each panel, on the bar (sound_section.js)
  'bar_tabs',        // row 2.894 (2027-01-01): the bar's buttons in five tabs, and the old bar one setting away (bar_tabs.js)
  'stage_gap',       // 2027-01-01: one module at a time and a slow one: the settings menu opened meanwhile, and two quick presses on Next (arrangement.js showPrimary)
  'chart_bar',       // row 2.870 (2027-01-01): the health chart's "What to show" in the bar's row, by switch too (chart_picker.js)
  'bar_light',       // 2026-12-30: the lit button is not under the bar (bar_room.js createLightRoom)
  'bar_menu',        // 2026-12-29: an open menu on the bar lies over the panels (bar_menu.js)
  'music_section',   // row 2.894 (2026-12-29): the person's playlists, or a mood, on the bar (music_section.js)
  'save_pdf',        // row 2.936 (2026-12-31): a panel, a graph, or the dashboard as a PDF (save_pdf.js, pdf_section.js)
  'audio_bus', 'automation', 'call', 'call_transport', 'camera_owner', 'view', 'game_music', 'live_song', 'band', 'music', 'pressgame', 'records', 'rules',
  // board into call (2026-10-08): an AAC board word chosen during a live call reaches the caller, as text.
  'call_words',
  // row 2.144: subtitles on calls - what I say, made here and sent (the screen's side is in call_loadouts).
  'call_subtitles',
  // call loadouts (2026-10-09): a board word's recorded clip mixed into the call's sound (call_mix.js); and what a
  // screen with no Call panel answers into - video / audio / either with a talk board, captions, Hang up on the bar.
  // call_loadouts mounts a real kiosk and real sockets (needs the server). call_mix's last section needs the page's
  // audio to run: in headless Chrome it is reported NOT RUN unless the browser allows sound without a touch.
  'call_mix', 'call_loadouts',
  // the AAC board over a call, end to end (2026-10-13): a real kiosk's Board panel and the real call page, a real WebRTC
  // call through the real server (needs the server), the word shown AND heard (read out, or its recording mixed in).
  'board_call_live',
  // group calls (2026-10-09): several people in one call, each device connected straight to each other (call_group.js);
  // a fake server routes group messages the way drive.py CallGroups does. Fakes throughout.
  'call_group',
  // own board clips (2026-10-09): a card's own sound - recorded or a file - on the device and in the Nimrod folder,
  // played before the shipped clip and the voice, and into a call. Fakes throughout; counts every request.
  'board_sounds',
  // spotify sdk (2026-10-07): this page as a Spotify speaker, and the Test B page, against a fake Spotify global.
  'spotify_sdk',
  // play on (2026-10-08): Spotify's own player in the Music panel, the Play on chooser, Devices -> Speakers, by voice.
  'play_on',
  // FIRST-ISH ON PURPOSE would be better still, but the list is alphabetical-ish and this is
  // close enough: `imports` proves every client module PARSES, and it is the check that tells
  // you which file is broken when half this page reports `no summary`. A module that will not
  // parse takes down every suite that imports it and names none of them.
  'imports',
  // Does every module fit the box it is given, and re-fit when the box changes? (G6)
  'fit', 'fit_box',
  'browser_translate',   // row 2.927: the site under the browser's own translation, with a made-up translator
  // Is every panel on a screen reachable from the transport bar? (G9) Mounts real kiosks.
  'transport',
  // bar toggle (2026-10-06): T shows or hides the bar (H until row 2.72); hidden that way, it stays hidden a while. Mounts real kiosks.
  'bar_toggle',
  // a game's own buttons on the bar (row 2.718): real screens at a phone's size. Needs the server.
  'game_bar',
  'press_overlay', 'preview', 'progress', 'record_panel', 'recorder', 'qr', 'quests', 'recovery', 'resilience',
  'restart', 'rng', 'screen_pair', 'segment_heartbeat', 'sender', 'settings', 'settings_audit',
  // screens on the account (2026-10-09): My dashboards -> Devices lists the screens added with a code; rename, remove.
  'account_screens',
  // storage (2026-10-10, storage roles Stage 4): My dashboards -> Devices -> Storage - each picture source's role, computer,
  // free space and last copy, read in the browser from stubbed agents (present, missing, unreachable, elsewhere, late).
  'storage_view',
  // 2026-10-02: the one picture picker (recent, add from this device, a folder's thumbnails).
  'picture_picker',
  // 2026-10-07 (row 2.64): the art kit (sizes, types, names, folders) and the checker that says what is wrong with a file.
  'art_check',
  // 2026-10-02: a long choice (themes, fonts, scenes) opens a list; a short one, or a person stepping, steps.
  'choice_picker',
  // players (2026-10-06): one way to pick the players - how many, then people on this login, connected, or guests.
  'player_picker',
  // play as (row 2.80): "play <game> as <person>" by voice - who that makes the players, and which panel starts.
  'play_as',
  // voice open (2026-10-12): a module asked for by voice opens full screen, or where it was put, and goes back again.
  'voice_open',
  // R6: mounts and destroys every module six times and reports what does not come back. 23s here.
  'soak',
  // (2026-11-02) mounts every module once, leaves it alone, and reports which keep drawing or ticking. A report, not a verdict.
  'idle_cost',
  // (2026-11-30) mounts every module once, leaves it alone, and fails on one that talks on open and is not on its known list.
  'talk_on_open',
  // PRIORITY.md #8's voice-command set. Opens no microphone: the matcher is a pure function
  // over text and the recogniser is injected, which is the same seam that lets a local engine
  // replace the browser's one.
  'speech',
  // Row 2.28 follow-ups: the miss log, the listening cue/tone/duck, and the master volume.
  'speech_misses', 'listening_cue', 'conversation', 'master_volume',
  // Rows 2.46/2.47: ranked recognisers and two ears, against fake sockets (plus the real capture path
  // on the browser's fake microphone). Needs no speech service running.
  'speech_engines',
  // DECISIONS 2026-10-07 item 3: the Nimrod helper's page, its probes (fakes) and the ⚙ menu row to it.
  'nimrod_helper',
  'sprint',
  'statemachine', 'theme', 'theme_boot', 'tour', 'trivia', 'voice', 'walkthrough', 'wallpaper', 'watchdog', 'wordforge', 'youtube',
  'youtube_fill', 'youtube_watchdog', 'quiet_hours',
  // stalled playback (2026-10-13, playback_stall.js): a video that freezes, buffers or errors is fixed, said, and after
  // a while shown as pictures in its place, and put back by itself. Stubbed player and fake clock; the last section
  // mounts a real screen (needs the server).
  'playback_stall',
  // 2026-10-04: a screen picks up a deploy by itself, once, at a quiet moment; pages show a chip instead.
  'version_watch',
  // watching along (2026-10-10, row 2.79): a screen says what YouTube video it plays, a follow page plays it in step.
  // Fakes throughout, then a screen and a follower socket against the real server.
  'play_sync',
  // photos in step (2026-10-12): the follow page finds the screen's picture in its own pictures by an opaque id; a real
  // Photos panel, the screen's sender and a follow page wired together (no server); hidden pictures never sent.
  'photo_follow',
  // the hear half (2026-10-12): during a call a followed screen's video plays under the voices instead of pausing (never
  // louder than the call); the follow page's own sound is on, and off during a call with that screen. Fakes; no server.
  'follow_call_sound',
  // *** ADDED 2026-09-30, WHEN THE LIST CHECK FIRST RAN: all of these were on disk and had never
  // been on this page. Each was run on its own from `run_suite.py` before being added. Grouped by
  // what they cover rather than slotted into the lines above, so the provenance stays readable. ***
  // Infrastructure: sign-in, the bus, server push, and the two polling back-offs.
  'auth', 'bus', 'push', 'poll_backoff', 'state_events_backoff',
  // 2026-10-04: two clients on one settings doc -- a refused write is merged, never laid over the other's.
  'doc_merge', 'settings_row',
  // Input devices and the press primitives every control is built from.
  'keyboard', 'input_pointer', 'input_facegesture', 'button', 'pressable', 'choice_card', 'hide_sound', 'user_folders', 'color_picker',
  // Modules as things: the module contract, try-before-add, prefabs, presets, the editor windows,
  // and data links with the wire transforms and tempo values that ride on them.
  'module', 'module_try', 'prefab', 'presets', 'starting_defaults', 'settings_module', 'edit_windows', 'links', 'conditioning', 'tempo',
  // Content packs and AAC data. (2026-10-13: 'learn_cma_source', the museum pictures under learn/ as a photo
  // source, removed with learn/ - Mike: "Any library pages can go". learn_links below proves nothing links there.)
  'pack_library', 'pack_loader', 'user_packs', 'aac_sets', 'board_symbols',
  // Games, scoring and the reward side.
  'game_voice',      // whether games read aloud: the person's own setting (game_voice.js)
  'game', 'game_teardown', 'points', 'time_record', 'scoreboard', 'contests', 'word_games', 'transcript_quiz', 'reading_log',
  // Row 2.62: the shared `plays` stream (one shape for YouTube, Spotify, folders) and the table it answers with.
  'plays', 'shown', 'stars',
  // Row 2.58 (2026-10-07, later): where a person's history is kept - this device, the Nimrod folder, or with us.
  'history_place',
  // Row 2.767 (2026-12-24): one person's game results between their own devices.
  'device_pass',
  // hide picture (2026-10-09): "hide this picture" / "bring it back" - the log on the device and in the Nimrod folder,
  // the Photos module's three ways in, which slideshow answers, and the Drive pull's "new pictures today". No server.
  'hidden_pictures',
  // remove this picture (2026-10-10): the removal list, each source's keep/remove choice and its moves, the follow-up,
  // the voice route, the Photos panel's rows and the choice in Media. No server, no media agent.
  'removed_pictures',
  // Row 2.62 step 2 (2026-10-07): charts of what played - the query layer, the panel, its table reading and the
  // spoken answer ("computer please, what played most"), end to end. No server.
  'charts',
  // Row 2.62 step 4 (2026-10-07): what played as things in a room (a stack of bricks, a pie, posters), ready-made from
  // Home's Add, each with its reading; and a room's own furniture driven by an automation rule, never written. No server.
  'play_objects',
  // 2026-12-23: no module paints a solid sheet of its own over the panel's background, so the main setting reaches it.
  'panels_clear',
  // 2026-12-25 (row 2.781): a theme for one panel, every panel of a kind, a dashboard that keeps its own, and the account.
  'theme_levels',
  // Row 2.45: the shared miss-flow engine and the games on it, and the sing-along frame.
  'quiz_flow', 'rating', 'think_games', 'word_builder', 'crossword', 'word_trellis', 'brain_games', 'spelling', 'word_play', 'simple_math', 'name_that', 'karaoke',
  // Row 2.69: the Internet Archive panel and the archive.org reader (archive_org.js), with the metadata fetch stubbed.
  'archive',
  // Row 2.69: livecams, live nature cams from explore.org through the YouTube player, with the player and lookup stubbed.
  'livecams',
  // Row 2.37: Klondike on one switch, and a note from someone.
  // Row 2.717 (two_houses): Word Hands between two connected logins, and the messages beside it. Needs the server.
  // Row 2.731 (team_room): the owner and the AIs' short posts, with the site stubbed.
  // Row 2.743 (handoffs): the hand-over list's page, with the site stubbed.
  'handoffs',
  // Row 2.891: module_settings.json, what a connected AI's changes are checked against, is what the modules declare now.
  'ai_settings_list',
  // Row 2.736 (message_keep): messages saved in the Nimrod folder, and the day each leaves the site. The folder is a pretend one.
  'message_keep',
  'solitaire', 'word_hands', 'two_houses', 'team_room', 'team_connections', 'note', 'note_visit', 'weather', 'brickbreaker', 'rhythm', 'avatar', 'avatar_display', 'svg_sanitize',
  // 2026-10-02 late: games wait for Start (autostart a setting), the computer's demo and its players, card sort.
  'game_start', 'card_sort',
  // 2026-10-10: Design's playing cards for every theme (playing_cards.js, card_deck.js), and Design's theme checklist:
  // every theme in theme.js answers every required line, or is named on that line's known-gap list.
  'playing_cards', 'theme_surfaces', 'theme_missing',
  // row 2.830 (2026-12-27): Design's roadside, in every theme's own kind (roadside.js, roadside_art.js).
  'roadside',
  // row 2.904 (2026-12-30): a thing asked for by name, in the theme's own kind (named_objects.js). Trees first.
  'named_objects',
  // 2026-10-12: Design's characters handoff (character_kit.js, theme_kits.js, town.js): every theme draws, nothing in a
  // drawing reaches outside it, the avatar's full-body character, each world's furniture in the room builder.
  'characters',
  // brick games (2026-10-09, row 2.76): Brick Drop - our bricks, our wall, one switch, no game over at the easy levels.
  'brickdrop',
  // second game jam (2026-12-24): Kitchen measures - halve, double or triple, with the spoons and cups somebody owns.
  'kitchen_measures',
  // row 2.774 (2026-12-24): the party board game.
  'party_board',
  // row 2.785 (2026-12-25): phones as controllers for it.
  'phone_pads',
  // row 2.795 (2026-12-28): a screen's own bar on a phone, and the phone as its trackpad.
  'phone_bar',
  'mini_games',
  // row 2.807 (2026-12-25): the Recipe book - read a paste, change the amount, and keep it on this device.
  'recipe_book',
  'save_as',
  // row 2.754 (2026-12-24): Relay Run and the things it earns.
  'relay_run',
  // row 2.771 (2026-12-24): the Good things jar, from round two.
  'good_jar',
  // row 2.304 (2026-12-24, game jam): Little Lighthouse.
  'lighthouse',
  // the game jam (2026-12-25): Beanstalk.
  'beanstalk',
  // 2026-12-24: Who Took the Pie?
  'whodunit',
  // the game jam, 2026-12-24: The Lamplighter.
  'lamplighter',
  // round two of the jam, 2026-12-25: Peg Music Box.
  'music_box',
  // game jam (2026-12-25): Switchboard, switches wired to bulbs on one press.
  'switchboard',
  // row 2.786 (2026-12-25): Escape room, and the puzzle format it reads.
  'escape_quest',
  'escape_maker',
  'puzzle_lock',
  // row 2.825 (2026-12-26): Game Maker, its file, its pieces, and the games that come with it.
  'share_file',   // row 2.896: a game as a file to give somebody
  'game_maker',
  // row 2.837 (2026-12-27): World Builder, the house as data, and what goes in it.
  'module_maker',
  'made',         // row 2.878: something built, as a module of its own
  'own_verbs',    // row 2.894: the bar's Rewind, and the word said, reach a name in one
  'stranded',     // row 2.881: Stranded in Time
  'inventory',    // row 2.896: one inventory, what a game hands over, and using it from another screen
  'living_village',   // row 2.902: data on a drawing, what each drawing can show, and a to-do list as the castle village
  'stranded_buildings',     // row 2.883: its buildings, in the shape of each time and place
  'world_builder',
  'makes_sense',   // row 2.867: would a scene work if it were real? Roads reach doors, nothing covers a window
  'escape_room',
  'brick_adventure',
  // row 2.767 (2026-12-24): Postcard Express, from the game jam.
  'postcard_train',
  // Game jam (2026-12-24): Quick change (what changed behind the curtain?).
  'quick_change',
  // row 2.767: three late game jam entries.
  'quilt', 'card_box', 'paint_pots',
  'sleeps',
  // row 2.767 (2026-12-24): the game jam and its vote.
  'game_jam',
  // row 2.772 (2026-12-24): How big is it?, a ladder of sizes.
  'how_big',
  // row 2.878 (2026-12-28): any signal to anything that can take one.
  'wires',
  'dice_hearts',
  'brick_walls',  // row 2.878: walls somebody drew for Brickbreaker (brick_walls.js, maker_walls.js), and bouncing (bounce.js)
  'stages',       // row 2.878: a game's stages (stages.js), and how hard it is (difficulty.js)
  'node_graph',   // row 2.878: the wires as boxes and lines, in groups
  'face',         // row 2.878: each piece of a module's face, moved, sized, turned, and hidden
  'history',      // row 2.714: the panels that follow one choice
  // 2026-10-06: Quiz mix - every kind of question round by round, each player at their own level, on the shared draw.
  'quiz_mix',
  // 2026-10-06: Quiz mix played together - with another screen or on a call (game_room.js; game_rooms.py on the server).
  'quiz_together',
  // 2026-10-12: Word Builder played together and asked for from a call - one word a turn, from each player's own letters
  // (game_together.js, the layer it shares with Quiz mix; game_rooms.py holds a Word Builder room to one point a word).
  'word_together',
  // 2026-10-02: "person known" -- panels that read the person once at mount end up with the person on a slow boot.
  'person_known',
  // The room, the cat, ambient motion and sound.
  'room', 'room_scene', 'room_generate', 'room_generate3d', 'wants_to_say', 'motif', 'shared_settings', 'scene_motion', 'room_notify', 'cat_guide', 'cat_help', 'comet_ambient', 'ambient_drift', 'mixer',
  // Row 2.37, second pass: the window's weather, the library, petting, close-ups, zoom on focus.
  'room_objects',
  // 2026-12-25 (row 2.808): a module as a thing in a room, the sounds and pictures that go with the weather, reminders on the fridge.
  'room_things',
  // 2026-10-02: the 3D room (CSS 3D transforms): its walls, modules on them, the drift and its guards.
  'room3d',
  // 2026-10-02: a 3D room flattened to a 2D room (doors and screens still live), and two levels of detail.
  'room_flat',
  // 2026-10-02: furniture built from Nimrod bricks, drawn in the rooms (its picture), and the bricks page.
  'brick_builds', 'bricks_page',
  // 2026-10-09 (bricks module, row 2.76): one Bricks module for every part, each theme's brick colours; the CAD
  // helper's baseplate pictures drawn from their numbers.
  'bricks_module', 'baseplate_art',
  // brick builder (2026-10-09): make a model from Nimrod parts (place, turn, stack, colour, undo, save, the match), and
  // Build it, the game of building a model you are shown.
  'brick_builder', 'buildit', 'buildpieces',
  // snap building (2026-12-24): parts snapped side to side, what to print, the dowels, a model as one solid (STL).
  'brick_models', 'brick_board', 'brick_sets', 'brick_dungeon', 'brick_tiles', 'brick_snap', 'brick_select', 'orbit3d', 'handles3d', 'model_tags', 'walk_ways', 'model_import', 'model_moves', 'moves_kept',
  // Row 2.758 (2026-12-24): the Electronics bench - the solver against sums done by hand, the reasons, and the page.
  'electronics',
  // Row 2.873 (2026-12-27): the Synth bench - which cables may go where, how loud it can get, and the page.
  'synth',
  // Row 2.876 (2026-12-27): Instruments - pick a sound and hear it, and the three plain knobs.
  'instruments',
  // Row 2.876 (2026-12-27): Drum pads - kits, a sound by its name, recordings on pads, and the keys that play them.
  'drum_pads',
  // Row 2.876 (2026-12-29): Clips - loops to start and stop, and the note editor.
  'clips',
  // Row 2.878 (2026-12-29): Songs - clips placed at bars, what changes over a song, what plays when, and how songs are kept. No page yet.
  'songs',
  'songs_panel',
  // Row 2.878 (2026-12-30): Video maker - a film as data, the files it is made of, playing it, the finished file, and the page.
  'film', 'video_maker',
  // Row 2.878 (2026-12-31): Drawing - a line as points, a drawing as data, opening an .svg, and the page.
  'drawing_data', 'drawing',
  // Row 2.878 (2026-12-31): one of somebody's drawings hung on a wall or stood up in the Module Maker, and in a file for a friend.
  'maker_drawings',
  // Row 2.878 (2026-12-31): a color, a pattern, a shader, or a drawing behind one panel.
  'panel_behind',
  // Row 2.963 (2027-01-02): the panels of a dashboard share the room by what is in them.
  'panel_give',
  // (2027-01-01) Materials that move, as boxes and wires, and one inside the letters of the Do not disturb sign.
  'moving_stuff',
  // Row 2.878 (2026-12-29): a song in a scene of the Module Maker - held by the project, played by the line of time or a wire.
  'maker_music', 'share_project',
  // Row 2.876 (2026-12-29): Song parts - a song taken apart, to mix while it plays.
  'stems',
  // Row 2.876 (2026-12-29): Studio gear - a real mixer or controller moving the music here, usable without seeing the screen.
  'studio',
  // Row 2.920 (2026-12-31): News - headlines on the topics and bands somebody picks, without the ones they do not.
  'news',
  // Row 2.918 (2026-12-31): a Pico board on a USB cable, as a box with wires.
  'pico',
  // Row 2.876 (2026-12-29): Bedtime song - a lullaby, and a house whose windows go dark one by one.
  'bedtime',
  // Row 2.876 (2026-12-29): the notes sent out on MIDI, and the music as values for wires and lights.
  // Row 2.876 (2026-12-29): music from a mood somebody types, that goes on from game to game.
  'moods',
  'midi_out',
  // Row 2.876 (2026-12-28): the Mixing board - a strip for each panel, the kinds of sound, and the meter.
  'mixing_board',
  // Row 2.876 (2026-12-27): a MIDI keyboard or pads - asked for only when turned on, and every note that starts ends.
  'midi_in',
  'the_pass', 'jam_scan',
  'greeting_card',
  // Row 2.809 (2026-12-25): the site's own drawings by name, and a card or a picture in a conversation.
  'cards_in_messages',
  'spell_it_out',
  'hello_window',
  'ask_picture',
  'ask_picture_screen',
  // Row 2.771 (2026-12-24): Indoor weather - its six sounds as numbers, the looped player, the fade at the end, the panel.
  'indoor_weather',
  // brick games (2026-10-10): Stack to the line (one press drops a sliding brick; build to the line), and Brick mosaic
  // (a photo built from bricks in the theme's brick colours, one brick at a time).
  'stackline', 'brickmosaic', 'fill_plate', 'kept_stats',
  // brick games (2026-10-10): sortbricks, Sort the bricks (a shape sorter, then sorting by colour and by size).
  'sortbricks',
  // town and story (2026-10-12): Design's town (its places opened, rearranged per person, and drawn on the cards) and
  // Story time (a picture story read aloud, turned by a press, by itself, or by voice).
  'town', 'story',
  // Design's game ideas (2026-10-12): Who's who (which one is the Queen?) and Dress-up (put Jack in something warm).
  'whoswho', 'dressup',
  // Game jam, round two (2026-12-24): What to wear (today's weather, turned into clothes).
  'what_to_wear',
  // The QR encoder checked against a reference decoder.
  'qr_oracle',
  // Arrived on disk WHILE this list was being fixed (other work in flight the same day), and the
  // new check flagged both within minutes - which is the check doing its job. Both pass on their own.
  'amplify', 'subtitles', 'phone_mic',
  // Row 2.44: the phone that is the microphone shows a module (the clock) under a bar nothing covers.
  'phone_mic_show',
  // Row 2.44: voice recording for training, and the two-way phone intercom limited to an approved list.
  'voice_recording', 'intercom',
  // 2026-10-12 (Mike): calls wait unless the caller may drop in; "who may see this screen" with ask first; the guardian
  // set; the question on the screen; the follower hearing yes / asking / no. Fakes, then one live section (needs the server).
  'screen_permissions',
  // 2026-10-14 (Mike, 2026-10-13): the silent check-in, "like baby monitor mode" - the room hears nothing, the screen
  // shows who is checking in, it ends by every route; fakes, then one live section with real peer connections.
  'checkin',
  // 2026-10-14 (Mike): status icons - one small strip, the whole time, for what sees, hears, sends or controls.
  'status_icons',
  // Row 2.85 (2026-10-14): notes on a phone - the same person-record notes as "Make a note", merged by note id.
  'notes_page',
  // Row 2.89 (2026-10-14): changing dashboard is the dashboards page's own load; the trail carried across it.
  'screen_switch',
  // Row 2.87 (2026-10-14): a Lineup with rules - days, hours, how often - as a preset.
  'lineup',
  // 2026-10-16: Design's lesson kit (item 41) - every part draws in every theme.
  'lesson_kit',
  // 2026-10-17, row 2.92: what a lesson file is (its check), and "A lesson", which plays one as Watch, Slides or Read.
  'lesson_file',
  'lesson_edge',
  'lesson_player',
  // 2026-10-17: making a lesson - the prompt drafted for the person's AI, and its reply read back.
  'lesson_prompt',
  // 2026-10-18, row 2.104: the scene's inhabitants over any dashboard or module, out of the AAC board.
  'overlays',
  // 2026-10-18, row 2.109: Save as a new dashboard (a copy of what shows now).
  'dashboard_copy',
  // Row 2.56: who is talking - the person's settings, the speaker label, setting up and forgetting a voice.
  'voice_id',
  // subtitle learning (2026-10-09): "what I said was ...", "Fix a subtitle line", the words it learned, the engines.
  'subtitle_learning',
  // 2026-10-02: a speech model trained on one person's own voice (Euphonia): the page, reading phrases, the export.
  'voice_model',
  // 2026-10-04: the Voice model module - the six steps one at a time, worked out from evidence; export to Recordings;
  // the "is it answering?" probe; its settings; the AI set in the catalog and the library.
  'voice_model_guide',
  // 2026-10-02: the caller page - a family member calls a screen (call.html), gated on the drive grant.
  'call_page',
  // 2026-11-02 (row 2.167): "Check the connection" on the Calls page - a silent test connection to a screen.
  'call_check',
  // 2026-10-02: a call to a screen with no Call panel - a notice (Decline / Answer), and the call it answers
  // hosted over the panels. Mounts real kiosks and real sockets (needs the server).
  'call_notice',
  // Rows 2.29 / 2.30: Home is the modules page (save, save as, history, the first sign-in).
  'home_dashboard', 'home_page',
  // 2026-10-02: Home is your profile (started from an example, made your own; the edit bar, hot swap).
  'home_profile',
  // 2026-10-02: Home on a phone (375 and 320 wide; untouched at 1280 and 1920).
  'home_phone',
  // 2026-12-26: the hold-to-talk button (row 2.806).
  'hold_to_talk',
  // 2026-12-27: a comment on what is showing, to the team room (row 2.856).
  'talk_note',
  // 2026-10-13: Home's load (nothing but Home is painted on the way to it; the slow line; the line when it cannot start;
  // signed out still handed to /modules) and the site's sidebar beside the dashboard filling the window.
  'home_load',
  'nimrod_guide', 'whats_new',
  // 2026-10-02: the Nimrod Game - game / learning / sandbox, unlocks gating Add, the tour's points.
  'unlocks',
  // 2026-10-02: the Nimrod guide as the AI module (talk to your own AI; actions only on a press; notes).
  'nimrod_ai',
  // 2026-10-12: talk with the town and a free-form adventure (story_ai.js, stubbed model; the Adventure module), and the
  // seam for a voice program on this computer (local_voice.js, a stub program).
  'story_ai', 'adventure', 'local_voice',
  // 2026-12-27: how a lesson's line is said when that is not how it is written (say_aloud.js: math signs, letter marks, years).
  'say_aloud',
  // row 2.210 (2026-11-05): the shared groups of settings a module can take, each checked by the settings audit.
  'setting_kits',
  // Design's symbol packs for the talk board (2026-11-03; added here late - suite_list caught it on 2026-11-05).
  'symbol_packs',
  // row 2.222 (2026-11-06): reading a Beat Saber map the person brings (v2, v3, v4), made-up maps only.
  'beatmap',
  // row 2.861 (2026-12-27): Nimrod's own songs, the score, holds, the tap-along test, and a folder of somebody's levels.
  'rhythm_levels',
  // row 2.861 (2026-12-29): a MIDI file read into notes, and those notes as a song to play. Every file is made on the page.
  'midi_file',
  // row 2.223 (2026-11-06): facts, quotes and words read into one index; flagged never shown, facts and quotes verified only.
  'research_index',
  // row 2.857 (2026-12-27): dates shown month, day, year (date_words.js).
  'date_words',
  // row 2.870 (2027-01-01): the owners' card that clears the old saved names (old_names.js).
  'old_names',
  // row 2.223 (2026-11-06): Did you know, the cards over that index; Facts, Quotes and Words are it with one row set.
  'didyouknow', 'between_rounds',
  'night_sky',
  'my_place',   // (row 2.814) one location for the whole site
  // row 2.344 (2026-11-28): Ask the ball, and the response tree's first version with saved answers at every place (row 2.345).
  'fridge_magnets',
  'ask_ball',
  // row 2.309 (2026-11-28): the song of the day, from the people's themes.
  'songofday',
  // rows 2.117, 2.338 (2026-11-28): the timeline of everything, from research dates.
  'timeline',
  // notes GY, HB 1 (2026-11-28): the Dial's round menu, as data, on the screen.
  'dial',
  // Design 82, note HD 2 (2026-11-28): the AI office, its stations' progress as data-link inputs.
  'ai_office',
  // row 2.300 (2026-11-28): print the board, the low-tech backup.
  'board_print',
  // row 2.235 (2026-11-06): adventures written ahead, for a screen with no AI: the checker and the player.
  'adventure_written',
  // row 2.899 (2026-12-29): one set of rules for talk with choices, its Yarn files, the town's talks, and replies that fit.
  'talk_choices', 'reply_words',
  // row 2.890 (2026-12-31): the class somebody is, kept on them, for any game or module to ask.
  'person_class',
  'character_pick', 'player_stats',
  // row 2.220 (2026-11-07): teams, the data: a team on a seat, turns between teams, a score per team.
  'teams', 'turns', 'game_line',
  // row 2.246 (2026-11-07): a person's music favourites on the Media page, the same list every Music panel plays from.
  'music_card',
  // 2026-10-25: Design's castle and village (item 45), edited with the room's handles (one editor, note CP).
  'village',
  // 2026-10-25 (row 2.123): change the site's words where they are, `?wording=1`; copied for --apply-page-edits.
  'wording_edit',
  // 2026-10-25 (row 2.125): Home controls, through the screen's Home Assistant bridge (sends nothing unless told where).
  'home_controls', 'setup_steps',
  // 2026-10-25 (row 2.124): "this game can flash", a note over the game that goes by itself (never a gate).
  'flash_warning',
  // 2026-10-26 (notes CW/CX): which microphone, by name, and "Test the microphones" with a live level.
  'mic_choice',
  // 2026-10-28 (row 2.148): a file or an outside script that could not load (an ad blocker) is said, not a dead page.
  'load_watch',
  // 2026-11-01 (row 2.148): an outside service that could not be reached says why it may be (a blocker or the network).
  'outside_reach',
  // 2026-10-04: "Try it as someone new" - a test person, fresh; Start over; Back to me; notes kept; Home in a frame.
  'try_new',
  // 2026-10-07 (row 2.54): wrap up a walkthrough - the notes cleaned up locally (Corpus Desk's ten-level dial, clean_up.js)
  // and approved, sorted into three lists, reviewed one line at a time, saved.
  'walkthrough_wrap',
  // 2026-10-04: "Your people" - the landing as a very simple profile page; Nimrod at the bottom; the screen variant.
  'people_page',
  // 2026-10-04: "Edit my page" - Your people as sections you add, remove and move; About me and boxes from the library.
  'page_sections',
  // The settings page answers a switch (page_switch.js, row 2.852).
  'page_switch',
  // 2026-10-04: over Your people a change saves by itself (no Save, no "leave?"); off it, the draft and Save as before.
  'plain_autosave',
  // 2026-10-04: invite someone to take over a profile you made (the invite window, join.html, both sides' cards).
  'claim',
  // 2026-10-04: recommend a YouTube or Spotify song or video to one of your people; "Recommended for you".
  'recommend',
  // 2026-10-04 (night): See their page (only what they opened to you), Who can see my page / Who sees this, See older messages.
  'page_visit',
  'same_login',      // 2026-12-30: a page saves only as the login it was opened as (auth.js, state.js, events.js)
  'signed_out_photos',      // 2026-12-31: signed out, the folders kept in this browser are not shown (folder_source.js, media_sources.js)
  'signed_out_folders',     // 2026-12-31: signed out, the folders somebody chose are not opened (auth.js keptPlace, fs_sink.js)
  'leaving_page',   // 2026-12-30: a change made just before the page closes is kept (state.js leave, last_changes.py)
  'first_board',     // 2026-12-30: the talking board drawn before the rest of the dashboard, and whose it may be (first_board.js)
  'state_save_order',   // 2026-12-30: one save at a time for a row, and what is said about a late one (state.js)
  'blurred_start',   // 2026-12-31: a call that answered by itself sends the room blurred at first (blurred_start.js, call.js, intercom.js)
  'access_save',     // 2026-12-30: who may do what is said to be done only once it is saved (access_save.js, state.js saveNow)
  // 2026-10-04: Home follows the person picked on the people bar (their screen, theme, Home; one made if none).
  'home_person',
  // 2026-10-02: AI characters as profiles (seeds, a person's own, rooms as dashboards) and the profile card.
  'ai_characters', 'profile',
  // 2026-10-02: "Modules", the library of everything addable (categories, sort, filter, the game's locks,
  // the AI's place / swap); transport_test drives it in a panel's place in a real kiosk.
  'library',
  // 2026-10-07: the Modules page again (library.html, /modules): the library, the real kiosk and its bar, the
  // Settings panel beside it; /home and the old addresses. Mounts real kiosks (needs the server).
  'library_page',
  // 2026-10-10: every /learn/#… link on the shelved Learn pages names a section learn/index.html still has (BQ item 6).
  // 2026-10-13: learn/ is removed (Mike: "Any library pages can go"); the suite now proves it is gone and that no
  // page or script links, fetches or imports into it, and that what moved out of it (Brick mosaic's picture, the
  // make-a-pack prompt) is served from its new place.
  'learn_links',
  // 2026-10-09: the ⚙ menu's words against what is really behind them, every theme: Home's docked menu with each
  // "Menu and bar background", and the kiosk's own menu (usual and docked). Mounts real kiosks (needs the server).
  'menu_contrast',
  // 2026-10-02: settings at every level, Pause / Play on the bar, a panel made bigger, a call's controls,
  // more layouts. Mounts real kiosks (needs the server).
  'screen_controls',
  // 2026-10-03: "Over the dashboard" -- any module as a small floating panel, the small corner clock as a setting,
  // and the "Photos with a clock" example measured at 1280x720 and 1920x1080. Mounts real kiosks (needs the server).
  'overlay',
  // 2026-12-25: nothing floating covers a game that fills the screen, at a folding phone's two sizes (needs the server).
  'clock_over_game',
  // 2026-10-05: "With the seasons" (and Halloween), and a live wallpaper that follows the time of day and the weather.
  'seasons',
  // 2026-10-06 (themes): a still of every theme, the shared sort and filter, every holiday choosable, the Themes panel
  // and the ⚙ menu's Theme tab. Mounts a real kiosk.
  'themes',
  // row 2.431 (2026-12-04): a person's own themes - five colours, the rest derived, the contrast floors enforced, kept
  // on their row and watched (the Themes panel's "Make your own theme" is in 'themes').
  'custom_themes',
  // 2026-10-05: lock this screen (Ctrl+Shift+L) - everything inside works, the ways out and the setup go; unlocked by a
  // person, the version reload and the recovery reload / reboot wait. Mounts real kiosks (needs the server).
  'screen_lock',
  // 2026-11-30 (the pages plan step 1): one walk through a panel's controls, for every page that becomes a module.
  'control_walk',
  // 2026-11-30 (note HI 2): Do not disturb with a warning first, its sentence, and the screen's notice and frame.
  'dnd',
  'dnd_behind',
  // 2026-11-30 (the pages plan step 2): the settings page's Devices tab as a module, walked, its binder's keys off.
  'settings_pages', 'settings_index',
  // 2026-11-30 (note HI 3): notifications step 1, "come here when you have a minute".
  'notify',
  // 2026-12-02 (note HN 2, Mike: "We need it to all work in one breath"): every voice flow said in one utterance.
  'one_breath',
  'ask_by_name', 'spoken_meaning', 'ask_fit', 'ask_light',
  'head_type', 'scene_clock',     // row 2.954 (2027-01-01): a panel's headings in the theme's typeface, three themes first (type_voice.js headVars)
  'clock_place',   // row 2.954 (2027-01-01): the small clock in a corner of one panel, and its rows on the bar (clock_place.js)
  'screens_together',   // row 2.951 (2027-01-01): ask one screen, and the others in its group do it with it (screens_together.js)
  'weather_walk', 'weather_ask',   // row 2.950 (2027-01-01): the weather's people walk on over the screen when it is asked for (weather_walk.js)
  // 2026-12-02 (notes GA and GG): the patient brief, one record read and written as a file (health_brief.js).
  'health_brief',
  // 2026-12-02 (row 2.304): the one-button game template a builder copies (templates/one_button_game.js).
  'one_button_template',
  // 2026-12-25: what every small game does the same: pressing, the loop, hiding, tidying up (game_kit.js).
  'game_kit',
  // 2026-12-29: how words, cards, and panels arrive: the one pool of fades, rises, and slides (page_motion.js).
  'page_motion',
  // 2026-12-29: a button moves, and can click, when it is pressed, once to a press (press_feel.js).
  'press_feel',
  // 2026-12-29: the page to look through every movement, and what a kept id says when it is not here (movement_list.js).
  'movements',
  // 2026-12-26: "It starts by itself" that comes with the server's settings, in every module with a Start button.
  'late_start',
  // 2026-12-04, added to this list 2026-12-09 (they were made without it): Scenes (row 2.421), the dual buttons in every
  // module (note HU), and setting a device up over the USB cable (row 2.443).
  'scenes',
  'buttons_host',
  'usb_setup',
  // 2026-12-09 (note HZ 1, row 2.476): voice on Home and the Modules page, one listening page per computer.
  'voice_lock',
  // 2026-12-09 (note HY 2, row 2.469): who Home and the Modules page are for, chosen in the sidebar.
  'person_switch',
  'bring_setup',   // (row 2.844) a setup made before signing in, into the account
  'show_on_device',
  'screen_sent',
  'screen_person',   // (row 2.923) who a screen is for: picked, set from elsewhere, or kept
  // 2026-12-10 (note IB 1, row 2.481): Do not disturb and notifications on Home, the Modules page and the library.
  'page_notices',
  // 2026-12-10 (note IB 2, rows 2.482 / 2.487): asking for the intercom, screen to screen.
  'intercom_ask',
  // This list's own check, as a suite - so `run_suite.py` and CI catch drift too.
  'suite_list',
];

// Suites that exist on disk and are deliberately NOT run by `run_all.html`, each with the reason.
// Empty is a fine state for this to be in - it means everything runs.
//
// `ai` and `wikipedia` both PASS; they are here only because of time. Their live sections call the
// local model on 127.0.0.1:11434 whenever it answers, and on this desktop (CPU, qwen2.5:7b,
// measured 2026-09-30) that took 240s and 152s run ALONE - past this page's 180s budget, or near
// it with three neighbours sharing the model - so they would sit amber as `no summary` every run.
// With no model server they self-skip the live part and finish in seconds. The way back is for
// each to declare `data-timeout-ms` on its `#summary` (see `budgetFor` in run_all.html) and move
// to SUITES. Meanwhile: `SUITE_WAIT=600 python web/tools/run_suite.py ai wikipedia`.
export const EXCLUDED = {
  ai: 'live section runs the local model: 240s alone here, over the 180s budget - run it with run_suite.py',
  wikipedia: 'live section runs the local model + real Wikipedia: 152s alone, over budget in a batch - run it with run_suite.py',
  // play on (2026-10-08): note BI's frame test. It plays from REAL Spotify, so it needs the network and Spotify up, and
  // starting with no press needs the kiosk's autoplay flag, which run_all's browser does not have.
  spotify_embed_frame: 'reaches real Spotify over the network, and needs the kiosk autoplay flag to play - run it with run_suite.py',
};

const SUFFIX = '_test.html';

// `files` is what `/api/dev/test-pages` returns: bare file names from `dev/`. Returns a list of
// problems, each `{ kind, name, text }`; an empty list means the lists and the disk agree.
export function suiteListProblems(files, suites = SUITES, excluded = EXCLUDED) {
  const onDisk = new Set(files.filter((f) => f.endsWith(SUFFIX)).map((f) => f.slice(0, -SUFFIX.length)));
  const listed = new Set(suites);
  const problems = [];
  const add = (kind, name, text) => problems.push({ kind, name, text });

  const seen = new Set();
  for (const n of suites) {
    if (seen.has(n)) add('duplicate', n, `'${n}' is in SUITES twice`);
    seen.add(n);
  }
  for (const n of onDisk) {
    if (!listed.has(n) && !(n in excluded)) {
      add('unlisted', n, `dev/${n}${SUFFIX} exists but is in neither SUITES nor EXCLUDED`);
    }
  }
  for (const n of Object.keys(excluded)) {
    if (listed.has(n)) add('both', n, `'${n}' is in SUITES and in EXCLUDED - pick one`);
    if (!String(excluded[n] || '').trim()) add('no-reason', n, `'${n}' is EXCLUDED with no reason`);
  }
  for (const n of new Set([...suites, ...Object.keys(excluded)])) {
    if (!onDisk.has(n)) add('no-file', n, `'${n}' is listed but dev/${n}${SUFFIX} does not exist`);
  }
  return problems;
}

// The file list, or null when the server cannot give one (a static server, an older build). A
// caller must treat null as "could not check", never as "nothing wrong".
export async function fetchTestPages() {
  try {
    const r = await fetch('/api/dev/test-pages');
    if (!r.ok) return null;
    const files = await r.json();
    return Array.isArray(files) && files.length ? files : null;
  } catch {
    return null;
  }
}
