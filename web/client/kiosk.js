// kiosk.js — the full-screen PRODUCT surface (as opposed to index.html, the dev
// harness). It opens ONE profile full-screen, caregiver-driven by keyboard + mouse
// (the patient isn't controlling it yet), with:
//
//   * a big STAGE that shows one module at a time (photos / youtube / the Lineup
//     director / …), switchable with number keys or the on-screen dots;
//   * persistent HUD OVERLAYS — the camera self-view "mirror" and a translucent
//     clock — mounted ONCE and left running while the stage changes. The model is
//     "one content surface + a small HUD", not the old four-quadrant split.
//   * MIRROR MODE (C): the camera fills the whole screen; press again to return.
//   * an auto-hiding control bar (mouse).
//
// LAYOUT IS PER-PROFILE DATA. The mirror's SIZE + CORNER and the clock's CORNER live
// in the profile `settings` blob (the same one that carries theme + voice), so they
// re-render for free and can be tuned at the bedside — `[`/`]` resize the mirror,
// `\` cycles its corner, and the choice persists to the profile. Defaults: a large
// mirror top-right, the clock bottom-left.
//
// Stage modules are mounted LAZILY (only the visible one is live, so a hidden
// youtube/director isn't playing audio behind the scenes); the HUD overlays are the
// exception. Reuses the exact runtime + container ctx the harness uses, so a Lineup
// director works here. Resilience: state handles + the profile fetch are cached, so a
// brief server outage doesn't blank the screen (the media agent is local).

import { createBus } from './bus.js';
import { createState } from './state.js';
import { EDIT_STEP_FIELDS } from './edit_mode.js';   // (2026-11-26) Edit's key steps, the screen's settings
import { shareableKeys, withSharedLayer, sharedRowKey, setupRowKey, setupFields, SETUP_FROM_KEY, SETUP_NAME_KEY, SAVE_AS_KEY, FORGET_SETUP_KEY, FOR_NEW_KEY, SETUP_VERSION_KEY, startOnMySetup } from './shared_settings.js';   // row 2.189: settings are the module's
import { createPresetLibrary } from './presets.js';   // row 2.90: a voice-opened module's time, from its default preset
import { mergeSettingsDoc, mergeLayoutSave, mergeKioskSave, lostEditWords } from './doc_merge.js';
import { SETTINGS_ROW } from './settings_row.js';
import { createEvents } from './events.js';
import { createPackReviews, missingReviewBindings, REVIEW_KEY_BINDINGS } from './pack_reviews.js';
import { createPush } from './push.js';
import { createProfilesClient } from './profile.js';
import { mountModule, extendCtx, getManifest } from './module.js';
import { createAutomation } from './automation.js';
import { createOutputBus, applyOutputRecord, OUTPUT_KEY } from './output.js';
import { createAudioBus, shortSoundLevel, MUTE_ALARMS_FIELD, MUTE_ALARMS_KEY } from './audio_bus.js';
import { createSoundSection } from './sound_section.js';
import { createMusicSection } from './music_section.js';
import { createPdfSection } from './pdf_section.js';
import { createBarRow } from './bar_row.js';
import { rememberThemePick } from './theme_gallery.js';
import { MENU_TAB_TOPIC } from './actions.js';
import { watchBarTheme, barLookFrom, BAR_LOOK_FIELD, BAR_LOOK_KEY } from './bar_theme.js';   // the bar in the theme's colors
import { createBarTabs, barTabsFrom, barLineFrom, BAR_TABS_FIELD, BAR_LINE_FIELD } from './bar_tabs.js';
import { pdfChoices } from './save_pdf.js';
import { createScreenSpeech } from './screen_speech.js';
import { createCameraOwner } from './camera_owner.js';
import { defaultChannels } from './output_channels.js';
import { createLocalVoice, withLocalVoice, localVoiceFrom } from './local_voice.js';
import { switchURL, switchesByReload, writeTrail, takeTrail } from './screen_switch.js';   // row 2.89
import { rememberScreen, forgetScreen } from './way_back.js';
import { keptNow, keepFor, dashboardFor, rememberDashboard, offeredHere, createScreenPerson, PERSON_PATH } from './screen_person.js';   // row 2.923
import { writeLastPerson } from './people.js';
import { REMOTE_STREAM } from './output_remote.js';
// (Row 2.38: `classifyLayoutChange` is layout.js's `layoutChange` plus doors -- a change that only moves a
// room object's door is applied in place, like a move, never a reload. room_doors.js argues it.)
import { createArrangement, classifyLayoutChange as layoutChange, ROOM_PANEL_ID, ROOM_PIECE_PREFIX, BACKGROUND_PANEL_ID, BACKGROUND_KEY,
  PLACE_REQUEST_TOPIC, SMALL_CLOCK_FIELD, SMALL_CLOCK_KEY, CLOCK_CORNERS, clockCornerOf,
  CLOCK_GAMES_FIELD, CLOCK_GAMES_KEY, clockOverGames } from './arrangement.js';
import {
  paintWho, whoWords, BAR_PERSON_FIELD, BAR_PERSON_KEY, WHO_ACT,
  barModel, drawChips, drawHelpButton, mountBarHelp, helpOn, paintPlayPause, paintMediaButtons, OWN_MEDIA_VERBS, paintBigger, paintSmaller, paintPickedBar, paintShuffle, drawCallControls, paintPieceInert, PIECE_SWITCH_TITLE,
  paintMirror, paintEditPanel, drawArrangeToggle, paintBarGroups, arrangeOpenFrom, arrangeWaiting, ARRANGE_OPEN_FIELD,
  paintSave as paintSaveBtn, paintSwap as paintSwapBtn, paintNotifySpace as paintNotifySpaceBtn,
  sitOutWakePress,
  createBarScan, barScanModeOf, BAR_SCAN_FIELD, BAR_SCAN_KEY,
  COMMENT_FLAG, COMMENT_OPEN,
} from './transport_bar.js';
// 2026-10-02: the bar's Pause / Play, a panel made bigger one level at a time, and a live call's controls.
import { linesOf, movedSizes, lineWords, LINE_STEP } from './panel_lines.js';
import { PRESETS as LAYOUT_PRESETS, tabsOf, tabInFront, gridSizes, withPreset, HUD_TYPES, addAsOverlay, isPagePreset, PAGE_HEIGHT_FIELD, PAGE_HEIGHT_KEY, pageHeightOf, PAINT_DRAWING_MOST } from './layout.js';
import { createLongPress, clampHoldMs } from './input_longpress.js';
// bar toggle (2026-10-06): T shows or hides the bar (H until row 2.72); hidden that way, it stays hidden a while (bar_toggle.js).
import {
  BAR_TOGGLE_TOPIC, BAR_TOGGLE_KEY_BINDINGS, missingBarToggleBindings, isBarToggleControl, createBarQuiet,
  BAR_QUIET_FIELD, BAR_SELF_FIELD, BAR_PIN_KEY, BAR_PIN_FIELD, barPinnedFrom, BAR_KEY_HIDDEN, BAR_HOLD_SLOP_PX, isBarSwipe, isBarSwipeAway, isBarSwipeBack,
  BAR_PLAY_FIELD, onModuleControl,   // bar while playing (row 2.65)
  moveOldBarToggleKey,   // T for the bar (row 2.72)
} from './bar_toggle.js';
import {
  SHELL_NEXT, SHELL_PREV, SHELL_PANEL, SHELL_HUSH, SHELL_MUTE_ON, SHELL_MUTE_OFF, SHELL_SOUND, muteLabel, muteTitle, SHELL_MENU, SHELL_FULLSCREEN, SHELL_HOME, SHELL_GO_HOME, SHELL_MIRROR,
  SHELL_STATE, SHELL_HELP, SHELL_HOST, PLAIN_BAR_SHOW, PLAIN_BAR_RING, PLAIN_BAR_RING_END, PLAIN_BAR_MOUNT_GRACE_MS,
  PLAIN_BAR_HOLD_DEFAULT_MS, SHELL_PLAY_PAUSE, SHELL_PROMOTE, SHELL_DEMOTE, SHELL_SAVE, SHELL_PAGE_NEXT, SHELL_PAGE_PREV, SHELL_SHUFFLE, SHELL_SHUFFLE_CHANGED,
  SHELL_MEDIA_STOP, SHELL_MEDIA_REWIND, SHELL_MEDIA_FORWARD, SHELL_MEDIA_TRACK_PREV, SHELL_MEDIA_TRACK_NEXT, SHELL_WHO,
  SHELL_GAME_BAR_CHANGED, SHELL_GAME_BAR_PRESS, SHELL_GAME_BAR_SHOWN,
} from './shell_verbs.js';
import {
  SYSTEM_TOPICS, SCREEN_RELOAD_TOPIC, verbTopic, SWITCH_MODULE_TOPIC, QUICK_SWAP_TOPIC, NOTIFY_SPACE_TOPIC, verbsFor, verbTarget, CALL_CONTROL_TOPIC, CALL_CONTROLS_TOPIC,
  PANEL_LIST_TOPIC, PLACE_MODULE_TOPIC, CALL_HANGUP_TOPIC, CALL_ANSWER_TOPIC, CALL_DECLINE_TOPIC, CALL_OUTGOING_TOPIC, EDIT_PANEL_TOPIC,
  CONVERSATION_SET_TOPIC, FULL_SCREEN_TOPIC, BAR_BUTTON_TOPIC, BAR_TURN_TOPIC, CURSOR_TOPICS,
} from './actions.js';
import { createBarNumbers } from './bar_numbers.js';
// 2026-10-02: a call to a screen with no Call panel rings a notice here, and the call it answers is hosted
// over the panels by the Call module (`openCallView`). `CALL_ENDED` is that module's own "the call is over".
import { createCallNotice, callNoticeModeOf, CALL_NOTICE_FIELD, NOTICE_RING_MS } from './call_notice.js';
import { createQuietHours, QUIET_FIELDS, quietRingAllows, quietDropInAnswers, quietSettings } from './quiet_hours.js';   // quiet hours (2026-11-07)
// Mike, 2026-10-12: calls wait to be answered unless the caller may drop in; "may <name> see this screen?" on the
// screen; a temporary "see this screen" lent during a call (screen_permissions.js, see_ask.js, server/screen_access.py).
import { dropInFor, dropInSecondsOf, blurSecondsOf, lendLengthOf, checkInTicked, intercomTicked } from './screen_permissions.js';
import { mountSeeAsk } from './see_ask.js';
// call loadouts (2026-10-09): what the call view shows (call_loadouts.js) and captions of the person on the call.
import { callViewPlan, boardPreset, CALL_OPENS_FIELD, CALL_CAPTIONS_FIELD, CALL_THEIR_CAPTIONS_FIELD, CALL_OWN_CAPTIONS_FIELD,
  callSubtitlesPlan, personCallSubsOf, callCaptionsOf, callOwnCaptionsOf, CALL_SUBS_PERSON_FIELDS, CALL_SUBS_IN_KEY,
} from './call_loadouts.js';
// row 2.144 (2026-10-31): every subtitle of a call, in the call view and in a Call panel on a dashboard alike.
import { attachCallSubtitles } from './call_captions.js';
// row 2.144 step 3 (2026-11-01): who asked for subtitles, and the answers this screen's person remembered for them.
import { askKeyOf, rememberedAnswers, CALL_SUBS_ASKED_KEY } from './call_caption_ask.js';
import { CALL_ENDED, CALL_INCOMING } from './modules/call.js';
// 2026-10-04: the screen picks up a new version of the site by itself, at a quiet moment (version_watch.js).
import {
  createVersionWatch, fetchSiteVersion, pickUpVersionsOf, pickUpChoiceOf, playKindOf, PICK_UP_FIELD, INPUT_QUIET_MS, RELOAD_CHIP_FIELD, mountReloadChip,
} from './version_watch.js';
import { barOver } from './ask_fit.js';
// 2026-10-05: LOCK THIS SCREEN -- everything inside keeps working, setup included; the ways out to the computer and
// in to the account go (screen_lock.js; narrowed the same day).
import {
  createScreenLock, attachLockGuards, mountLockChip, mountPinStrip, keepWhileLocked, LOCK_PAGE_DROPS, LOCKED_PAGE,
  LOCK_KEY_BINDINGS, missingLockBindings, lockControlOf, chordWords, lockedLine, SCREEN_LOCK_TOPIC, LOCK_STATE_TOPIC,
  RELOCK_CHOICES, lockHelperFrom, createLockReporter, ensureLockCss, desktopHelperUrl, createDesktopExit,
} from './screen_lock.js';
// (Mike, 2026-12-11) The one way into and out of full screen: the bar's button, the menu's row, Bigger and Smaller.
import { pageFullscreenElement, fullscreenKind, canEnterFullscreen, enterFullscreen, leaveFullscreen, fullscreenHelperUrl, createFullscreenHelper, LEAVE_KEY_LINE,
  isTouchFirst } from './fullscreen.js';
import { isStandalone } from './push_notices.js';   // the installed app, or a browser tab
// (2026-12-13) the account's dashboards kept together, or per person.
import { openDashboardsScope } from './dashboards_scope.js';
// Row 2.34: the ready-made dashboards (data + the maker + their spoken routes) and the picker's tray.
import {
  createDashboardMaker, PREBUILT_DASHBOARDS, DASHBOARD_GO_TOPIC, DASHBOARD_OFFERS_FIELD, offersOn,
  DASHBOARD_BARE_FIELD, DASHBOARD_BARE_KEY, bareNamesOn,
  dashboardSpeechRoutes, dashboardSpeechActions, dashboardSpeechBindings, dashboardsSignature, LOCKED_KEY,
  prebuiltStartOf, prebuiltMadeFrom,   // row 2.145 step 5: the site default of a panel on a dashboard made from a ready-made one
  prebuiltLayoutOf, prebuiltDefaultEntry,   // (5d) where it puts its panels; an owner's save of the whole dashboard
} from './dashboards.js';
import { createDashboardPicker } from './dashboard_picker.js';
// Row 2.38: dashboards inside dashboards -- the live limit, the tray's wait, the trail and its breadcrumb.
import {
  SCREEN_HOME_TOPIC, NEST_LIVE_DEPTH_FIELD, nestLiveDepthFrom, TRAY_OPEN_FIELD, trayOpenMsFrom, BAR_HIDE_MS,
  trailAfter, crumbName, createBreadcrumb, EDIT_IDLE_FIELD, editIdleMsFrom,
} from './dashboard_nest.js';
// corner on hover (2026-10-09): when a panel's ⤢ / ✎ corner shows (the panel under the mouse, the one tapped).
import { watchCorners, PANEL_CORNERS_FIELD, applyPanelCorners, cornersOnFrom } from './panel_corners.js';
// Row 2.38, the map editor: the edit view on a screen the kiosk mounts itself, and the map window.
import { openDashboardEditor } from './dashboard_editor.js';
import { openSceneEditor, SCENE_EDITOR_KIND } from './editor.js';   // row 2.145 step 1: the one editor (openEditView('scene'))
// row 2.145 step 3: `?wording=1` opens it with its words shown (below the first mount); step 4: where it cannot (a
// dashboard module's own path), the page editor over the screen (page_editor.js, loaded only then).
import { wordingParam, withoutWordingParam, forgetWordingOn } from './wording_edit.js';
import { mountMapWindow } from './edit_windows.js';
import { mapLoader } from './dashboard_map.js';
import { attachMasterVolume, MASTER_FIELDS } from './master_volume.js';
import { createMixerFx } from './mixer_fx.js';
import { watchPanelSound, PANEL_VOLUME_FIELD, ROOM_SOUND_FIELD, NESTED_MUTED_KEY, nestedMutedFrom } from './panel_sound.js';
import { PANEL_DRIVE_FIELDS, watchPanelDrive } from './panel_drive.js';
import { devicePlays } from './plays.js';
import { BAR_PLACE_FIELD } from './room_bar.js';
// 2026-10-02: Switch module puts the Modules library in the panel's place (see `openLibraryAt`).
import { LIBRARY_TYPE } from './library.js';
// 2026-10-02: a game tells the shell whether it is playing, so the bar's Pause / Play follows it.
import { PLAY_STATE_TOPIC } from './game_start.js';
// 2026-10-02: "3D detail on this device", a screen row (arrangement.js hands it to the 3D room).
import { DETAIL_FIELD } from './room_lod.js';
import { attachMixer, MIXER_FIELDS } from './mixer.js';
// the hear half of mirroring (2026-10-12): during a call, other sound pauses - or plays quietly under the voices while
// somebody watches along (call_sound.js argues the default).
import { attachCallSound, CALL_SOUND_FIELDS } from './call_sound.js';
// The screen's one "Music in games" row (game_music_setting.js): every game set to "The same as other games" follows it.
import { GAME_MUSIC_SITE_FIELD, GAME_MUSIC_CHANGED, siteMusicOf } from './game_music_setting.js';
import { attachListening, LISTENING_FIELDS } from './listening_cue.js';
import { mountVoiceMark, markChoice, micPage, MIC_PAGE } from './voice_mark.js';
import { askAI } from './spoken_meaning.js';
import { isAnyone, whoIsMeant } from './person_by_name.js';
import { mountWantsToSay, WANTS_FIELDS } from './wants_to_say.js';   // (row 2.290) "I have something to say"
import {
  attachSpeech, speechOptionsFrom, speechSwitchFrom, browserRecognizer, meansSomething, SPEECH_FIELDS, SPEECH_ON_FIELDS,
  SPEECH_ACTIONS, NEAR_MISS_ACTIONS, SPEECH_BINDINGS, SPEECH_DEVICE, PHRASES, ROUTES, spokenTable,
  moduleVoiceTable, SPEECH_GRAMMAR_TOPIC, SPEECH_ASK_TARGET_TOPIC, SPEECH_SWITCH_TOPIC, speechOpenMsFrom, mayAskMyAI, freeAI, HEARING_TOPIC, CONVERSATION_TOPIC,
} from './input_speech.js';
import { pressSpoken } from './spoken_choices.js';
import { attachCursorDrive } from './cursor_drive.js';
import {
  watchFavourites, musicSpeechRoutes, musicSpeechActions, musicSpeechBindings, favouritesSignature,
} from './music_favourites.js';
import { watchMyThemes, isCustomThemeId } from './custom_themes.js';
import { speakerFields, speakerKey, refreshOutputs, SPEAKER_KINDS, panelSpeakerField, openSpeakerTester, knownOutputs, watchOutputs,
  ALL_SOUND_ROW, audioHelperUrl, createSystemAudio, sinkWords } from './speakers.js';   // play on (row 2.68)
import { backupScreenField, listedSources, BACKUP_KEY } from './media_sources.js';   // backup source (2026-10-08)
import { createStallSwitch, standInSource, probeFor, SWITCH_TARGETS } from './playback_stall.js';   // stalled playback
import { createMissStore, MISS_FIELDS } from './speech_misses.js';
import {
  createSubtitles, subtitlesOptionsFrom, SUBTITLES_FIELDS, SUBTITLE_ACTIONS, SUBTITLES_EARLIER_TOPIC,
  SUBTITLES_LATEST_TOPIC,
} from './subtitles.js';
// subtitle learning (2026-10-09): "what I said was ...", "Fix a subtitle line", "Words it has learned".
import {
  createSubtitleLearning, idbLearnedStore, memoryLearnedStore, SUBTITLE_LEARNING_FIELDS, SUBTITLE_LEARNING_ACTIONS,
  dataFolder,
} from './subtitle_learning.js';
// (2026-12-10, Mike) whether the moving theme scene keeps moving behind a module, or holds still while it is on screen.
import { SCENE_BEHIND_KEY, sceneBehindField, anyHoldsStill } from './scene_behind.js';
import { rankedRecognizer, enginePlanFrom, SPEECH_PASS_FIELDS, micStatusHint, skippedSays, cautionSays, fallbackSays,
  withAccountChecker, checkerFrom } from './speech_engines.js';
import { createAmplifier, AMPLIFY_FIELDS } from './amplify.js';
import { createPhoneMicReceiver, mountMicLiveIndicator, PHONE_MIC_TOPIC } from './phone_mic.js';
import {
  createVoiceRecorder, createIdbPairStore, createMemoryPairStore, mountRecordingIndicator, VOICE_RECORDING_FIELDS,
  VOICE_RECORDING_TOPIC,
} from './voice_recording.js';
import { VOICE_MODEL_FIELDS } from './voice_model.js';
import { VOICE_ID_FIELDS, voiceIdOptionsFrom, createEnrolment, mountEnrolment } from './voice_id.js';
import {
  createIntercomReceiver, mountIntercomNotice, intercomOptionsFrom, INTERCOM_ACTIONS, INTERCOM_FIELDS,
  createIntercomSender, INTERCOM_END_TOPIC,
} from './intercom.js';
// (note IB 2) asking for the intercom, screen to screen
import { spokenComeAsk, COME_ASK_TOPIC } from './come_ask.js';
import { createWeatherWalk, WEATHER_WALK_TOPIC, WEATHER_WALK_FIELDS } from './weather_walk.js';   // row 2.950
import { PICTURE_ASK_TOPIC, pictureAskFor, noSuchTown } from './geo_answer.js';
import { createIntercomCaller, isIntercomYes, personByName, INTERCOM_ASK_TOPIC, INTERCOM_CALLER_END_TOPIC, INTERCOM_ASK_KIND } from './intercom_ask.js';
import { PROFILES as MIC_PROFILES_IC } from './mic_owner.js';
// The silent check-in (2026-10-14): a one-way look and/or listen; the room hears nothing; the screen says who it is.
import { createCheckInReceiver, mountCheckInNotice, checkInOptionsFrom, CHECKIN_ACTIONS, CHECKIN_FIELDS } from './checkin.js';
import { createCheckAnswerer } from './call_check.js';
// Do not disturb with a warning first (note HI 2, 2026-11-30).
import { DND_COMMAND_TOPIC, DND_ACTIONS, DND_FRAME_KEY, dndSignOf, dndMovingOf, DND_FIELDS, DND_STATE_TOPIC, DND_ASK_TOPIC, askList, whomToAsk, isAskWord, askablePeople, askLookOf, askGlowOf, askChimes, dndEndingMs, dndCallPlan } from './dnd.js';
import { createDndHost } from './dnd_host.js';
import { MINE_KEY, setMine, movingBook } from './moving_stuff.js';   // materials that move, as boxes and wires (Mike, 2027-01-01)
import { createPaints } from './fill_paint.js';
import { createStatusLight } from './status_light.js';
import { createLightCues, lightFields, LIGHT_CUE_TOPIC, CUE_SOURCES, BEDTIME_TOPIC, DAYLIGHT, INDOOR, FOLLOW_PREFIX, NOTICE_PREFIX, LIGHT_BRIGHT_KEY, LIGHT_GAP_KEY } from './light_cues.js';   // real lights
import { haBridgeFrom, createHaClient, thingName } from './home_assistant.js';
import { createVoiceLock } from './voice_lock.js';
import { dndPicture } from './dnd_art.js';
import { createAnswerWatch, leaveNote, showMoment } from './ask_light.js';
import { createNotifyHost } from './notify_host.js';
import { playSound } from './room_notify.js';
import { createNotifyStop, NOTIFY_STOP_ID } from './notify_stop.js';
import { reachable, notifyLetter, NOTIFY_STREAM as NOTIFY_STREAM_IC } from './notify.js';
// Status icons (2026-10-14): one small strip saying what sees, hears, sends or controls, the whole time it does.
import { mountCallSign } from './call_sign.js';
import { remotePressNow } from './sender.js';
import { moodDoor } from './moods.js';   // row 2.876: music in a mood, from game to game
import { createStatusIcons, mountStatusStrip, STATUS_ICON_FIELDS, STATUS_ICONS_NOTE, MUSIC_NOW_TOPIC } from './status_icons.js';
import { aiActivity, onAIActivity } from './ai_activity.js';
import { EDGE_TOPIC, switchWalks, pressesClaimed } from './input.js';
import { createLightRoom } from './bar_room.js';
import { createDeviceStore } from './starting_defaults.js';
import { flashLimitFrom, FLASH_LIMIT_DEFAULT, flashLimitFieldWith, minFlashPeriodMs } from './flash_limit.js';
import { FLASH_ROW, FLASH_WARNING_FIELD, FLASH_WARNING_KEY, shouldWarn, flashSeen, markFlashSeen, showFlashWarning } from './flash_warning.js';   // row 2.124
import { deviceId, deviceName } from './device_id.js';   // 2026-10-25: ring one screen
import { createMyPlace, lookUpPlace, lookUpWords, typedPosition, MY_PLACE_FIELD, MY_PLACE_KEY } from './my_place.js';   // (row 2.814) one location for the whole site
import { SIGN_KEY, SIGN_SAY_TOPIC, readSign, signChange, signRows, wearSign } from './sign_words.js';
import { provideSettings, entriesFrom } from './settings_index.js';   // (row 2.771) the menu's rows as one list
import { MIC_KEY, micField, refreshMics, knownMics, openMicTester, micLadder, chosenMic, rememberMic, askForMics, micProblem } from './mic_choice.js';   // 2026-10-26: which microphone
// Hiding a panel can mute or pause it (ad7dc49): a per-panel setting, asked once when a person hides one.
import { createHideSound, WHEN_HIDDEN_FIELD, HIDE_ASK_TIMEOUT_FIELD, makesSound, whenHiddenDefault } from './hide_sound.js';
import { createChoiceMemory } from './choice_card.js';
// User folders (867a7ff, 15eb6b3, 2026-10-02): this device's fonts and colour look, never prompting; the
// "Your own folders" page in the menu.
import { checkDeviceLook } from './user_folders.js';
import { loadDeviceFonts } from './user_fonts.js';
import { userFoldersPage, USER_FOLDER_ITEMS, USER_FOLDERS_PAGE, createDeviceLookRows } from './user_folders_page.js';
// Where a person's history is kept (row 2.58, 2026-10-07): the host every player and game reaches as `ctx.history`,
// and its page on the People tab.
import { createControlWalk } from './control_walk.js';
import { createHistoryHost, folderSink, serverSink, deviceSweep,   // deviceSweep: history to the drive
  agentSink, nimrodFolder, localAgentBases, deviceTag } from './history_place.js';   // agent history (2026-10-08)
import { createMediaSourcesClient, resolveItemUrl, sourceById } from './media_sources.js';                   // agent history: finds the agent
import { GAMEPLAY_STREAM } from './telemetry.js';
import { historyPage, HISTORY_ITEMS, HISTORY_PAGE } from './history_page.js';
import { applyZoomFocus, ZOOM_FOCUS_FIELD } from './zoom_focus.js';
import { attachPressFeel, PRESS_MOVE_FIELD, PRESS_SOUND_FIELD } from './press_feel.js';
import { FIT_FIELD, FIT_KEY, fitNow } from './fit_box.js';
import { createPanelRing, PANEL_RING_FIELD } from './panel_ring.js';   // panel ring
import { createAvatarCache, avatarHtml, avatarMotionContext, AVATAR_MOTION_FIELD, OTHERS_AVATAR_FIELDS } from './avatar_display.js';
import { BEHIND, behindFields, pickBehind } from './panel_behind.js';   // (row 2.878) a color, a pattern, a shader, or a drawing behind one panel
import { drawingsIn, ROW as DRAWING_BOOK } from './drawing_kept.js';
import { createPanelThemes, PANEL_THEME_KEY, panelThemeOf } from './panel_theme.js';   // (row 2.781) one panel's own theme
import { openAccountLook } from './person_look.js';
import { ACCESS_THEMES } from './page_sections.js';
import { wantsMoreContrast } from './their_theme.js';
import { mountSettings, resolveLevel, levelFieldItems, createLocalRow, LEVEL_ORDER } from './settings.js';
// The order the LOOK (theme, panel backgrounds, panel spacing) is resolved in: the person this screen is for first
// (row 2.164, Mike 2026-11-02), then the nearest level set. Argued where it is used (shownPanelSurface).
// (row 2.781) The account last: what everybody on the login sees until they, or a screen, choose another.
export const LOOK_ORDER = Object.freeze(['person', 'dashboard', 'screen', 'device', 'account']);
/** (row 2.781) On a dashboard's row: it keeps its own theme, whoever is looking (`keptTheme`). */
export const THEME_KEEP_KEY = 'themeKeep';
/** (row 2.781) On the person's row: their theme wins over a kept dashboard, a panel's own and a maker's (`withMyTheme`). */
export const THEME_EVERYWHERE_KEY = 'themeEverywhere';

// *** THE BAR'S SIZE (Mike, 2026-11-08: "I need a way to resize the transport bar. It looks very small on the TV."). ***
// One number for both bars (the plain `.k-controls` and a placed `.tb-bar`), as a CSS zoom (kiosk.css), so the buttons,
// their words, the gaps and the corners grow together and nothing is re-laid out by hand. Normal (100%) by default:
// every screen looks as it did. Up to 250%: a TV seen from a bed across a room. The bar still wraps inside the screen
// (kiosk.css divides its width allowance by the same number).
export const BAR_SIZES = Object.freeze([1, 1.25, 1.5, 2, 2.5]);
export const BAR_SIZE_FIELD = Object.freeze({ key: 'barSize', label: 'Size of the bar', kind: 'choice', default: 1, level: 'standard',
  options: BAR_SIZES.map((v) => ({ value: v, label: v === 1 ? 'Normal' : `${Math.round(v * 100)}%` })),
  note: 'Bigger buttons for a screen seen from across a room, like a TV.' });
/** The bar's size from a screen's row: one of BAR_SIZES, else 1. Pure. */
export const barSizeOf = (row) => { const n = Number(row && row.barSize); return BAR_SIZES.includes(n) ? n : 1; };
import { LAYERS } from './layers.js';
import { soundsAsked } from './ask_about.js';
import { mountHoldToTalk, holdFields, holdOptionsFrom, canHoldToTalk, HOLD_WORDS, NOTE_LISTENING, NOTE_MIC, NOTE_ANSWER, holdNote } from './hold_to_talk.js';
import { saveAccess, notSavedLine, SAVE_WORDS } from './access_save.js';     // shown once saved: voice recording, a person's word filter
import { fieldsFor, fieldItems, normalizeField, CHOOSE_MODE_FIELD, CHOOSE_MODE_KEY, chooseModeOf, chooseModeFrom, sayChooseMode, showsAtLevel, keepFields } from './settings_fields.js';
// LIVE AND BETA (2026-10-14): the person's "Beta things" row, and a beta panel says so in its own settings.
import { BETA_FIELD, BETA_KEY, BETA_WORDS, betaShowOf } from './beta.js';
import { isOffered, CATALOG as MODULE_CATALOG } from './modules_catalog.js';
import { stageWords } from './alpha.js';
// The person's usual starting level for question games, on the People tab (2026-10-06, adaptive_play.js openUsualStart).
import { openUsualStart } from './adaptive_play.js';
import { personStartField } from './person_start.js';
// players (2026-10-06): who is playing on this screen, its own tab in the ⚙ menu (player_picker.js).
import { SCREEN_PLAYERS_KEY, normalizeSeats, playersValueLabel, MAX_SEATS } from './player_picker.js';
// play as (row 2.80): "play <game> as <person>" by voice, and who plays when nobody is named (play_as.js).
import { createPlayAs, PLAY_AS_FIELDS } from './play_as.js';
// voice open (Mike, 2026-10-12): a module asked for by voice opens full screen, or where it was put (voice_open.js).
import { createVoiceOpen, VOICE_OPEN_FIELDS } from './voice_open.js';
// (2026-12-10) A module sent to this screen from another signed-in device (screen_sent.js).
import { createScreenSent, SENT_FIELD, SENT_FIRST_MS } from './screen_sent.js';
import { authHeaders, pageIsOver } from './auth.js';
import { browserId, browserName, nightNow, createScreenIdle, createReloadAll, soundNeedsNoPress, mountFullAgain, RELOAD_ALL_URL, RELOAD_ALL_TOPIC } from './screen_idle.js';
import { mountPackLoader } from './pack_loader.js';
import { gameSettingsPage, GAME_SETTINGS_PAGE, createUnlockGate, moduleItem, lockWords, UNLOCK_TOPIC, MODE_TOPIC } from './unlocks.js';
// "Lesson topics" (quest / sandbox): a ⚙ menu page since 2026-10-03, moved from the Settings panel's own list.
import { MODE_KEY, MODES, modeFrom } from './lessons.js';
import { WORD_LEVEL_FIELD, PERSON_WORD_FIELDS } from './word_filter.js';
import { createGameVoice, withGameVoice, GAMES_ALOUD_FIELD } from './game_voice.js';
import { mountChoicePicker } from './choice_picker.js';
import { classPage, CLASS_PAGE } from './person_class.js';   // (row 2.890) the class somebody is, in any game
import { replyWordsPage, REPLY_WORDS_KEY } from './reply_words.js';   // (rows 2.345, 2.899) a person's own words for things to say back
import { controlPages, CONTROL_ITEMS } from './controls_view.js';
import { connectionsPage, CONNECTION_ITEMS } from './connections.js';
import { openAskMore, ASK_LABEL, ASK_MENU_TYPES } from './ask_more.js';
import { pageRow, elsewhereMenuPage, ELSEWHERE_PAGES, ELSEWHERE_PAGE_PREFIX } from './page_links.js';
import { browserVoiceMaker, browserHasVoiceTyping, browserVoiceLabel, HELPER_START_LINK, HELPER_SEEN_KEY, canStartHelper } from './nimrod_helper.js';
import { createHealthWatch } from './health.js';
import { nextAction, applied, cleared, chooseFallback, DEFAULT_POLICY,
         RECOVERY_SETTINGS } from './recovery.js';
import { listManifests, offeredManifests } from './module.js';
// (row 2.422) The screen's Dial brain, and the person's scenes it walks.
import { createDialHost } from './dial_host.js';
import { createButtonsHost } from './buttons_host.js';   // (rows 2.413, 2.424) Yes / No / Other
import { devicePage, deviceKinds, kindsToShow, DEVICE_PAGES, DEVICE_PAGE_PREFIX } from './device_page.js';   // (row 2.913) a device's own page, under Devices
import { DEVICE_TARGETS_KEY } from './device_targets.js';
import { createDialPopup, dialPopupMs, DIAL_POPUP_FIELD, DIAL_POPUP_KEY } from './dial_popup.js';   // (2026-12-27) the Dial's menu, for a moment, where no panel shows it
import { createUnitHost, BYTE_BUTTON_DEVICE } from './unit_host.js';   // (2026-12-21) the keyboard, joystick, Byte Button on a Dial
import { SCENES_KEY } from './scenes.js';
import { teamFrom } from './team_office.js';
import { mountInputRuntime, INPUTS_KEY, RECORD_VERSION } from './input_runtime.js';
import { mountCursor, SETTINGS as CURSOR_SETTINGS, SYSTEM_DRAWN, WHERE_FIELD, CURSOR_DEFAULTS, SIZE_MIN as CURSOR_MIN, SIZE_MAX as CURSOR_MAX, cursorInForce, cursorIsHere, cursorPick, cursorWhere } from './cursor.js';
import { createMicOwner } from './mic_owner.js';
import { DEFAULT_BINDINGS, isTyping, keyControl, KEYBOARD_DEVICE } from './input_keyboard.js';
import { attachDriveToBus, connectDrive } from './drive.js';
import { attachScreenBar } from './screen_bar.js';
import { createRemoteGuard } from './remote_guard.js';
// watching along (row 2.79): what this screen plays, to the people following it - only when its owner turns it on.
import {
  createPlaySender, PLAY_NOW_TOPIC, FOLLOW_FIELD, FOLLOW_BEAT_FIELD, followOf, beatOf, noticeWords,
  FOLLOW_MAIN_FIELD, mainOf,   // photos in step (2026-10-12): which panel people following see when more than one plays
} from './play_sync.js';
import { createCallTransport, CALL_TRANSPORT_READY } from './call_transport.js';
import { watchCallOutcome, postCallOutcome } from './call_outcome.js';   // row 2.167: a Call panel's calls are counted
import { createCallGroup } from './call_group.js';      // group calls (2026-10-09)
import { readConfig, writeConfig, bootPlan, markHopped, hasHopped,
         // after a restart (row 2.70): one row, and a restart told from a reload
         RESTART_HEADING, restartField, restartValue, restartPatch, RESTART_KEY,
         isColdStart, hasBootParam, withoutBootParam, markTab, markKeepPlace, takeKeepPlace } from './restart.js';
import { takePreviewLayout } from './preview.js';
import { pageTheme, applyTheme, listThemes, themeOptions, DEFAULT_THEME, THEMES, pageLookPainted, PAGE_THEME_WAIT_MS } from './theme.js';
import { syncScene, sceneLights, shownScene } from './livescene.js';
// Seasons and the sky outside (2026-10-05): "With the seasons" and a wallpaper that follows the weather.
import { paintedTheme, isFollowTheme, followsSeasons, DEVICE_THEME, isDeviceTheme } from './theme.js';
// The automatic choice (2026-10-07): the default theme, and why it picked what it did on this device.
import { createLightWatch } from './scene_light.js';
import { setDeviceHints, startingTheme, BECAUSE_WORDS, settleStartingTheme, readDeviceSignals } from './theme_default.js';
import { followSky, SKY_FIELD, HOLIDAY_FIELDS, SKY_FOLLOW_KEY, HOLIDAYS_KEY, holidayRowLabel, NIGHT_THEME_FIELD,
  NIGHT_THEME_KEY, nightThemeFor,
  SCENE_WEATHER_KEYS, sceneWeatherFields, sceneWeatherFrom } from './sky.js';
import { sceneTakesSky, seasonsWhy, seasonContext, timeOfDay } from './seasons.js';
import { cachedFetch } from './cache.js';
import { createFirstBoardKeeper } from './first_board_note.js';   // row 2.836: the talking board, drawn first next time
import { createPersonKnown, PERSON_KNOWN, PERSON_WAIT_MS } from './person_known.js';
import './modules/clock.js';
import './modules/keyboard.js';
import './modules/camera.js';
import './modules/photos.js';
import './modules/youtube.js';
import './modules/personal.js';
import './modules/educational.js';
import { PANEL_TITLE_TOPIC } from './modules/director.js';   // (registers 'director'; row 2.87: its live name)
import './modules/sprint.js';
import './modules/quests.js';
import './modules/progress.js';
import './modules/reading_log.js';
import './modules/calculator.js';
import './modules/button.js';     // registers 'button' (the game's name sign and picture)
import './modules/wordforge.js';
import './modules/trivia.js';    // registers 'trivia'
import './modules/scoreboard.js';      // registers 'scoreboard'
import './modules/charts.js';          // registers 'charts' (row 2.62: what played, drawn and read aloud)
import './modules/play_objects.js';    // registers 'play_objects' (row 2.62 step 4: a stack, a pie, posters)
import './modules/room.js';            // registers 'room'
import './modules/word_games.js';      // registers 'word_games'
import './modules/spelling.js';        // registers 'spelling' (row 2.45)
import './modules/simple_math.js';     // registers 'simple_math' (kept so old screens still mount; folded into Math)
import './modules/think_games.js';     // registers 'think_games' (row 2.45: her SLP's exercises, adaptive)
import './modules/word_builder.js';    // registers 'word_builder' (row 2.45: letters to words, adaptive)
import './modules/crossword.js';       // registers 'crossword' (row 2.712: small crosswords, large print)
import './modules/word_trellis.js';    // Word Trellis: a ring of letters and a crossing grid
import './modules/brain_games.js';     // registers 'brain_games' (row 2.45: quick rounds, adaptive)
import './modules/quiz_mix.js';        // registers 'quiz_mix' (2026-10-06: every kind of question, round by round)
import './modules/name_that.js';       // registers 'name_that' (animal / state / person)
import './modules/karaoke.js';         // registers 'karaoke'
import './modules/solitaire.js';       // registers 'solitaire' (row 2.37, Klondike)
import './modules/word_hands.js';      // registers 'word_hands' (row 2.711, a card game of words)
import './modules/note.js';            // registers 'note' (row 2.37, a note from someone)
import './modules/weather.js';         // registers 'weather' (row 2.37, the weather behind the window)
import './modules/music.js';           // registers 'music' (row 2.32, favourites by name)
import './modules/archive.js';         // registers 'archive' (row 2.69, the Internet Archive)
import './modules/livecams.js';        // registers 'livecams' (row 2.69, live nature cams from explore.org)
import './modules/brickbreaker.js';    // registers 'brickbreaker' (row 2.37 item 10)
import './modules/rhythm.js';          // registers 'rhythm' (row 2.37 item 10)
import './modules/brickdrop.js';       // registers 'brickdrop' (brick games, row 2.76: Brick Drop)
import './modules/party_board.js';     // registers 'party_board' (row 2.774: the party board game)
import './modules/relay_run.js';       // registers 'relay_run' (row 2.754: Relay Run)
import './modules/good_jar.js';   // row 2.771: Good things jar
import './modules/history.js';      // registers 'history', 'history_map', and 'history_notes' (row 2.714)
import './modules/readout.js';     // registers 'readout' (row 2.878: it shows what a wire brings)
import './modules/dice.js';        // registers 'dice' (row 2.878: dice for any game or table)
import './modules/hearts.js';      // registers 'hearts' (row 2.878: how many are left)
import './modules/how_big.js';      // registers 'how_big' (row 2.772: How big is it?)
import './modules/lighthouse.js';      // registers 'lighthouse' (row 2.304, game jam: Little Lighthouse)
import './modules/beanstalk.js';       // registers 'beanstalk' (game jam (2026-12-25): Beanstalk)
import './modules/whodunit.js';        // registers 'whodunit' (Who Took the Pie?)
import './modules/lamplighter.js';     // registers 'lamplighter' (the game jam, 2026-12-24: The Lamplighter)
import './modules/music_box.js';       // registers 'music_box' (round two of the jam, 2026-12-25: Peg Music Box)
import './modules/band.js';            // registers 'band' (row 2.880: the Background band, music any signal can change)
import './modules/switchboard.js';     // registers 'switchboard' (game jam: Switchboard)
import './modules/escape_room.js';     // registers 'escape_room' (row 2.786: Escape room)
import './modules/brick_adventure.js'; // registers 'brick_adventure' (row 2.803: Brick Adventure)
import './modules/escape_maker.js';    // registers 'escape_maker' (row 2.786: Escape room maker)
import './modules/puzzle_lock.js';   // row 2.838: Hidden behind a puzzle
import './modules/game_maker.js';      // registers 'game_maker' (row 2.825: Game Maker)
import './modules/made.js';           // registers 'made' (row 2.878: something built in the Module Maker)
import './modules/module_maker.js';   // registers 'module_maker', 'maker_things', 'maker_numbers', 'maker_wires' (row 2.878: Module Maker)
import './modules/world_builder.js';   // registers 'world_builder' (row 2.837: World Builder)
import './modules/stranded.js';   // registers 'stranded' (row 2.881: Stranded in Time)
import './modules/inventory.js';   // registers 'inventory' (row 2.896: one bag for what every game and shelf holds)
import './modules/living_village.js';   // registers 'living_village' (row 2.902: a to-do list as the castle village)
import './modules/postcard_train.js';   // row 2.767: Postcard Express
import './modules/quick_change.js';   // game jam (2026-12-24): Quick change (quick_change)
import './modules/quilt.js';            // registers 'quilt' (game jam: Patchwork Quilt)
import './modules/card_box.js';         // registers 'card_box' (game jam: The Card Box)
import './modules/paint_pots.js';       // registers 'paint_pots' (game jam: Smudge's Studio)
import './modules/sleeps.js';   // jam round two (2026-12-25): How Many Sleeps? (sleeps)
import './modules/game_jam.js';        // registers 'game_jam' (row 2.767: the game jam and its vote)
import './modules/bricks.js';          // registers 'bricks' (bricks module, row 2.76: every Nimrod part, one module)
import './modules/brickbuilder.js';    // registers 'brickbuilder' (brick builder, 2026-10-09: make a model from Nimrod parts)
import './modules/electronics.js';   // row 2.758: the Electronics bench, an ESP32 on a breadboard
import './modules/synth.js';   // row 2.873: the Synth bench, a sound wired up from blocks and cables
import './modules/instruments.js';   // row 2.876: pick a sound, hear it, play it
import './modules/drum_pads.js';   // row 2.876: sixteen pads, any sound on any of them
import './modules/clips.js';   // row 2.876: loops to start and stop, and the notes in them
import './modules/stems.js';   // row 2.876: a song taken apart, to mix while it plays
import './modules/songs.js';   // row 2.878: a song made of clips placed at bars
import './modules/video_maker.js';   // row 2.878: your own videos, cut and layered
import './modules/drawing.js';   // row 2.878: draw with shapes, or change one of our drawings
import './modules/studio.js';   // row 2.876: a real mixer or controller moving the music here, usable without seeing the screen
import './modules/news.js';   // row 2.920: headlines on the topics and bands you pick
import './modules/pico.js';   // row 2.918: a Pico, or another small board on a USB cable, as a box with wires
import './modules/bedtime.js';   // row 2.876: a lullaby, and a house whose windows go dark one by one
import './modules/mixing_board.js';   // row 2.876: a strip for each panel that makes a sound
import './modules/the_pass.js';   // row 2.772: The Pass
import './modules/greeting_card.js';   // row 2.772: Make a Card
import './modules/spell_it_out.js';   // row 2.772: Spell It Out
import './modules/hello_window.js';   // row 2.772: a window onto a town somewhere in the world
import './modules/ask_picture.js';   // a question answered with a picture: how far one town is from another, on a map
import './modules/indoor_weather.js';   // row 2.771: Indoor weather, rain and other sounds made here
import './modules/buildit.js';         // registers 'buildit' (brick builder, 2026-10-09: Build it, see a model and build it)
import './modules/buildpieces.js';   // row 2.898: Build from pieces, a real thing from so many pieces
import './modules/stackline.js';       // registers 'stackline' (brick games, 2026-10-10: Stack to the line)
import './modules/brickmosaic.js';     // registers 'brickmosaic' (brick games, 2026-10-10: Brick mosaic)
import './modules/fill_plate.js';      // registers 'fill_plate' (rows 2.699 and 2.713: a plate to cover, and its word games)
import './modules/sortbricks.js';      // registers 'sortbricks' (brick games, 2026-10-10: Sort the bricks)
import './modules/whoswho.js';         // registers 'whoswho' (Design's game ideas, 2026-10-12: Who's who)
import './modules/what_to_wear.js';   // game jam, round two (2026-12-24): What to wear (what_to_wear)
import './modules/dressup.js';         // registers 'dressup' (Design's game ideas, 2026-10-12: Dress-up)
import './modules/town.js';            // registers 'town' (2026-10-12: the theme's town, its places opened and rearranged)
import './modules/village.js';         // registers 'village' (2026-10-25: Design's castle and village, item 45)
import './modules/home_controls.js';   // registers 'home_controls' (2026-10-25: Home Assistant, row 2.125)
import './modules/story.js';           // registers 'story' (2026-10-12: Story time, a picture story read aloud)
import './modules/avatar.js';          // registers 'avatar' (row 2.37 item 5, avatar maker)
import './modules/voice_review.js';    // registers 'voice_review' (row 2.44, the voice recordings kept here)
import './modules/voice_model.js';     // registers 'voice_model' (2026-10-04: the voice-model steps, one at a time)
import './modules/adventure.js';       // registers 'adventure' (2026-10-12: talk with the town, or a free-form story)
import './modules/bank.js';      // registers 'bank' (the shared questions + words)
import './modules/night_sky.js';   // the jam, round two (2026-12-25): Tonight's sky
import './modules/didyouknow.js';   // registers 'didyouknow' (facts, quotes and words, row 2.223)
import './modules/book_club.js';    // registers 'book_club' (books, topics and the club's notes, row 2.715)
import './modules/word_finder.js';  // registers 'word_finder' (What's That Word?: from what is remembered to the word)
import './modules/whats_left.js';   // registers 'whats_left' (a Claude plan's week and a month of credits, row 2.725)
import './modules/kitchen_measures.js';   // registers 'kitchen_measures' (second game jam: Kitchen measures)
import './modules/recipe_book.js';   // row 2.807 (2026-12-25): the Recipe book
import './modules/fridge_magnets.js';     // registers 'fridge_magnets' (Fridge Magnets, row 2.772)
import './modules/ask_ball.js';     // registers 'ask_ball' (Ask the ball, row 2.344)
import './modules/songofday.js';    // registers 'songofday' (Song of the day, row 2.309)
import './modules/timeline.js';     // registers 'timeline' (the timeline of everything, rows 2.117, 2.338)
import './modules/dial.js';         // registers 'dial' (the Dial's round menu, notes GY, HB 1)
import './modules/ai_office.js';    // registers 'ai_office' (the AI office, Design 82, note HD 2)
import './modules/algebra.js';
import './modules/pond.js';
import './modules/wallpaper.js';
import './modules/scene.js';
import './modules/board.js';
import './modules/comet.js';
import './modules/pressgame.js';
import './modules/call.js';
import './modules/view.js';
import './modules/settings.js';
import './modules/themes.js';          // themes (2026-10-06): the theme gallery as a panel (the menu's Theme row's list)
import './modules/nimrod.js';          // registers 'nimrod' (the guide, 2026-10-02)
import './modules/devices.js';         // registers 'devices'
import './modules/todo.js';            // registers 'todo' (row 2.515)
import './modules/brief.js';
import './modules/data_manager.js';   // registers 'datamanager' (2026-12-15: the data dashboard's chooser)
import './modules/shader.js';         // registers 'shader' (2026-12-15: a shader in a panel, under the flash limit)
import './modules/data_info.js';      // registers 'datainfo' (2026-12-15: what the chosen data says)           // registers 'brief' (2026-12-14: the patient brief and its health folder)
import './modules/settings_pages.js';  // registers 'page_devices' (2026-11-30: a settings page's tab as a module)
import './modules/come_here.js';       // registers 'come_here' (2026-11-30: notifications step 1, sending)
import './modules/notifications.js';   // registers 'notifications' (2026-12-01: the waiting list as a panel, row 2.387)
import './modules/whats_new.js';       // registers 'whats_new' (patch notes)
import './modules/library.js';         // registers 'library' ("Modules": everything addable; Switch module opens it in place)
import './modules/card_sort.js';       // registers 'card_sort' (sort the card onto its pile)
import './modules/profile.js';         // registers 'profile' (a person or an AI character, as a card)
import './modules/people.js';          // registers 'people' ("Your people": the landing, 2026-10-04)
import { PEOPLE_TYPE, HELPER_OPEN_TOPIC } from './people_page.js';
import './modules/page_parts.js';      // row 2.102: the page's parts, each a module
import { copyDashboard } from './dashboard_copy.js';   // row 2.109: Save as a new dashboard
import './modules/lesson_player.js';   // row 2.92: a lesson file, played (Watch, Slides, Read)
import './modules/video_quiz.js';      // 2026-10-17: Quiz from a video (the transcript quiz)
import './modules/helper.js';          // registers 'helper' (Nimrod at the bottom, over the page)
import './modules/edit_options.js';    // registers 'options' (the panel editor's; './modules/view.js' imports it too)
// 'library_slot' (the builder's place for the library) comes in through './modules/view.js'.
// Registered here (so the mechanism runs when a profile has one) but deliberately NOT wired
// into home.html's "Add module" picker or modules_catalog.js yet — whether/how this should be
// user-addable at all is a real product decision nobody has made; see MIKE_CHANGE_LIST.md
// §everything-becomes-a-module's sibling row on the ambient layer for the actual scope this
// shipped ("prove the band works", not a caregiver-facing feature).
import './modules/ambient_drift.js';
// UNLIKE ambient_drift above, this one IS meant to be user-addable — Mike asked for the real
// feature, not just proof the ambient band works (MIKE_CHANGE_LIST.md §comet-headless-toggle-
// proposal). Wired into home.html/modules.html's composer and modules_catalog.js as well.
import './modules/comet_ambient.js';

// Swapping the whole screen. `kiosk/show` takes a screen id (or {profileId}); `kiosk/back`
// returns to the one before it. A state machine drives these from a state's `enter`.
export const SCREEN_SHOW = 'kiosk/show';
export const SCREEN_BACK = 'kiosk/back';
export const SCREEN_SHOWN = 'kiosk/shown';
// Row 2.38: home -- the dashboard this screen started on, the trail cleared (dashboard_nest.js).
export const SCREEN_HOME = SCREEN_HOME_TOPIC;

// *** STEP 6 STAGE 4: IS A REAL SCREEN MOUNTED AS ONE DASHBOARD MODULE? *** Per screen, on its settings
// row: `dashboardModule: true | false`; a row that never chose follows this default. OFF (today's
// arrangement in this file) until the bench soak passes and Mike says the default flips -- one line.
export const DASHBOARD_MODULE_DEFAULT = false;
export const DASHBOARD_MODULE_KEY = 'dashboardModule';
// "Space between panels" (`panelGap`, the screen's Display tab; argued at `shownPanelGap` and in kiosk.css).
// Exported for the suites and for any page that offers the same choice.
export const PANEL_GAPS = Object.freeze(['none', 'thin', 'roomy']);
export const PANEL_GAP_DEFAULT = 'none';
export const PANEL_GAP_FIELD = Object.freeze({ key: 'panelGap', label: 'Space between panels', kind: 'choice',
  level: 'standard', default: PANEL_GAP_DEFAULT,
  options: [{ value: 'none', label: 'None: each panel takes its full share' }, { value: 'thin', label: 'Thin' },
    { value: 'roomy', label: 'Roomy' }] });
// *** "LINES BETWEEN SEE-THROUGH PANELS" (Mike, 2026-12-27: "I don't need to see where the edge of the module is ... Maybe you
// can have it as an option, but I would leave it off by default"). *** kiosk.css draws it and argues it. Solid panels keep
// their line either way: with one ground behind them all, it is what says there are four.
export const PANEL_LINES_KEY = 'panelLines';
export const PANEL_LINES_FIELD = Object.freeze({ key: PANEL_LINES_KEY, label: 'Lines between see-through panels', kind: 'toggle',
  level: 'standard', default: false, onLabel: 'Shown', offLabel: 'None, except while you arrange them' });
// *** "MOVING THEME SCENE" (2026-11-02), the screen's: the motion ladder livescene.js already takes (gentle | calm | still). ***
// Measured on a Pi 400 at 1920x1080 with the fall scene: Chromium at 238% CPU (of 400) moving, 27% with nothing in the
// scene moving, and most of it is the few large layers that cross the whole screen (canopy, haze, light), not the leaves:
// 178% with the leaves hidden. A screen that runs all day has nothing spare for a call at that rate. FOR a setting: the
// place's own choice, and the only lever before a scene is redrawn cheaper. 'calm' only slows each layer, so it saves
// almost nothing; the label says which one does. The person's or the device's "less movement" still wins (`sceneMotion`).
// (2026-11-02, later) DEFAULT 'auto': moving, unless this screen measures slow (room_lod.js's probe, the one the AAC
// board's "The pictures move: auto" already uses; a Pi 400 measures 13-18 ms against its 8). The machine only ever asks
// for LESS movement than was chosen, so a fast screen looks exactly as before and "Moving, as designed" stays a choice.
// A Code guess made while Mike was away, on the board's precedent: on the 11-02 list to undo.
export const SCENE_MOTION_KEY = 'sceneMotion';
// *** "PICK THE THEME FOR THIS DEVICE AUTOMATICALLY" (Mike, 2026-12-27; theme_default.js argues the rule). *** Nothing is saved under
// this name: Yes is the theme value `device`, No is the theme that was showing, each written as a pick in the list is (`lookWrite`).
export const THEME_AUTO_KEY = 'themeAuto';
export const SCENE_MOTIONS = Object.freeze(['auto', 'gentle', 'calm', 'light', 'still']);
// The Do not disturb and intercom pictures have no lighter version: still on a slow screen, as before.
const STILL_ART = Object.freeze(['light', 'still']);
export const SCENE_MOTION_FIELD = Object.freeze({ key: SCENE_MOTION_KEY, label: 'Moving theme scene', kind: 'choice',
  level: 'standard', default: 'auto',
  options: [{ value: 'auto', label: 'Moving, with less of it on a slow screen (beta)' }, { value: 'gentle', label: 'Moving, as designed' },
    { value: 'calm', label: 'Slower' }, { value: 'light', label: 'Lighter: a few small things move (beta)' },
    { value: 'still', label: 'Still (far less work for a small computer)' }] });
// (row 2.930, 2026-12-31) A SLOW SCREEN IS NOT STOOD STILL ANY MORE: 'auto' gives it 'light' (livescene.js: a few small pieces
// move, the rest stands still), which rests while a game is played and stands still by itself if the screen cannot keep up
// (scene_light.js). 'light' is also a choice of its own, for any screen; chosen, it is not stood down by the measurement.
// *** THE MEDIEVAL VILLAGE'S OWN CHOICES (2026-11-03, row 2.184's "not done"). *** Design's file says every part of the
// village is "a setting with a starting value, never a fixed rule" (medieval_theme.js MEDIEVAL_DEFAULTS), and until now the
// site passed none, so every screen got Design's defaults. Two of them are the screen's to choose, shown only while the
// village is on screen. The look: Design's default (paper and felt in its diorama frame) stays the default, and it is also
// the cheapest on a Pi 400 measured 2026-11-02 (57 fps; to the edges, the mirrored bleed, 21; cartoon 25), which the labels
// say. The people: on by default (Design's); off leaves a quiet, empty village for anyone who finds the cast busy.
// AGAINST more rows (the clock hours, a pinned time of day, the frame's card colour): nobody has asked, and each is one more
// stop on a switch walk; Design's defaults stand for them.
export const VILLAGE_LOOK_KEY = 'villageLook';
export const VILLAGE_LOOKS = Object.freeze({ framed: { look: 'crafted', frame: true }, edges: { look: 'crafted', frame: false },
  toon: { look: 'toon' } });
export const VILLAGE_LOOK_FIELD = Object.freeze({ key: VILLAGE_LOOK_KEY, label: 'The village looks', kind: 'choice',
  level: 'standard', default: 'framed',
  options: [{ value: 'framed', label: 'Paper and felt, in its frame (the lightest on a small computer)' },
    { value: 'edges', label: 'Paper and felt, to the screen’s edges (slower on a small computer)' },
    { value: 'toon', label: 'Cartoon (slower on a small computer)' }] });
export const VILLAGE_PEOPLE_KEY = 'villagePeople';
export const VILLAGE_PEOPLE_FIELD = Object.freeze({ key: VILLAGE_PEOPLE_KEY, label: 'People in the village', kind: 'toggle',
  level: 'standard', default: true, onLabel: 'Shown', offLabel: 'None' });
/** The scenes' own settings from a screen's row ({ medieval: { look, frame, cast }, winter: { weather, ground }, ... }).
 *  (row 2.781) The seasonal scenes' weather is sky.js's. Pure; exported for suites. */
export function sceneSettingsFrom(row) {
  const look = VILLAGE_LOOKS[row?.[VILLAGE_LOOK_KEY]] || VILLAGE_LOOKS.framed;
  const cast = typeof row?.[VILLAGE_PEOPLE_KEY] === 'boolean' ? row[VILLAGE_PEOPLE_KEY] : VILLAGE_PEOPLE_FIELD.default;
  return { ...sceneWeatherFrom(row), medieval: { ...look, cast } };
}
/** Which path a real screen boots on, from its settings row and the default. Pure; exported for suites. */
export function dashboardPathFor(row, fallback = DASHBOARD_MODULE_DEFAULT) {
  const v = row && row[DASHBOARD_MODULE_KEY];
  return typeof v === 'boolean' ? v : !!fallback;
}
/** The name of the "every panel of its kind" level. With nothing picked it read "every this panel panel"
 *  (BQ item 6). Pure; exported for suites. */
export function moduleLevelName(rec) {
  const kind = rec ? (rec.title || rec.type || '') : '';
  return kind ? `every ${kind} panel` : 'every panel of this kind';
}

// Mount a kiosk for one profile into `root`. Returns a small control handle
// (also used by the dev test). `profiles`/`bus` are injectable.
// `makeState` / `makeEvents` / `sources` are injectable for the same reason home.html needs
// them: signed out, there is no server to hold any of this, and the kiosk has to run anyway.
// Default to the server-backed handles so every existing caller is unchanged.
export async function mountKiosk(root, {
  user, profileId, profiles, bus, makeState = null, makeEvents = null, push: givenPush = null, sources = null,
  // Seams for the restart behavior: the test needs its own storage and must never be
  // navigated away from mid-run.
  storage = undefined, session = undefined,
  // row 2.144 step 2: a seam for the suites, the recogniser call captions use (call_captions.js `recognizer`;
  // absent, its own default, the speech program's). Lets a suite say words without a speech program running.
  callCaptionRecognizer = undefined,
  // after a restart (row 2.70): how this page was opened -- `{ search, navType }` -- for a suite; the page's own
  // address and navigation entry when absent. See `isColdStart` (restart.js).
  launch = undefined,
  navigate = (url) => { if (typeof location !== 'undefined') location.replace(url); },
  // ROW 2.89 (2026-10-14; screen_switch.js argues it): changing dashboard from the screen (the bar's list, "go to",
  // Back, Home, the crumbs) is the same LOAD the dashboards page does, except while a call, the intercom or a check-in
  // is live. kiosk.html turns it on; off here so a host page (a suite, a preview) is never navigated away by a switch.
  reloadSwitch = false,
  // ROW 2.145 STEP 5C (2026-10-31): this person is one of the site's owners (/api/me `site_owner`, which kiosk.html already
  // reads -- no request of its own). Only the one editor reads it, to draw "Save as the site default"; the server asks
  // again on every save. A screen's own key is never an owner (web/server/site_owner.py), so a bedside screen has it false.
  siteOwner = false,
  // (note GS, 2026-11-26) Why `siteOwner` is what it is ('owner' / 'none-set' / 'screen-key' / 'not-listed'), said by the editor.
  ownerWhy = '',
  // ROW 2.172 (2026-11-01): let in by this screen's own key (/api/me `screen`, which kiosk.html already reads), not a
  // person's sign-in. ⌂ Home asks the site first, then, and the page it opens comes back by itself (goHomePage).
  screenKey = false,
  personPost = null,   // (row 2.923) a suite's stand-in for POST /api/device/person
  // (2026-12-10, screen_sent.js) Seams for a suite: how the site is asked what was sent here (absent: POST
  // /api/device/shows with this screen's key), and how often (absent: SENT_EVERY_MS).
  sentPost = null, sentEveryMs = null,
  // Where ⌂ Home's page is opened (a seam, so a suite can see it asked without leaving the page).
  openPage = (url) => { if (typeof location !== 'undefined') location.href = url; },
  // Does the site answer? Asked before a paired screen leaves its dashboard (goHomePage). A seam.
  siteAnswers = async () => (await fetch('/api/version', { cache: 'no-store', signal: AbortSignal.timeout(4000) })).ok,      // it answers in about 0.14 s, so four is a site in trouble. A guess
  // RECOVERY SEAMS. All three exist so the test can walk the whole ladder without anything
  // actually happening - a suite that reloads the page cannot report its own results, and
  // one that reboots a machine is not a suite anybody will run twice.
  reloadPage = () => { if (typeof location !== 'undefined') location.reload(); },
  // Null means THIS DEVICE CANNOT REBOOT ITSELF, which is the honest default: no browser on
  // any platform can restart the host OS. A Nimrod appliance with a local helper supplies one.
  rebootDevice = null,
  onRecovery = null,               // told about every action taken, for the log and the tests
  recoveryNow = () => Date.now(),
  recoveryTick = 60 * 1000,
  // STALLED PLAYBACK (2026-10-13, playback_stall.js): a suite's seams for the switch - `{ now, setTimer, clearTimer,
  // probe }`, each optional (`probe(type)` returns the check, or null to just try). `false` turns the switch off.
  stallSwitch: stallSwitchOpts = undefined,
  // PICKING UP A NEW VERSION (2026-10-04, version_watch.js): the seams a suite needs -- `{ fetchVersion,
  // pollMs, checkMs, quietWaitMs, inputQuietMs, storage }`, every one optional; `false` turns the watch off
  // for this mount. Never on an embed. The setting a person changes is the screen row's, not this.
  versionWatch: versionWatchOpts = undefined,
  // A game's "being played" ends this long after the last press (game_start.js GAME_IDLE_MS, 5 minutes, argued there).
  // A seam for the suites, the same reason `burnInIdleMs` is one: null = the module's own constant.
  gameIdleMs = null,
  // What a sentence meant (spoken_meaning.js): a suite's own AI, async () => ai or null. null = the person's own.
  makeVoiceAI = null,
  // voice open (2026-10-12): a suite's seams - `{ quietMs, restLingerMs }` in ms instead of the screen's setting (the
  // shortest choice is 30 s) and voice_open.js REST_LINGER_MS. null = the real ones.
  voiceOpenTimes = null,
  // Burn-in protection's own idle wait (2.18) — real default below, ten minutes. A test that
  // actually waited that long to prove the dim/drift class appears would be a test nobody
  // runs; this seam lets it use milliseconds instead, the same reason `recoveryTick` is one.
  burnInIdleMs = 10 * 60 * 1000,
  // panel ring (2026-10-09, panel_ring.js): the clock "Show which panel is selected" waits on -- `{ set(fn, ms),
  // clear(t) }` -- so a suite can run the wait out without waiting. Null: the page's own timers.
  ringTimers = null,
  // *** `embedded`: "THIS KIOSK IS A PREVIEW HOST ON SOMEBODY ELSE'S PAGE." Default false, and
  // false is byte-for-byte today's behavior. `modules.html` mounts the real kiosk inside a box on
  // a public page so the transport bar and settings menu are the ONE implementation rather than
  // a copy that drifts (module_try.js's `mountEmbeddedKiosk`). When true, and ONLY then:
  //   - it never presents itself as the person's screen: no remote-drive socket, so nobody can
  //     drive a page that merely happens to be open in a browser tab, and no "someone is helping"
  //     banner logic behind it;
  //   - it keeps FALLBACK bindings (`DEFAULT_BINDINGS`) and never loads the person's saved ones,
  //     nor the marker-tracking / microphone-preference layer that comes after them. A saved
  //     `pointer:mouse` binding makes `input_pointer.js` route every left click through the bus
  //     as a switch press instead of clicking what you point at - the exact hijack
  //     `module_try.js`'s createLiveHost header documents on this same page;
  //   - it sizes to its parent (`.k-embed`, kiosk.css) instead of the viewport, keeps its bar
  //     showing (a visitor cannot use a settings menu they cannot see), and ignores the
  //     screen's saved arrangement (one panel on the stage), the profile cache, and the
  //     watch that reloads when a corrected layout arrives after boot;
  //   - it does not consume the composer's one-shot preview-layout stash, does not stomp the
  //     host page's own theme when the screen has none saved, and its caregiver hotkeys only
  //     answer when the keystroke is inside `root` (a reader pressing "f" on a public page must
  //     not go fullscreen).
  // The caller supplies `navigate`/`reloadPage`/`storage`/`session` seams; `reloadPage` here
  // means "rebuild this embed", not "reload the page".
  embedded = false,
  // (row 2.836) Which note on this device keeps this page's talking board (first_board_note.js `pageKey`). '' : none kept.
  firstBoardKey = '', firstBoardWhose = '',
  // `embedLayout` -- ONLY read when `embedded` is true; ignored otherwise, so no real screen can be
  // handed an arrangement this way. An embed normally shows one panel on the stage with no layout.
  // The camera, the clock and ambient modules are not panels on a stage (`partition()` turns them
  // into the mirror, the corner clock and the background layer), so they would get no bar and no
  // menu of their own. A one-slot layout that PLACES them makes each an ordinary panel, which is
  // what `partition()` already does for any placed module. Held in memory only: the kiosk never
  // writes its layout back (its one write to `settings.kiosk`, `patchMirror`, spreads the STORED
  // value), so a signed-in visitor's real arrangement is untouched.
  embedLayout = null,
  // *** `dashboardModule` -- STEP 6 STAGE 3 (2026-09-30). Default false, and ONLY read when `embedded` is
  // true: no real screen can be switched onto it by passing this. When on, the panels are not mounted
  // by this file's own arrangement: the shell mounts ONE dashboard module (`modules/view.js`, a thin
  // module over the same `arrangement.js`) and draws its bar and menu from THAT module's arrangement.
  // `modules.html` turns it on (module_try.js), so it is proven on a public page before any screen
  // anybody sits at. Stage 4 makes it the default on a real screen; until then nothing else changes.
  dashboardModule = false,
  // *** STEP 6 STAGE 4 (2026-10-01): THE REAL SCREEN ON THE DASHBOARD PATH, PER SCREEN. *** A real
  // (not embedded) kiosk reads its screen row's `dashboardModule` (true / false) at boot -- the option
  // above stays embedded-only, so no caller can switch a real screen by passing it. A row that never
  // chose follows `dashboardDefault`, which is `DASHBOARD_MODULE_DEFAULT` (exported, below): OFF until
  // the bench soak says otherwise, so a deploy changes no screen that has not opted in. A seam, so a
  // suite can prove the default-ON world without writing a row.
  dashboardDefault = DASHBOARD_MODULE_DEFAULT,
  // (row 2.191) The panels' corner buttons when this screen has not chosen (panel_corners.js: off). A seam, as above, so a
  // suite about how corners behave can run on a screen that has them without writing a row per mount.
  panelCornersDefault = PANEL_CORNERS_FIELD.default,
  // (row 2.191) Whether the bar's arrange group starts open when this screen has not chosen (transport_bar.js: folded).
  // The same kind of seam, for a suite that presses Bigger or Save for real.
  arrangeOpenDefault = ARRANGE_OPEN_FIELD.default,
  // Whether the bar's buttons are in tabs when this screen has not chosen (bar_tabs.js, beta). A page that is a screen says yes (kiosk.html,
  // home_embed.js). Not the shell's own default: a preview of one module has one panel and no dashboards, so three of the tabs would be all gray.
  barTabsDefault = BAR_TABS_FIELD.default,
  // STEP 6 STAGE 3b -- both read only on the dashboard path (`embedded` + `dashboardModule`).
  // `dashboardChrome`: what the dashboard PLACES besides its panels -- by default the transport bar
  // along the bottom and the settings menu down the side (Mike, 2.33: the default dashboard "will
  // start out with the settings/edit menus and transport bar as open modules"). `[]` places none, and
  // then the plain bar is the bar. `plainBarSummonMs`: how long a SUMMONED plain bar stays after the
  // last touch while a placed bar carries it -- a seam for the suites, like `burnInIdleMs`.
  dashboardChrome = undefined,
  plainBarSummonMs = 6000,
  // *** `host` -- THE PAGE HOSTING THIS EMBED, AND ITS OWN ACTIONS (Home, 2026-09-30). *** Read only on
  // the dashboard path (`embedded` + `dashboardModule`); null everywhere else, so no real screen draws a
  // page's buttons. Design put Home's Modules / Save / Save as / History INSIDE the real transport bar and
  // Home's page settings INSIDE the one ⚙ menu. The contract (all optional, all read fresh):
  //   barItems()          the placed bar's first group: [{ act, label, title, disabled, primary }, ...]
  //                       and at most one { kind: 'status', text, dirty }
  //   label(act, state)   words for the bar's own ⚙ and ⛶ ({ menuOpen, full }) -- Edit IS the gear
  //   press(act, p)       what a press of one of those does. Called for SHELL_HOST, whichever thing
  //                       said it: the placed bar, a switch binding, a room object. ONE Save.
  //   menuItems()         a section of the ⚙ menu (settings.js items; `run` for a press)
  //   barHideMs()         how long a placed bar waits in full screen before tucking away (0 = never)
  //   barOver()           (optional) true while the page floats the placed bar over the panels: it then tucks
  //                       away as in full screen (Home's dashboard filling the window; modules/transport_bar.js)
  //   subscribe(fn)       the host's state changed: the bar and the menu redraw
  //   scan                (2026-10-02) the page's own controls taking the switch -- Home's edit bar:
  //                       { held(), next(), prev(), select(), back(), release() }. While `held()` the
  //                       switch's verbs are the page's and the panel router is paused; `release()` is
  //                       how the kiosk asks for it back (see syncHostScan)
  // `fullscreenElement` is a seam for the suites (a real full screen needs a person's gesture).
  host = null,
  // *** `personHost` -- THE PERSON LOOKING, AS THE HOSTING PAGE KNOWS THEM (2026-10-04). *** Read only when
  // `embedded`; null everywhere else, so no real screen takes a page's records. Home's landing, tried before anybody
  // saved it, runs over this browser's local store, whose screens client has no per-person rows: `makePersonState`
  // answers null there, and Nimrod kept a known person's notes in the browser, shared by everybody using it. The
  // contract (both optional): `state(personId, key)` -> a state handle on the person's own record (Home's own
  // maker), and `browserNotes` -> what this browser kept before a person was known (try_new.js
  // `browserNotesSource`). Handed to panels as `ctx.personHost`; today Nimrod is its one reader (nimrod_ai.js
  // `openAIStore`, modules/nimrod.js). Argued: the other per-person readers (music favourites, avatars...) keep today's preview
  // behaviour; giving every module a person's real records on a page that is only being tried is a wider choice.
  personHost = null,
  // *** `personLook` -- THE PERSON'S MAIN LOOK, FOR AN EMBED (2026-12-23; person_look.js argues it). *** Read only when
  // `embedded`: `{ get, set, subscribe }`, already loaded. It is the `person` level of the look (LOOK_ORDER), which a real
  // screen reads from the person's row itself. Null: an embed with no person level, as before.
  personLook = null,
  fullscreenElement = () => pageFullscreenElement(),
  // *** THE SPEECH RECOGNISER, BY WHICH ENGINE THE PERSON CHOSE (2026-09-30). *** Called ONLY when a
  // person's row turns spoken commands (or subtitles) on - never at boot. `null` means "none here", and
  // the screen says so. 'browser' is the browser's own, which sends the room's sound to its maker
  // (input_speech.js header), so it is only ever made when somebody chose it by name. Everything else is
  // the RANKED list (rows 2.46/2.47, speech_engines.js): a service on this machine ('local'), then the
  // other computers the person chose - it opens no microphone until one of them answers, and until then
  // the screen says "no recogniser on this screen". A seam for the suites, too.
  makeRecognizer = ({ engine, lang, values, micOwner: mo, phoneStreams, actsOn, wakeSays, baseHints, browserMic = null } = {}) => (engine === 'browser'
    ? browserRecognizer({ lang, mic: browserMic })
    : rankedRecognizer({ plan: enginePlanFrom({ ...(values || {}), speechEngine: engine }), micOwner: mo,
                         phoneStreams, actsOn, wakeSays, baseHints })),
  // Subtitles' ONLINE route (row 2.47, NOT approved - Mike said "maybe"): made only when a person's row
  // sets `subtitlesRoute: 'online'`, and it only ever writes lines. Off by default.
  makeOnlineCaptioner = ({ lang } = {}) => browserRecognizer({ lang }),
  // How long the screen waits to learn whose it is before its panels carry on without the answer
  // (person_known.js argues the 10 s; 0 = wait however long). A seam for the suites.
  personWaitMs = PERSON_WAIT_MS,
  // (row 2.164, 2026-10-31) How long the screen's first theme waits for the rows that decide it (the theme gate,
  // at `applyKioskTheme`) before painting what it has. theme.js PAGE_THEME_WAIT_MS argues the 10 s. A seam for the suites.
  themeWaitMs = PAGE_THEME_WAIT_MS,
  // "Font on this device" and "Colour look" as menu rows (2026-10-02; user_folders_page.js
  // `createDeviceLookRows`): where the folders, the choices and the fonts are. Absent: this browser's own
  // (its remembered folders, its storage, `document.fonts`). A seam for the suites.
  deviceLooks = null,
} = {}) {
  // WHICH PATH. An embed: its option, as at Stage 3. A real screen: its own settings row (Stage 4) --
  // decided once the row has loaded, below (`settings.load()`), before anything reads this. Nothing
  // between here and there does: every reader is a function called later, or code further down.
  let useDashboard = !!embedded && !!dashboardModule;
  // The host page's actions (see the option): only on the EMBEDDED dashboard path, only if it is an object.
  const hostPage = !!embedded && !!dashboardModule && host && typeof host === 'object' ? host : null;
  bus = bus || createBus();
  // Read before anything else renders: if this screen is not where the device is meant to
  // come back to, the cheapest possible outcome is to leave before mounting a whole kiosk.
  let restart = readConfig(user, storage);
  // after a restart (row 2.70): the account's dashboards, for the row's list (read after boot, and whenever the tray is).
  let restartScreens = [];
  // LOCK THIS SCREEN (2026-10-05; screen_lock.js): read here, before anything is drawn, so a screen that was
  // locked comes back locked and every guard below can ask. This device's own record (the `storage` seam).
  // Never on an embed: a preview on somebody else's page is not a screen anybody locks.
  const screenLock = embedded ? null : createScreenLock({ storage });
  const screenLocked = () => !!screenLock?.isLocked();
  // The key that locks it, as bound NOW (Devices can move it), for the words on screen.
  const lockControlNow = () => { try { return lockControlOf(runtime?.input?.listBindings?.() || []); } catch { return LOCK_KEY_BINDINGS[0].control; } };
  // A press that would leave or change the setup, while locked: refused, and said once on the quiet line.
  const lockRefuses = (what) => {
    if (!screenLocked()) return false;
    try { sayNote(lockedLine(what, lockControlNow())); } catch { /* the note is a courtesy; refusing is the point */ }
    return true;
  };
  profiles = profiles || createProfilesClient({ user });
  // ONE shared push connection for every events handle this kiosk opens, not one per
  // handle — see push.js's own header for why. Only on the real server-backed path:
  // `makeEvents` injected means signed-out/offline/test, with no server to hold a
  // stream open to in the first place (same reason that path skips `createProfilesClient`
  // above). Every `createEvents()` call below still works with no `push` at all — it is
  // an accelerant for the existing poll-with-backoff, never the only path to a correct
  // screen (push.js's "fails quiet" header).
  // (2026-12-02) A host that injects `makeState` but not `makeEvents` (module_try's signed-in box, Home's `?m=`) builds
  // its own state handles, so it hands its push in (`givenPush`) and those handles share this one connection. Without
  // it every such handle polled at the 1.5 s base for as long as the page stayed open (measured: about 60,000 requests a
  // day for one settings page left open). This kiosk destroys it with everything else.
  const push = givenPush || (makeEvents ? null : createPush({ user }));

  root.innerHTML = `
    <div class="kiosk">
      <!-- THE AMBIENT LAYER (band 100, layers.css). Empty by default -- a host-owned surface
           for whatever a headless 'mount: ambient' module draws, sitting behind every panel
           (z-panels, band 200) but above nothing else. aria-hidden because it is scenery,
           never content a screen reader should announce -- the same rule the board's own
           under-the-cards layer follows (modules.css's .ab-flight class). NO BACKTICKS: this
           comment is inside a template literal and one closes the string. -->
      <div class="k-ambient" data-ambient hidden aria-hidden="true"></div>
      <div class="k-stage" data-stage></div>
      <div class="k-mirror" data-mirror hidden></div>
      <div class="k-clock" data-clock hidden></div>
      <div class="k-controls" data-controls>
        <div class="k-mods" data-mods></div>
        <div class="k-actions">
          <!-- A LIVE CALL'S CONTROLS (2026-10-02), first while a call is live: drawn from the call
               panel's own report (transport_bar.js drawCallControls), gone the moment it ends. -->
          <span class="k-call" data-call-controls hidden></span>
          <!-- *** "Home", NOT "Screens". Mike's call, 2026-09-06. *** His reasoning: people
               will see "Screens" and ask what screens MEANS, and Home is the familiar exit
               word. He was given the argument against it — a button called Home that does not
               take you home reads oddly — and chose Home anyway, which is his to choose.
               The title says what it actually does, which is where the precision belongs. -->
          <!-- ROW 2.172 (Mike, 2026-11-01): "The current Home button on the transport bar should be renamed
               Dashboards. There should be a new home button that actually takes you to your home page." The
               picker keeps its act, home, which the menu, the tray and the suites call it by. See goHomePage. -->
          <!-- THE PERSON BUTTON (ruling 34): who this screen is for, one press from changing it. See whoBarState. -->
          <button data-act="who" title="who this screen is for" hidden>Who?</button>
          <button data-act="gohome" title="leaves this dashboard for your Home page, where dashboards are made and changed">⌂ Home</button>
          <button data-act="home" title="your dashboards, and the way out (S)">▦ Dashboards</button>
          <!-- BACK. The reverse of Next, and until now there was nothing here — see
               prevInPrimary below for why this waited on nothing new: photos, personal,
               educational, youtube, wordforge, trivia and interstitials already
               answer a type/prev topic (MODULE_VERBS in actions.js), because the
               keyboard's ArrowUp has driven it all along. The button was the only thing
               missing.
               NO BACKTICKS IN THIS COMMENT. It lives inside a template literal, same trap
               documented in home.js — a backtick here closes the template string early and
               turns the next word into a bare JS identifier, which is exactly what broke
               here (SyntaxError: Unexpected identifier 'prevInPrimary'). -->
          <button data-act="back" title="back — the one before this (↑)">◂ Back</button>
          <!-- STOP, REWIND, FAST FORWARD (Mike, 2026-11-08): only while the picked panel has them, around Pause. See mediaState. -->
          <!-- PREVIOUS TRACK, NEXT TRACK (Mike, 2026-11-10): the same way, either side of them. -->
          <button data-act="mediatrackprev" title="the song before this one" hidden>⏮ Previous track</button>
          <button data-act="mediarewind" title="jump back in what is playing" hidden>⏪ Rewind</button>
          <button data-act="playpause" title="pause or play the panel you picked" disabled>⏸ Pause</button>
          <button data-act="mediastop" title="stop what is playing" hidden>⏹ Stop</button>
          <button data-act="mediaforward" title="jump on in what is playing" hidden>Fast forward ⏩</button>
          <button data-act="mediatracknext" title="the next song" hidden>Next track ⏭</button>
          <button data-act="next" title="next (→ / ↓)">Next ▸</button>
          <!-- ROW 2.190 (Mike, 2026-11-02): Previous page / Next page switch the picked panel's boards or views; Back and
               Next keep moving through what is on the page. Shown only while that panel has more than one page; dimmed
               while it is locked. See syncPages. -->
          <button data-act="pageprev" title="the board or view before this one" hidden>◂ Previous page</button>
          <button data-act="pagenext" title="the next board or view" hidden>Next page ▸</button>
          <!-- SHUFFLE (row 2.714): only while the picked panel can (shell_verbs.js SHELL_SHUFFLE). See shuffleState. -->
          <button data-act="shuffle" hidden>🔀 Shuffle</button>
          <button data-act="shufflekeep0" hidden></button>
          <button data-act="shufflekeep1" hidden></button>
          <button data-act="shufflekeep2" hidden></button>
          <!-- Only on an arranged screen; hidden below when there is no layout. See panelNext. -->
          <button data-act="panel" title="move to the next panel" hidden>Panel ▸</button>
          <!-- SWITCH MODULE (2026-10-02): the Modules library in the selected panel's place - see openLibraryAt. -->
          <button data-act="switch" title="show another module in the panel you picked">Switch module</button>
          <!-- SAVE (row 2.109, 2026-10-18): a switch lasts until the dashboard is saved - see paintSave. Dimmed, never
               hidden, when nothing has changed. Save as and Put it back are in the settings menu, on the dashboard. -->
          <button data-act="save" title="nothing has changed on this dashboard" disabled>Save</button>
          <!-- QUICK SWAP (row 2.109): the selected panel and its "Quick swap with" module - see quickSwap. Dimmed when it has none. -->
          <button data-act="swap" title="the panel you picked has no quick swap (set it in its settings)" disabled>⇄ Swap</button>
          <!-- SET NOTIFICATIONS (row 2.387, HK 2 c): the picked panel is where notifications show - see setNotifySpace. -->
          <button data-act="notifyspace" title="no panel is picked" aria-pressed="false" disabled>🔔 Set notifications</button>
          <!-- BIGGER (2026-10-02 evening): the panel corner's press for the selected panel - see promotePanel. -->
          <button data-act="bigger" title="make the panel you picked bigger, one step at a time">⤢ Bigger</button>
          <!-- SMALLER (2026-10-03): the way back down, one level a press, dimmed while nothing is bigger - see demotePanel. -->
          <button data-act="smaller" title="nothing is bigger now" disabled>⤡ Smaller</button>
          <!-- EDIT PANEL (row 2.191, Mike 2026-11-02: edit and promote go on the bar, "It's for everyone"): the panel
               corner's pencil, for the picked panel; pressed again, Stop editing. See paintEditPanel. -->
          <button data-act="editpanel" title="no panel is picked" disabled>✎ Edit panel</button>
          <!-- MIRROR is off the bar (row 2.191, Mike 2026-11-02): it stays in the settings menu while there is a camera,
               on the C key, and bindable to a switch. Kept here, hidden, for the editable bar to put back. -->
          <button data-act="mirror" title="mirror mode (C) — camera full screen" hidden>Mirror</button>
          <!-- PLAY/PAUSE: the reason it was once left out is gone. NO BACKTICKS IN THIS COMMENT
               (it is inside the root.innerHTML template literal; see the BACK comment above).
               It was left out because there was no shared capability for a bar button to use.
               There is one now: the pause and play VERBS (actions.js MEDIA_VERBS), which
               YouTube, Karaoke, Music and Brick breaker already answer, and which voice and a
               switch already send. So Pause / Play (the button between Back and Next) sends the
               selected panel those verbs, and is DIMMED, never hidden, on a panel that answers
               neither. The whole argument is at playPauseSelected below. -->
          <!-- MUTE (2026-12-27; it was Hush, which stopped music and video and left every voice talking). Its words are
               shell_verbs.js muteLabel and muteTitle; audio_bus.js argues what still sounds. "Sound" goes before it (sound_section.js). -->
          <button data-act="hush" data-on="0">Mute</button>
          <button data-act="settings" title="settings (Esc or M)">⚙</button>
          <button data-act="fs" title="full screen (F)">⛶</button>
          <!-- ROW 2.171: the T key as a button, with its quiet period (bar_toggle.js). -->
          <button data-act="hidebar" title="hide this bar (T, or two fingers down). Two fingers up, a swipe up from the bottom, or T brings it back">▾ Hide</button>
        </div>
      </div>
      <!-- The screen picker. A STRIP above the transport bar, not a scrim over the screen:
           whatever is playing keeps playing and stays visible while somebody chooses. See
           toggleScreens below. NO BACKTICKS: this comment is inside a template literal and one
           closes the string. dev/imports_test.html caught this within seconds of the mistake,
           which is the third time in one session and the first time it cost nothing. -->
      <div class="k-screens" data-screens hidden role="group" aria-label="your screens"></div>
      <div class="k-remote" data-remote hidden>Someone is helping from another screen</div>
      <div data-settings></div>
    </div>`;
  const kioskEl = root.querySelector('.kiosk');
  if (embedded) kioskEl.classList.add('k-embed');
  // *** A LIVE THEME'S ANIMATED WORLD MUST LIVE INSIDE THE FULLSCREEN TARGET. ***
  //
  // Mike, 2026-09-23: "Transparent background and themes don't seem to work when you go into
  // fullscreen." Traced, not guessed at: `toggleFs()` below calls `root.requestFullscreen()` —
  // `root` is the element `mountKiosk` was handed (`kiosk.html`'s `#root`), a PLAIN SIBLING of
  // whatever `applyTheme(document.documentElement, ...)` mounts a live scene INTO. `theme.js`'s
  // own `applyTheme` always calls `syncScene(rootEl, theme)` with the SAME `rootEl` it was
  // given, and `livescene.js`'s `syncScene` treats `rootEl === document.documentElement` as "the
  // whole page" and appends the scene straight onto `document.body` — a SIBLING of `#root`, not
  // a descendant of it. The Fullscreen API only paints the fullscreened element and ITS OWN
  // descendants; a sibling appended to `<body>` is excluded from that view entirely, confirmed
  // directly (`document.getElementById('root').contains(document.querySelector('.ls')) ===
  // false`) rather than assumed from the spec. `panelSurface: clear/veil` then has nothing left
  // to reveal once fullscreen hides the very layer it was supposed to show through.
  //
  // Fixed by ALSO mounting the scene where it survives fullscreen: `.kiosk` is already a real
  // descendant of `root`, already positioned (`position:fixed;inset:0`) so `.ls`'s own
  // `position:absolute;inset:0` resolves against it correctly, and already an isolated stacking
  // context so the scene's own `z-index:var(--z-world)` sorts behind `.k-stage`'s panels (200)
  // without a new host element. `data-scene-host` is `livescene.js`'s own opt-in marker (the
  // SAME mechanism `board.js`'s per-instance veil/clear mode already uses) — set once, here,
  // rather than re-checked on every theme change. The ORIGINAL `document.documentElement` mount
  // is left running too, deliberately not torn out: nothing reads `html[data-live-scene]` from
  // this file, but another page's own CSS might, and removing a working, order-independent
  // effect to save one redundant (and cheap — CSS-driven, not a second detection loop) animated
  // background is not a trade worth making under time pressure without checking every caller.
  kioskEl.setAttribute('data-scene-host', '');
  // *** ONE THEME A LOAD, AND NEVER FASTER THAN THE FLASH LIMIT (row 2.164, 2026-10-31). *** Mike: "The site always
  // loads through all of your previous themes before landing on the current one." Measured on this screen the same
  // day (dev/theme_boot_test.html): with nothing on the screen's row and High contrast on the person's, a load painted
  // Warm (the screen's row as this device last kept it -- state.js's last-known-good copy, a theme since removed),
  // then Halloween (the server's answer: nobody picked, so "Best for this device"), then High contrast (the person's
  // row, 0.3 s later). Light, dark, light: three flashes, on the screen the photosensitivity setting is for.
  //   THE GATE. On a real screen whose page already shows a saved look (theme_boot.js), nothing new is painted until
  //   the rows that decide the theme are in: the screen's row as the SERVER has it (`answered()`, state.js), and the
  //   person's row (or the answer that there is none). Then `shownTheme()` is painted once. The saved look is nearly
  //   always that answer already, so the screen changes nothing at all. A screen with no saved look (the first load
  //   on this device, or the first since this shipped) must never draw its panels unthemed, so its FIRST theme is
  //   painted at once and the gate holds the rest: at most one change, that one time. Nobody answering (a server
  //   that hangs) cannot hold it either: after `themeWaitMs` whatever is known is painted, and the screen was drawn
  //   and usable the whole time.
  //   NOT ON AN EMBED: it is a guest on somebody's page, which holds its own (theme.js `holdPageTheme`, modules.html).
  //   THE FLASH LIMIT. After that, a CHANGE of theme (a different one, not the same one again) is never painted
  //   sooner after the last change than the screen's flash limit allows (flash_limit.js `minFlashPeriodMs`: 339 ms
  //   at 3 a second); one asked for sooner waits for the gap and the latest one asked for is painted. A theme change
  //   is a change of the whole screen, the largest flash there is. No limit set: no wait (Mike's ruling, flash_limit.js).
  //   A change is a step, never animated: no transition is put on the theme's colours anywhere (checked: kiosk.css,
  //   kiosk.html), so there is nothing to slow under data-photosafe; a scene's own fade (livescene FADE_MS) is the
  //   date changing the look, and it is a fade, not a flash.
  let themeGate = null;          // { waits: Set, free, timer } while the deciding rows are still arriving
  let paintedThemeId;            // the choice painted last (undefined: only theme_boot.js's saved look, or nothing)
  let artThemeId = null;         // the theme painted now (resolved), for the Do not disturb picture (dnd_art.js, 2026-12-02)
  let paintedThemeAt = 0;
  let paintedSceneSig = null;     // (2026-11-26) the scene's own settings as last painted (syncShownTheme compares)
  let spacedThemeT = null;       // a change waiting out the flash limit's gap
  function openThemeGate() {
    if (!themeGate) return;
    clearTimeout(themeGate.timer);
    themeGate = null;
    if (!torn) applyKioskTheme(shownTheme());
  }
  function themeLayerIn(name) {
    if (!themeGate) return;
    themeGate.waits.delete(name);
    if (!themeGate.waits.size) openThemeGate();
  }
  /** 'still' when this screen or its person asks for less movement (avatarContextNow), else 'gentle'. Early in boot, before
   *  those rows exist, 'gentle': the device's own reduce-motion still applies inside the scene. */
  // (2026-11-02) ...and the screen's own "Moving theme scene" (SCENE_MOTION_KEY below), which can only make it move LESS
  // than the rules above allow, never more. Read in a try: early in boot `settings` does not exist yet.
  // *** THE SCENE'S OWN SETTINGS ARE THE PERSON'S (Mike, 2026-11-26). *** Asked whether a Pi 400 needs them per screen:
  // "Wouldn't that be taken care of by setting it to do whatever your computer can handle?" Yes: "auto" (the default) is
  // measured on each screen wherever the choice is kept. So they follow the theme's levels (LOOK_ORDER: the person first,
  // then the dashboard, the screen, the device) and are written where they came from (`lookWrite`): a screen that
  // already chose keeps its choice there, nothing anybody sees changes, and a new choice is the person's. The person's or
  // the device's "less movement" still wins over any of them. Read in a try: early in boot the levels do not exist yet.
  function sceneSetting(key) {
    try { return resolveLevel(key, levelLayers(), { from: 'person', order: LOOK_ORDER }).value; }
    catch { try { return settings.get()?.[key]; } catch { return undefined; } }
  }
  const SCENE_KEYS = [SCENE_MOTION_KEY, VILLAGE_LOOK_KEY, VILLAGE_PEOPLE_KEY, ...SCENE_WEATHER_KEYS];
  const sceneRow = () => Object.fromEntries(SCENE_KEYS.map((k) => [k, sceneSetting(k)]));
  let lightWatch = null;
  // (row 2.930) A light scene is for a screen with little to spare, so it stands still while a game is played or a call is live.
  // In a try: both are declared far below, and early in boot neither can be on.
  function lightRests() {
    try { return !!callState || gamePlaying(); } catch { return false; }
  }
  function sceneMotion() {
    let chosen = 'auto';
    try { const v = sceneSetting(SCENE_MOTION_KEY); if (SCENE_MOTIONS.includes(v)) chosen = v; } catch { chosen = 'auto'; }
    try { const a = avatarContextNow(); if (a && (a.reduceMotion || a.deviceReduced)) return 'still'; } catch { /* not resolved yet */ }
    let m = chosen;
    if (chosen === 'auto') {
      let slow = false;
      try { slow = !!readDeviceSignals().cpu?.slow; } catch { slow = false; }
      m = !slow ? 'gentle' : lightWatch?.tired() ? 'still' : 'light';
    }
    if (m === 'light' && lightRests()) return 'still';
    // (2026-12-10, Mike: per module) A panel on screen that asks the scene to hold still (scene_behind.js: by default a
    // module that redraws every frame) holds it still while it is there. Only ever LESS movement than chosen above.
    if (m !== 'still' && sceneHeldByPanel()) return 'still';
    return m;
  }
  // The panels on screen now, read through the arrangement (the dashboard's, when one holds them), each with what it asks.
  function scenePanels() {
    let a = null;
    try { a = arrNow(); } catch { return []; }
    if (!a) return [];
    const recs = [];
    try { recs.push(a.stageRec?.(), ...(a.slotRecs || []), ...(a.placedRecs || [])); } catch { /* not laid out yet */ }
    const seen = new Set();
    return recs.filter((r) => r && r.id && !seen.has(r.id) && seen.add(r.id)).map((r) => ({
      manifest: r.instance?.manifest || getManifest(r.type) || null,
      values: (() => { try { return r.state?.get?.() || {}; } catch { return {}; } })(),
      typeDefault: (() => { try { return typeDefaults(r.type) || {}; } catch { return {}; } })(),
      // A panel tucked away (a hidden tab, a stage page not showing) asks for nothing.
      shown: (() => { try { return !!r.el?.isConnected && !r.el.closest('[hidden]'); } catch { return true; } })(),
    }));
  }
  function sceneHeldByPanel() {
    try { return anyHoldsStill(scenePanels()); } catch { return false; }
  }
  // Called when what is on screen changes (renderMods) or a panel's choice does: repaint the scene only if the answer moved.
  // (row 2.930) ...asked as the whole answer now: a game or a call holds a light scene too.
  let lastSceneMoves = null;
  function syncSceneBehind() {
    const moves = sceneMotion();
    if (moves === lastSceneMoves) return;
    lastSceneMoves = moves;
    try { syncShownTheme(); } catch { /* before the theme exists */ }
  }
  // (2026-11-28) The time of day for the after-dark theme: the clock, with the Weather panel's place when there is one
  // (its real sunset), else seasons.js's fixed hours. Not the wallpaper's sky, which "Wallpaper follows the sky" may turn off.
  function nightTimeNow() {
    let lat = null, lon = null;
    try { lat = skyFollow?.state?.lat ?? null; lon = skyFollow?.state?.lon ?? null; } catch { /* before the sky */ }
    return timeOfDay(new Date(), { lat, lon });
  }
  // (seasons, 2026-10-05) `fade`: the date changed the look by itself (sky.js) - the scene fades (livescene FADE_MS).
  function applyKioskTheme(id, { fade = false } = {}) {
    // An embed lives on somebody's page, which already has a theme (its own picker, or the
    // signed-in profile's). A screen that has never picked one must not reset that to default.
    lastShownTheme = id;                     // Stage 4: what `syncShownTheme` compares against
    if (embedded && !id) return null;
    // (2026-11-28, sky.js NIGHT_THEME_FIELD) After dark, the screen's row may paint another theme. Only what is PAINTED
    // changes: `lastShownTheme` keeps the person's choice, so dawn brings it back. In a try: early in boot the row and the
    // sky do not exist yet, and then nothing is swapped.
    try { id = nightThemeFor(id, readScreen()?.[NIGHT_THEME_KEY], nightTimeNow()); } catch { /* before the screen's row */ }
    // Painted once, as `shownTheme()`, when the gate opens -- except the very first theme on a page with no saved look.
    if (themeGate) { if (!themeGate.free) return null; themeGate.free = false; }
    const gap = id !== paintedThemeId && paintedThemeId !== undefined ? minFlashPeriodMs(flashLimitNow()) : 0;
    const since = Date.now() - paintedThemeAt;
    if (gap > 0 && since < gap) {
      clearTimeout(spacedThemeT);
      spacedThemeT = setTimeout(() => { spacedThemeT = null; if (!torn) applyKioskTheme(lastShownTheme, { fade }); }, gap - since);
      return null;
    }
    clearTimeout(spacedThemeT); spacedThemeT = null;
    if (id !== paintedThemeId) { paintedThemeId = id; paintedThemeAt = Date.now(); }
    // *** A MOVING THEME STANDS STILL FOR SOMEBODY WHO ASKED FOR LESS MOVEMENT (2026-11-02). *** Found by the Goldfish
    // review of the theme-fallbacks proposal: the scenes take a `motion`, but nothing here passed one, so only the
    // DEVICE's reduce-motion stilled a live theme; the screen's or the person's "movement makes me unwell" (the same
    // context the avatars and solitaire already read) did nothing to a moving theme somebody had picked. Now both
    // scenes on a kiosk (the page's and the kiosk's own) are told. 'gentle' otherwise, so turning it off moves again.
    const motion = sceneMotion();
    lastSceneMoves = motion;                 // what is painted, so syncSceneBehind compares with this and not with an older answer
    // (2026-11-03) The scenes' own choices (the village's look and people). Read in a try: early in boot `settings` does
    // not exist yet, and the defaults are Design's.
    let sceneSettings;
    try { sceneSettings = sceneSettingsFrom(sceneRow()); } catch { sceneSettings = sceneSettingsFrom({}); }
    try { paintedSceneSig = JSON.stringify([motion, sceneSettings]); } catch { /* before the levels exist */ }
    // (row 2.930) The page's own copy of the scene is behind this screen's, where nobody sees it: under 'light' it stands still.
    const resolved = applyTheme(document.documentElement, id, { flashLimit: flashLimitNow,
      motion: motion === 'light' && !embedded ? 'still' : motion, sceneSettings });
    // (2026-12-02) The theme the Do not disturb picture is drawn for (dnd_art.js): what is painted, not the choice.
    artThemeId = resolved;
    try { dndHost?.paint(); } catch { /* declared later; not built yet */ }
    try { notifyHost?.paint(); } catch { /* declared later; not built yet */ }
    // Subtitles follow the theme's subtitle style (theme.js `--subtitles-style`). In a try: `subtitles`
    // is a later `let`, and the first theme is applied before it exists.
    try { subtitles?.restyle(); } catch (err) { console.error('kiosk: subtitles', err); }
    // The scene's own flashes (neon signs, lightning) follow the screen's flash limit, read every render.
    // (2026-10-05: `paintedTheme`, not THEMES[resolved] -- the same theme, plus what "With the seasons"
    // adds to it while it falls back, e.g. Halloween's cat on Night. See theme.js.)
    syncScene(kioskEl, paintedTheme(id), { flashLimit: flashLimitNow, fade, motion, sceneSettings });
    try { themeHasSigns = paintedTheme(id)?.scene === 'concert'; wearThemeSign(); } catch { /* before the person's rows exist */ }
    panelThemes.repaint();
    try { arr.syncPlaceMotion?.(); arr.syncPlacePaint?.(); } catch { /* before the arrangement exists */ }
    // The mixer's "sounds like: match the scene" follows the scene the screen is actually showing.
    soundScene = THEMES[resolved]?.scene || null;
    try { mixer?.setScene(soundScene); } catch (err) { console.error('kiosk: mixer scene', err); }
    return resolved;
  }
  const stageEl = root.querySelector('[data-stage]');
  const ambientEl = root.querySelector('[data-ambient]');
  const mirrorEl = root.querySelector('[data-mirror]');
  const clockEl = root.querySelector('[data-clock]');
  const controlsEl = root.querySelector('[data-controls]');
  const remoteEl = root.querySelector('[data-remote]');
  const modsEl = root.querySelector('[data-mods]');

  // WHOSE SCREEN THIS IS. Declared UP HERE rather than beside the lookup that fills it,
  // because `childCtx` exposes it as a getter and the first module mounts before that
  // lookup has even started - a `let` further down the file is still in its temporal dead
  // zone at that moment, which threw. Null until the background resolve lands, which every
  // consumer already has to handle anyway.
  let personId = null;
  // *** "PERSON KNOWN" (person_known.js, 2026-10-02): THE ONE PLACE THAT SAYS WHEN THAT ANSWER IS IN. ***
  // A getter could only say "null" -- not whether null meant "still looking" or "this screen is
  // nobody's". Panels that read the person once at mount (photos, personal videos, the wallpaper, a
  // button, a board, Wait and Go's music, YouTube's presets, the keyboard's bindings) started without
  // the person on a slow boot -- `personId` above is filled by the background lookup, which starts
  // after they mount. Yet THE SCREEN'S OWN ROW, which this file awaits before ANY panel mounts (see
  // `arr.setProfile` below; live, or the last-known-good copy offline), already names the person. So the
  // handle settles from that row, before the first panel; the background lookup settles it again (the
  // same answer changes nothing; a different one -- the screen handed to somebody between the two
  // reads -- makes every panel re-read). Retained, so a panel mounted at any time is told at once. If no
  // answer comes within `personWaitMs` the screen carries on as nobody's, and a late answer still lands.
  const personKnown = createPersonKnown({
    timeoutMs: personWaitMs,
    onSettle: (v) => { try { bus.publish(PERSON_KNOWN, v); } catch (err) { console.error('kiosk: person known', err); } },
  });

  // The output bus for this surface. Built once, shared by every module on the screen -
  // which is the whole point of it: there is ONE pair of ears, so arbitration has to happen
  // above the modules or two of them talk over each other and produce nothing.
  //
  // Channels are whatever this device actually has. `defaultChannels` omits a channel it
  // cannot provide rather than shipping a broken one, so output.js reports `no-adapter`
  // instead of a message vanishing.
  // *** THE SPEAKER ARBITER, ABOVE THE OUTPUT BUS AND ABOVE EVERY MODULE. ***
  // There is one pair of ears on this screen. A video, a game's music bed and a spoken cue
  // all reach it at once unless something coordinates them, and the coordination has to live
  // above all three - a module cannot know what else is making noise. Built before the output
  // bus because the speech channel registers with it.
  const audio = createAudioBus();
  // Music in a mood (moods.js, row 2.876): the page's, so it goes on from one game to the next. Loads nothing until a mood is asked for.
  const moodMusic = moodDoor(bus, { audio });
  // *** WHEN THIS SCREEN IS TALKING (screen_speech.js, 2026-10-04). *** The speech channel marks it; the voice
  // recorder keeps nothing heard while it talks, and the recogniser does not take its own words as a person's.
  const screenSpeech = createScreenSpeech();
  // WAS THE MENU OPEN WHEN A PAUSE / PLAY VERB ARRIVED (2026-10-02)? Subscribed HERE, before the input router
  // exists, so it hears each verb before the router does (the bus delivers in subscription order): the bar's
  // Pause / Play follows a spoken or switched pause only when the verb went to the panel -- and a pause that
  // OPENS the menu (Brick breaker's) must still count. See `notePause`. `menu` is a later const: read in a try.
  let menuOpenAtVerb = false;
  const offVerbSnap = ['pause', 'play'].map((v) => bus.subscribe(verbTopic(v), () => {
    try { menuOpenAtVerb = !!menu.isOpen(); } catch { menuOpenAtVerb = false; }
  }));

  // *** THE CAMERA ARBITER. *** One webcam, and on Linux a second open of it FAILS rather
  // than sharing - so unlike the speaker this is a strict single owner. It exists mainly to
  // protect one thing: her mirror must not go dark because a call arrived. See camera_owner.js.
  const cameraOwner = createCameraOwner();

  // *** THE MICROPHONE ARBITER. *** Same discipline as the camera and one extra reason for it:
  // two things holding a live microphone is a privacy event, not a resource conflict, and a
  // single owner is the only thing that can honestly answer "is anything listening?". Nothing
  // opens it here — it is opened by whatever acquires it, which today is a call and nothing
  // else. See mic_owner.js for why a call and a recognizer want opposite processing.
  //
  // *** THE FALLBACK PREFERENCE, FOUND MISSING 2026-09-17. *** `home.js`'s Devices tab lets a
  // caregiver set an ORDERED list of preferred microphones (mic_owner.js's whole reason for
  // being one — "for somebody whose only route to being understood runs through it, [losing
  // it] is being cut off") and writes it to per-person state. This construction used to call
  // `createMicOwner()` with no `preferred` at all — the actual bedside screen never read that
  // list, so a call here fell back to whatever `getUserMedia` picked by default, silently
  // ignoring a preference the caregiver had already configured on another device. `deviceState`
  // below is loaded the same way `markerState` already is; `preferred` is a function so it
  // reads whatever is currently loaded rather than freezing the value from before boot.
  //
  // *** AND IT WAS STILL NEVER USED, FOUND 2026-12-02 (chat note HP, row 2.408). *** The list reached this screen (the
  // suite checked that much) but nothing here ever asked the owner to CHOOSE from it, so every microphone on the screen
  // (speech, calls, Amplify) opened the browser's default whatever the Devices page said. Mike: "Why isn't it defaulting
  // to the microphone I selected for Nimrod to use?" It chooses now: when the list loads, when it changes, and once
  // after the first microphone opens (before permission a browser gives no device ids, so an earlier pick finds none).
  // A change of choice reopens speech's microphone (`reopenMic`, between utterances); a call in progress keeps its own.
  let micChoseOnce = false;
  // The Microphone value in force: this screen's row, or what this browser was last told (the call page's tester writes
  // that). An embed's row is another screen's, whose microphones are not this computer's, so there this browser goes first.
  // `settings` is declared further down: read when asked, and '' until then.
  function micValue() {
    let row = '';
    try { row = String((settings.get() || {})[MIC_KEY] || ''); } catch { row = ''; }
    const here = chosenMic();
    return embedded ? (here || row) : (row || here);
  }
  // THE BROWSER'S VOICE TYPING HEARS WITH THE CHOSEN MICROPHONE TOO (2026-12-27), as an audio track it is handed. Null
  // when nothing was chosen: then it opens its own. Never on Android: MDN's table has no support there, and a phone gives the
  // microphone to one of them at a time.
  const BROWSER_MIC = 'speech-browser';
  async function browserMicTrack() {
    try { micOwner.release(BROWSER_MIC, true); } catch { /* not held */ }
    if (/Android/i.test(navigator.userAgent || '')) return null;
    const got = await micOwner.choose();
    if (torn || !got || !['preferred', 'fallback'].includes(got.pick)) return null;
    const s = await micOwner.acquire(BROWSER_MIC, null);
    return s?.getAudioTracks?.()[0] || null;
  }
  const micOwner = createMicOwner({
    // The microphone chosen for this device first (Devices -> Microphone), then the person's list (2026-12-27, mic_choice.js).
    preferred: (have) => micLadder(micValue(), (have || []).filter((d) => d.id !== 'default' && d.id !== 'communications'),
      (deviceState?.get() || {}).microphonePreferred),
    onChosen: () => { try { speechRec?.reopenMic?.(); } catch (err) { console.error('kiosk: speech microphone', err); } },
    onChange: (st) => {
      if (micChoseOnce || !st?.listening) return;
      micChoseOnce = true;
      refreshMics({ list: () => micOwner.list() }).catch(() => {});      // the names, now that there is permission
      micOwner.choose().catch((err) => console.error('kiosk: choose a microphone', err));
    },
  });

  let output = null;
  // *** DECLARED HERE, NOT WHERE THEY ARE BUILT, AND THAT IS NOT TIDINESS. ***
  // `childCtx` below hands modules a GETTER for the aim, because the input runtime is built
  // much further down and a module mounted first would otherwise capture null forever — the
  // same reason `output` and `personId` are getters. But a getter still needs its variable to
  // be IN SCOPE when it runs: with `let runtime` declared next to where it is assigned, the
  // first overlay to mount hit the temporal dead zone and the whole kiosk failed to boot with
  // "Cannot access 'runtime' before initialization". Caught by kiosk_test going from 133
  // passing to zero, which is the useful kind of failure.
  let runtime = null;
  // *** DECLARED HERE, NOT WHERE THEY ARE ASSIGNED, AND THIS IS THE SECOND TIME. ***
  //
  // `childCtx` hands modules a `get callTransport()` that reads both of these. A getter runs
  // whenever a module reads it -- at mount, for call.js -- and the first mount happens well before the async person
  // lookup further down builds them — so with `let` sitting beside the assignment, the getter
  // hit the temporal dead zone and threw `Cannot access 'callTransport' before initialization`
  // on the very first mount. Not a null, not a warning: the whole kiosk failed to start.
  //
  // `let runtime` above did exactly this once already (the kiosk suite went 133 to 0). The
  // pattern to keep: ANYTHING A GETTER ON `childCtx` READS IS DECLARED IN THIS BLOCK. The
  // laziness is the point — a module mounted early must see the value when it arrives, not
  // capture null forever — and that only works if the binding exists from the start.
  let drive = null;
  let playSender = null;         // watching along (row 2.79, play_sync.js): built with `drive`, below
  let callTransport = null;
  // A Call panel CALLING OUT (row 2.167; modules/call.js `dial`): 'idle' | 'dialing' | 'connected', from its own word on
  // the bus (CALL_OUTGOING_TOPIC). Read by the transport's `busy` and by `onCallLive` below.
  let dialingOut = 'idle';
  let callGroup = null;          // group calls (2026-10-09; call_group.js): the group this screen's call may grow into
  // "PLAY THIS GAME TOGETHER", asked from a call (2026-10-12): the game panels that take an ask (ctx.onGameAsk).
  const gameAskSubs = new Set();
  // A call arriving at this screen with no Call panel on it (call_notice.js, 2026-10-02): the notice, the
  // call it answered (the Call module hosted over the panels until hang-up), and whether either has the scan.
  let callNotice = null;
  let callView = null;
  let callScanHeld = false;
  let cursor = null;
  let screenBar = null;          // screen_bar.js: this bar on somebody's phone, and the phone as its trackpad (row 2.795)
  const remoteGuard = embedded ? null : createRemoteGuard();   // before any module opens a camera or a microphone
  let cursorDrive = null;        // cursor_drive.js: "cursor left", "click", "scroll down" move the aim
  let markerTracker = null;
  let markerState = null;
  let deviceState = null;      // the person's ordered microphone preference — see micOwner above
  // WHAT THIS PERSON'S SIGNS SAY (sign_words.js, row 2.858): their own row, so a change from a Dial or another screen lands here. Read only
  // once something here has a sign, or somebody changes the words: most dashboards have none, and a row that is read is asked for again and
  // again. Null where there is no person's row to read (the suites' own store), and a place's signs then keep to themselves.
  let signRow = null, signPid = '', signWanted = false, signReady = null;
  function startSign() {
    if (signRow || !signWanted || !signPid || torn) return;
    signRow = createState({ url: profiles.personStateURL(signPid, SIGN_KEY), user, cacheKey: `person:${user}:${signPid}:${SIGN_KEY}`, push });
    signRow.subscribe(() => { wearThemeSign(); try { arr.syncSigns?.(); } catch { /* not up yet */ } });
    signReady = signRow.load().then(() => true, () => false).then((ok) => { if (!torn) signRow?.startPolling(); return ok; });
  }
  const personSign = makeState || !user || !profiles?.personStateURL ? null : {
    get: () => { signWanted = true; startSign(); return readSign(signRow?.get()); },
    /** False when it was not saved: nobody's screen, or no answer. */
    set: async (patch) => {
      signWanted = true; startSign();
      if (!signRow || !(await signReady) || torn) return false;
      signRow.set(patch);
      return true;
    },
    /** When what was saved has arrived (or could not be read). */
    ready: () => signReady || Promise.resolve(false),
    /** Is there a stage here to read it on? The theme's, or this dashboard's place. */
    here: () => themeHasSigns || !!arr?.signs?.(),
  };
  // THE THEME'S OWN STAGE SAYS THEM TOO (2026-12-31): only a stage that is a dashboard's place did, and with the theme picked and no place
  // the signs said NIMROD whatever was typed. The rows that change them are where the theme is changed (Mike: "wherever you're editing the
  // theme is where I would expect to go in and change the words on the sign").
  const signEdit = personSign ? signRows(personSign) : null;
  let themeHasSigns = (() => { try { return paintedTheme(paintedThemeId)?.scene === 'concert'; } catch { return false; } })();      // the first theme is painted above here
  function wearThemeSign() {
    if (!personSign) return;
    try { wearSign(kioskEl, themeHasSigns ? personSign.get() : null); } catch (err) { console.error('kiosk: the theme’s signs', err); }
  }
  wearThemeSign();
  const setSignEdit = (patch, rows = signEdit) => rows.set(patch).then((ok) => { if (!ok) output?.notify?.('The sign could not be changed just now', { source: 'sign' }); return ok; },
    (err) => { console.error('kiosk: the sign', err); return false; });
  // *** SET FIRST IN `destroy()`, AND READ AFTER EVERY AWAIT THAT BUILDS SOMETHING. ***
  //
  // The kiosk resolves its person in the background so a name lookup cannot stop the screen
  // coming up. That is right, and it means the two things the lookup builds — the person's
  // binding state and the marker tracker — are constructed AFTER a `destroy()` may already have
  // run past the lines that would have torn them down. Both then polled the server every 1500ms
  // about a screen that was gone, one more pair on every mount.
  //
  // Measured, not inferred: cycling `mountKiosk` gave 2, 4, 6 outstanding intervals over three
  // cycles. It is the same race `director.js` had, and it is a shape worth recognising —
  // *anything built after an await needs to ask whether it is still wanted.*
  let torn = false;

  // ---- THE SOUND OF THE SCREEN: master, mixer, effects, the listening cue (2026-09-30) ---------
  //
  // Built and tested on their own today (rows 2.28, 2.35, 2.36); this is where the screen constructs
  // them. The master and the mixer read the SCREEN's settings row (like a TV keeps its volume: the two
  // bedside units get swapped, and a mix saved per browser would reset on every swap -- master_volume.js
  // and mixer.js both say why). The listening cue reads the PERSON's row (it is about how that person
  // wants to be answered). Declared here with the rest of the early state, because modules reach the
  // effects through the audio bus handle below and a module can mount before the settings load.
  let master = null;             // master_volume.js: "louder"/"quieter" and the Volume row
  let mixer = null;              // mixer.js: faders and minimums on the bus, compressor/reverb on the effects
  let gameMusicWas = null;       // the screen's "Music in games", as the games were last told
  let callSound = null;          // call_sound.js: during a call, pause other sound or keep it under the voices
  let soundScene = null;         // the theme's live scene id, which "sounds like: match the scene" follows
  let lastShownTheme;            // the theme id last applied (Stage 4: a swap re-applies only on a change)
  const bootProfileId = profileId;   // the screen this kiosk booted on (Stage 4: its doc is the one held open)
  let inputsKnown = false;            // are the switches in force the person's own yet?
  const firstBoard = firstBoardKey && !embedded ? createFirstBoardKeeper({ key: firstBoardKey, user: user || '', whose: firstBoardWhose,
    now: () => profileId === bootProfileId && !pageIsOver(user), person: () => screenPersonNow(), profile: () => profileId,
    inputs: () => (inputsKnown ? runtime?.record?.() : null) || null, steps: () => { try { return chooseModeNow() === 'step'; } catch { return false; } },
    level: () => { try { return Number(audio.channelLevel('aac', { through: 'voice' })); } catch { return 1; } } }) : null;
  // Row 2.89 (screen_switch.js): a person's switch that RELOADED carried the trail and Home here. HOME is the dashboard
  // the screen started on before any switch - not the one this page happened to load - else Home after one switch would
  // be "where you are". Read once; only on a page that switches by reload (kiosk.html).
  const carriedTrail = (!embedded && reloadSwitch) ? takeTrail(profileId, { session }) : null;
  const homeProfileId = carriedTrail?.home || bootProfileId;
  let listening = null;          // listening_cue.js: the cue, the tone, the duck, the voice-game pause
  let listenSig = null;
  let offListenPerson = null;
  let personInputs = null;       // the person's own row (bindings, and the listening settings beside them)
  // *** THE EFFECTS CHAIN IS MADE ON FIRST USE, NOT AT BOOT. *** mixer_fx.js makes an AudioContext the
  // moment anything touches a channel, and applying the saved mix at boot (the talking-board compressor
  // is on by default) would make one on every screen -- an audio thread running on a Pi 400 for a chain
  // nothing on the kiosk sends sound through yet (the board speaks through the browser's voice, which no
  // effect can reach). So the chain is built when a module first asks for it (game_music.js, through
  // `audio.effects()`), and the saved mix is replayed onto it then. Until that moment the mixer's effect
  // settings are remembered in the settings row and applied to nothing, which is exactly what they did.
  let fxReal = null;
  // "Sound like it's in the room" per panel (panel_sound.js), remembered here until the chain exists and
  // replayed onto it then - choosing a room for a panel must not, by itself, start an audio context.
  const ownerRoom = new Map();
  function effects() {
    if (fxReal || torn) return fxReal;
    try { fxReal = createMixerFx(); } catch (err) { console.error('kiosk: no mixer effects', err); fxReal = null; return null; }
    try { mixer?.sync(); mixer?.setScene(soundScene); } catch (err) { console.error('kiosk: mixer effects', err); }
    for (const [owner, v] of ownerRoom) { try { fxReal.setOwnerReverb(owner, v); } catch (err) { console.error('kiosk: room sound', err); } }
    return fxReal;
  }
  audio.setOwnerReverb = (owner, v) => {
    if (!owner) return 'off';
    if (v && v !== 'off') ownerRoom.set(String(owner), v); else ownerRoom.delete(String(owner));
    return fxReal ? fxReal.setOwnerReverb(owner, v) : (v || 'off');
  };
  audio.ownerReverb = (owner) => ownerRoom.get(String(owner)) || 'off';
  const fxLazy = {
    setCompressor: (ch, on) => fxReal?.setCompressor(ch, on),
    setReverb: (ch, v) => fxReal?.setReverb(ch, v),
    setScene: (id) => fxReal?.setScene(id),
    state: () => (fxReal ? fxReal.state() : null),
    // User folders (867a7ff): an audio plugin (WAM) from the device's own folder.
    addWamFromFolder: (...a) => effects()?.addWamFromFolder(...a),
  };
  // HOW A MODULE REACHES THE EFFECTS: through the audio bus handle it is already given (`ctx.audio`),
  // so game_music.js needs one optional read and no module had to change what it passes. A missing or
  // broken chain is `null`, and the caller plays direct, as it always did.
  audio.effects = effects;

  // The listening cue, (re)attached from the person's row -- only when one of ITS settings changed, so
  // a poll that brings nothing new does not remount the cue under somebody who is mid-sentence.
  const LISTEN_KEYS = [...LISTENING_FIELDS.map((f) => f.key), 'listenDuck'];
  const reducedMotion = () => { try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; } catch { return false; } };
  function attachListen(row = {}) {
    const r = row || {};
    const sig = JSON.stringify(LISTEN_KEYS.map((k) => (k in r ? r[k] : null)));
    if (listening && sig === listenSig) return;
    try { listening?.destroy(); } catch (err) { console.error('kiosk: listening cue', err); }
    listening = null;
    listenSig = sig;
    if (torn) return;
    try {
      listening = attachListening({ bus, audio, host: kioskEl, settings: r, reducedMotion: reducedMotion() });
    } catch (err) { console.error('kiosk: listening cue', err); }
  }
  // (row 2.290, 2026-11-27) "I HAVE SOMETHING TO SAY" (wants_to_say.js): the pill the room sees while the signal is up, read
  // from the person's row at each press (how this person is waited for follows them, as the listening cue does). Once.
  let wantsToSay = null;
  try { wantsToSay = mountWantsToSay(kioskEl, { bus, settings: () => (personRow || {}) }); }
  catch (err) { console.error('kiosk: the signal', err); }

  // ---- THE VOICE: spoken commands, subtitles, amplify, a phone as a microphone (2026-09-30) ---------
  //
  // Second wiring pass (rows 2.28, 2.42; public 5263a56, 7bf59ef, 0636797). ALL OFF BY DEFAULT, and all
  // read off the PERSON's row (the one their bindings and listening settings already live in): how
  // somebody wants to be heard and shown follows them to any screen. A screen with no person (an
  // embed, signed out, not handed to anybody) has no row, so every one of these stays off there.
  //
  // *** NOTHING OPENS A MICROPHONE BY DEFAULT. *** The recogniser is made only when the row says
  // `speechOn` (or `subtitlesOn`, which needs the room's words written down), and only by the engine
  // the row names - 'local' by default: the ranked recogniser (speech_engines.js), which opens no
  // microphone until a speech service on this machine (web/speech_service) answers, and until then the
  // screen says "no recogniser on this screen" instead of listening somewhere else. kiosk_test proves no
  // getUserMedia and no recogniser start without the setting.
  let speech = null;             // attachSpeech's handle while a recogniser is running, else null
  let speechRec = null;          // the recogniser itself (the ranked one has a status and captions)
  let speechOffs = [];           // its status / caption subscriptions
  let onlineCap = null;          // subtitles' online route, only when a row chose it
  let speechSig = null;
  const heardFns = new Set();    // "Test the microphones" shows the last words heard while it is open; kept nowhere
  let speechStatus = 'off';      // off | no-local | no-browser | no-mic | no-net | blocked | listening | subtitles-only | elsewhere
  let voiceLock = null;          // (note HZ 1) this computer's one listening page (voice_lock.js), made when speech is first wanted
  let speechWantRow = null;      // the person's row speech was last asked to run with, started when the lock is granted
  let offPersonLook = null;      // an embedded screen's watch on the person's main look (`personLook`)
  let offEmbedVoice = null;      // (note HZ 1) an embedded screen's watch on the person's row, for voice only
  let missStore = null;          // speech_misses.js, only while `speechMissLog` is on
  let offMissSchedule = null;
  let subtitles = null;          // subtitles.js: built once (the output bus taps it), a mode off by default
  let subLearn = null;           // subtitle learning: corrections, and what they teach (subtitle_learning.js)
  let amplifier = null;          // amplify.js: built once (inert until the row turns it on)
  let ampSig = null;
  let subsSig = null;
  let phoneRx = null;            // phone_mic.js: the screen's half, once the drive socket exists
  let micPill = null;            // "Microphone on: <phone>" -- NO SETTING HIDES IT (see where it is mounted)
  let outputRow = null;          // what the person chose on the Notifications page
  let personRow = null;          // the person's row as last seen; null = no person row on this screen
  // *** WHERE THE PERSON IS, ONCE FOR THE WHOLE SITE (row 2.814; my_place.js). *** On `choiceRow`, like the other choices that are a
  // person's own. Written only once this screen knows whose it is, so a place does not land on the wrong row. Made this early because
  // a person's row can arrive while the rest of the screen is still being put together, and it is told.
  const myPlace = createMyPlace({
    row: () => choiceRow(),
    ready: () => (embedded ? !personHost?.personId || !!embedPerson : personKnown.get().settled && (!personKnown.get().personId || !!personRow)),
    search: findGivenPlace,
  });
  // A Weather panel on another of this person's dashboards may already have been told. Looked for when a panel wants a place.
  async function findGivenPlace() {
    const pid = screenPersonNow();
    for (const d of (await profiles.list(pid || undefined)) || []) {
      const got = d.id === profileId ? arr.profile() : await profiles.get(d.id);
      for (const m of (got?.modules || []).filter((x) => x.type === 'weather')) {
        const key = m.stateKey || m.id;
        const st = makeState ? makeState(key, {}, d.id) : createState({ url: profiles.stateURL(d.id, key), user });
        try {
          await st.load?.();
          const s = st.get?.() || {}, text = String(s.place || '').trim();
          const at = text && (s.chosenPlace?.query === text ? s.chosenPlace : typedPosition(text));
          if (at) return at;
        } finally { try { st.destroy?.(); } catch { /* gone */ } }
      }
    }
    return null;
  }
  let onVoiceChange = null;      // the menu's refresh, once the menu exists (it is built further down)
  let voicePrints = null;        // who is set up on this computer (row 2.56): [{ person, name }], null = not asked yet
  let enrolment = null;          // a voice being set up right now (voice_id.js), and its panel
  let enrolPanel = null;
  // ---- VOICE RECORDING FOR TRAINING, AND THE INTERCOM (row 2.44; wired 2026-09-30) ---------------------
  // Built as pieces in bbd206a; constructed here. Both OFF for everybody: recording keeps nothing unless
  // the person's row says `voiceRecording: true` AND a ranked recogniser is running (it opens no
  // microphone of its own), and the intercom admits nobody until somebody is on the person's approved
  // list (`intercomAllowed`, edited on the home page's Remote tab). Each says so on the screen whenever
  // it is live, and NO SETTING HIDES EITHER NOTICE (voice_recording.js / intercom.js headers).
  let voiceStore = null;         // the pair store (this browser's IndexedDB; memory if there is none)
  let voiceRec = null;           // the recorder: follows the person's row and the running recogniser
  let recPill = null;            // "Recording voice for training"
  // *** SHOWN ONCE IT IS SAVED (2026-12-30, access_save.js). *** Three rows about a person say what they are set to only when
  // the site has it: voice recording, "This is a kid", and the words the games may use. The row's own hint says "Saving…"
  // or why not. TURNING RECORDING OFF STOPS IT HERE AT THE PRESS, whatever the site answers: FOR going on until it is saved,
  // the row still says On; AGAINST, and it decides it, somebody asked not to be recorded. So a refusal leaves the row On,
  // since their other screens still record, and this one stopped, and says both.
  const WAITED_ROWS = new Set(['voiceRecording', ...PERSON_WORD_FIELDS.map((f) => f.key)]);
  const waitedSaid = new Map();
  let waitedBusy = false;
  const waitedField = (f) => (waitedSaid.has(f?.key) ? { ...f, status: waitedSaid.get(f.key) } : f);
  function recordingPaused(on) {
    if (!voiceRec || (voiceRec.state().held || []).includes('turned-off-here') === on) return;
    try { voiceRec.hold('turned-off-here', on); } catch (err) { console.error('kiosk: voice recording hold', err); }
  }
  let intercomRx = null;         // the room's half of the intercom, once the drive socket exists
  let intercomCaller = null;     // (note IB 2) this screen asking another person for the intercom, once its person is known
  let intercomNote = null;       // "Intercom opening / open: <name>", with End
  let checkInRx = null;          // the room's half of the silent check-in (checkin.js), once the drive socket exists
  let connCheck = null;          // the screen's half of "Check it works" (call_check.js, row 2.167), the same way
  let dndHost = null;            // Do not disturb on this screen (dnd_host.js, note HI 2), once the screen's person is known
  let answerWatch = null;        // the answers to what was asked from this browser (ask_light.js)
  let dndViewer = '';            // ...and that person (row 2.456: a call during their Do not disturb is sound only)
  // (2026-12-17, status_light.js) the light beside this screen that shows its person's emergency, call or Do not disturb,
  // through the Home Assistant bridge on this computer. Made with Do not disturb (startDnd), once the person is known;
  // with no bridge here it never sends anything.
  let statusLight = null;
  // (2026-12-27, light_cues.js) the lights ticked for this screen that follow the background, a game, the time of day or a
  // notification. Made once the screen is up; with no bridge here nothing is made, sent or offered.
  let lightCues = null, cueLights = [];
  let notifyHost = null;         // what waits in this screen's person's mailbox (notify_host.js, notifications step 1)
  let notifyStop = null;         // ...its pop-up and corner notices as a stop in the switch lap (notify_stop.js, 2026-12-02)
  let notifyCameFrom = null;     // the stop before the notices, where focus goes back to when they go
  let checkInNote = null;        // "<name> is checking in (sound and picture)", with End - NO SETTING HIDES IT
  let seeAskNote = null;         // "<name> would like to see this screen" - Allow / Not now, gone by itself (see_ask.js)
  let statusIcons = null;        // status icons (2026-10-14, status_icons.js): what sees, hears, sends or controls
  let callSign = null;           // "On a call with <name>. They can hear and see this room." (call_sign.js) - NO SETTING HIDES IT
  let statusStrip = null;        // ...and its strip, the first row of the notice column
  const lentNow = new Map();     // what this screen lent on a call: `${session}|${what}` -> { until } (drive.js lend-state)
  // A CALL AND THE ROOM (2026-09-30). The call transport reports a call going live and ending (its
  // `onLive`), and the screen does two things with it:
  //   * VOICE RECORDING IS HELD for the whole live call, for the intercom's reason: the recogniser would
  //     hear the caller through the speaker. Its own reason ('call'), so an intercom and a call cannot
  //     release each other's hold.
  //   * AN OPEN INTERCOM GIVES THE ROOM TO AN ANSWERED CALL, and its phone is told why ('call'). A call
  //     only RINGING leaves it alone - the room can still decline and carry on talking.
  // And a NEW call while an intercom is open is refused as busy only if the person's row chose 'busy'
  // (intercom.js `callDuringIntercom`; the default 'ring' is argued there). Function declarations, so
  // the transport's getter can name them before this line runs; they only ever run on a call.
  function onCallLive(on) {
    try { voiceRec?.hold('call', !!on); } catch (err) { console.error('kiosk: voice recording hold', err); }
    try { quiet?.refresh(); } catch (err) { console.error('kiosk: quiet hours', err); }   // a call lifts quiet hours at once
    if (on) { try { intercomRx?.endAll('call'); } catch (err) { console.error('kiosk: intercom', err); } }
    // ...and a quiet check-in gives way to an answered call too (checkin.js: the room is awake and talking).
    if (on) { try { checkInRx?.endAll('call'); } catch (err) { console.error('kiosk: check-in', err); } }
    // Status icons: what was lent on a call ends with it (an "always" is a real grant from then on, not a lend).
    if (!on) lentNow.clear();
    try { statusIcons?.poke(); } catch { /* not built yet */ }
    try { statusLight?.set('call', !!on); } catch (err) { console.error('kiosk: status light', err); }
  }
  // *** THE CALL TRANSPORT — the reason the Call panel could never ring. ***
  //
  // `modules/call.js` has always read `ctx.callTransport` and nothing ever supplied one,
  // so the panel mounted, showed its idle state and waited forever. It is built LAZILY
  // from the drive socket, because that socket is opened during the async person lookup
  // below and a module mounted before it resolved would otherwise capture null for good —
  // the same reason `personId` and `output` are getters. (2026-10-02: the screen also builds it
  // as soon as the socket attaches, for the incoming-call notice - see `attachCallNotice`.)
  //
  // ONE SOCKET, NOT TWO. Signalling rides the connection this screen already has: it is
  // already authenticated, it already knows which two devices belong to one person, and
  // it already reconnects on facility wifi. A second socket would be a second thing to
  // get all three of those right.
  function callTransportNow() {
    if (!callTransport && drive) {
      // group calls (2026-10-09; call_group.js): more people joining this screen's call - a connection each, straight
      // to them, set up over this same socket. It sends what the call sends; null on an older link (no group calls).
      try {
        callGroup = createCallGroup({
          link: drive, role: 'screen', ready: false, config: (settings.get() || {}).call || {},
          getTracks: () => { try { return callTransport?.sending?.() || []; } catch { return []; } },
          onLog: (...a) => console.debug('call group:', ...a),
        });
      } catch (err) { console.error('kiosk: call group', err); callGroup = null; }
      callTransport = createCallTransport({
        group: callGroup,
        link: drive,
        role: 'screen',              // the screen's own socket answers; a Call panel places calls on its own (`dialOut`)
        // ICE comes from the person's own settings when they have any, and falls back to
        // public STUN. NO TURN RELAY IS CONFIGURED and there is no UI to add one yet —
        // so a call works wherever a direct path exists and fails honestly where it does
        // not. See call_transport.js for why that is the right default rather than a gap.
        config: (settings.get() || {}).call || {},
        onLog: (...a) => console.debug('call:', ...a),
        // A NEW call while an intercom is open: refused as busy only if the person's row chose that
        // (intercom.js `callDuringIntercom`, default 'ring' - argued there).
        // ...and while a Call panel here is CALLING OUT (row 2.167): refused as busy, never rung over that call.
        busy: () => callRefusedForIntercom() || dialingOut !== 'idle',
      });
      // A call going live (answered) or ending: voice recording holds for it, and an open intercom
      // gives the room to it. See `onCallLive`.
      callTransport.onLive((on) => onCallLive(on));
    }
    return callTransport;
  }
  function callRefusedForIntercom() {
    try {
      return (intercomRx?.sessions?.() || []).some((x) => x.phase !== 'asking')     // one only ringing keeps no call out
        && intercomOptionsFrom(personRow || {}).callDuringIntercom === 'busy';
    } catch { return false; }
  }
  // ---- THE FLASH LIMIT (rows 2.43/2.48; flash_limit.js) -------------------------------------------------
  // The screen's row and the person's row (the stricter wins), with the starting-defaults layer on THIS
  // device filling only what nobody chose. A module reads it as `ctx.flashLimitPerSecond` (a getter, so a
  // changed setting is followed); automation's slow wave and the live scene read it every tick.
  // `screenRowNow` is a stand-in until the screen's settings row exists (it is built further down): a
  // reader that runs before then gets the default (no limit, unless the starting-defaults layer set one;
  // flash_limit.js, 8a89e31) - never a ReferenceError from a `const` not reached.
  let screenRowNow = () => ({});
  // The starting-defaults layer, read ONCE, on first use (flashLimitNow can run every frame; this parses
  // a record out of storage). A layer applied on another page of this device lands at the next boot.
  let startingStore = null;
  function startingLayer() {
    if (!startingStore) {
      try { startingStore = createDeviceStore(storage ? { storage } : {}); } catch { return {}; }
    }
    try { return startingStore.layer() || {}; } catch { return {}; }
  }
  function flashLimitNow() {
    try { return flashLimitFrom([screenRowNow() || {}, personRow || {}], startingLayer()); }
    catch { return FLASH_LIMIT_DEFAULT; }
  }
  // THE AVATARS' CONTEXT (avatar_display.js `avatarMotionContext`), read fresh at every draw: the screen's
  // row, the person's, the starting-defaults layer, and WHO THIS SCREEN IS FOR (`viewerId` -- without it
  // every face, the person's own included, counts as "somebody else's" for OTHERS_AVATAR_FIELDS). The who
  // page's cache and a call panel's (`ctx.avatarContext`) both read this one function, so a changed row
  // reaches every face on the screen. Before the screen's row exists it reads as empty, never a throw.
  function avatarContextNow() {
    try {
      return avatarMotionContext({ screen: screenRowNow() || {}, viewer: personRow || {}, layer: startingLayer(),
        flashLimit: flashLimitNow, viewerId: personId });
    } catch { return avatarMotionContext({ viewerId: personId }); }
  }
  // THE PERSON'S MUSIC FAVOURITES AS SPOKEN ROUTES (music_favourites.js): "computer please play <name>".
  // Their routes join input_speech's own when speech attaches; their actions are registered and their
  // bindings added at runtime (never written into the person's bindings record).
  let musicFavs = null;
  const playlistsNow = () => { try { return musicFavs?.list?.() || []; } catch { return []; } };      // the bar's Music (music_section.js)
  let myThemes = null;   // the person's own themes (watchOwnThemes)
  let musicRoutes = {};
  let offMusicActions = null;
  // ROW 2.34: THE PERSON'S DASHBOARDS AS SPOKEN ROUTES ("go to <name>"), and the ready-made ones ("go to my
  // room"), added the same way as the music favourites -- see `applyDashboards`.
  let dashRoutes = {};
  let offDashActions = null;
  let lastDashList = [];
  const SILENT_INPUT = { down() {}, up() {} };   // subtitles-only: the room is heard, nothing is pressed
  // `subtitlesRoute` is here too: the online captioner starts and stops with the recogniser.
  // The person's own voice model (voice_model.js): its switch and port change where "this screen" listens.
  // (Its folder is the speech service's own, `--my-voice`, not a setting here.)
  // Who is talking (voice_id.js, row 2.56): its two keys are sent to the speech program when the recogniser connects.
  // The microphone in the corner is drawn from the same words as the Voice section's status row (`voiceStatusItem`).
  let voiceMark = null;
  // Its button when the speech program here has stopped (nimrod_helper.js HELPER_START_LINK). 'starting' until it answers; it takes about
  // ten seconds to load, so after thirty it says to look in the Start menu. The recogniser keeps trying by itself.
  let helperStart = '';
  function startHelper() {
    helperStart = 'starting';
    try { const a = document.createElement('a'); a.href = HELPER_START_LINK; a.click(); } catch (err) { console.error('kiosk: starting the helper', err); }
    paintVoiceMark();
    setTimeout(() => { if (helperStart === 'starting') { helperStart = 'late'; paintVoiceMark(); } }, 30000);
  }
  function helperFix(line) {
    let seen = false;
    try {
      if (speechStatus === 'listening' && (speechRec?.status?.()?.engines || []).some((e) => e.slot === 'local' && e.state === 'ready')) localStorage.setItem(HELPER_SEEN_KEY, '1');
      seen = localStorage.getItem(HELPER_SEEN_KEY) === '1';
    } catch { seen = false; }
    if (speechStatus === 'listening') helperStart = '';
    if (!/no speech program is running on this computer/.test(line) || !canStartHelper({ seen })) return null;
    return { label: helperStart === 'starting' ? 'Starting…' : 'Start it again', run: startHelper };
  }
  function paintVoiceMark() {
    if (torn || (embedded && !realRow)) return;
    const r = menuPersonRow() || {};
    const live = !!statusStrip && !!statusIcons?.isOn('listening');      // subtitles hear the room too
    const on = (speechSwitchFrom(r).on || live) && speechStatus !== 'off';
    micPageShown?.draw();
    if (!voiceMark) {
      if (!on && !live) return;
      voiceMark = mountVoiceMark(kioskEl, { strip: statusStrip?.slot('listening') || null, onOpen: () => bus.publish(SYSTEM_TOPICS.settings, { row: 'voice-status', open: true }) });
    }
    // Said plainly on the screen itself: somebody reads it off a screen nobody can log in to.
    const line = (on ? voiceStatusItem()?.label || '' : '').replace(/^Not listening( yet)?: /, 'Nothing is listening on this device$1: ');
    const fix = helperFix(line);
    voiceMark.set({ line: fix && helperStart === 'late' ? `${line}. If it does not start, open “Start the Nimrod helper” in the Start menu` : line, fix, show: markChoice(r), live,
      state: !on ? 'off' : speechStatus === 'elsewhere' ? 'quiet' : /^(?:Listening for|Writing down) (?!.*, but )/.test(line) ? 'listening' : 'trouble' });
  }
  // What the microphone's own page says and offers (voice_mark.js `micPage`): the status row's words, then only what may fix them.
  let micPageShown = null, micPageAlone = false;      // alone: opened by a press on the microphone, so its Back is out of the menu, not into all of it
  function micPageNow() {
    const it = voiceStatusItem(), line = it?.label || 'Spoken commands are off', on = speechSwitchFrom(menuPersonRow() || {}).on;
    let st = null;
    try { st = speechRec?.status?.() || null; } catch { st = null; }
    const go = (id, label, hint = '') => ({ id, label, hint, run: () => { const v = menuView(); v.closePage?.(); v.openRow(id); } });
    const fix = helperFix(line), deaf = speechStatus === 'no-mic' || ['silent', 'nothing'].includes(st?.hearing);
    const other = !!st?.late || (st?.engines || []).some((e) => e.slot !== 'local' && e.state !== 'ready');
    return { line, hint: it?.hint || '', rows: [
      ...(fix ? [{ id: 'start', label: fix.label, hint: 'the program that writes down what is said', run: fix.run }] : []),
      ...(deaf ? [{ id: 'mic-test', label: 'Test the microphones', hint: 'see which one hears you, and use it', run: () => openMicChooser() }] : []),
      ...(other || speechStatus === 'no-local' ? [go('set:speechEngine', 'Choose what writes down what is said', 'this computer, or another one')] : []),
      ...noSpeechProgramItems().map((x) => (x.page ? go(x.id, x.label, x.hint) : x)),
      { id: 'speech-on', label: on ? 'Turn spoken commands off' : 'Turn spoken commands on', run: () => { try { menuPerson()?.set?.({ speechOn: !on }); } catch (err) { console.error('kiosk: spoken commands', err); } } },
      go('set:speechOn', 'All the voice settings'),
    ] };
  }
  const SPEECH_KEYS = [...SPEECH_ON_FIELDS, ...SPEECH_FIELDS, ...SPEECH_PASS_FIELDS, ...MISS_FIELDS, ...VOICE_ID_FIELDS]
    .map((f) => f.key).concat('subtitlesRoute', 'voiceModelOn', 'voiceModelPort');
  const AMP_KEYS = AMPLIFY_FIELDS.map((f) => f.key);
  // subtitle learning: its keys ride with the subtitles' own.
  const SUBS_KEYS = [...SUBTITLES_FIELDS, ...SUBTITLE_LEARNING_FIELDS].map((f) => f.key);
  // The keys whose change adds or removes rows in the Voice section without restarting speech.
  // (2026-10-14: `screenPeople` too - a tick there brings the intercom's and the quiet check-in's rows.)
  const REC_MENU_KEYS = ['voiceRecording', 'intercomAllowed', 'screenPeople'];
  let recMenuSig = null;
  const sigOf = (r, keys) => JSON.stringify(keys.map((k) => (r && k in r ? r[k] : null)));

  function stopSpeech() {
    for (const off of speechOffs) { try { off(); } catch { /* gone */ } }
    speechOffs = [];
    // The recorder lets go of the recogniser first (it saves what it has already heard whole).
    try { voiceRec?.detach(); } catch (err) { console.error('kiosk: voice recording', err); }
    try { subLearn?.detach(); } catch (err) { console.error('kiosk: subtitle learning', err); }
    // A voice being set up stops with the recogniser it was talking through (nothing is saved; its panel says so).
    try { enrolment?.cancel(); } catch { /* already over */ }
    try { speech?.destroy(); } catch (err) { console.error('kiosk: speech', err); }
    speech = null;
    speechActs = false;
    speechRec = null;
    try { micOwner.release(BROWSER_MIC); } catch { /* not held */ }
    try { onlineCap?.stop(); } catch { /* already stopped */ }
    onlineCap = null;
    try { offMissSchedule?.(); } catch { /* already stopped */ }
    offMissSchedule = null;
    missStore = null;
  }
  // *** WHAT A HELD BUTTON SAYS (row 2.806, hold_to_talk.js). *** The spoken commands' own layer when it is attached. A phone has
  // usually never turned that on, so else one of the same kind with no microphone of its own, made at the first press.
  let speechActs = false;           // the layer attached above takes commands (not subtitles only)
  let heldSpeech = null, heldSig = '';
  const announced = new Map();      // who is waiting for words, or can be asked: told to a layer made later (`already`)
  const announcedNow = () => [...announced.values()];
  const offsAnnounced = [SPEECH_GRAMMAR_TOPIC, SPEECH_ASK_TARGET_TOPIC].map((topic) => bus.subscribe(topic, (p) => {
      if (!p || typeof p !== 'object') return;
      const key = `${topic}|${p.instanceId || `@${p.source || ''}`}`;
      announced.delete(key);
      if (p.open !== false) announced.set(key, { topic, payload: p });
    }));
  const NO_MICROPHONE = { start() {}, stop() {}, running: false, canDictate: true };
  function dropHeld() { try { heldSpeech?.destroy(); } catch { /* gone */ } heldSpeech = null; }
  function heldLayer() {
    if (speech && speechActs) return speech;
    if (heldSpeech && heldSig === speechSig) return heldSpeech;
    dropHeld();
    if (!runtime) return null;
    heldSig = speechSig;
    heldSpeech = attachSpeech(runtime.input, {
      recognizer: NO_MICROPHONE, ...speechOptionsFrom(menuPersonRow() || {}), routes: { ...ROUTES, ...musicRoutes, ...dashRoutes },
      scoped: focusedVoice, choose: (text) => pressSpoken(text, spokenGames()), already: announcedNow,
      playAs: () => ({ ...playAs.vocabulary(), modules: voiceOpen.modules() }), output, bus,
    });
    return heldSpeech;
  }
  function hearHeld(text) {
    const h = heldLayer()?.hear(text) || null;
    touchOpen();
    // A question, and no command: into the bar's Ask window, for a press on Ask (row 2.910). With a Nimrod AI panel on show, that has had it.
    const flag = document.documentElement.dataset[COMMENT_FLAG];
    if ((flag === 'on' || flag === 'ask') && holdNote(text, h) === HOLD_WORDS.unknown(text) && soundsAsked(text)) {
      window.dispatchEvent(new CustomEvent(COMMENT_OPEN, { detail: { words: text } }));
      return { ...h, say: HOLD_WORDS.asked };
    }
    // Talking on without the button needs the screen to be listening.
    return h?.route === 'conversation-on' && !(speech && speechActs) ? { ...h, say: HOLD_WORDS.needsListening } : h;
  }
  // THE FOCUSED MODULE'S OWN SPOKEN COMMANDS (87bcd41, wired 2026-10-02): its manifest's `voice`, as a
  // table of only the verbs it answers (input_speech.js `moduleVoiceTable`). Read at the moment
  // something is heard, so focus moving needs no restart of the recogniser.
  const focusedVoice = () => {
    let own = null;
    try {
      const m = runtime?.router?.focused?.();
      // (row 2.894) Something built with a Stop of its own: "stop" is that one there, where it means Pause everywhere else.
      const built = m ? ownVerbsOf(m.id) : null;
      own = m ? moduleVoiceTable({ ...getManifest(m.type)?.voice, ...(built?.stop ? { stop: 'stop' } : {}) }, { verbs: [...verbsFor(m.type), ...Object.keys(built || {})] }) : null;
    } catch { own = null; }
    // voice open (2026-10-12): while a module opened by voice shows, "go back", "back to the pictures" and the rest close
    // it (voice_open.js VOICE_BACK_PHRASES, each the `close` verb). Declared further down: read when heard.
    let back = null;
    try { back = voiceOpen?.backTable?.() || null; } catch { back = null; }
    return back ? { ...(own || {}), ...back } : own;
  };
  // *** OPEN LISTENING (Mike, 2026-11-06, row 2.228; input_speech.js SPEECH_DEFAULTS.openMs argues it). *** While the
  // focused panel is a lesson or a game (the catalog's "practice" group, answering spoken verbs) and somebody pressed or
  // gave a command within the person's time, its commands work without the wake phrase. Read when something is heard.
  let openMs = 0;                 // the person's time, set when speech is attached; 0: off
  let openTouched = -Infinity;    // the last press or command
  const touchOpen = () => { openTouched = Date.now(); };
  const listensOpen = (type) => {
    const c = MODULE_CATALOG.find((x) => x && x.type === type);
    let verbs = [];
    try { verbs = verbsFor(type) || []; } catch { verbs = []; }
    return !!c && c.group === 'practice' && verbs.length > 0;
  };
  const openListenNow = () => {
    if (!(openMs > 0) || Date.now() - openTouched > openMs) return false;
    let m = null;
    try { m = runtime?.router?.focused?.() || null; } catch { m = null; }
    return !!m && listensOpen(m.type);
  };
  // The panels whose drawn choices may be said by their own words (row 2.797): a game that says it is being played, and a lesson
  // or a game that is all there is to see (its Start and Next, before and after play). Beside other panels, only while played.
  const spokenGames = () => {
    try {
      const over = voiceOpen.rec();
      if (over && voiceOpen.current()?.place === 'full') return listensOpen(over.type) ? [over.el] : [];
      return [over, ...menuPanelRecs()].filter((r) => r && (barGames.has(r.id) || (listensOpen(r.type) && panelFillsScreen(r.id)))).map((r) => r.el);
    } catch { return []; }
  };
  // *** THE ACCOUNT'S SPEECH CHECKER (Mike, 2026-12-10; speech_engines.js `withAccountChecker` has the rule). *** One
  // computer, named once for the whole login, checks what every room's screen hears. The account's row (a state handle,
  // kept current by the push) and which screen this is (GET /api/screens `this`: only a screen with its own key has
  // one; a signed-in browser has none and keeps its person's own settings). Null on a local backend, an embed or a
  // signed-out page: no account row there, and speech is exactly as before.
  let speechChecker = null;
  let offChecker = null;
  let checkerScreens = { list: [], me: null, canChange: false, loaded: false };
  let accountDevices = null;            // (row 2.913) the account's Dial and buttons (device_page.js); null: not known
  const devicesUsed = new Set();        // ...and one used on this screen just now, whatever the list says
  const checkerRowNow = () => { try { return speechChecker?.get?.() || null; } catch { return null; } };
  function openSpeechChecker() {
    if (speechChecker || torn || (embedded ? !realRow : makeState) || !profiles?.speechCheckerURL) return;
    try {
      speechChecker = createState({ url: profiles.speechCheckerURL(), user, cacheKey: `account:${user}:speech-checker`, push });
      offChecker = speechChecker.subscribe?.(() => {
        if (torn) return;
        if (menuPersonRow()) syncSpeech(menuPersonRow());
        try { menu.refresh(); } catch { /* no menu yet */ }
      }) || null;
      speechChecker.load?.().catch?.(() => {});
      speechChecker.startPolling?.();
    } catch (err) { console.error('kiosk: speech checker', err); speechChecker = null; }
    refreshCheckerScreens();
  }
  // The account's screens for the checker's ticks: browser screens only (a device that carries its own few modules,
  // the Core Ink, has no microphone and nothing to tick). `me` is found in the WHOLE list.
  async function refreshCheckerScreens() {
    if (!profiles?.screens || torn) return;
    try {
      const d = await profiles.screens();
      const all = Array.isArray(d?.screens) ? d.screens.filter((s) => s && typeof s.id === 'string' && s.id) : [];
      accountDevices = deviceKinds(Array.isArray(d?.screens) ? all : null);
      const list = all.filter((s) => s.any_module === true || !(Array.isArray(s.can_show) && s.can_show.length));
      checkerScreens = { list, me: all.find((s) => s.this === true)?.id || null, canChange: d?.can_change !== false, loaded: true };
    } catch { checkerScreens = { ...checkerScreens, loaded: true }; }
    if (torn) return;
    if (menuPersonRow()) syncSpeech(menuPersonRow());
    try { menu.refresh(); } catch { /* no menu yet */ }
  }

  // (Re)attach speech from the person's row -- only when one of ITS settings changed, so a poll that
  // brings nothing new never restarts a recogniser under somebody who is mid-sentence.
  // (2026-12-10) The row is the person's with the account's speech checker applied (above), so a checker set or a
  // screen unticked is "one of its settings changed" too.
  function syncSpeech(row) {
    const r = withAccountChecker(row || {}, checkerRowNow(), checkerScreens.me);
    const sw = speechSwitchFrom(r);
    const subsOn = r.subtitlesOn === true;
    const want = sw.on || subsOn;
    const sig = JSON.stringify([want, !!runtime, torn, sigOf(r, SPEECH_KEYS),
      favouritesSignature(musicFavs?.list?.() || []), dashboardsSignature(dashRoutes)]);
    if (sig === speechSig) return;
    speechSig = sig;
    stopSpeech();
    speechStatus = 'off';
    if (torn || !want || !runtime) { speechWantRow = null; try { voiceLock?.want(false); } catch { /* none */ } onVoiceChange?.(); return; }
    // *** ONE NIMROD PAGE LISTENS ON A COMPUTER (note HZ 1, voice_lock.js). *** Home and the Modules page listen too now,
    // so a kiosk tab and a Home tab would both act on one sentence. This page listens while it holds the computer's voice
    // lock; a screen alone on its computer (a Pi) holds it at once and listens exactly as before.
    speechWantRow = r;
    if (!voiceLock) {
      try {
        voiceLock = createVoiceLock({
          onGrant: () => { if (!torn && speechWantRow && !speech) startSpeechNow(speechWantRow); },
          onLose: () => { stopSpeech(); speechStatus = 'elsewhere'; onVoiceChange?.(); },
        });
      } catch (err) { console.error('kiosk: voice lock', err); voiceLock = null; }
    }
    if (!voiceLock) { startSpeechNow(r); return; }
    if (voiceLock.holding()) { startSpeechNow(r); return; }
    voiceLock.want(true);
    // Granted at once when no other page has it (the usual case). Still waiting a moment later: another page is listening.
    setTimeout(() => {
      if (torn || speechWantRow !== r || speech || voiceLock?.holding()) return;
      speechStatus = 'elsewhere';
      onVoiceChange?.();
    }, 1000);
    onVoiceChange?.();
  }
  // *** WHAT DID THEY MEAN, ASKED OF THE PERSON'S OWN AI (spoken_meaning.js; Mike, 2026-12-31). *** Only one that is THEIRS: the AI
  // program they chose on this device (nimrod_ai.js), or the account's Claude WITH ITS OWN KEY SAVED. Never a Claude somebody else
  // lends (`shared`): that spends their money on a sentence they never heard. No AI: null, and the screen asks to hear it again.
  // "Has it a key" is asked once and kept for ten minutes, so a key saved today is used without a reload.
  let voiceAI = null;            // { at, ai, which } the last answer, null `ai` for none
  async function myVoiceAI(which) {
    if (voiceAI && voiceAI.which === which && Date.now() - voiceAI.at < 10 * 60 * 1000) return voiceAI.ai;
    let ai = null;
    try {
      if (makeVoiceAI) ai = await makeVoiceAI(which);
      else if (!makeState || realRow) {
        const m = await import('./nimrod_ai.js');
        let chosen = null;
        try { chosen = globalThis.localStorage?.getItem(m.AI_BACKEND_KEY) || null; } catch { chosen = null; }
        if (which !== 'any' && !freeAI(chosen)) ai = null;
        else if (chosen && chosen !== 'claude') ai = m.deviceAI({ user });
        else {
          const claude = m.accountAI({ user });
          const st = await claude.status();
          ai = st.ok && st.status?.key_set ? claude : null;
        }
      }
    } catch (err) { console.error('kiosk: the AI for spoken commands', err); ai = null; }
    voiceAI = { at: Date.now(), ai, which };
    return ai;
  }
  const understandWith = (r) => (mayAskMyAI(r) ? async (said, table) => { const ai = await myVoiceAI(mayAskMyAI(r)); return ai && !torn ? askAI(ai, said, table) : null; } : null);
  function startSpeechNow(r) {
    const sw = speechSwitchFrom(r);
    const subsOn = r.subtitlesOn === true;
    stopSpeech();
    speechStatus = 'off';
    let rec = null;
    const routes = { ...ROUTES, ...musicRoutes, ...dashRoutes };
    try {
      const wakes = speechOptionsFrom(r).wake;
      rec = makeRecognizer({ engine: sw.engine, lang: 'en-US', values: r, micOwner, browserMic: browserMicTrack,
                             phoneStreams: () => phoneRx?.streams?.() || [],
                             // Subtitles-only has no commands, so every sure guess is as good as any.
                             actsOn: sw.on ? (t) => meansSomething(t, wakes, PHRASES, routes, focusedVoice()) : null,
                             // A wake-phrase detector (speechWakeUrl, 82d97a4) opens the listening window
                             // the moment it hears the phrase.
                             wakeSays: sw.on ? (wakes[0] || null) : null,
                             // The wake phrases' spelling, so a name ("Cici please") is written as the person wrote
                             // it and the phrase matches (row 2.400; speech_engines.js `baseHints`).
                             baseHints: sw.on ? wakes : [] });
    } catch (err) { console.error('kiosk: recogniser', err); rec = null; }
    if (!rec) { speechStatus = sw.engine === 'browser' ? 'no-browser' : 'no-local'; onVoiceChange?.(); return; }
    speechRec = rec;
    // VOICE RECORDING hears what this recogniser already cut (a ranked one; the browser's own cuts
    // nothing and is never attached). It keeps nothing unless the person's row turned it on.
    try { voiceRec?.attach(rec); } catch (err) { console.error('kiosk: voice recording', err); }
    // subtitle learning: the learned words go to the engines that can use them (a ranked recogniser's `setHints`).
    try { subLearn?.attach(rec); } catch (err) { console.error('kiosk: subtitle learning', err); }
    // THE RANKED RECOGNISER SAYS WHETHER ANYTHING IS ANSWERING (rows 2.46/2.47). Until an engine says
    // hello it has opened no microphone, and the menu says "no recogniser on this screen".
    const fromRec = (st) => {
      const s = st && st.state;
      if (s === 'waiting' || (s === 'stopped' && sw.engine !== 'browser')) return 'no-local';   // the browser's own is only resting
      if (s === 'starting') return 'off';                // its microphone is still being chosen (input_speech.js browserRecognizer)
      if (s === 'no-mic') return 'no-mic';
      if (s === 'no-net') return 'no-net';
      if (s === 'blocked') return 'blocked';
      return sw.on ? 'listening' : 'subtitles-only';
    };
    if (typeof rec.onStatus === 'function') {
      // The menu's status row also names which computers answer and which were left out (and why), so a change
      // there repaints it too, not only a change of state (2026-10-11: a desktop going away while this screen
      // keeps listening left "the room’s sound goes to: Desk" on the menu).
      // ANSWERING OR NOT, not each step between (2026-10-14): a computer that is away flips 'connecting' -> 'down' on
      // every retry (every 30 s for good), and the menu says the same words for both - so repainting on that flip
      // redrew an open menu twice a minute for nothing. The stand-in (speech_engines.js `fallback`) counts too.
      let shownSig = '';
      const up = (s) => (s === 'ready' ? 'ready' : 'away');
      const sigOf = (st) => { try { return JSON.stringify([(st?.engines || []).map((e) => [e.slot, up(e.state)]),
        (st?.skipped || []).map((s) => [s.slot, s.why]), st?.mics || null, st?.hearing || null, st?.late || null,
        st?.fallback ? [up(st.fallback.state), !!st.fallback.used] : null]); } catch { return ''; } };
      speechOffs.push(rec.onStatus((st) => {
        if (speechRec !== rec) return;
        const next = fromRec(st);
        const sig = sigOf(st);
        if (next !== speechStatus || sig !== shownSig) { speechStatus = next; shownSig = sig; onVoiceChange?.(); }
      }));
    }
    // WHO IS TALKING (row 2.56, voice_id.js): who is set up on this computer, for the Voice rows' wording - names and
    // dates only (the speech program never sends a voiceprint's numbers). Asked once an engine that offers it is up.
    voicePrints = null;
    if (rec.voiceId && typeof rec.voiceId.onEvent === 'function') {
      speechOffs.push(rec.voiceId.onEvent((m) => {
        if (speechRec !== rec || !m) return;
        if (m.kind === 'voiceprints') {
          voicePrints = (Array.isArray(m.people) ? m.people : []).filter((p) => p && p.usable !== false)
            .map((p) => ({ person: String(p.person || ''), name: String(p.name || '') }));
          onVoiceChange?.();
        } else if (m.kind === 'enrolled' || m.kind === 'forgotten') {
          try { rec.voiceId.list(); } catch { /* the next status asks again */ }
        }
      }));
      if (typeof rec.onStatus === 'function') {
        speechOffs.push(rec.onStatus(() => {
          if (speechRec !== rec || voicePrints !== null) return;
          try { if (rec.voiceId.available()) rec.voiceId.list(); } catch { /* not up yet */ }
        }));
      }
    }
    // THE MICROPHONE HEARS SOMEBODY TALKING (row 2.401 b): begin and end of each utterance the recogniser cut, for the
    // "hearing you" mark (listening_cue.js, behind its own setting). Only those two; the audio frames are not passed on.
    if (typeof rec.onUtterance === 'function') {
      let talking = 0;
      speechOffs.push(rec.onUtterance((u) => {
        if (speechRec !== rec || !u || u.type === 'audio') return;
        const was = talking > 0;
        talking = Math.max(0, talking + (u.type === 'begin' ? 1 : -1));
        if (was !== talking > 0) { try { bus.publish(HEARING_TOPIC, { on: talking > 0 }); } catch (err) { console.error('kiosk: hearing', err); } }
      }));
      speechOffs.push(() => { if (talking > 0) { talking = 0; try { bus.publish(HEARING_TOPIC, { on: false }); } catch { /* gone */ } } });
    }
    // Captions: every pass of every utterance, corrected in place (row 2.47). With them, `onHeard` does
    // not also write lines - one utterance, one line.
    const captions = typeof rec.onCaption === 'function';
    if (captions) {
      speechOffs.push(rec.onCaption((c) => { try { subtitles?.caption(c); } catch (err) { console.error('kiosk: subtitles', err); } }));
    }
    const opts = speechOptionsFrom(r);
    openMs = speechOpenMsFrom(r);
    // THE MISS LOG: only while spoken commands are on AND the person's row asks for it (OFF site-wide;
    // Mike, row 2.28 (b)). On this device, text only, pruned on a schedule that stops with the speech.
    if (sw.on && r.speechMissLog === true) {
      try {
        missStore = createMissStore({ keepDays: r.speechMissKeepDays, ...(storage ? { storage } : {}) });
        offMissSchedule = missStore.startSchedule();
      } catch (err) { console.error('kiosk: miss log', err); missStore = null; }
    }
    try {
      speech = attachSpeech(sw.on ? runtime.input : SILENT_INPUT, {
        recognizer: rec,
        ...opts,
        routes,
        screenSpeech,
        audio,
        scoped: sw.on ? focusedVoice : null,
        already: sw.on ? announcedNow : null,
        // open listening (row 2.228): commands only, so never while speech is subtitles-only.
        openListen: sw.on ? openListenNow : null,
        everyWord: () => subsOn || !!voiceRec?.options?.().on || callOnNow(),
        // conversation mode (row 2.797): "left" presses the game's Go left (spoken_choices.js).
        choose: sw.on ? (text) => pressSpoken(text, spokenGames()) : null,
        // play as (row 2.80): the games and names, read when heard (an arrow: `playAs` is declared further down).
        // voice open (2026-10-12): and every module "open / show <module>" knows (voice_open.js `modules`).
        playAs: sw.on ? () => ({ ...playAs.vocabulary(), modules: voiceOpen.modules() }) : null,
        // Subtitles-only: no commands, so nothing is confirmed, asked, logged or announced -- the
        // recogniser is there to write the room down, and a wake phrase does nothing.
        ...(sw.on ? {} : { confirm: 'off', nearMiss: false, retries: 0 }),   // two-step: no "Say it again?" either
        output: sw.on ? output : null,
        bus: sw.on ? bus : null,
        misses: sw.on ? missStore : null,
        understand: sw.on ? understandWith(r) : null,
        onHeard: (h) => {
          if (h && h.verb) touchOpen();      // a command keeps open listening open (row 2.228)
          for (const f of [...heardFns]) { try { f(h?.text); } catch { /* the tester's problem */ } }
          if (captions) return;
          try { subtitles?.heard(h); } catch (err) { console.error('kiosk: subtitles', err); }
        },
      });
      speechActs = sw.on;
      if (sw.on) dropHeld();             // one layer answers the bus, not two
      speech.start();
      // subtitle learning: "what I said was ..." - tell the speech layer just made that corrections are taken.
      try { subLearn?.announce(); } catch (err) { console.error('kiosk: subtitle learning', err); }
      speechStatus = typeof rec.status === 'function' ? fromRec(rec.status()) : (sw.on ? 'listening' : 'subtitles-only');
      // SUBTITLES' ONLINE ROUTE: only when the row chose it, only while subtitles are on, never a
      // command (its words go straight to the subtitles), and never twice when the browser's own is
      // already the recogniser.
      if (subsOn && sw.engine !== 'browser' && subtitlesOptionsFrom(r).route === 'online') {
        try {
          onlineCap = makeOnlineCaptioner({ lang: 'en-US' });
          onlineCap?.start((text) => {
            try { subtitles?.add({ text, source: 'online' }); } catch (err) { console.error('kiosk: subtitles', err); }
          });
        } catch (err) { console.error('kiosk: online captions', err); onlineCap = null; }
      }
    } catch (err) {
      console.error('kiosk: speech', err);
      stopSpeech();
      speechStatus = 'off';
    }
    onVoiceChange?.();
  }
  // The person's music favourites, kept current: each change rebuilds the "play <name>" routes, swaps
  // their actions and runtime bindings, and re-attaches speech (only if the spoken names changed - the
  // signature above). No person, no favourites: `watchFavourites` returns null and nothing is added.
  function applyMusic(list, extra = null) {
    try { musicSection?.paint(); if (useDashboard) bus.publish(SHELL_STATE, { playlists: true }); } catch { /* the bar is not built yet: it reads them when it is */ }
    let made = {};
    // play on: "play on this screen" and "play on <Spotify speaker>" ride with the favourites (music_favourites.js).
    try { made = musicSpeechRoutes(list || [], { speakers: extra?.speakers || [] }).routes || {}; } catch (err) { console.error('kiosk: music routes', err); made = {}; }
    musicRoutes = made;
    try { offMusicActions?.(); } catch { /* gone */ }
    offMusicActions = null;
    try {
      const off = runtime?.actions?.registerAll?.(musicSpeechActions(musicRoutes));
      offMusicActions = typeof off === 'function' ? off : null;
    } catch (err) { console.error('kiosk: music actions', err); }
    // The dashboards' phrases are made around the music's, so a change here may free or take one of theirs.
    applyDashboards(lastDashList);
    applyExtraSpeechBindings();
    if (personRow) syncSpeech(personRow);
  }
  // The runtime's extra bindings are ONE list (input_runtime.js `setExtraBindings` replaces it), so the
  // music favourites' and the dashboards' are always set together.
  function applyExtraSpeechBindings() {
    try { runtime?.setExtraBindings?.([...musicSpeechBindings(musicRoutes), ...dashboardSpeechBindings(dashRoutes)]); }
    catch (err) { console.error('kiosk: spoken bindings', err); }
  }
  // ROW 2.34: the dashboards the picker lists become "go to <name>" (made AFTER the music favourites, so
  // nothing here can take one of their phrases), plus the ready-made ones' "go to my room". Re-attaches
  // speech only when what is speakable changed (the signature in `syncSpeech`). An embed has no other
  // dashboards and answers none of this.
  function applyDashboards(list) {
    if (embedded || torn) return;
    lastDashList = Array.isArray(list) ? list : [];
    let made = {};
    try {
      made = dashboardSpeechRoutes(list || [], { taken: spokenTable(PHRASES, { ...ROUTES, ...musicRoutes }),
        bare: bareNamesOn(settings.get() || {}) }).routes || {};   // row 2.88: the screen's "by its name alone"
    } catch (err) { console.error('kiosk: dashboard routes', err); made = {}; }
    if (dashboardsSignature(made) === dashboardsSignature(dashRoutes) && offDashActions) return;
    dashRoutes = made;
    try { offDashActions?.(); } catch { /* gone */ }
    offDashActions = null;
    try {
      const off = runtime?.actions?.registerAll?.(dashboardSpeechActions(dashRoutes));
      offDashActions = typeof off === 'function' ? off : null;
    } catch (err) { console.error('kiosk: dashboard actions', err); }
    applyExtraSpeechBindings();
    if (personRow) syncSpeech(personRow);
  }
  // Row 2.88: "by its name alone" switched on this screen: the spoken dashboards are made again (their phrases change).
  let bareSeen = null;
  try {
    settings.subscribe?.((s) => {
      const b = bareNamesOn(s || {});
      if (bareSeen !== null && b !== bareSeen && !torn) applyDashboards(lastDashList);
      bareSeen = b;
    });
  } catch { /* a host without subscribe: the next list drawn uses it */ }
  function watchMusic(personId) {
    if (musicFavs || torn || !personId) return;
    try {
      musicFavs = watchFavourites({ makePersonState: childCtx({ id: 'music' }).makePersonState, personId,
                                    onChange: (list, extra) => { if (!torn) applyMusic(list, extra); } });   // play on: extra
    } catch (err) { console.error('kiosk: music favourites', err); musicFavs = null; }
  }
  // (row 2.431, 2026-12-04) The person's own themes (custom_themes.js): registered beside the site's, so a screen set to
  // one paints it. A change made on another device repaints here when the theme showing (or the after-dark one) is one
  // of them; a theme that stops passing the contrast floors is taken out and the screen paints the default.
  // WHAT THE PERSON CHOSE ON THE NOTIFICATIONS PAGE ("Read aloud: Spoken", "Spoken: Muted"). It says "shared by every screen", and until
  // 2026-12-27 no screen read it: the page changed only itself.
  function watchOutputChoices(personId) {
    if (outputRow || torn || !personId) return;
    try {
      const row = childCtx({ id: 'output' }).makePersonState?.(personId, OUTPUT_KEY);
      if (!row) return;
      outputRow = row;
      const apply = () => { if (torn) return; try { applyOutputRecord(output, (row.get() || {})[OUTPUT_KEY]); } catch (err) { console.error('kiosk: how this person is told things', err); } };
      row.subscribe?.(apply);
      Promise.resolve(row.load?.()).catch(() => {}).then(() => { if (!torn) { apply(); row.startPolling?.(); } });
    } catch (err) { console.error('kiosk: how this person is told things', err); }
  }
  function watchOwnThemes(personId) {
    if (myThemes || torn || !personId) return;
    try {
      myThemes = watchMyThemes({ makePersonState: childCtx({ id: 'my-themes' }).makePersonState, personId,
        onChange: () => {
          if (torn || lastShownTheme === undefined) return;
          let night = null;
          try { night = readScreen()?.[NIGHT_THEME_KEY]; } catch { /* before the screen's row */ }
          if (isCustomThemeId(lastShownTheme) || isCustomThemeId(night)) applyKioskTheme(lastShownTheme);
        } });
    } catch (err) { console.error('kiosk: own themes', err); myThemes = null; }
  }
  // Everything the person's row drives, in one place: the listening cue, subtitles, amplify, speech.
  function applyPerson(row) {
    const r = row || {};
    personRow = r;
    gameVoice.sync();
    try { myPlace.changed(); } catch (err) { console.error('kiosk: location', err); }
    try { cursor?.refresh(); } catch { /* never fatal */ }   // (row 2.913) theirs, picked on another screen
    // The person is a level of the chain (2026-10-02): a screen, dashboard and device that never picked
    // follow the person's colours and backgrounds.
    try { syncShownTheme(); } catch (err) { console.error('kiosk: the person level', err); }
    attachListen(r);
    const ss = sigOf(r, SUBS_KEYS);
    if (ss !== subsSig) {
      subsSig = ss;
      try { subtitles?.update(r); } catch (err) { console.error('kiosk: subtitles', err); }
      try { subLearn?.update(r); } catch (err) { console.error('kiosk: subtitle learning', err); }
    }
    const as = sigOf(r, AMP_KEYS);
    if (as !== ampSig) {
      ampSig = as;
      try { amplifier?.update(r)?.catch?.((err) => console.error('kiosk: amplify', err)); }
      catch (err) { console.error('kiosk: amplify', err); }
    }
    // Recording follows the row BEFORE speech (re)attaches, so a recogniser attached below is heard
    // with the row's own options. Its keys are not speech's: turning it on never restarts a recogniser.
    try { voiceRec?.update(r); } catch (err) { console.error('kiosk: voice recording', err); }
    if (r.voiceRecording !== true) recordingPaused(false);      // off on the row itself: a stop made here is no longer needed
    // Somebody taken off the approved list while talking is cut off now, not at the next offer.
    try { intercomRx?.recheck(); } catch (err) { console.error('kiosk: intercom', err); }
    // ...and somebody unticked from "May check in quietly" while looking in.
    try { checkInRx?.recheck(); } catch (err) { console.error('kiosk: check-in', err); }
    // Their rows come and go in the Voice section with these settings (and speech may not restart to
    // repaint it): the menu is redrawn when one of them changed.
    const rs = sigOf(r, REC_MENU_KEYS);
    const menuDue = recMenuSig !== null && rs !== recMenuSig;
    recMenuSig = rs;
    syncSpeech(r);
    if (menuDue) onVoiceChange?.();
    else { try { if (onVoiceChange) paintVoiceMark(); } catch (err) { console.error('kiosk: the microphone in the corner', err); } }   // its own setting
  }

  // A DEVICE'S SHIPPED BINDINGS STAND UNTIL THE PERSON BINDS THAT DEVICE THEMSELVES. The runtime's
  // `fallback` only covers somebody with NOTHING saved; a person who saved a switch setup has a record,
  // and it replaced every default - including the spoken ones, so "computer please pause" would fire
  // nothing for exactly the people most likely to have set things up. So the person's handle is read
  // through this: a saved record with no binding on the speech device gets SPEECH_BINDINGS added (in
  // memory only - never written back). Binding any phrase yourself takes over the whole device.
  function withSpeechBindings(handle) {
    const add = (s) => {
      const rec0 = s && s[INPUTS_KEY];
      if (!rec0 || rec0.v !== RECORD_VERSION || !Array.isArray(rec0.bindings)) return s;
      // T for the bar (row 2.72): a record that saved the shipped H binding has it on T, in memory (bar_toggle.js).
      const movedT = moveOldBarToggleKey(rec0.bindings);
      const rec = movedT === rec0.bindings ? rec0 : { ...rec0, bindings: movedT };
      if (rec !== rec0) s = { ...s, [INPUTS_KEY]: rec };
      // The reviewing keys (W / O, pack_reviews.js) the same way: added in memory where the record does
      // not already use that key or bind that action. What a person set up wins.
      // (2026-10-05) ...and the lock's chord (screen_lock.js `missingLockBindings`), the same rule, on a real screen.
      const review = [...missingReviewBindings(rec.bindings), ...(screenLock ? missingLockBindings(rec.bindings) : []),
        ...missingBarToggleBindings(rec.bindings)];   // bar toggle: T (row 2.72), the same rule (bar_toggle.js)
      if (rec.bindings.some((b) => b && b.device === SPEECH_DEVICE)) {
        return review.length ? { ...s, [INPUTS_KEY]: { ...rec, bindings: [...rec.bindings, ...review] } } : s;
      }
      return { ...s, [INPUTS_KEY]: { ...rec, bindings: [...rec.bindings, ...SPEECH_BINDINGS, ...review] } };
    };
    return {
      load: (...a) => handle.load(...a),
      get: () => add(handle.get()),
      subscribe: handle.subscribe ? (fn) => handle.subscribe((s) => fn(add(s))) : undefined,
      startPolling: (...a) => handle.startPolling?.(...a),
      destroy: (...a) => handle.destroy?.(...a),
      set: (...a) => handle.set?.(...a),
    };
  }

  // ---- MARKER TRACKING AT THE BEDSIDE -------------------------------------------------
  //
  // OFF UNLESS SOMEBODY TURNED IT ON. Not "started and idle": a screen that opens the webcam
  // because a feature exists is a screen with a camera light on in somebody's room for no
  // reason. The camera is opened only when the setting says to, and released the moment it
  // stops.
  //
  // The calibration is stored PER PERSON, in the same place the input bindings are, and it is
  // POLLED for the same reason: a caregiver can set the sock up on a laptop on the Devices tab
  // and it reaches the bedside within a poll or two, with nobody reloading anything on the
  // screen the person is using. That is the clinical scenario — one person configuring while
  // another is using it — and it needed no new transport, because per-person state already
  // does exactly this for switches.
  //
  // *** THERE IS NO CALIBRATION UI HERE, DELIBERATELY. *** Clicking the sock happens on home.
  // This surface only consumes the numbers — the same split `input_runtime.js` makes, where the
  // runtime consumes bindings and the binder stays on the other side.
  async function startMarkerTracking(personId2) {
    if (markerTracker || !personId2 || !profiles.personStateURL) return;
    const [{ createMarkerTracker, shouldTrack }, { MARKER_KEY }] = await Promise.all([
      import('./input_marker.js'), import('./marker_panel.js'),
    ]);
    if (torn) return;                              // the dynamic import is an await like any other
    markerState = createState({
      url: profiles.personStateURL(personId2, MARKER_KEY),
      user,
      cacheKey: `person:${user}:${personId2}:${MARKER_KEY}`,
      // The exact scenario push.js's own header names: "a laptop composing a setup and a
      // paired kiosk showing it." A caregiver clicking the sock on home now reaches the
      // bedside instantly when push is up, and within a poll or two either way.
      push,
    });
    await markerState.load().catch(() => {});     // offline: the shipped default is OFF anyway
    // Torn down while that loaded. Close the handle rather than leaving it polling for a screen
    // that no longer exists — `destroy()` has already run past its `markerState?.destroy?.()`.
    if (torn) { try { markerState.destroy?.(); } catch { /* already gone */ } markerState = null; return; }
    markerTracker = createMarkerTracker({
      aim: runtime.aim,
      cameraOwner,
      settings: () => markerState.get() || {},
    });
    const sync = (saved) => {
      const on = shouldTrack(saved);
      if (on && !markerTracker.isRunning()) {
        markerTracker.start().catch((err) => console.error('kiosk: marker camera', err));
      } else if (!on && markerTracker.isRunning()) {
        markerTracker.stop();
      }
    };
    sync(markerState.get());
    markerState.subscribe?.(sync);
    markerState.startPolling?.();
  }

  // ---- THE MICROPHONE FALLBACK PREFERENCE, PER PERSON --------------------------------
  //
  // Same shape as `startMarkerTracking` above, for the same reason: a caregiver sets this on
  // home.html's Devices tab, on any device, and it has to reach the bedside without anyone
  // reloading anything. `micOwner`'s `preferred` callback already reads `deviceState.get()`
  // lazily, so nothing else needs to change once this loads — the fallback ladder just starts
  // finding entries where it found none before.
  async function startDevicePreference(personId2) {
    if (deviceState || !personId2 || !profiles.personStateURL) return;
    const { DEVICE_KEY } = await import('./device_panel.js');
    if (torn) return;                              // the dynamic import is an await like any other
    deviceState = createState({
      url: profiles.personStateURL(personId2, DEVICE_KEY),
      user,
      cacheKey: `person:${user}:${personId2}:${DEVICE_KEY}`,
      push,
    });
    await deviceState.load().catch(() => {});      // offline: the shipped default is an empty list
    if (torn) { try { deviceState.destroy?.(); } catch { /* already gone */ } deviceState = null; return; }
    deviceState.startPolling?.();
    // (note HP) Choose from the list now, and again whenever it changes (somebody reordered it on another device).
    let lastList = JSON.stringify((deviceState.get() || {}).microphonePreferred || []);
    micOwner.choose().catch((err) => console.error('kiosk: choose a microphone', err));
    deviceState.subscribe?.((snap) => {
      const now = JSON.stringify((snap || {}).microphonePreferred || []);
      if (now === lastList || torn) return;
      lastList = now;
      micOwner.choose().catch((err) => console.error('kiosk: choose a microphone', err));
    });
  }
  // SUBTITLES, built BEFORE the output bus (0636797's list, step 1) because the bus's speech channel is
  // handed to it to tap: what the screen says is written as it is said, and nothing muted is written.
  // A mode, OFF until the person's row turns it on (`update`); off, it keeps nothing. The board's words
  // are the person this screen is for talking, so they are labelled with that person's name.
  try {
    subtitles = createSubtitles(kioskEl, {
      boardSpeaker: () => {
        try { return whoState && whoState.name ? { name: whoState.name } : null; } catch { return null; }
      },
      // A new outline starts no faster than the screen's flash limit (subtitles.js).
      flashLimit: flashLimitNow,
      // subtitle learning: the person's learned "heard X, meant Y" fixes, applied as lines arrive.
      rewrite: (c) => (subLearn ? subLearn.rewrite(c) : null),
    });
  } catch (err) { console.error('kiosk: subtitles', err); subtitles = null; }
  // VOICE RECORDING (row 2.44): built once, inert. Its store is THIS browser's IndexedDB (opened on first
  // use, which is never while recording is off), or memory where there is none. Its notice is mounted now
  // and stays hidden until it records; nothing hides it while it does.
  try {
    try { voiceStore = createIdbPairStore(); } catch { voiceStore = createMemoryPairStore(); }
    voiceRec = createVoiceRecorder({ store: voiceStore, bus, screenSpeech });
    recPill = mountRecordingIndicator(kioskEl, { recorder: voiceRec, bus });
  } catch (err) { console.error('kiosk: voice recording', err); voiceRec = null; recPill = null; }
  // SUBTITLE LEARNING (2026-10-09): built once, inert until somebody corrects a line. Its words live in THIS
  // browser's IndexedDB (memory where there is none), never on the server; a correction reaches a voice recording
  // only while that person's recording is on.
  if (subtitles) {
    try {
      let learnStore;
      try { learnStore = idbLearnedStore(); } catch { learnStore = memoryLearnedStore(); }
      subLearn = createSubtitleLearning({ subtitles, store: learnStore, bus, host: kioskEl, folder: dataFolder,
        pairStore: () => (voiceRec?.options?.().on ? voiceStore : null), pairPerson: () => personId });
    } catch (err) { console.error('kiosk: subtitle learning', err); subLearn = null; }
  }
  // This device's voice program client, one for the speech channel below and the "This device" row (localVoiceRows).
  let localVoiceObj = null;
  function localVoiceClient() { return (localVoiceObj ||= createLocalVoice(storage ? { storage } : {})); }
  try {
    // NO `mount`, SO NO SCREEN CHANNEL - deliberately. A banner adapter rendering into the
    // kiosk root has never been tried on this surface and could land on top of her photos.
    // `say` routes to speech anyway (DEFAULT_ROUTING), and anything routed to `screen` is
    // reported as `no-adapter` rather than vanishing, which is the honest failure. Add it
    // when there is a designated place for a banner and a test that it does not cover
    // anything.
    //
    // *** THE MAILBOX, WIRED (2026-08-31). *** Without an `events` handle `defaultChannels`
    // builds no `remote` channel at all, so `output.notify` on this surface had nowhere to go
    // beyond the room it was already in — which is the wrong answer for the one message this
    // screen actually sends: "the screen has been paused for a while", six hours after
    // somebody paused it. That is addressed to a person who is not here.
    //
    // The stream is the account's own mailbox, not the profile's: it is how a person's OTHER
    // DEVICES hear from this one, and which screen was open when the message was written is
    // beside the point.
    //
    // *** SENDING ONLY. THE RECEIVER IS NOT WIRED, AND THAT IS A DECISION RATHER THAN AN
    // OVERSIGHT. *** `createRemoteReceiver` would let any of the account's devices put text
    // and speech onto THIS screen — which for a bedside screen somebody sits in front of ~24/7
    // is a different feature with its own consent question, not a symmetrical half of this
    // one. The sending half carries no such question: it puts a message in the account's own
    // mailbox and nothing about this room changes.
    // *** A VOICE FROM THIS COMPUTER (2026-10-14, local_voice.js; the program is tts_service.py). *** Off unless this
    // device turned it on (the launcher's `?localVoice=on`); when on, what the screen says is made by the program and
    // played through the speech channel below, a sentence at a time, and anything it cannot make is the browser's voice.
    // Wrapped OUTSIDE the subtitles' tap, so each sentence is captioned when it is heard, not while it is being made.
    const voiceOf = (chs) => {
      try { localVoiceFrom(storage ? { storage } : {}); if (chs.speech) chs.speech = withLocalVoice(chs.speech, localVoiceClient()); }
      catch (err) { console.error('kiosk: local voice', err); }
      return chs;
    };
    output = createOutputBus({
      bus,
      channels: voiceOf(defaultChannels({
        audio,
        screenSpeech,
        // WIRED TO `push`, 2026-09-17 — the legacy /api/user-events alias's POST handler
        // (append_user_event) now calls `_push.publish` too, the same self-referential-path
        // pattern the per-profile events endpoint already used. Until this, this mailbox
        // channel was one of the few state/events handles still stuck on the raw poll
        // interval regardless of whether push was up elsewhere on the same screen — found
        // while answering Mike's "does this scale to other users" question about the
        // Neon-quota polling default.
        events: createEvents({ url: `/api/user-events/${REMOTE_STREAM}`, user, push }),
        captions: subtitles,
      })),
    });
  } catch (err) {
    // A screen that cannot speak is still a screen. Modules treat `output` as optional.
    console.error('kiosk: no output bus', err);
  }

  // AMPLIFY (row 2.42): built once, inert until the person's row turns it on. On its own mixer channel
  // under the master; its source is this screen's microphone (through the arbiter) or a phone joined
  // as a microphone. It says why when its howl guard turns it off (through `output`).
  try {
    amplifier = createAmplifier({ audio, micOwner, output, phoneStream: () => phoneRx?.stream?.() || null });
  } catch (err) { console.error('kiosk: amplify', err); amplifier = null; }

  const ck = (key) => `${user}:${profileId}:${key}`;   // resilience cache key per handle

  const stateFor = (key, opts = {}) => (makeState
    ? makeState(key, opts, profileId)
    : createState({ url: profiles.stateURL(profileId, key), user, cacheKey: ck(key), push, ...opts }));
  const eventsFor = (key, opts = {}) => (makeEvents
    ? makeEvents(key, opts, profileId)
    : createEvents({ url: profiles.eventsURL(profileId, key), user, push, ...opts }));
  // ROW 2.41: any numeric setting can be driven by an input. Bindings are the screen's (settings
  // `automations`); the values they drive are an in-memory layer over each panel's own state
  // (automation.js). `settings` is only read inside the callback, long after it exists.
  const automation = createAutomation({
    bus,
    // The slow wave's shortest period follows the screen's flash limit, re-read every tick.
    flashLimit: flashLimitNow,
    // Row 2.62 step 3: "what's been played" - this device's own record, counted for THIS screen only (the same
    // filter the Charts panel uses). A getter, so a screen with no data rule never opens the record.
    plays: () => devicePlays(),
    screen: () => profileId,
    // Row 2.62's question: a panel's own size, turn, colour shift and move, drivable on every panel (panel_drive.js).
    extraFields: PANEL_DRIVE_FIELDS,
    onChange: (list) => { try { settings.set({ automations: list }); } catch (err) { console.error('kiosk: automations save', err); } },
  });

  // THE SETTINGS PANEL IS THE ⚙ MENU (2026-10-03; `settingsMenuFor`, beside the menu). Panels mount before the
  // menu exists, so a panel asking for it waits on this; it settles the moment the menu is built.
  let menuBuilt = null;
  const menuReady = new Promise((resolve) => { menuBuilt = resolve; });
  // The view whose rows are being built or pressed right now: the ⚙ menu (null) or a Settings panel's. Each has
  // its own "Settings for" and tab; `menuView()` is how the row builders below ask whose.
  let viewNow = null;
  // The Settings panels' views of the menu, as { view, instanceId }, and whether a repaint of them is queued.
  const menuViews = new Set();
  let viewSyncQueued = false;

  // players (2026-10-06): WHO IS PLAYING ON THIS SCREEN, on the screen's own row (`screenPlayers`), set on the ⚙ menu's
  // Players tab (`playersItems`) and read by every game whose own "Players" follows the screen (childCtx
  // `screenPlayers`; adaptive_play.js resolvePlayers). Read lazily: `settings` and the people are declared below.
  let playerPeople = null;                 // the people as the Players picker last listed them (names)
  const screenPersonNow = () => { try { return personKnown.get().personId || personId || null; } catch { return null; } };
  // (row 2.710) "Ask for more": the form over the whole screen, asking for the person the screen is for.
  function askMore(opts = {}) {
    try { return openAskMore({ ...opts, host: root.querySelector('.kiosk') || root, person: screenPersonNow(), user, bus }); }
    catch (err) { console.error('kiosk: ask for more', err); return null; }
  }
  const screenPlayersHost = {
    seats() {
      let raw = null;
      try { raw = (settings.get() || {})[SCREEN_PLAYERS_KEY]; } catch { raw = null; }
      const seats = normalizeSeats(raw, { selfId: screenPersonNow(), max: MAX_SEATS });
      // A person's name as this login knows them now, where the list has been read; else the name they were picked by.
      return seats.map((s) => (s.kind === 'person' && Array.isArray(playerPeople)
        ? { ...s, name: playerPeople.find((p) => p && p.id === s.id)?.name || s.name } : s));
    },
    self() {
      let name = '';
      try { name = (whoState && whoState.name) || ''; } catch { name = ''; }
      return { id: screenPersonNow(), name };
    },
    subscribe(fn) {
      const read = () => { try { return JSON.stringify((settings.get() || {})[SCREEN_PLAYERS_KEY] ?? null); } catch { return 'null'; } };
      let sig = read();
      let off = null;
      try {
        off = settings.subscribe?.(() => {
          const now = read();
          if (now === sig) return;
          sig = now;
          try { fn(); } catch (err) { console.error('kiosk: players', err); }
        }) || null;
      } catch { off = null; }
      return () => { try { off?.(); } catch { /* gone */ } };
    },
  };
  // play as (row 2.80; play_as.js argues it): "play <game> as <person>" said to this screen. The speech layer is handed
  // its vocabulary (`playAs.vocabulary`), each panel its players through it (`playAs.wrap`, childCtx below), and the
  // settings sit on the Players tab. Built before any panel mounts, so a spoken route's players are set before the game
  // hears it. Everything it reads is read when asked (`settings`, `output`, the router and the people come later).
  const playAs = createPlayAs({
    bus,
    manifests: () => listManifests(),
    // (voice open: a game opened by voice is one of the panels while it shows, so "play trivia" again starts it there.)
    panels: () => { const v = voiceOpen?.rec?.(); return v ? [v, ...menuPanelRecs()] : menuPanelRecs(); },
    focusedId: () => { try { return runtime?.router?.focused?.()?.id || null; } catch { return null; } },
    people: () => { try { return playerHostNow().people?.() || null; } catch { return null; } },
    self: () => screenPlayersHost.self(),
    values: () => { try { return settings.get() || {}; } catch { return {}; } },
    say: (text, opts) => { try { return output?.say?.(text, opts); } catch { return null; } },
    // voice open (2026-10-12): a game not on the screen, or with a place named, is opened over the dashboard.
    opener: () => voiceOpen,
  });

  // *** VOICE OPEN (Mike, 2026-10-12; voice_open.js argues all of it). *** "Play trivia", "open the calculator", "trivia
  // in the corner": a module not on the dashboard opens over it, full screen by default, for now - never in place of a
  // panel, never saved, gone after a reload. Mounted with the shell's own hands (`mountInstance` / `destroyRec`), on a row
  // of its own per module type. The ways back: said ("go back"), by itself when it goes quiet, the bar's Smaller and
  // Escape (`promotedAny` / `demotePanel` count it as a level up), a switch's Back where the module has none
  // (`backUnhandled`). Built before any panel mounts; everything it reads is read when asked.
  // WHAT MAY OPEN (`voiceAllowed`): a module the Nimrod Game has locked does not (unlocks.js, the library's own check),
  // and nothing opens over a call (the call outranks it; it says "after the call"). A module the library does not offer
  // is refused by voice_open.js itself. A guardian's lock (row 2.21) is unbuilt; it would be one more line here.
  // (row 2.754) May this room piece be added, or is it still to be earned (unlockables.js)? The words that say how, or ''. Made
  // the first time a room is edited; read again when something is earned or the game is switched. Before its first
  // read is in, nothing is locked: the same as offline.
  let pieceGate = null, pieceGateFor = null;
  function pieceLockWords(id) {
    const who = screenPersonNow() || null;
    if (pieceGate && pieceGateFor !== who) { try { pieceGate.destroy(); } catch { /* gone */ } pieceGate = null; }
    if (!pieceGate) {
      const c = childCtx({ id: 'room-pieces', type: 'library' });
      pieceGate = createUnlockGate({ makeState: c.makeState, makeEvents: c.makeEvents, bus, makePersonState: c.makePersonState, personId: who });
      pieceGateFor = who;
      pieceGate.load().catch(() => { /* offline: nothing locked */ });
    }
    const s = pieceGate.check(`furniture:${id}`);
    return s.locked ? lockWords(s, 'This piece').how : '';
  }
  for (const t of [UNLOCK_TOPIC, MODE_TOPIC]) bus.subscribe(t, () => { pieceGate?.load().catch(() => { /* offline */ }); });
  let voiceGate = null;
  async function voiceAllowed(type) {
    if (callView) return { ok: false, why: 'call' };
    if (!voiceGate) {
      const c = childCtx({ id: 'voice-open', type: 'library' });
      voiceGate = createUnlockGate({ makeState: c.makeState, makeEvents: c.makeEvents, bus });
    }
    try { await voiceGate.load(); } catch { /* offline: its defaults, nothing locked */ }
    let s = null;
    try { s = voiceGate.check(moduleItem(type)); } catch { s = null; }
    return s && s.locked ? { ok: false, why: 'locked' } : { ok: true };
  }
  // (row 2.90, 2026-10-15) A voice-opened module's own quiet time comes from that module's DEFAULT preset ("pick a
  // duration when setting up the module in the preset" - Mike), else the screen's setting. The person's presets, made
  // lazily for whoever the screen is for (and again if that changes). None on a local backend (a suite, a preview).
  let voicePresets = null, voicePresetsFor = null;
  function voicePresetLib() {
    let pid = null;
    try { pid = screenPersonNow() || null; } catch { pid = null; }
    if (!pid || makeState || !profiles?.personStateURL || torn) return null;
    if (voicePresets && voicePresetsFor === pid) return voicePresets;
    try { voicePresets?.destroy(); } catch { /* gone */ }
    voicePresetsFor = pid;
    try {
      voicePresets = createPresetLibrary({ makeState: (key) => createState({ url: profiles.personStateURL(pid, key), user,
        cacheKey: `person:${user}:${pid}:${key}`, push }) });
      voicePresets.load().catch(() => {});
    } catch { voicePresets = null; }
    return voicePresets;
  }
  const voiceQuietFor = (type) => {
    const ms = Number(voicePresetLib()?.defaultFor?.(type)?.settings?.voiceOpenMs);
    // An answer with a picture (modules/ask_picture.js) was glanced at, not opened to be used: a minute, half the usual two. Long enough to hear
    // it and look; AGAINST less: the other distance is a press away on it. Its preset, above, says otherwise for whoever wants it.
    return Number.isFinite(ms) && ms > 0 ? ms : type === 'ask_picture' ? 60000 : null;
  };
  setTimeout(() => { try { voicePresetLib(); } catch { /* the first voice open loads it */ } }, 3000);
  const voiceOpen = createVoiceOpen({
    bus,
    quietFor: voiceQuietFor,
    ...(voiceOpenTimes && Number(voiceOpenTimes.quietMs) > 0 ? { quietMs: Number(voiceOpenTimes.quietMs) } : {}),
    ...(voiceOpenTimes && Number(voiceOpenTimes.restLingerMs) >= 0 && voiceOpenTimes.restLingerMs != null
      ? { restLingerMs: Number(voiceOpenTimes.restLingerMs) } : {}),
    parent: () => kioskEl,
    inside: () => (useDashboard ? kioskEl.querySelector('.view.v-docked') : null),   // (row 2.767) beside the bar, not over it
    before: () => (mirrorEl && mirrorEl.parentNode === kioskEl ? mirrorEl : null),
    zIndex: LAYERS.floating,
    manifests: () => listManifests(),
    panels: () => menuPanelRecs(),
    values: () => { try { return settings.get() || {}; } catch { return {}; } },
    say: (text, opts) => { try { return output?.say?.(text, opts); } catch { return null; } },
    allowed: (type) => voiceAllowed(type),
    mount: (mod, el) => mountInstance(mod, el),
    unmount: (rec) => destroyRec(rec),
    openSettings: () => { try { menu.toggle(); } catch (err) { console.error('kiosk: settings from a game', err); } },
    // Full screen: the dashboard's panels are hidden as any hidden panel is (a video pauses or mutes as it is set to),
    // and shown again after. The Modules library standing in a panel's place goes first: it would be shown under it.
    hideUnder: (on) => {
      if (on) { try { if (libOpen) closeLibrary('keep'); } catch { /* declared later; not open then */ } }
      for (const r of menuPanelRecs()) {
        try { if (on) r.instance?.onHide?.({ by: 'auto' }); else r.instance?.onShow?.({ by: 'auto' }); }
        catch (err) { console.error('kiosk: voice open, the dashboard', err); }
      }
    },
    focus: {
      get: () => { try { return runtime?.router?.focused?.()?.id || null; } catch { return null; } },
      set: (id) => {
        try { runtime?.router?.setFocus?.(id); } catch { /* no router yet */ }
        try { paintFocus(id); } catch { /* not laid out */ }
        try { renderMods(); } catch { /* not drawn yet */ }
      },
    },
    // A game: play_as.js decides who plays and calls `open` back. null when play_as has no entry for it.
    play: (type, place) => {
      let known = false;
      try { known = playAs.vocabulary().games.some((g) => g.id === type); } catch { known = false; }
      return known ? playAs.handle({ game: type, place, gameHeard: type }) : null;
    },
    onChange: () => {
      try { renderMods(); } catch { /* not drawn yet */ }
      try { syncPlayPause(); } catch { /* the bars' buttons; declared later */ }
      try { if (menu?.isOpen?.()) menu.refresh(); } catch { /* not up */ }
    },
  });

  // (Mike, 2026-12-13; dashboards_scope.js) the account's choice: its dashboards kept together (the usual) or per person.
  // Read once, lazily: the ready-made offers and the Dial's list follow it. 'account' until it has loaded, and on a
  // backend with no people's rows (the suites' local one, signed out).
  let dashScopeK = null;
  function dashBy() {
    if (!dashScopeK) {
      try {
        dashScopeK = openDashboardsScope({ people: () => profiles.people(),
          rowFor: (pid, key) => (pid && profiles.personStateURL && !makeState
            ? createState({ url: profiles.personStateURL(pid, key), user }) : null) });
      } catch { dashScopeK = { get: () => 'account', ready: Promise.resolve(), destroy() {} }; }
    }
    return dashScopeK.get();
  }

  // *** WHERE THE PERSON'S HISTORY IS KEPT (row 2.58, 2026-10-07; history_place.js). *** One host per screen: it
  // reads the person's own `history-place` row (lazily - the person is resolved in the background), copies what
  // played to their Nimrod folder or, opted in, to us, and routes game results and board words when the person has
  // moved them off the site's log. (2026-10-08: their default is this device too - Mike's ruling, DECISIONS.)
  // No server half on a local backend (the suites, signed out): nothing can be kept with us there.
  // (row 2.767) A game played on Home, or in the Modules page's "Try" box, by somebody signed in counts as theirs too: those hand
  // in state handles of their own over the real site (`givenPush`, and no log of their own), and the person's choice holds there.
  const historyOnSite = !makeState || (!makeEvents && !!givenPush);
  // (row 2.768) Home's landing before anybody saved it runs on this browser's own store with no person: Home says who is looking.
  const historyOf = historyOnSite ? { ...profiles, user, push } : (embedded && personHost?.history) || null;
  // *** ONE SETTINGS MENU, ON A PAGE TOO (row 2.770). *** Mike: "It's supposed to be a universal settings menu for everything." A
  // dashboard drawn inside a page left out every row it does not act on there: calls, do not disturb, quiet hours, the person's voice.
  // FOR leaving them out: a row that does nothing on the page showing it. AGAINST, and it decides it: somebody looking for a setting
  // looks in the menu they have open, and it is kept in the same place. So: a real dashboard's own rows show wherever it is drawn
  // (`realRow`); the person's rows wherever the person is known (`menuPerson`); and what can only be done on the dashboard itself
  // (locking it, handing it to somebody else) is one press away, `dashboardLink`. What the page ACTS on is unchanged.
  const realRow = !embedded || (!!user && historyOnSite);
  let embedPerson = null;        // on a page: the person's own row, for these rows and for voice
  let embedPid = null;
  const menuPerson = () => (embedded ? embedPerson : (personRow ? personInputs : null));
  const menuPersonRow = () => (embedded ? (embedPerson?.get?.() || null) : personRow);
  const menuPid = () => (embedded ? embedPid : personId);
  const embedPersonState = (pid, key) => (pid && historyOf?.personStateURL
    ? createState({ url: historyOf.personStateURL(pid, key), user: historyOf.user, cacheKey: `person:${historyOf.user}:${pid}:${key}`, push: historyOf.push }) : null);
  let embedSig = null;
  function embedRowSeen() {      // the person's row was read or changed: the menu's rows with it
    const sig = JSON.stringify(embedPerson?.get?.() || null);
    if (torn || sig === embedSig) return;
    embedSig = sig;
    try { gameVoice.sync(); } catch { /* the row answered before this screen was put together: it reads the row when it is */ }
    try { myPlace.changed(); } catch (err) { console.error('kiosk: location', err); }
    try { cursor?.refresh(); } catch { /* not drawn yet: it reads the row when it is */ }
    try { menu.refresh(); } catch { /* no menu yet */ }
  }
  // A module or a Home that is only being tried: the page says who is looking. (A real dashboard's person is read further down.)
  if (embedded && !realRow && historyOf && personHost?.personId) {
    const row = embedPersonState(personHost.personId, INPUTS_KEY);
    const off = row?.subscribe?.(() => embedRowSeen());
    offEmbedVoice = () => { try { off?.(); } catch { /* gone */ } try { row?.destroy?.(); } catch { /* gone */ } };
    Promise.resolve(row?.load?.()).then(() => {
      if (torn) return;
      embedPerson = row; embedPid = personHost.personId;
      row?.startPolling?.();
      embedRowSeen();
    }).catch((err) => console.error('kiosk: the person’s settings on a page', err));
  }
  const historyHost = createHistoryHost({
    personId: () => screenPersonNow() || (historyOnSite ? null : historyOf && personHost.personId) || null,
    makePersonState: (pid, key) => (pid && historyOf?.personStateURL
      ? createState({ url: historyOf.personStateURL(pid, key), user: historyOf.user, cacheKey: `person:${historyOf.user}:${pid}:${key}`, push: historyOf.push })
      : null),
    // agent history (2026-10-08): "your Nimrod folder" is written by the media agent on this computer when it offers
    // it (no browser folder permission to lapse after a restart), else by the browser as before. The agent is found
    // among this screen's media sources on this computer. None on a local backend (the suites): no registry there.
    folder: nimrodFolder({
      // (row 2.91) this browser's tag in the files it writes, so two devices sharing a Drive folder never share a file.
      browser: folderSink({ device: deviceTag() }),
      agent: makeState ? null : agentSink({ candidates: async () => localAgentBases(
        await createMediaSourcesClient({ user, cache: true, personId: screenPersonNow() || null }).list()) }),
    }),
    server: historyOf?.personHistoryURL ? serverSink({ urlFor: historyOf.personHistoryURL, user: historyOf.user }) : null,
    // History to the drive (2026-10-08): every record of this person's on the device is copied when their Nimrod folder
    // becomes reachable (chosen, allowed again, a drive plugged in), not only the panels mounted now.
    screenId: () => profileId,
    device: historyOf ? deviceTag() : '', push: historyOf?.push || null,          // the same game results on their other devices (row 2.767, device_pass.js)
    sweep: deviceSweep(),
    view: window,
  });
  historyHost.watch();   // history to the drive: looks for the folder while it is the chosen place; never prompts
  // *** THE SCREEN'S DIAL BRAIN (row 2.422; dial_host.js argues why here and not in a Dial panel). *** It hears the Dial's
  // words, keeps its place across a change of dashboard, and walks the screen's person's scenes. Every read is for the
  // person the screen is for at that moment (a screen that learns its person later reads theirs from then on).
  const dialScenesRows = new Map();
  // (2026-12-27, beta; dial_popup.js argues it) With no Dial panel on the dashboard, the menu shows for a moment when the
  // Dial is used. Held by the version watch's own list (`seasonCalm`), but not for 'input' or 'helping': somebody who has
  // just touched this screen, or is helping from another one, is not in the middle of something a corner drawing spoils.
  const DIAL_POPUP_OK = new Set([null, 'input', 'helping']);
  const dialPopup = embedded ? null : createDialPopup({
    host: kioskEl, bus,
    choice: () => (choiceRow().get?.() || {})[DIAL_POPUP_KEY],
    held: () => callOnNow() || !DIAL_POPUP_OK.has(seasonCalm ? seasonCalm() : null),
  });
  const dialHost = createDialHost({
    bus,
    onUsed: () => { devicesUsed.add('dial'); dialPopup?.used(); },
    say: (text) => { try { output?.say?.(text); } catch { /* no voice yet */ } },
    readScenes: async () => {
      const pid = screenPersonNow();
      if (!pid) return null;
      let st = dialScenesRows.get(pid);
      if (!st) {
        try { st = childCtx({ id: 'dial-host' }).makePersonState(pid, SCENES_KEY); } catch { st = null; }
        if (!st) return null;
        dialScenesRows.set(pid, st);
      }
      try { await st.load(); } catch { /* offline: what is cached */ }
      return st.get?.() || null;
    },
    dashboards: async () => {
      // (2026-12-13) The account's, unless it keeps them per person (dashboards_scope.js).
      dashBy();
      try { await dashScopeK?.ready; } catch { /* the usual */ }
      const pid = dashBy() === 'person' ? screenPersonNow() : '';
      return ((await profiles.list(pid || undefined)) || []).map((p) => ({ id: p.id, name: p.name }));
    },
    modulesOf: async (id) => ((await profiles.get(id))?.modules || []),
    titleOf: (type) => getManifest(type)?.title || type,
    teamAddress: teamFrom(),
  });
  // (rows 2.413, 2.424; buttons_host.js argues it) THE YES / NO / OTHER BUTTONS act on the selected module: the Dial's, when
  // it has one, else the panel the switch is on. With nothing to drive, the word is said aloud and shown.
  const buttonsHost = createButtonsHost({
    bus,
    dial: dialHost,   // (row 2.427) in the Dial's menus, blue Select, red Back, both Home
    selected: () => {
      const r = panelSubject();   // the Dial's own module comes first, in buttons_host.js
      return r && r.id && r.type ? { id: r.id, type: r.type } : null;
    },
    say: (text) => { try { output?.say?.(text, { source: 'buttons' }); } catch { /* no voice */ } },
    show: (text) => { try { output?.status?.(text, { source: 'buttons' }); } catch { /* not shown */ } },
    // (row 2.443) A word bound on the Devices page goes through the input bus, as a press and a release of the
    // "buttons" device. Unbound, the defaults above stand.
    route: (word) => {
      const inp = runtime?.input;
      if (!inp?.activeAt?.('buttons', word)?.length) return false;
      inp.down('buttons', word);
      inp.up('buttons', word);
      return true;
    },
  });
  // (2026-12-21; unit_host.js argues it) THE UNITS PLUGGED INTO A DIAL: its keyboard types here or is this screen's
  // keyboard, its joystick is a mouse for this screen's cursor (cursor_drive.js, up a little later, hence the getter),
  // and its Byte Button does what the Devices page binds (else 1 to 4 are Yes, No, Other, Problem).
  const unitHost = createUnitHost({
    bus,
    cursor: () => cursorDrive,
    buttons: buttonsHost,
    route: (word) => {
      const inp = runtime?.input;
      if (!inp?.activeAt?.(BYTE_BUTTON_DEVICE, word)?.length) return false;
      inp.down(BYTE_BUTTON_DEVICE, word);
      inp.up(BYTE_BUTTON_DEVICE, word);
      return true;
    },
    show: (text) => { try { output?.status?.(text, { source: 'bytebutton' }); } catch { /* not shown */ } },
  });
  // DRIVE STATUS TO THE NIMROD FOLDER (2026-10-10, Mike: "Let it be saved wherever the user wants"; storage_view.js
  // startDriveNotes argues it): this screen notes how its picture drives are doing - times, counts, free space, never
  // a file name - in the same Nimrod folder its history goes to, so they can be seen wherever that folder can be
  // opened. Never the site. Nothing is read while saving is off on this device or no Nimrod folder is chosen. Not on a
  // local backend (the suites).
  let driveNotes = null;
  let driveNotesGone = false;
  if (!makeState) {
    import('./storage_view.js').then(({ startDriveNotes }) => {
      if (driveNotesGone) return;
      driveNotes = startDriveNotes({
        listSources: () => createMediaSourcesClient({ user, cache: true, personId: screenPersonNow() || null }).list(),
        folder: () => historyHost.folder,
        readBy: () => { try { return screenNames.get(profileId) || ''; } catch { return ''; } },
      });
    }).catch((err) => console.error('kiosk: drive notes', err));
  }

  // *** THE PANEL SOMEBODY IS WORKING ON (row 2.748, Mike 2026-12-23: "flip through the different modules and go through
  // their settings ... I want to see the settings and see the effect they have on the module side by side"). *** A Settings
  // panel and an information panel follow it. Picked: a press anywhere in a panel, its button on the bar, or a switch moving
  // to it. CHECKED FIRST: the router's focus is only the last two, and a press inside a panel does not move it (it would
  // change what a switch acts on), so this is told by both and changes neither.
  // Never those two themselves: they are looked at, not worked on. Nor a press in a conversation (`data-not-picked`), so
  // writing about a panel does not take its settings away.
  const PICK_NEVER = new Set(['settings', 'datainfo']);
  let pickedId = null;
  const pickWatchers = new Set();
  const pickedRec = () => {
    const recs = menuPanelRecs().filter((r) => r && !PICK_NEVER.has(r.type));
    return recs.find((r) => r.id === pickedId) || recs[0] || null;
  };
  const pickedPanels = {
    get: () => { const r = pickedRec(); return r ? { id: r.id, type: r.type, title: r.title } : null; },
    on: (fn) => { pickWatchers.add(fn); return () => pickWatchers.delete(fn); },
  };
  function notePicked(id, { pressed = false } = {}) {
    const rec = menuPanelRecs().find((r) => r.id === id);
    if (torn || !rec || PICK_NEVER.has(rec.type)) return;
    const moved = pickedId !== id;
    pickedId = id;
    for (const e of [...menuViews]) {
      try {
        if (!e.follows() || e.view.subjectId() === id) continue;
        // An open list is somebody part way through a choice. A press on another panel leaves it when it is that panel's own
        // setting; a list of the screen's (Colours, on the landing) stays, and so does every list when a switch only passes.
        if (e.view.page()) { if (!pressed || e.view.tab() !== 'module' || !['module', 'instance', null].includes(e.view.scope())) continue; e.view.closePage(); }
        e.view.setSubject(id);
      } catch (err) { console.error('kiosk: settings panel, follow', err); }
    }
    if (moved) { try { tellPicked(); } catch { /* the bar is not built yet */ } }
    if (moved) for (const fn of [...pickWatchers]) { try { fn(pickedPanels.get()); } catch (err) { console.error('kiosk: picked panel', err); } }
  }

  // THE PANELS THAT WEAR A THEME OF THEIR OWN (row 2.781; panel_theme.js), told what this screen allows at every paint. In a
  // try, each: early in boot some of these do not exist yet, and then a panel gets the plain answer and is painted again.
  const panelThemes = createPanelThemes({ env: () => {
    let motion = 'gentle', sceneSettings, contrast = false, surface = PANEL_SURFACE_DEFAULT;
    try { motion = sceneMotion(); } catch { /* not yet */ }
    try { sceneSettings = sceneSettingsFrom(sceneRow()); } catch { sceneSettings = sceneSettingsFrom({}); }
    try { contrast = contrastFirst(); } catch { /* not yet */ }
    try { surface = shownPanelSurface(settings.get()); } catch { /* not yet */ }
    return { motion, sceneSettings, contrast, surface, flashLimit: flashLimitNow };
  } });
  // DO GAMES READ ALOUD: the person's own setting, off until they turn it on (game_voice.js). An embed reads the main look's row.
  const gameVoice = createGameVoice({ read: () => (embedded ? embedPerson?.get?.() || personLook?.get?.() : personRow) });
  const childCtx = (mod) => ({
    bus, user, profileId, gameVoice,
    ...(firstBoard ? { keepFirst: firstBoard.keep } : {}),
    // Where this person's history is kept (above): plays.js `panelPlays` copies through it.
    history: historyHost,
    // *** THE SETTINGS PANEL (modules/settings.js) MOUNTS THIS SCREEN'S OWN MENU (2026-10-03). *** Mike: "The
    // settings module should be the same as the settings menu. There shouldn't be 2 different things." A promise
    // of the menu's handle drawn into `host` (`settingsMenuFor`): the same rows, tabs, levels and pages as ⚙.
    settingsMenu: (host, opts = {}) => menuReady.then(() => settingsMenuFor(host, opts || {})),
    // The panel somebody is working on (row 2.748; `notePicked`): { get() -> { id, type, title } | null, on(fn) -> off }.
    pickedPanel: pickedPanels, panelThemes,
    // (row 2.95) A panel whose own menu rows changed by themselves (YouTube's search answer landing, a while after
    // the press) asks for a repaint: the open ⚙ menu and every Settings panel show it. Nothing when none is open.
    menuChanged: () => { try { syncFrom(); } catch { /* the menu is not up yet */ } },
    // WHOSE SCREEN THIS IS. Resolved in the background below, so it is a FUNCTION rather
    // than a value - a module mounted before the lookup returns would otherwise capture
    // null forever. Bindings have been per-person since the input runtime landed; this is
    // media catching up to the same idea.
    // 2026-10-02: the screen's "person known" answer first (settled from the screen's row before any
    // panel mounts -- see `personKnown`), then the background lookup's.
    get personId() { return personKnown.get().personId || personId || null; },
    myPlace,   // (row 2.814) the person's one location

    // THE ANSWER ITSELF, retained (person_known.js): `get()`, `subscribe(fn)`, `whenSettled()`. A panel
    // that must not use a person before the screen knows (a media list) waits on it; one that draws
    // first follows it. Hosts without it (home.js, the suites' own ctx) are treated as already settled.
    personKnown,
    // THE SITE SAYING "THAT CHANGED" (push.js), for something that is neither a setting nor an event log: `on(path, fn)`
    // returns its own off, `up()` is whether the line is open now (site_feed.js reads less often while it is).
    siteNews: push ? { on: (path, fn) => push.subscribe(path, fn), up: () => push.isConnected() } : null,
    rootBus: bus, instanceId: mod.id,
    // The other panels here, by name, for one that wires things to them (row 2.878: maker_project.js).
    screenPanels: () => (arr.profile()?.modules || []).filter((m) => m && m.id && m.id !== mod.id).map((m) => ({ id: m.id, type: m.type, name: arr.recFor?.(m.id)?.title || getManifest(m.type)?.title || m.type })),
    // One of them, as the edit card has it: its settings are its own (maker_opened.js, which says so to whoever changes them).
    panelRec: (id) => { const r = arr.recFor?.(id); return r ? { id, type: r.def?.type || r.type, title: r.title, state: r.state || null, instance: r.instance || null } : null; },
    // What a note made in Nimrod's notes says about where it was made (modules/nimrod.js noteContext).
    // `person` (2026-10-07, row 2.54): who this screen is for, when it knows (the people bar's name).
    noteContext: () => {
      let person = null;
      try { person = (whoState && whoState.name) || null; } catch { person = null; }
      return { dashboard: arr.profile()?.name || null, person };
    },
    // The hosting page's word for the person looking (the `personHost` option): embedded only.
    personHost: embedded && personHost && typeof personHost === 'object' ? personHost : null,
    // *** THE OUTPUT BUS, WHICH THE KIOSK DID NOT HAVE. *** Exactly the gap input_runtime.js
    // closed on the other side: the whole output layer was constructed inside the Output TAB,
    // so "how you want to be told things" was configurable where a clinician sets up and
    // silent where the person actually lives. A module that wants to SAY something had
    // nowhere to say it.
    //
    // A getter for the same reason personId is: it is built lazily below, and a module
    // mounted first would otherwise capture undefined forever.
    get output() { return output; },
    // *** THE CALL TRANSPORT — the reason the Call panel could never ring. ***
    //
    // `modules/call.js` has always read `ctx.callTransport` and nothing ever supplied one,
    // so the panel mounted, showed its idle state and waited forever. It is built LAZILY
    // from the drive socket, because that socket is opened during the async person lookup
    // below and a module mounted before it resolved would otherwise capture null for good —
    // the same reason `personId` and `output` are getters.
    //
    // ONE SOCKET, NOT TWO. Signalling rides the connection this screen already has: it is
    // already authenticated, it already knows which two devices belong to one person, and
    // it already reconnects on facility wifi. A second socket would be a second thing to
    // get all three of those right.
    // (Built by `callTransportNow`, below: since 2026-10-02 the screen builds it itself the moment the drive
    // socket attaches, so a screen with no Call panel can still ring - call_notice.js.)
    get callTransport() { return callTransportNow(); },
    // The arbiter itself, for a module that MAKES continuous sound - a music bed, a video.
    // A module that only speaks wants `output`; this is for the things that keep playing.
    audio,
    // What hiding a panel does to its sound (hide_sound.js, ad7dc49). A getter: it is built just after the
    // screen's settings row (a later `const`), and a read before then is null, not a ReferenceError.
    get hidePolicy() { try { return hideSound; } catch { return null; } },
    micOwner,
    // Is this dashboard on somebody else's login, and shared with this one? A module that keeps something the site would not (a board) asks.
    sharedHere: () => { try { return !!arr.profile()?.theirs; } catch { return false; } },
    // WHERE SOMEBODY IS POINTING, for a module that wants a position rather than a verb -
    // `comet.js` is the reason it exists. A getter for the same reason `output` is: the input
    // runtime is built further down, and a module mounted before it would capture undefined
    // forever. Modules read the aim off the BUS; this handle is only for `latest()`, so a
    // panel mounted mid-session can start under her hand instead of blank.
    get aim() { return runtime?.aim || null; },
    cameraOwner,
    automation,
    // THE SCREEN'S FLASH LIMIT (flash_limit.js `flashLimit(ctx)`): a getter, so a module that reads it
    // when it needs it follows a changed setting. No limit unless somebody (or the starting-defaults
    // layer) chose one (8a89e31).
    get flashLimitPerSecond() { return flashLimitNow(); },
    // When this screen warns about flashing (flash_warning.js), for the Module Maker, which asks before it plays something that can.
    get flashWarning() { return String((settings.get() || {})[FLASH_WARNING_KEY] || FLASH_WARNING_FIELD.default); },
    // How moving scenes move here now (a dashboard's place with one of its own, modules/view.js).
    sceneMotion: () => sceneMotion(),
    personSign,
    // THE SCREEN'S "MUSIC IN GAMES" (game_music_setting.js), read when a game asks.
    gameMusic: () => siteMusicOf(readScreen()),
    // THE AVATARS' CONTEXT (avatarContextNow above): a module that draws people's faces (the call tile)
    // hands this to its avatar cache, so faces moving, the flash limit and "other people's avatars" reach it.
    avatarContext: () => avatarContextNow(),
    // The voice recordings this screen keeps (modules/voice_review.js): the recorder's own store, so the
    // review panel sees what was just kept, and the person's row for its retention wording.
    get voiceStore() { return voiceStore; },
    personRow: () => personRow,
    // CALLS WAIT TO BE ANSWERED (Mike, 2026-10-12): a Call panel answers by itself only for a caller on the person's
    // "May drop in" list - `by` is the SERVER-STAMPED caller (drive.py stamp_signal), never a name a page sent.
    // `byOwner` (2026-10-14): the server's word that the caller owns these screens - the owner drops in once Auto answer is ticked for them.
    // (row 2.167, 2026-11-02) A call placed FROM A SCREEN never drops in: it rings and waits (the server's `byScreen`).
    // (quiet hours, 2026-11-07) a drop-in at night rings and waits unless the screen's row says "as by day".
    blurSeconds: () => blurSecondsOf(personRow || {}),       // how long the room's picture is blurred when one did (blurred_start.js)
    mayDropIn: (from) => mayDropInNow(from) && quietDropInAnswers(quiet?.state?.()),
    // (quiet hours) the Call panel's spoken ring, left out at night for a caller the "calls ring for" row leaves out.
    // (row 2.456) ...and while this screen's person has Do not disturb on, unless the screen's "how a call rings" says As usual.
    ringSilent: (from) => !quietRingAllows(quiet?.state?.(), mayDropInNow(from)) || dndCallNow().quiet,
    // (row 2.456, Mike 2026-12-08: "they should only be audio calls") during Do not disturb, a call answered here is sound only.
    dndSoundOnly: () => dndCallNow().soundOnly,
    // WHAT THE SCREEN LENDS THE CALLER DURING A CALL (2026-10-12; "see" or "drive", and how long, 2026-10-14): until the
    // call ends by default, a set time that still ends with it, or "always" for a caller with the guardian set. The
    // server checks this screen answered that call and lends it to that call's own caller (screen_access.py).
    lendScreen: ({ session, on = true, what = 'see', length = null } = {}) => (drive && typeof drive.lend === 'function'
      ? drive.lend({ what, session, on, length: length ?? lendLengthOf(personRow || {}) }) : Promise.resolve(null)),
    // SUBTITLES ON A CALL PANEL'S CALL (row 2.144, 2026-10-31): the same three the call view has (callSubtitlesFor), for
    // a call a Call panel on a dashboard holds - answered or placed. The panel hands its own box, the call's transport,
    // the caller and whether the call is still its own; this screen's rows and its person's choice make the plan.
    // Returns `{ startOwn(track), stop() }`, or null. (The call view's own Call module gets null here: it has its own.)
    callSubtitles: ({ host = null, transport = null, from = null, live = () => true } = {}) => (torn ? null
      : callSubtitlesFor({ host, transport, from, live, plan: callSubtitlesPlanNow() })),
    // CALLING OUT FROM A CALL PANEL (row 2.167, Mike 2026-10-31: "You should be able to make calls to your contacts
    // through the call module"). A caller's socket to the person called - its own, because this screen's socket is its
    // own person's room - CALLING AS the person this screen is for (the far end names them, app.py `_caller_on_screen`),
    // and a caller's transport on it. Connected, not pressing (`idle`): a call never makes that screen say "helping".
    // The panel closes both when the call ends. Only on a real screen: not on a page showing one (Home, the modules
    // page), not on a local backend (no site to call through) - there the panel offers no calls.
    ...(!makeState && !embedded ? {
      dialOut: ({ personId: target, onPresence = null, onState = null } = {}) => {
        if (!target || torn) return null;
        const link = connectDrive({ personId: target, role: 'driver', user, idle: true,
          callAs: personKnown.get().personId || personId || '', onPresence, onState });
        const transport = createCallTransport({ link, role: 'driver', config: (settings.get() || {}).call || {},
          onLog: (...a) => console.debug('call out:', ...a) });
        // HOW OFTEN CALLS CANNOT CONNECT (2026-11-01): this screen PLACED the call, so it reports it once, "direct" or
        // "failed", exactly as the caller page does (call_outcome.js argues which end reports: the caller, never the end
        // that answered). Its listeners go with the transport the panel destroys.
        watchCallOutcome(transport, postCallOutcome({ user }));
        return { link, transport };
      },
    } : {}),
    // "PLAY THIS GAME TOGETHER", asked from a call (2026-10-12; routeGameAsk below): a game panel that can open a room on
    // the call listens here, and returns true when it took the ask. The ask has already met the person's input gate.
    onGameAsk: (fn) => {
      if (typeof fn !== 'function') return () => {};
      gameAskSubs.add(fn);
      return () => gameAskSubs.delete(fn);
    },
    // "Your own voice model" (the Voice model module, modules/voice_model.js, 2026-10-04): the screen's recorder,
    // so reading phrases arms it, and a writer for ONLY that person's own voice-model rows - the panel can
    // flip "Use my own voice model" and set its port, and nothing else on the row.
    get voiceRecorder() { return voiceRec; },
    // WHO IS TALKING (row 2.56): the recogniser's voice seam (speech_engines.js makeVoiceId) - so a module can set
    // up or forget a voice, and list who is set up here (names, never numbers). null while nothing listens.
    get voiceId() { return speechRec?.voiceId || null; },
    saveVoiceModel: (patch) => {
      const keys = new Set(VOICE_MODEL_FIELDS.map((f) => f.key));
      const clean = Object.fromEntries(Object.entries(patch || {}).filter(([k]) => keys.has(k)));
      if (!personInputs?.set || !Object.keys(clean).length) return false;
      try { personInputs.set(clean); return true; } catch (err) { console.error('kiosk: voice model setting', err); return false; }
    },
    ...(sources ? { sources } : {}),
    makeState: (key, opts) => stateFor(key, opts),
    // The shared game-results stream goes through the history host (history_place.js `route`): on the site's log as
    // always unless the person chose another place for game results. Every other stream is untouched.
    makeEvents: (key, opts) => (key === GAMEPLAY_STREAM
      ? historyHost.route('games', eventsFor(key, opts), { key: profileId })
      : eventsFor(key, opts)),
    // *** REVIEW BY PLAYING (pack_reviews.js). *** The ACCOUNT's review log - not this screen's, not the
    // person's: a question passed on a phone counts on every screen of the account - plus the packs waiting
    // for review. A local backend (the suites, signed out) keeps the log in its own store under `_account`.
    // `lazy`: a pack is fetched when something here plays from it, not every pack for every panel (pack_reviews.js).
    makePackReviews: (opts = {}) => createPackReviews({
      ...opts,
      events: makeEvents ? makeEvents('question-reviews', { pollMs: 30000 }, '_account') : null,
      user, push, bus, pollMs: 30000, lazy: true,
    }),
    // "ASK FOR MORE" (row 2.710, ask_more.js): the form, over this screen. Not on a local backend (the suites, signed
    // out): there is no list to put a request on, and the panels then show no button.
    ...(makeState ? {} : { askMore }),
    // *** THE MODULES LIBRARY AS A PANEL OF ITS OWN (2026-10-02, modules/library.js). *** A function of the
    // instance id, not a value bound to `mod`: a dashboard module hands its children THIS ctx (extended), so a
    // library inside it asks with its own id. Picking there turns that panel into the pick, in its place.
    libraryHost: (instanceId) => libraryHostFor(instanceId),
    // "How you choose things" (6fd7575): 'point' or 'step', read when asked (a module mounted at boot, before
    // the menu below exists, gets the default rather than a ReferenceError).
    chooseMode: () => { try { return chooseModeNow(); } catch { return chooseModeOf(null); } },
    // LIVE AND BETA (2026-10-14, beta.js): the person's "Beta things" choice, read when asked, the same way; and
    // kept on that same row when a list changes it ("Hide these" in the Modules library).
    showBeta: () => { try { return betaShowNow(); } catch { return betaShowOf(null); } },
    setShowBeta: (v) => { try { choiceRow().set?.({ [BETA_KEY]: betaShowOf(v) }); } catch (err) { console.error('kiosk: beta', err); } },
    // A SCREEN, OR A PAGE SHOWING ONE (2026-10-02, profile.js): true on a real screen, false when this kiosk is
    // embedded in another page (Home, the modules page). "A screen never places a call" reads this first.
    isScreen: !embedded,
    // play on (row 2.68): the screen's Devices -> Speakers choice for a kind of sound ('' = the computer's default).
    // Read when asked; `settings` is declared further down (nestLiveDepth's pattern).
    speakerRoute: (kind) => { try { return String((settings.get() || {})[speakerKey(kind)] || ''); } catch { return ''; } },
    // which microphone (2026-10-26, mic_choice.js): the screen's Devices -> Microphone ('' = the computer's default).
    micRoute: () => micValue(),
    // backup source (2026-10-08): the screen's "Backup folder for this screen" ('' = each panel's own default), read when
    // a panel's source fails; media_sources.js argues it. Read when asked, like `speakerRoute`.
    screenBackup: () => { try { return String((settings.get() || {})[BACKUP_KEY] || ''); } catch { return ''; } },
    // Row 2.876, the Mixing board: the panels of this screen, the whole screen's sound, the volumes the bar's Sound section and Settings
    // use, and a meter for one panel. The meter never makes the effects chain; until something has played there is nothing to measure.
    soundBoard: { model: () => { try { return barModel(arr, runtime, { audio }); } catch { return null; } }, audio, bus,
      master: () => master, mixer: () => mixer, listen: (id) => fxReal?.listen(id) || null },
    // How long after the last press a game stops counting as being played (game_start.js gameIdleMsOf; a suite's seam).
    ...(Number.isFinite(gameIdleMs) && gameIdleMs > 0 ? { gameIdleMs } : {}),
    // HOW MANY PANELS SHARE THIS PANEL'S DASHBOARD (game_start.js `panelAlone`: "when it is the only thing on
    // the dashboard"), or null when this panel is not one of the showing dashboard's (a nested one, a library).
    // A getter, read when asked; `this.instanceId` so a ctx extended for a dashboard's child asks about the child.
    get panelCount() {
      try {
        const id = (this && this.instanceId) || mod.id;
        const recs = menuPanelRecs();
        return recs.some((r) => r && r.id === id) ? recs.length : null;
      } catch { return null; }
    },
    // *** ROW 2.38: A DASHBOARD PLACED ON THIS SCREEN SHOWS ANOTHER ONE (modules/view.js). *** It is one
    // level deep (`nestDepth`; the screen's own dashboard is built with 0, `buildDashboard`), it opens ITS
    // dashboard's rows with these UNSCOPED makers (`makeState` above is bound to the screen showing), and
    // how many levels move live is the screen's setting (dashboard_nest.js argues the default). Arrows and
    // a getter: `stateForProfile` and `settings` are declared further down.
    nestDepth: 1,
    profiles,                 // the screens client: a nested dashboard reads the record of the one it shows
    nestMakeState: (key, opts, pid) => stateForProfile(key, opts, pid),
    nestMakeEvents: (key, opts, pid) => eventsForProfile(key, opts, pid),
    nestLiveDepth: () => { try { return nestLiveDepthFrom(settings.get() || {}); } catch { return undefined; } },
    // PER-PERSON state, distinct from `makeState`'s per-profile/instance scope (see
    // `profile.js`'s `stateURL` vs `personStateURL`). For a module that needs to read/write
    // something that must follow the PERSON across screens - e.g. a device module reading
    // their real input-bindings record - not something scoped to this one placement.
    // SAME SIGNATURE AS EVERY OTHER `makePersonState` IN THIS CODEBASE - `(personId, key,
    // opts)`, personId first, not curried (see `local_store.js`'s backend version and
    // `home.js`'s own comment on the convention; `module_try.js`'s `createTryHost` already
    // wires its host's version straight through unchanged). A caller reads `ctx.personId`
    // itself (a getter, resolves in the background like `output`/`aim` already do) and
    // passes it in - this function does not chase the resolution itself, so its contract
    // is identical whether the caller already has a personId or is still waiting on one.
    // Returns `null` (a real, handleable answer, not an error) if personId is falsy or this
    // deploy has no person-state endpoint.
    makePersonState: (pid, key, opts = {}) => {
      if (!pid || !profiles.personStateURL) return null;
      return createState({
        url: profiles.personStateURL(pid, key), user,
        cacheKey: `person:${user}:${pid}:${key}`, push, ...opts,
      });
    },
    // (2026-11-30) A PERSON's mailbox, the same shape as the settings page's (`makePersonEvents`): the Notifications
    // page in a panel (modules/settings_pages.js) offers the remote channel with it. Null with no person or no endpoint.
    makePersonEvents: (pid, stream, opts = {}) => {
      if (!pid || !profiles.personEventsURL) return null;
      return createEvents({ url: profiles.personEventsURL(pid, stream), user, push, ...opts });
    },
    // (2026-11-30, notifications step 3) The ACCOUNT's notification groups (notify.js "GROUPS"): one row for the whole
    // login, kept up to date by the push. Null on a local backend (the suites, signed out): no account row there.
    makeNotifyGroups: () => (profiles.notifyGroupsURL && !makeState
      ? createState({ url: profiles.notifyGroupsURL(), user, cacheKey: `account:${user}:notify-groups`, push })
      : null),
    // (row 2.878) What was saved as a module in the Module Maker, for every dashboard on the login (maker_made.js createMadeRows).
    // Null signed out and in the suites. A dashboard live on Home is given `makeState` and is still the site's, so it has it.
    makeMadeRow: (opts = {}) => (user && profiles?.madeModulesURL && (!makeState || embedded)
      ? createState({ url: profiles.madeModulesURL(), user, cacheKey: `account:${user}:made-modules`, push, ...opts })
      : null),
    // (row 2.878) On a dashboard shared with this login: what somebody built that this panel shows, and the login's yes or no to all of those.
    othersBuilt: user && profiles?.shownModule ? { shown: () => profiles.shownModule(arr.profile()?.id, mod.id), show: (on) => profiles.showOthersBuilt(on), may: () => profiles.othersBuilt?.() } : null,
    // players (2026-10-06): WHO IS PLAYING ON THIS SCREEN (the ⚙ menu's Players tab; player_picker.js). A game whose own
    // "Players" says "This screen's players" reads these. `seats()`: in turn order, a person's name as this login
    // knows them now; empty is the screen's person alone. `self()`: the screen's person. `subscribe(fn)`: told when
    // the seats change. play as (row 2.80): wrapped per panel, so a game started by voice "as Robin" plays as Robin
    // (`override()`, play_as.js) and no other panel does.
    screenPlayers: playAs.wrap(screenPlayersHost, mod.id),
  });

  // *** "EVERY <MODULE> PANEL": THE MODULE LEVEL OF THE CHAIN (2026-10-02; settings.js "LEVELS"). ***
  // A value set for every panel of one kind, kept on THIS SCREEN's row under `moduleDefaults: { type: {...} }`.
  // A panel that has not set a key itself reads the kind's value: its state handle is LAYERED
  // (`withTypeLayer`), so the module needs no change -- it reads `ctx.state.get()` as it always has. A
  // panel's own value always wins; setting it back to null ("follow") hands it back to the kind.
  //   WHY THE SCREEN'S ROW, argued: FOR the person's (every Photos panel they ever see), a caregiver tuning
  //   one screen would change another screen in another room. FOR the screen's (chosen): the chain puts the
  //   module level ABOVE the screen's in specificity, and the row it is kept on is the one the screen
  //   already owns -- nothing new to store. A person-wide version is a later level, on Mike's list.
  // Nothing has a kind's value until somebody sets one, so every screen today reads exactly as it did.
  const MODULE_DEFAULTS_KEY = 'moduleDefaults';
  const isSetValue = (v) => v !== undefined && v !== null;
  function typeDefaults(type) {
    let all;
    try { all = (settings.get() || {})[MODULE_DEFAULTS_KEY]; } catch { all = null; }
    const t = all && typeof all === 'object' ? all[type] : null;
    return t && typeof t === 'object' && !Array.isArray(t) ? t : null;
  }
  function writeTypeDefault(type, key, value) {
    const all = { ...((settings.get() || {})[MODULE_DEFAULTS_KEY] || {}) };
    const cur = { ...(all[type] || {}) };
    if (isSetValue(value)) cur[key] = value; else delete cur[key];
    if (Object.keys(cur).length) all[type] = cur; else delete all[type];
    settings.set({ [MODULE_DEFAULTS_KEY]: all });
  }
  /**
   * (row 2.425) A SCENE'S ITEM OPENS WITH ITS OWN SETTINGS (scenes.js argues it): `fixed` is laid OVER the row for this
   * opening only. A key the module (or its menu) then sets itself is handed back to the row at once, so a change made
   * while it is open works and is not overruled; the next opening starts from the scene's values again. Nothing of
   * `fixed` is ever written to the row.
   */
  function withFixedLayer(base, fixed) {
    if (!base || typeof base.get !== 'function' || !fixed || typeof fixed !== 'object') return base;
    const over = { ...fixed };
    if (!Object.keys(over).length) return base;
    const merged = () => ({ ...(base.get() || {}), ...over });
    return Object.assign({}, base, {
      get: merged,
      set(patch, ...rest) {
        if (patch && typeof patch === 'object') for (const k of Object.keys(patch)) delete over[k];
        return base.set?.(patch, ...rest);
      },
      subscribe(fn) {
        if (typeof fn !== 'function') return () => {};
        return base.subscribe?.(() => fn(merged())) || (() => {});
      },
    });
  }
  // *** "USE MY THEME EVERYWHERE IT CAN" (row 2.781 part 2; Mike, 2026-12-25: "I don't feel like you want to have the pain in the
  // butt as the end user of having to go through every, module that you download that someone else made"). *** One switch on the
  // person's row, off by default. On, their theme shows on a dashboard that keeps its own, on a panel with a theme of its own,
  // and in a module that has a look of its own and says how it follows the theme: a setting declared with `themed: <the value
  // that follows>` (Town's "Which town"). LAID OVER, NEVER WRITTEN: turned off, every choice is as it was.
  //   OFF BY DEFAULT, argued: FOR on, nobody meets another person's theme by surprise. AGAINST, and it decides it: a theme
  //   somebody just picked for one panel would not show, and nothing would say why.
  //   THE MAKER'S OPT-OUT IS SAYING NOTHING. A board keeps its own colors and pictures (somebody may find a word by its picture),
  //   and a scene or a picture somebody chose to look at is what that panel is for, not how it looks.
  function themeEverywhere() {
    try { return ((embedded ? personLook?.get?.() : personRow) || {})[THEME_EVERYWHERE_KEY] === true; } catch { return false; }
  }
  function themedOver(type) {
    const over = { [PANEL_THEME_KEY]: '' };
    try {
      let decls = getManifest(type)?.settings;
      if (typeof decls === 'function') decls = decls();
      for (const d of Array.isArray(decls) ? decls : []) if (d?.key && d.themed !== undefined) over[d.key] = d.themed;
    } catch { /* a module whose settings do not read keeps its own look */ }
    return over;
  }
  function withMyTheme(base, type) {
    if (!base || typeof base.get !== 'function') return base;
    const merged = () => (themeEverywhere() ? { ...(base.get() || {}), ...themedOver(type) } : base.get());
    const subs = new Set();
    const tell = () => { const row = merged(); for (const fn of [...subs]) { try { fn(row); } catch (err) { console.error('kiosk: a panel subscriber', err); } } };
    const all = (withMyTheme.all ||= new Set());   // on the function: a panel can mount before a `const` here would be ready
    all.add(tell);
    return Object.assign({}, base, {
      get: merged,
      subscribe(fn) {
        if (typeof fn !== 'function') return () => {};
        subs.add(fn);
        const off = base.subscribe?.(() => fn(merged()));
        return () => { subs.delete(fn); try { off?.(); } catch { /* gone */ } };
      },
      destroy() { subs.clear(); all.delete(tell); return base.destroy?.(); },
    });
  }
  /** The switch was turned: every panel hears its settings again. Nothing when it did not change. */
  function syncThemeEverywhere() {
    const on = themeEverywhere();
    if (on === !!syncThemeEverywhere.was) return;
    syncThemeEverywhere.was = on;
    for (const tell of [...(withMyTheme.all || [])]) tell();
  }
  function setThemeEverywhere(on) {
    const mine = lookRow();
    if (typeof mine?.set !== 'function') return;
    // Nobody chose a theme for this person yet: the one showing becomes theirs, or there would be nothing to use everywhere.
    const own = ((embedded ? mine.get?.() : personRow) || {}).theme, now = shownTheme();
    mine.set(on ? { [THEME_EVERYWHERE_KEY]: true, ...(!own && now ? { theme: now } : {}) } : { [THEME_EVERYWHERE_KEY]: null });
    try { syncShownTheme(); menu.refresh(); } catch { /* the row's own subscribe re-applies it */ }
  }
  function withTypeLayer(base, type) {
    if (!base || typeof base.get !== 'function') return base;
    const merged = () => {
      const own = base.get() || {};
      const t = typeDefaults(type);
      if (!t) return own;
      const out = { ...own };
      for (const [k, v] of Object.entries(t)) if (!isSetValue(own[k]) && isSetValue(v)) out[k] = v;
      return out;
    };
    const subs = new Set();
    let typeSig = JSON.stringify(typeDefaults(type));
    const offSettings = settings.subscribe?.(() => {
      const sig = JSON.stringify(typeDefaults(type));
      if (sig === typeSig) return;
      typeSig = sig;
      const row = merged();
      for (const fn of [...subs]) { try { fn(row); } catch (err) { console.error('kiosk: a panel subscriber', err); } }
    }) || null;
    // ONLY `get` / `subscribe` / `destroy` change, and `own()` is added: the menu's "Following: every
    // <module> panel" needs to know what the panel set itself. Everything else is the handle's own (an
    // own-property copy, which is also what automation.wrapState makes of it).
    return Object.assign({}, base, {
      get: merged,
      own: () => base.get() || {},
      subscribe(fn) {
        if (typeof fn !== 'function') return () => {};
        subs.add(fn);
        const off = base.subscribe?.(() => fn(merged()));
        return () => { subs.delete(fn); try { off?.(); } catch { /* gone */ } };
      },
      destroy() {
        subs.clear();
        try { offSettings?.(); } catch { /* gone */ }
        return base.destroy?.();
      },
    });
  }

  // (row 2.189) The person's shared row for a module type: ONE handle per type on this screen, shared by its panels, so a
  // change on one panel is on the others at once (their own handles would each wait for the next poll). Counted, so the
  // last panel of a type to go closes it. Null when the screen has nobody's name, or the site keeps no person rows.
  // (On the function, not a `const` beside it: a hoisted mountInstance called before this line would meet a const in its
  // temporal dead zone, the trap `personId` above describes.)
  // (Save as, 2026-11-26) `setup`: a NAMED setup's row of that type (shared_settings.js setupRowKey), counted the same way.
  function sharedModuleRow(type, setup = null) {
    const sharedRows = (sharedModuleRow.rows ||= new Map());   // type (or type~setup) -> { h, n, pid }
    const pid = screenPersonNow();
    // `makeState` given: this browser's own store (signed out) or a suite's, which has no person rows (as childCtx's own
    // makePersonState above it says): its panels keep their own settings, as before.
    if (!pid || !profiles?.personStateURL || !type || makeState) return null;
    const at = setup ? `${type}~${setup}` : type;
    let e = sharedRows.get(at);
    if (!e || e.pid !== pid) {
      let h = null;
      try {
        const key = setup ? setupRowKey(type, setup) : sharedRowKey(type);
        h = createState({ url: profiles.personStateURL(pid, key), user, cacheKey: `person:${user}:${pid}:${key}`, push,
          onRefused: () => { sayNote('That setting was not saved. It will be back to how it was the next time this page is opened.'); } });
      } catch (err) { console.error('kiosk: a shared settings row', err); h = null; }
      if (!h) return null;
      e = { h, n: 0, pid };
      sharedRows.set(at, e);
    }
    e.n += 1;
    const entry = e;
    return Object.assign({}, entry.h, {
      destroy() {
        entry.n -= 1;
        if (entry.n <= 0) { try { entry.h.destroy?.(); } catch { /* gone */ } if (sharedRows.get(at) === entry) sharedRows.delete(at); }
      },
    });
  }

  /** (row 2.189) `st` (a panel's handle) with the person's settings for its module under it. For `mountInstance` and for a dashboard
   *  module's own panels (`buildDashboard`), which had none until 2026-12-27: a setting made on one screen never reached them. */
  function withMyShared(st, type) {
    const keys = shareableKeys(getManifest(type));
    return withSharedLayer(st, keys.size ? sharedModuleRow(type) : null,
      { keys, dashboard: () => typeDefaults(type), openSetup: (id) => sharedModuleRow(type, id) });
  }

  async function mountInstance(mod, host) {
    if (host?.dataset) host.dataset.noteModule = mod.type;      // which module this is, for a comment left about it (talk_note.js)
    // `stateKey` (2026-10-02, "Switch module"): a panel switched to another type keeps the SAME instance
    // id (its place, its chip, its focus) but reads and writes ITS OWN row for that type, so the new
    // type starts fresh and the old one's settings are still there when it is switched back
    // (arrangement.js `switchPanel`).
    const rowKey = mod.stateKey || mod.id;
    // (row 2.189; Mike, 2026-11-26: "When editing something, it shouldn't be dashboard specific. That could be an option.")
    // Under the panel's own row and the dashboard's "every <module> panel", the PERSON'S settings for this module, one row
    // per type, shared by every panel of it on their screens (shared_settings.js argues what is never shared). A screen with
    // nobody's name on it has none, and is as before.
    const state = withGameVoice(automation.wrapState(mod.id, withMyTheme(withFixedLayer(withMyShared(withTypeLayer(stateFor(rowKey, mod.type === 'board' ? { onNotKept: (names) => sayBoardNotKept(names, mod.id) } : {}), mod.type), mod.type),
      mod.fixed), mod.type),
      { manifest: getManifest(mod.type) }), getManifest(mod.type), gameVoice);
    // The talk board's words go through the history host too (history_place.js `route`, kind `select` only): the
    // site's log as always unless the person chose another place for them.
    const events = mod.type === 'board'
      ? historyHost.route('words', eventsFor(rowKey), { key: rowKey })
      : eventsFor(rowKey);
    // `extendCtx`, NOT `{ ..., ...childCtx(mod) }`: a spread reads every getter on `childCtx` once and
    // hands the module the value it had at this instant, which is exactly what the getters exist to
    // avoid (a call panel mounted before the drive socket kept a null transport for good). 2026-09-30.
    const instance = mountModule(mod.type, extendCtx(childCtx(mod), { mount: host, state, events, ...(mod.thing ? { thing: mod.thing } : {}) }));
    await state.load().catch(() => {});
    await events.load().catch(() => {});
    // THIS PANEL'S OWN `panelSurface`, read off the SAME state row the module's own settings
    // live in, under a key no module declares — the module never sees this subscription, only
    // the host does. `state.subscribe` fires immediately (state is already loaded above) and
    // again on every later change, so a pick made through the menu reaches this exact `.k-mod`
    // the same tick the screen-wide setting reaches every panel that has NOT overridden it.
    // Anything other than an explicit solid/veil/clear — including 'default', or simply never
    // having been set — clears the attribute rather than writing 'default' into the DOM, so the
    // lower-specificity screen-level rule (kiosk.css) is what applies.
    state.subscribe((s) => {
      const v = s && s.instancePanelSurface;
      if (v === 'solid' || v === 'veil' || v === 'clear') host.dataset.panelSurface = v;
      else delete host.dataset.panelSurface;
      // A PAGE THAT SCROLLS (row 2.127, layout.js): this part's "Height on the page", on its own cell. Only in a page.
      const cell = host.parentElement;
      if (cell && cell.parentElement && cell.parentElement.hasAttribute('data-page')) cell.style.height = `${pageHeightOf(s && s[PAGE_HEIGHT_KEY])}vh`;
    });
    // THIS PANEL'S OWN SOUND (panel_sound.js, 2026-10-02): its volume, "sound like it's in the room", and on
    // a TV the things on it - kept on the same row, applied to the bus here, cleared when it goes.
    const offSound = watchPanelSound(audio, mod.id, state);
    // THIS PANEL'S DRIVEN SIZE, TURN, COLOUR AND MOVE (panel_drive.js, row 2.62): only ever set by an automation
    // rule (an overlay on the wrapped `state`), applied to this panel's box on top of wherever it was placed.
    const offDrive = watchPanelDrive(host, state);
    const offTheme = panelThemes.watch(host, state);   // THIS PANEL'S OWN THEME (panel_theme.js, row 2.781)
    instance.init();
    // A GAME THAT CAN FLASH says so over itself, once (row 2.124; flash_warning.js: a banner that goes by itself).
    try {
      const man = getManifest(mod.type);
      const setting = String((settings.get() || {})[FLASH_WARNING_KEY] || FLASH_WARNING_FIELD.default);
      if (!embedded && shouldWarn({ canFlash: !!man?.canFlash, setting, limit: flashLimitNow(), seen: flashSeen(mod.type) })) {
        markFlashSeen(mod.type);
        showFlashWarning(host, { title: man.title, onSetting: () => { try { bus.publish(SYSTEM_TOPICS.settings, { row: FLASH_ROW }); } catch { /* no menu */ } } });
      }
    } catch (err) { console.error('kiosk: flash warning', err); }
    state.startPolling(); events.startPolling();
    // `title` is LIVE (row 2.87, 2026-10-14): a module that says what it is showing (`titleNow()` - a Lineup, "YouTube
    // (Lineup)") names the panel by it, everywhere the screen names a panel; any other keeps its registered title.
    return { instance, state, events, type: mod.type, id: mod.id,
      get title() {
        let t = '';
        try { t = (instance.impl || instance)?.titleNow?.() || ''; } catch { t = ''; }
        return typeof t === 'string' && t.trim() ? t : instance.manifest.title;
      },
      el: host, offSound, offDrive, offTheme,
      ...(mod.stateKey ? { stateKey: mod.stateKey } : {}) };
  }
  function destroyRec(rec) {
    if (!rec) return;
    try { rec.instance.destroy(); } catch { /* noop */ }
    try { rec.offSound?.(); } catch { /* noop */ }
    try { rec.offDrive?.(); } catch { /* noop */ }
    try { rec.offTheme?.(); } catch { /* noop */ }
    rec.state.destroy?.(); rec.events.destroy?.();
  }

  // ---- per-profile settings: theme + the kiosk LAYOUT (data-driven) --------
  // (2026-10-04: a refused write is MERGED, not rebased wholesale -- doc_merge.js; the same as a swapped-in
  // screen's doc, `swapDoc` below. The whole arrangement is one key, `kiosk`, so the ordinary rebase laid this
  // screen's whole copy over another device's change. A change made here that gave way is said once.)
  // Which value stands when this screen and another device changed the SAME thing at once: 'theirs' (the
  // other device's, already accepted by the server; the screen says so) or 'mine'. Argued in doc_merge.js:
  // the edit that gives way must be the one whose author can be told, and only this screen can tell anyone.
  // Used for this doc, a swapped-in screen's, and a dashboard's own (handed to view.js as `ctx.conflictPrefer`).
  const CONFLICT_PREFER = 'theirs';
  // *** A LAYOUT SAVE MERGES THE PLACED LIST BY ID (2026-11-02; the widening doc_merge.js `keyPlaced` left open). ***
  // Merged by position, a panel added or taken out on another device made ANY change here a clash, so this screen's
  // move was dropped (the one editor's model, built once, made that certain after an add). Home and the composer
  // already merge by id; now every layout save here and in view.js does, so the rule does not depend on the host.
  const LAYOUT_MERGE = Object.freeze({ prefer: CONFLICT_PREFER, byId: true });
  const settings = stateFor('settings', {
    merge: (b, m, t) => mergeSettingsDoc(b, m, t, { prefer: CONFLICT_PREFER }),
    onLost: (lost) => sayLostEdit(bootProfileId, lost),
  });
  // Moving materials somebody changed on this screen (moving_stuff.js): whatever draws one is told when they change.
  settings.subscribe?.((s) => { if (!torn) setMine((s || {})[MINE_KEY]); });
  // The Microphone row changed: every microphone on this screen chooses again (spoken commands reopen, a call keeps its own),
  // and this browser remembers it for its other pages. An embed's row is not this computer's to remember.
  let micRowSeen = null;
  settings.subscribe?.((s) => {
    const v = String((s || {})[MIC_KEY] || '');
    if (v === micRowSeen || torn) return;
    const first = micRowSeen === null;
    micRowSeen = v;
    if (!embedded && (!first || v)) rememberMic(v);
    if (first && !v) return;
    micOwner.choose().catch((err) => console.error('kiosk: choose a microphone', err));
  });
  // HIDE = MUTE (ad7dc49): what hiding a sound-making panel does, asked once and remembered (choices row).
  // (The choices row is loaded in the background and closed on teardown: a handle never loaded reads
  // empty forever and writes against version 0.)
  const choicesState = stateFor('choices');
  choicesState.load().catch(() => {});
  const hideSound = createHideSound({
    memory: createChoiceMemory(choicesState),
    host: () => root,
    askTimeoutMs: () => (settings.get() || {}).hideAskTimeoutMs,
    // "Pause it" pauses a module that answers the pause verb (2026-10-02), sent to that panel on this bus.
    bus,
  });
  // The flash limit reads the screen's row from here on (see `flashLimitNow`).
  screenRowNow = () => settings.get() || {};
  settings.subscribe(() => { try { myPlace.changed(); } catch (err) { console.error('kiosk: location', err); } });   // a screen with no person keeps it here
  settings.subscribe((s) => { try { automation.load(s?.automations || []); } catch (err) { console.error('kiosk: automations', err); } });
  // ---- THE ARRANGEMENT: what is on this screen, and where (step 6 of the port, Stage 1) ------
  //
  // Resolving and partitioning the layout, the HUD overlays, the slots and the one-at-a-time stage,
  // focus and the unplaced swap, the rebuild a screen swap runs, `showModule`, recovery's hands, the
  // mirror/clock corners and the screen's links live in `arrangement.js` now -- moved verbatim, so
  // their long comments (and their history) went with them. This file keeps the shell. Built HERE,
  // before the first `settings.subscribe` below, because `applyLayout` runs from it; building it does
  // nothing else (no awaits, no mounts, no DOM). What it needs that the shell builds LATER is handed
  // over as a getter -- the input runtime, the health watch, the screen id a swap changes -- the same
  // reason `childCtx` uses getters. (`health` is a `const` further down: its getter is only called by
  // `swapPanel`, which only recovery calls, long after it exists.)
  // *** THE SWAPPED-IN SCREEN'S OWN SETTINGS DOC (2026-10-02; Mike's list 09-30 ~1324: "room edits on a
  // swapped-in screen apply but aren't saved"). *** On this file's own path (`showScreen`, not the dashboard
  // module's), a swap used to read the incoming screen's layout and close its doc at once, so an edit to that
  // screen's room had nowhere to be written. The doc is now KEPT OPEN while that screen shows -- `{ id, doc }`,
  // closed by the next swap, by going home, and on teardown -- and the room's edits are saved to it, the
  // same way the boot screen's are saved to `settings`. Its lock list (`lockedIdsNow`) is read from it too.
  // CLOSED ONLY AFTER ITS LAST WRITE HAS GONE: state.js `destroy()` cancels a write still waiting out its
  // debounce, so a room edit made just before swapping away would otherwise be lost (found by kiosk_test).
  //
  // *** AND IT IS SYNCED LIKE ANY OTHER DOC (2026-10-04; the gap d377083 left: "an edit made on another device
  // while that screen shows could be overwritten"). *** It used to be opened, read once and written blind:
  //   * it now POLLS (and hears push), so a change made elsewhere -- Mike on his phone, in Home -- reaches the
  //     screen while it shows: a door or a placement in place, a look or a Room row by drawing the room again,
  //     anything else by rebuilding the arrangement in place (`applySwapLayout`; never a reload, which would
  //     land on the boot screen). `shown` is the layout as saved that the screen is showing, so the doc's own
  //     echo of an edit made here is recognised and not applied twice;
  //   * a write still carries its version, so a stale one is refused (409) -- and the refusal is MERGED, not
  //     rebased wholesale (doc_merge.js `mergeSettingsDoc`): the whole arrangement is one key (`kiosk`), so
  //     state.js's ordinary rebase would have laid this screen's whole copy over the other device's change.
  //     A door here and a look there both stay; the same thing changed both ways keeps the other device's
  //     value, and the screen says so in one quiet line (`sayLostEdit`). The policy is argued in doc_merge.js.
  // (Which value stands in a true clash: `CONFLICT_PREFER`, beside `settings` above.)
  let swapDoc = null;                     // { id, doc, shown, off }
  const swapDocNow = () => (swapDoc && swapDoc.id === profileId ? swapDoc.doc : null);
  function closeSwapDoc(rec) {
    if (!rec || !rec.doc) return;
    try { rec.off?.(); } catch { /* already gone */ }
    rec.off = null;
    const doc = rec.doc;
    let p = null;
    try { p = doc.flush?.(); } catch { p = null; }
    Promise.resolve(p).catch(() => { /* offline: nothing more to do */ })
      .finally(() => { try { doc.destroy(); } catch { /* already gone */ } });
  }
  // 2026-10-02, edit mode on the dashboard's room (arrangement.js ROOM_PANEL_ID): where a door or a Room
  // row it changes is saved -- this screen's own layout, the doc the edit view saves to.
  // The 09-12 watch is TOLD first, so a room the arrangement redraws itself is never reloaded under the
  // person editing it. (2026-10-02, later: on a SWAPPED-IN screen, that screen's own doc -- `swapDoc`
  // above. A preview layout belongs to the screen it was handed to and never follows a swap, so it only
  // stops the boot screen's save. The swapped doc's watch is told through `shown`, 2026-10-04.)
  // (Named, 2026-10-04, so the suites can drive the save the arrangement makes: `layoutStore` on the handle.)
  const ownLayoutStore = {
      get: () => {
        if (profileId === bootProfileId) return ((settings.get() || {}).kiosk || {}).layout || null;
        const d = swapDocNow();
        return d ? ((d.get() || {}).kiosk || {}).layout || null : null;
      },
      save: (next, base) => {
        if (embedded) return;
        if (profileId !== bootProfileId) {
          const d = swapDocNow();
          if (!d) return;
          const was = (d.get() || {}).kiosk || {};
          swapDoc.shown = next ?? null;     // already on the screen: the doc's echo is not applied again
          // 2026-10-04: the change waited on the screen before saving, and the doc moved on meanwhile (another
          // device, heard by the poll): merged onto it, never laid over it -- the same rule as a refused write.
          // The doc's echo then carries the merge to the screen (`applySwapLayout`).
          const m = mergeLayoutSave(base, next, was.layout ?? null, LAYOUT_MERGE);
          if (m.lost.length) sayLostEdit(swapDoc.id, m.lost);
          d.set({ kiosk: { ...was, layout: m.layout } });
          return;
        }
        if (previewLayout) return;
        // *** THE BOOT SCREEN'S DOC, THE SAME RULE (2026-10-04, the window 2769509 left). *** A change heard by the
        // poll while this edit was still drawing is merged, not laid over (`mergeLayoutSave`): the write carries a
        // current version, so the server would have taken this stale copy as it stood.
        // THE 09-12 WATCH IS TOLD THE MERGED LAYOUT, not `next`: that is what the doc will hold, so it is noted and
        // never a reload. It already moved the other device's change onto the screen if it could (a placement or a
        // door, in place) -- but the edit's own redraw may have drawn over it since, so the screen is brought from
        // `next` (what the edit drew) to the merge here, the least disruptive way (`applySaved`), else rebuilt in
        // place as a swapped-in screen's is (`applySwapLayout`). Never a reload under the person editing.
        const cur = (settings.get() || {}).kiosk || {};
        const m = mergeLayoutSave(base, next, cur.layout ?? null, LAYOUT_MERGE);
        expectLayoutSig = JSON.stringify(m.layout ?? null);
        settings.set({ kiosk: { ...cur, layout: m.layout } });
        if (m.lost.length) sayLostEdit(bootProfileId, m.lost);
        if (m.merged && JSON.stringify(m.layout ?? null) !== JSON.stringify(next ?? null)) {
          Promise.resolve().then(async () => {
            if (torn || profileId !== bootProfileId) return;
            let r = null;
            try { r = await ownArr.applySaved(next, m.layout); } catch (err) { console.error('kiosk: applying a merged layout', err); r = null; }
            if ((r && r.applied) || torn || profileId !== bootProfileId) return;
            arr.resolve(m.layout ?? undefined);
            await applyModules();
          }).catch((err) => console.error('kiosk: a merged layout', err));
        }
      },
  };
  const ownArr = createArrangement({
    bus, user, storage, embedded, settings,
    kioskEl, stageEl, mirrorEl, clockEl, ambientEl,
    mountInstance, destroyRec, watchRec, renderMods,
    // The settings menu, opened while the next module was still loading, had no panel to be about and said so until it was opened again.
    stageUp: () => { try { if (menu?.isOpen?.()) menu.refresh(); } catch { /* not built yet */ } },
    runtime: () => runtime,
    health: () => health,
    profileId: () => profileId,
    flashLimit: flashLimitNow,
    layoutStore: ownLayoutStore,          // (above)
    listDashboards: () => listDashboards(),
    // Row 2.62 step 4: the room's own objects, drivable by this screen's automation rules (room_drive.js).
    driveRoom: (id, handle, fields) => automation.wrapState(id, handle, { fields }),
    // Row 2.110: the room editor's short notices ("This room is full", "Nothing to undo").
    notify: (text) => { try { output?.notify?.(text, { source: 'room' }); } catch { /* said nothing */ } },
    pieceLock: (id) => pieceLockWords(id),
    sceneMotion: () => sceneMotion(),
    sign: personSign,
    // (B1/B3, 2026-11-26; Mike: "The backgrounds should really be just another type of module") The rows of the
    // dashboard's background for edit mode's card: WHAT IS IN IT, from Home's one list of backdrops (home_profile.js
    // sceneChoices: a still theme, a moving one, a room, a 3D room), chosen the way Home chooses (applyScene); then the
    // screen's own rows for the theme's moving scene (the ones the ⚙ menu's Theme tab shows, written the same way).
    // Not on an embed (its page owns the background), nor where this screen's layout cannot be changed here.
    background: () => (embedded || !canChangeLayout() ? null : backgroundInfo()),
    placePaint: { fields: placePaintRows, pick: pickPlacePaint, contrast: () => contrastFirst() },
    panelActions: (id) => (embedded || !canChangeLayout() ? [] : behindActions(id)),
  });
  // Home's backdrop list (home_profile.js), loaded the first time the background is edited; until then the card has the
  // scene's own rows only, and is drawn again with the list once it is here.
  let homeSceneLib = null;
  let homeSceneLoading = null;
  function loadHomeScenes() {
    if (homeSceneLib) return Promise.resolve();
    if (homeSceneLoading) return homeSceneLoading;
    homeSceneLoading = import('./home_profile.js').then((m) => {
      homeSceneLib = m;
      try {
        const a = arr.editing?.();
        if (a && (a.id === BACKGROUND_PANEL_ID || (a.id === ROOM_PANEL_ID && (!a.target || a.target === 'room')))) arr.editSelect(a.target || null);
      } catch { /* not being edited */ }
    }).catch((err) => console.error('kiosk: the backdrop list', err)).finally(() => { homeSceneLoading = null; });
    return homeSceneLoading;
  }
  /** "Put this behind the others", or back in front, on a panel being edited (2026-12-31, row 2.864). */
  function behindActions(id) {
    const now = arr.layout?.() || null, behind = now?.scene?.kind === 'room' && (now.placed || []).some((p) => p?.id === id && p.slot === 'behind');
    const go = (make) => loadHomeScenes().then(() => changeScene((layout, o) => make(homeSceneLib, layout, o))).catch((err) => console.error('kiosk: behind the others', err));
    return [behind
      ? { id: 'in-front', first: true, label: 'Bring this back in front', note: 'it goes to a free place, and the background is the theme’s again', run: () => go((lib, layout, o) => lib.bringInFront(layout, o)) }
      : { id: 'behind', first: true, label: 'Put this behind the others', note: 'it fills the screen, with your other panels in front of it', run: () => go((lib, layout, o) => lib.putBehind(layout, id, o)) }];
  }
  function backgroundInfo() {
    loadHomeScenes();
    let t = null;
    try { t = paintedTheme(shownTheme()); } catch { t = null; }
    const L = (() => { try { return arr.layout?.() || null; } catch { return null; } })();
    const room = !!L?.scene && (L.scene.kind === 'room' || L.scene.kind === 'room3d');
    const scene = room ? null : (t?.scene || null);
    const name = String(t?.label || t?.id || '').split(' — ')[0];
    const copy = (f) => ({ ...f, ...(f.options ? { options: f.options.map((o) => ({ ...o })) } : {}) });
    let slotField = null;
    if (homeSceneLib) {
      try {
        const kinds = homeSceneLib.SCENE_KINDS || {};
        slotField = { key: BACKGROUND_KEY, label: 'Background', kind: 'choice', level: 'essential', picker: true, acts: true,
          default: homeSceneLib.currentScene(L, shownTheme()),
          options: homeSceneLib.sceneChoices().map((c) => ({ value: c.id, label: `${kinds[c.kind] || c.kind}: ${String(c.label).split(' — ')[0]}` })),
          note: 'a theme brings its colours with it; a room takes the panels onto its walls; a stage, your pictures, a video, or your to-do village leaves them in front. Once one is there, the row “On behind the panels” can put any other panel of yours there' };
      } catch (err) { console.error('kiosk: the backdrop list', err); slotField = null; }
    }
    const fields = [
      ...(slotField ? [slotField] : []),
      ...(scene && sceneTakesSky(scene) ? [SKY_FIELD] : []),
      ...sceneWeatherFields(scene, settings.get()?.[SKY_FOLLOW_KEY]),   // (row 2.781)
      ...(scene ? [SCENE_MOTION_FIELD] : []),
      ...(scene === 'medieval' ? [VILLAGE_LOOK_FIELD, VILLAGE_PEOPLE_FIELD] : []),
      ...(scene === 'concert' && signEdit ? signEdit.fields().map((f) => ({ ...f, key: `sign:${f.key}` })) : []),
    ].map(copy);
    return {
      title: 'Background',
      help: room ? 'This dashboard’s room is behind every panel.'
        : scene ? `The ${name || 'theme'} theme’s moving scene, behind every panel on this dashboard. How it moves and looks follows the person, as the theme does; “unless this screen is slow” is measured on each screen.`
        : `The ${name || 'theme'} theme’s colours, behind every panel on this dashboard: it has no moving scene.`,
      fields,
      values: () => {
        let v = {};
        try { v = { ...(settings.get() || {}) }; } catch { v = {}; }
        for (const k of SCENE_KEYS) v[k] = sceneSetting(k);   // the person's, as the theme is (2026-11-26)
        try { if (homeSceneLib) v[BACKGROUND_KEY] = homeSceneLib.currentScene(arr.layout?.() || null, shownTheme()); } catch { /* not said */ }
        if (scene === 'concert' && signEdit) for (const [k, x] of Object.entries(signEdit.values())) v[`sign:${k}`] = x;
        return v;
      },
      set: (patch) => {
        const p = { ...(patch || {}) };
        const onSign = Object.keys(p).filter((k) => k.startsWith('sign:'));
        if (onSign.length && signEdit) { setSignEdit(Object.fromEntries(onSign.map((k) => [k.slice(5), p[k]]))).then(() => { try { if (arr.editing?.()?.id === BACKGROUND_PANEL_ID) arr.editSelect(null); } catch { /* closed */ } }); }
        for (const k of onSign) delete p[k];
        if (BACKGROUND_KEY in p) {
          const id = p[BACKGROUND_KEY];
          delete p[BACKGROUND_KEY];
          chooseBackground(id).catch((err) => console.error('kiosk: the background', err));
        }
        for (const k of SCENE_KEYS) if (k in p) { try { lookWrite(k, p[k]); } catch (err) { console.error('kiosk: a scene setting', err); } delete p[k]; }
        if (Object.keys(p).length) { try { settings.set(p); } catch (err) { console.error('kiosk: a background setting', err); } }
        try { syncShownTheme(); } catch { /* painted on the next change */ }
      },
    };
  }
  /** The versions of a named setup are looked up when a panel's settings are first opened: the open menu is drawn again when they have come. */
  const setupsLooked = new WeakMap(), menuAgain = () => { try { if (menu?.isOpen?.()) menu.refresh(); } catch { /* not up */ } };
  /** A new panel somebody put here themself: on their setup for new ones, when they chose one (shared_settings.js). Before it is shown, so it is not seen to change. */
  async function addMine(type) {
    const mod = await profiles.addModule(profileId, type);
    // `makeState` given: no person rows, as sharedModuleRow says.
    const pid = screenPersonNow(), open = (url) => createState({ url, user });
    if (mod?.id && pid && !makeState && profiles.personStateURL) await startOnMySetup({ manifest: getManifest(type), main: () => open(profiles.personStateURL(pid, sharedRowKey(type))), own: () => open(profiles.stateURL(profileId, mod.id)) });
    return mod;
  }
  /** A new panel to go behind the others. Photos fill the screen there: whole, they would have bars at the sides. */
  async function addBehind(type) {
    const mod = await addMine(type);
    if (type === 'photos') {
      const st = createState({ url: profiles.stateURL(profileId, mod.id), user });
      try { await st.load(); st.set({ fit: 'cover' }); await st.flush(); } catch (err) { console.error('kiosk: how the pictures fit', err); } finally { st.destroy(); }
    }
    return mod;
  }
  /** (B1/B3) Put Home's backdrop `id` behind this dashboard's panels: what Home's scene tray does (applyScene), here. A
   *  theme is written as the menu's Colours row writes it (lookWrite); a room changes the layout, which is rebuilt as
   *  the menu's Layout list rebuilds it (`applyLayoutPreset`). */
  async function chooseBackground(id) {
    if (!homeSceneLib || !canChangeLayout() || typeof id !== 'string') return false;
    const doc = layoutDoc();
    const mods = arr.profile()?.modules || [];
    // Your pictures or a video (`sceneWants`): a panel of that kind already here, one that is not showing first; else a new one.
    const wants = homeSceneLib.sceneWants(id);
    let behind = null, added = false;
    if (wants && wants !== 'any') {       // ('any': the panel is picked in the spot's own row)
      const used = new Set(homeSceneLib.layoutIds((doc.get?.() || {}).kiosk?.layout));
      const have = mods.filter((m) => m.type === wants);
      behind = (have.find((m) => !used.has(m.id)) || have[0])?.id || null;
      if (!behind && canAddHere()) {
        try { behind = (await addBehind(wants)).id; added = true; } catch (err) { console.error('kiosk: a panel for the background', err); return false; }
      }
    }
    return changeScene((layout, o) => homeSceneLib.applyScene(layout, id, { ...o, behind }), { added });
  }
  /** Change what is behind the panels: `make(layout, { theme, ids })` -> { layout, theme }, saved and drawn. `added`: a panel was made for it. */
  async function changeScene(make, { added = false } = {}) {
    if (!homeSceneLib || !canChangeLayout()) return false;
    const doc = layoutDoc(), mods = arr.profile()?.modules || [];
    const cur = (doc.get?.() || {}).kiosk || {};      // (as it is after the wait)
    const r = make(cur.layout ?? null, { theme: shownTheme(), ids: mods.map((m) => m.id) });
    if (!r) return false;
    if (r.theme !== undefined && r.theme !== shownTheme()) lookWrite('theme', r.theme);
    if (JSON.stringify(r.layout ?? null) === JSON.stringify(cur.layout ?? null)) return true;
    const was = arr.editing?.()?.id || null;
    // Told FIRST, as applyLayoutPreset says: the 09-12 watch hears this write synchronously. (`rebuildHere` tells it itself.)
    if (!added) {
      expectLayoutSig = JSON.stringify(r.layout);
      doc.set({ kiosk: { ...cur, layout: r.layout } });
    }
    if (added) await rebuildHere(doc, { ...cur, layout: r.layout }, cur);
    else if (useDashboard && dash) {
      await doc.flush?.().catch?.(() => {});
      await swapDashboard(profileId, { remember: false });
    } else {
      arr.resolve(r.layout);
      await applyModules();
    }
    // Still editing what is behind the panels: the room, if that is what is there now, else the background.
    try {
      if (was === BACKGROUND_PANEL_ID || was === ROOM_PANEL_ID) {
        const next = (arr.editRecs?.() || []).some((x) => x.id === ROOM_PANEL_ID) ? ROOM_PANEL_ID : BACKGROUND_PANEL_ID;
        arr.editPanel?.(next, true);
      }
    } catch { /* the dashboard as it is */ }
    refreshViews();
    renderMods();
    return true;
  }
  // *** WHICH ARRANGEMENT THE SHELL IS READING (step 6 Stage 3). *** Normally this file's own. With
  // `dashboardModule` on (embedded only), the panels are mounted by a dashboard MODULE, and the bar,
  // the menu, focus and recovery's hands must all be about ITS panels -- so every read below goes
  // through `arr`, which forwards to the dashboard's arrangement once it exists and to this file's own
  // otherwise. Same functions (arrangement.js) either way: nothing is reshaped between the two.
  // On an embed the mirror/clock corner functions are NOT forwarded: they are screen settings applied to
  // `.kiosk`, and the dashboard applies the same settings doc to its own root itself.
  //
  // *** STAGE 4: ON A REAL SCREEN THE CORNERS FOLLOW THE DASHBOARD (the plan's Q2, recommended). *** A
  // swap brings in another screen's settings doc, and its own mirror/clock corners with it. So there,
  // the corner keys ([ ] \) move the SHOWING dashboard's (they write its doc, through its arrangement),
  // and `.kiosk` carries no corner of its own: both roots carrying different corners puts top AND bottom
  // on one mirror (the `.kiosk[...]` and `.view[...]` rules in kiosk.css are equally specific), which
  // stretches it down the screen. If the dashboard failed and this file's own arrangement is showing the
  // panels, `.kiosk` is where they are, and it carries them exactly as it always did.
  let dash = null;                         // the mounted dashboard module, when there is one
  let dashHost = null;                     // ...and the element it is mounted into
  const arrNow = () => dash?.impl?.arrangement?.() || ownArr;
  const CORNER_KEYS = ['mirrorSize', 'mirrorCorner', 'clockCorner'];
  const cornersFollowDash = () => useDashboard && !embedded && !!dash;
  function applyCorners(s) {
    if (cornersFollowDash()) { for (const k of CORNER_KEYS) delete kioskEl.dataset[k]; return; }
    ownArr.applyLayout(s);
  }
  const CORNER_FNS = new Set(['patchMirror', 'patchClock', 'cycleMirrorSize', 'cycleMirrorCorner']);
  const arr = {};
  for (const k of Object.keys(ownArr)) {
    if (typeof ownArr[k] === 'function') {
      arr[k] = k === 'applyLayout' ? applyCorners
        : CORNER_FNS.has(k) ? (...a) => (cornersFollowDash() ? arrNow() : ownArr)[k](...a)
          : (...a) => arrNow()[k](...a);
    } else {
      Object.defineProperty(arr, k, { enumerable: true, get: () => arrNow()[k] });
    }
  }
  // Its functions, under the names this file always called them by, so the shell reads as it did.
  // Its STATE is not destructured: a swap replaces it, so it is read through `arr.layout()`,
  // `arr.stageRec()` and the rest, every time.
  const {
    applyLayout, patchMirror, cycleMirrorSize, cycleMirrorCorner,
    focusedRec, focusPlaced, showUnplaced, showPrimary, paintFocus, mountLayout, applyModules,
    showModule, focusRing, instanceTitle, remountPanel, swapPanel,
  } = arr;
  // Declared here, ahead of `settings.subscribe` below, rather than down with the rest of the
  // burn-in code. `subscribe` calls its callback IMMEDIATELY if settings are already loaded
  // (state.js's `subscribe`: `if (loaded) fn(snapshot())`), and `settings.load()` a few lines
  // down is awaited before that subscribe call — so on every real boot the callback runs
  // synchronously, inside this same tick, long before execution would otherwise reach the
  // `let burnInT` that used to sit next to `armBurnIn`/`clearBurnIn`. A `let` is not
  // initialized until its own line runs, so `pokeBurnIn()` → `clearBurnIn()` →
  // `clearTimeout(burnInT)` hit `burnInT` in its temporal dead zone and threw
  // "Cannot access 'burnInT' before initialization" on every load, live included — a comment
  // beside the subscribe call argued this callback "only ever runs later", which is true for a
  // setting a person actually changes but not for the immediate replay `subscribe` performs.
  let burnInT = null;
  // Quiet hours (2026-11-07, quiet_hours.js), declared here for burnInT's reason: the settings callback below refreshes it.
  let quiet = null;
  // *** PANEL BACKGROUNDS, HOST-LEVEL. *** Mike, 2026-09-23, looking at the live kiosk: "I would
  // make the backgrounds transparent/translucent wherever possible. Like the clock and trivia."
  // Every panel in the grid gets its background from ONE rule (`.k-stage .k-mod`, kiosk.css) --
  // no module sets its own, checked by grep before writing this -- so this is a HOST setting,
  // not something asked of each module (the live-themes README's own rule: "a thing written per
  // module gets written three times and drifts"). `veil`/`clear` reuse `--board-veil`/
  // `--board-halo`, the SAME tokens board.js's own veil/clear mode already uses and Design has
  // already calibrated per theme -- both are the same question ("what does a translucent
  // surface look like over this theme's moving scene"), so this answers it once rather than
  // asking Design to calibrate a second, panel-specific color per theme. `solid` (today's only
  // behaviour) stays the default -- nobody's screen changes until they pick this.
  // *** (2026-10-07) THE DEFAULT IS NOW `clear`. *** Mike: "The default should be transparent background on panels."
  // A screen, a dashboard, a device and a person that never picked get clear panels; anything saved stays as saved.
  // FOR clear over see-through: it is the word he used, and on a still theme the words sit on the theme's own page
  // colour, which every theme already guarantees they read on. AGAINST: over a moving scene a clear panel has only
  // the halo between its words and the scene, where see-through (Classic 2D's) keeps a tint behind them. The halo is
  // now derived per theme (theme.js `panelHalo`), so the still themes no longer smudge; "See-through" is one press.
  const PANEL_SURFACES = ['solid', 'veil', 'clear'];
  const PANEL_SURFACE_DEFAULT = 'clear';
  // THIS DEVICE's settings row (settings.js `createLocalRow`: this browser's storage, nothing leaves it) --
  // the `device` level of the chain (`levelLayers` below). Not on an embed. A change made here (the menu's
  // "Settings for: This device") is seen at once: the theme and the backgrounds re-resolve.
  const deviceRow = embedded ? null : (() => {
    try { return createLocalRow(storage ? { storage } : {}); } catch { return null; }
  })();
  let offDeviceRow = null;
  // The hold-to-talk button (row 2.806): this device's choice, on Home too, saved or not (`historyOf`: Home says who is looking).
  // Home hands its screen a storage that forgets, so there the row is read from this browser's own.
  // *** THE CURSOR FOLLOWS THE PERSON (row 2.913; cursor.js "WHOSE CURSOR IT IS" argues it). *** Their own row, which every screen
  // of theirs reads; this screen's row for one that has its own; and where nobody is known (signed out), a record on this device,
  // so it holds on Home and on the next dashboard there too. A record of its own, because a page draws several of these at once
  // and each writes the whole of the row it holds.
  const cursorRow = (() => { try { return createLocalRow({ ...(storage && !embedded ? { storage } : {}), key: 'nimrod:cursor' }); } catch { return null; } })();
  const cursorRows = () => {
    const mine = menuPerson();
    return { own: (settings.get() || {}).cursor || {}, device: cursorRow?.get() || {},
      person: typeof mine?.set === 'function' ? (mine.get?.() || {}).cursor || {} : null };
  };
  const cursorNow = () => cursorInForce(cursorRows());
  function cursorWrite(rows) {
    try {
      if (rows.person) menuPerson()?.set?.({ cursor: rows.person });
      if (rows.device) cursorRow?.set(rows.device);
      if (rows.own) settings.set({ cursor: rows.own });
    } catch (err) { console.error('kiosk: cursor', err); }
    // Where the mouse is resting, too: somebody who has lost it should not have to move it to see that it changed.
    try { cursor?.place(runtime?.aim?.latest?.() || null); } catch { /* never fatal */ }
  }
  const holdRow = deviceRow || (realRow || historyOf ? (() => { try { return createLocalRow(); } catch { return null; } })() : null);
  let holdBtn = null;
  function syncHoldButton() {
    if (torn || !runtime) return;
    let o = null;
    try { o = holdOptionsFrom(holdRow?.get?.() || {}); } catch { o = null; }
    const on = !!o?.on && canHoldToTalk();
    if (!on) { holdBtn?.destroy(); holdBtn = null; return; }
    holdBtn ||= mountHoldToTalk(kioskEl, { hear: hearHeld,
      before: () => { try { output?.silence?.(); } catch { /* quiet already */ } speech?.rest(true); }, after: () => speech?.rest(false) });
    holdBtn.set(o);
  }
  function holdItems() {
    if (!holdRow || !canHoldToTalk()) return [];
    const row = holdRow.get?.() || {};
    return fieldItems(holdFields().filter((f, i) => i === 0 || holdOptionsFrom(row).on).map(normalizeField).filter(Boolean), {
      values: () => holdRow.get?.() || {}, level: complexity(),
      onStep: (key, value) => { try { holdRow.set({ [key]: value }); } catch (err) { console.error('kiosk: hold to talk', err); } syncHoldButton();
        try { menu.refresh(); } catch { /* no menu yet */ } },   // the row for its side comes and goes with it
    });
  }
  // ROW 2.34: on a real screen's dashboard path the panel backgrounds are the SHOWING dashboard's, like its
  // theme (`shownTheme` below): the ready-made Basic is solid and Classic 2D see-through, and each keeps its
  // own when you swap between them. A dashboard that never picked keeps the screen's own row (the theme's
  // rule, for the theme's reason). Everywhere else it is the screen's row, as it always was. `s` is accepted
  // and ignored on the dashboard path, so every existing caller is unchanged.
  // *** 2026-10-02: AND BEYOND THE SCREEN, THE REST OF THE CHAIN (settings.js "LEVELS"). *** A screen that
  // never picked follows THIS DEVICE, then THE PERSON it is for -- the order DECISIONS.md 2026-09-30 gives
  // ("instance, module, screen/dashboard, device, person, account ... the nearest one set wins"). Nothing
  // stores an account level yet, so the chain stops at the person. A device or a person that never picked
  // either changes nothing: every screen today looks exactly as it did. Not on an embed (a preview on
  // somebody's page has no device or person of its own here).
  // *** THE PERSON'S OWN CHOICE OF LOOK COMES FIRST (row 2.164; Mike, 2026-11-02: "Yes, person's choice would be first for
  // everything or else there isn't sense in giving them a choice."). *** The chain above is "the nearest one set wins",
  // dashboard first and the person last, so a person's chosen theme showed only where no dashboard, screen or device had
  // one -- and a starter dashboard stores "Best for this device", so on Home it never showed at all. For the LOOK (the
  // theme, the panel backgrounds, the space between panels) the person this screen is for now comes first, then the
  // chain as before. Everything else a level sets is unchanged. A screen with no person (a kiosk nobody is signed in to,
  // an embed) has no person level, so it looks exactly as it did. The Theme and Panel backgrounds rows say when a
  // person's choice is the one showing, so a pick made at the screen that does not show is explained, not a mystery.
  /** "chosen for the person this screen is for" when the person's choice of `key` is the one showing, else undefined. */
  function personLookNote(key) {
    if (key === 'theme' && keptTheme()) return 'kept on this dashboard; a pick here changes it for this dashboard only';
    const p = levelLayers().person;
    const v = p && p[key];
    if (v === undefined || v === null || v === '') return undefined;
    return lookRow()?.set ? 'the person this screen is for chose this; a pick here changes it for them, on every screen of theirs'
      : 'the person this screen is for chose this, and it comes first';
  }
  // *** A PICK ON THE MENU'S LOOK ROWS CHANGES WHAT SHOWS (Mike, 2026-11-08: "I can't change the theme from the theme
  // that changes with the seasons to anything else"). *** The Theme, Panel backgrounds and Space rows wrote to the showing
  // dashboard (or the screen), while the screen shows the PERSON's choice first (row 2.164): with the person's theme set
  // (the People page's "everywhere", or the menu's person level), every pick here was stored below it and nothing changed.
  // Now a pick goes where the value on screen comes from: the person's own row when theirs is showing and it can be
  // written, else the dashboard or screen, as before. FOR: a pick that visibly does nothing is the fault. AGAINST: a pick
  // at one screen then changes the person's other screens too; that is already what the person's level IS (it is
  // showing on all of them), and the row says so before the pick (`personLookNote`). The order itself is unchanged.
  // *** PANEL BACKGROUNDS ARE ONE MAIN SETTING (Mike, 2026-12-23: "There should be a main setting ... It should follow that
  // unless I change it on an app"). *** While nobody had chosen for the person, a pick here was kept on the one dashboard
  // showing, so every other dashboard and module had to be set again. Now a pick is the person's wherever there is one,
  // and one panel's own "This panel's background" still wins over it. AGAINST, said: a dashboard can no longer be given
  // its own backgrounds from this row; its panels can, one at a time. The theme and the space between panels are still
  // written where they came from: a dashboard is often made around its theme.
  const lookRow = () => (embedded ? personLook : (personRow ? personInputs : null));
  function lookWrite(key, value) {
    // (row 2.781) A dashboard that keeps its theme: a pick here is that dashboard's, or it would not show.
    if (key === 'theme' && keptTheme()) { themeDoc().set({ theme: value }); return; }
    const from = resolveLevel(key, levelLayers(), { from: 'person', order: LOOK_ORDER }).at;
    const mine = lookRow();
    if ((from === 'person' || key === 'panelSurface' || key === PANEL_LINES_KEY) && typeof mine?.set === 'function') {
      try { mine.set({ [key]: value }); }
      catch (err) { console.error('kiosk: person look', err); themeDoc().set({ [key]: value }); }
      return;
    }
    themeDoc().set({ [key]: value });
  }
  // (2026-11-08) "Size of the bar" (BAR_SIZE_FIELD): the zoom both bars wear (kiosk.css), on the kiosk box.
  function applyBarSize(s) {
    try {
      const z = barSizeOf(s || {});
      if (z === 1) { delete kioskEl.dataset.barSize; kioskEl.style.removeProperty('--bar-zoom'); }
      else { kioskEl.dataset.barSize = String(z); kioskEl.style.setProperty('--bar-zoom', String(z)); }
    } catch (err) { console.error('kiosk: bar size', err); }
  }
  function shownPanelSurface(s) {
    const L = levelLayers();
    if (s && typeof s === 'object') L.screen = s;
    for (const lv of LOOK_ORDER) {
      const v = L[lv] && L[lv].panelSurface;
      if (PANEL_SURFACES.includes(v)) return v;
    }
    return PANEL_SURFACES.includes(s && s.panelSurface) ? s.panelSurface : PANEL_SURFACE_DEFAULT;
  }
  // *** WHERE THE BACKGROUNDS COME FROM (row 2.169, 2026-11-01). *** Mike: on the Pi every module was solid, on the
  // desktop see-through, the same dashboard on both. The Pi's browser had no setting of its own (looked, read-only), so
  // the solid came from a level kept on the server -- the screen, or the person it is for -- which nothing on screen
  // named. The menu's row now says which level its value is from, so the next time is one look, not an investigation.
  const SURFACE_FROM = Object.freeze({ dashboard: 'chosen on this dashboard', screen: 'chosen for this screen',
    device: 'chosen on this device', person: 'the main setting, which every module follows' });
  // After the value on the row ("Solid · chosen for this screen"): settings_fields.js `status`.
  function panelSurfaceFrom() {
    const L = levelLayers();
    for (const lv of LOOK_ORDER) {
      if (PANEL_SURFACES.includes(L[lv] && L[lv].panelSurface)) return lv;
    }
    return null;
  }
  function panelSurfaceNote() {
    const lv = panelSurfaceFrom();
    return lv ? SURFACE_FROM[lv] : 'nobody has chosen, so the usual';
  }
  function applyPanelSurface(s) {
    const v = shownPanelSurface(s);
    kioskEl.dataset.panelSurface = PANEL_SURFACES.includes(v) ? v : PANEL_SURFACE_DEFAULT;
    // The space between panels rides with the backgrounds: the same chain, the same callers (every place
    // that re-applies the look after a swap or a change calls this).
    const g = shownPanelGap(s);
    kioskEl.dataset.panelGap = PANEL_GAPS.includes(g) ? g : PANEL_GAP_DEFAULT;
    kioskEl.dataset.panelLines = shownPanelLines(s) ? 'on' : 'off';
  }
  // *** SPACE BETWEEN PANELS (Mike, 2026-10-02 evening: "Why are there always gaps between the modules? Can't
  // they each take up a quarter?"). *** `panelGap`: 'none' (the default: the panels meet, each exactly its share
  // of the stage, a hairline between), 'thin', 'roomy' (the look before this). kiosk.css draws all three and
  // argues them. Resolved like the panel backgrounds -- the showing dashboard, the screen, this device, the
  // person -- because it is the same kind of thing: how the panels sit on this screen.
  function shownPanelGap(s) {
    const L = levelLayers();
    if (s && typeof s === 'object') L.screen = s;
    for (const lv of LOOK_ORDER) {
      const v = L[lv] && L[lv].panelGap;
      if (PANEL_GAPS.includes(v)) return v;
    }
    return PANEL_GAP_DEFAULT;
  }
  /** "Lines between see-through panels": the same chain, and a main setting like the backgrounds it goes with. */
  function shownPanelLines(s) {
    const L = levelLayers();
    if (s && typeof s === 'object') L.screen = s;
    for (const lv of LOOK_ORDER) {
      const v = L[lv] && L[lv][PANEL_LINES_KEY];
      if (typeof v === 'boolean') return v;
    }
    return PANEL_LINES_FIELD.default;
  }
  // *** STAGE 4: THE THEME IS THE SHOWING DASHBOARD'S (row 2.34, ruled; the plan's R3). *** On a real
  // screen on the dashboard path, a swap brings in another dashboard and its own Colours; going back
  // brings the first one's back. A dashboard that never picked any keeps the screen's own (the boot
  // row's) rather than dropping to the default mid-swap -- a guess, on Mike's list: FOR, a call screen
  // nobody themed does not flash to another palette; AGAINST, "per dashboard" then means "per dashboard,
  // unless unset". Everywhere else (an embed, the classic path, a failed dashboard) it is the screen's
  // row, exactly as before. The menu's Colours row writes where this reads (`themeDoc`).
  // (2026-10-07) NOBODY PICKED AT ANY LEVEL: "Best for this device" (theme_default.js) -- a moving theme where this
  // device looks able and nothing asks for less movement, the Nimrod theme everywhere else. Not on an embed: an embed
  // that never picked keeps the page around it (`applyKioskTheme` below).
  // *** "KEEP THIS THEME HERE" (row 2.781; Mike, 2026-12-25: "maybe make everything in this dashboard always this theme"). ***
  // The person's own theme comes first (row 2.164), so a theme picked for one dashboard did not show once they had one.
  // `themeKeep` on the dashboard's row says this one is meant to stay. A MARK OF ITS OWN and not "a dashboard's theme wins
  // again": ready-made dashboards store a theme when they are made, and nobody chose those. Nothing saved changes until
  // somebody turns it on, and turning it on keeps the theme showing at that moment, which is what the words say.
  /** Does somebody here need High contrast, or a browser that asks for it? It wins over a kept theme and a panel's own. */
  function contrastFirst() {
    const own = resolveLevel('theme', levelLayers(), { from: 'person', order: LOOK_ORDER }).value;
    return ACCESS_THEMES.includes(own) || wantsMoreContrast();
  }
  function keptTheme() {
    let row;
    try { row = themeDoc().get() || {}; } catch { return null; }
    return row[THEME_KEEP_KEY] === true && row.theme && !themeEverywhere() && !contrastFirst() ? row.theme : null;
  }
  function setThemeKeep(on) {
    const now = shownTheme();
    themeDoc().set(on ? { [THEME_KEEP_KEY]: true, ...(now ? { theme: now } : {}) } : { [THEME_KEEP_KEY]: null });
    try { syncShownTheme(); menu.refresh(); } catch { /* the settings subscribe re-applies it too */ }
  }
  function shownTheme() {
    // (row 2.781) A dashboard told to keep its theme, before anybody's own.
    const kept = keptTheme();
    if (kept) return kept;
    // (row 2.164) the person's own choice first (LOOK_ORDER, above), then the nearest one set.
    const v = resolveLevel('theme', levelLayers(), { from: 'person', order: LOOK_ORDER }).value;
    return v ?? (embedded ? undefined : DEVICE_THEME);
  }
  function themeDoc() {
    if (!useDashboard || embedded || !dash) return settings;
    try { return dash.impl.settingsDoc?.() || settings; } catch { return settings; }
  }
  // *** THE LEVELS THIS SCREEN HAS, AND THEIR ROWS (2026-10-02; settings.js "LEVELS"). ***
  //   dashboard  the SHOWING dashboard's own row -- only when it is not this screen's (a swap on the
  //              dashboard path); on the screen it booted on, the dashboard IS the screen, one row.
  //   screen     this screen's row (`settings`), as ever.
  //   device     this browser's own row (`deviceRow`): what this device shows whoever's screen it opens.
  //   person     the row of the person this screen is for (`personRow`), once known.
  //   account    NOT OFFERED: nothing stores a per-account settings row yet (profile.js has screens and
  //              people, no account row), and a level that saves nowhere is a level that lies. On Mike's list.
  // The theme and the panel backgrounds are resolved through this chain (shownTheme / shownPanelSurface);
  // the menu's "Settings for" steps through them (`levelSubjects`).
  const dashDistinct = () => {
    if (!useDashboard || embedded || !dash) return false;
    try { const d = dash.impl.settingsDoc?.(); return !!d && d !== settings; } catch { return false; }
  };
  function levelLayers() {
    const L = {};
    if (dashDistinct()) { try { L.dashboard = dash.impl.settings?.() || {}; } catch { L.dashboard = {}; } }
    L.screen = settings.get() || {};
    if (deviceRow) L.device = deviceRow.get();
    if (!embedded && personRow) L.person = personRow;
    else if (embedded && personLook) L.person = personLook.get() || {};
    try { L.account = accountLook?.get?.() || {}; } catch { L.account = {}; }
    return L;
  }
  // (row 2.781) The account's own look, when somebody is signed in. An embed's comes with the person's (person_look.js), a try's too.
  let accountLook = null, offAccountLook = null;
  function openAccount() {
    accountLook = embedded ? personLook?.account || null : makeState ? null : openAccountLook({ profiles, user, push });
    if (!accountLook) return;
    // Only a change of its theme repaints: a handle tells a new subscriber what it already holds, at once, and that is not one.
    let seen = accountLook.get?.()?.theme ?? null;
    offAccountLook = accountLook.subscribe?.((s) => {
      const now = s?.theme ?? null;
      if (torn || now === seen) return;
      seen = now;
      try { syncShownTheme(); menu?.refresh?.(); } catch { /* no menu yet */ }
    }) || null;
    if (!embedded) { accountLook.load?.().catch?.(() => {}); accountLook.startPolling?.(); }
  }
  function levelsHere() {
    return [...(dashDistinct() ? ['dashboard'] : []), 'screen', ...(deviceRow ? ['device'] : []),
      ...(!embedded && personInputs && personRow ? ['person'] : [])];
  }
  function syncShownTheme() {
    syncThemeEverywhere();
    // The panel backgrounds follow with the theme (row 2.34): every caller of this is a swap or a change
    // to the showing dashboard's own settings.
    applyPanelSurface(settings.get());
    const id = shownTheme();
    // (2026-11-26) ...or the same theme with the scene's own settings changed at another level (the person's row).
    let sig = null;
    try { sig = JSON.stringify([sceneMotion(), sceneSettingsFrom(sceneRow())]); } catch { sig = null; }
    if (id === lastShownTheme && (sig === null || sig === paintedSceneSig)) return;
    lastShownTheme = id;
    applyKioskTheme(id);
  }
  await settings.load().catch(() => {});
  if (embedded && personLook) {
    offPersonLook = personLook.subscribe?.(() => { if (torn) return; gameVoice.sync(); try { syncShownTheme(); } catch (err) { console.error('kiosk: the main look', err); } }) || null;
  }
  // (row 2.94) the settings somebody kept on this screen's menu after a search: shown at every level.
  const syncKept = (s) => { try { keepFields(Array.isArray(s?.menuKept) ? s.menuKept : []); } catch { /* none kept */ } };
  syncKept(settings.get());
  try { settings.subscribe?.((s) => syncKept(s)); } catch { /* a host without subscribe: read at boot */ }
  // USER FOLDERS: this device's fonts from wherever its fonts folder is now (the Nimrod folder's fonts/,
  // or one chosen just for fonts), and a colour look whose .cube is gone goes back to None. NEVER
  // PROMPTS, and fire-and-forget: it must not delay or break the boot.
  (async () => {
    try {
      if (!torn) await loadDeviceFonts();
      if (!torn) await checkDeviceLook();
    } catch (err) { console.error('kiosk: user folders', err); }
  })();
  // STAGE 4: a real screen's path, from its own row (see `dashboardPathFor`). Read once, at boot: the
  // two paths build different things, so a change to the row is applied by a reload (the watch below).
  const bootDashboardPath = embedded ? null : dashboardPathFor(settings.get(), dashboardDefault);
  if (!embedded) useDashboard = bootDashboardPath;
  // THE MASTER AND THE MIXER, on the screen's settings row. Attached before the first theme is applied
  // so the scene reaches the mixer, and before the subscribe below so its first replay syncs them.
  // Each is guarded: a sound control that throws must never stop the screen coming up.
  const readScreen = () => settings.get() || {};
  const writeScreen = (patch) => settings.set(patch);
  try { master = attachMasterVolume({ bus, audio, read: readScreen, write: writeScreen }); }
  catch (err) { console.error('kiosk: master volume', err); master = null; }
  try { mixer = attachMixer({ audio, fx: fxLazy, read: readScreen, write: writeScreen }); }
  catch (err) { console.error('kiosk: mixer', err); mixer = null; }
  // THE HEAR HALF OF MIRRORING (2026-10-12, call_sound.js): the screen's "During a call, other sound" and how quiet
  // "quietly" is, on the bus - and whether somebody is watching along right now, read from watch along's sender
  // (`playSender` is built later, with the drive socket; until then nobody can be following, so this is false).
  try { callSound = attachCallSound({ audio, read: readScreen, watched: () => !!playSender?.active?.() }); }
  catch (err) { console.error('kiosk: call sound', err); callSound = null; }
  // play on (row 2.68): this computer's speakers, listed once (and on a plug-in) for Devices -> Speakers. No prompt.
  try { refreshOutputs().catch(() => {}); } catch (err) { console.error('kiosk: speakers', err); }
  // which microphone (2026-10-26): the names, read with the speakers' (mic_owner.js list).
  try { refreshMics({ list: typeof micOwner?.list === 'function' ? () => micOwner.list() : null }).catch(() => {}); } catch (err) { console.error('kiosk: microphones', err); }
  // "BEST FOR THIS DEVICE" (2026-10-07, theme_default.js) asks this screen what the browser cannot know: its motion
  // settings and flash limit (the faces' own context, avatarContextNow) and its "3D detail" row. Not from an embed:
  // the hints are the page's, and an embed is a guest on somebody else's.
  if (!embedded) {
    try {
      setDeviceHints({ motion: () => avatarContextNow(),
        detail: () => (settings.get() || {})[DETAIL_FIELD.key] || deviceRow?.get?.()?.[DETAIL_FIELD.key] || 'auto' });
    } catch (err) { console.error('kiosk: device hints', err); }
  }
  // THE THEME GATE (row 2.164; argued at `applyKioskTheme`): on a real screen. With no saved look on the page, the
  // first theme goes through (`free`), so the panels never draw unthemed; the gate then holds every later one.
  if (!embedded) {
    themeGate = { waits: new Set(['screen', 'person']), free: !pageLookPainted(),
      timer: setTimeout(openThemeGate, Math.max(0, Number(themeWaitMs) || 0)) };
    // The screen's row as the server has it. A host whose rows cannot say (the local backend) has given its answer.
    let screenAnswered = null;
    try { screenAnswered = settings.answered?.() || null; } catch { screenAnswered = null; }
    if (screenAnswered) screenAnswered.then(() => themeLayerIn('screen'), () => themeLayerIn('screen'));
    else themeLayerIn('screen');
  }
  // (row 2.781) The account's look opens BEHIND the gate, and the gate waits for its answer as for the other two: opened before it,
  // its own copy from this device painted a theme on every load ahead of the person's (theme_boot_test, 2026-12-25).
  if (themeGate) themeGate.waits.add('account');
  try { openAccount(); } catch (err) { console.error('kiosk: the account’s look', err); }
  {
    let a = null;
    try { a = accountLook?.answered?.() || null; } catch { a = null; }
    if (a) a.then(() => themeLayerIn('account'), () => themeLayerIn('account')); else themeLayerIn('account');
  }
  applyKioskTheme(shownTheme());
  // ...and the one measurement after the first look (theme_default.js `settleStartingTheme`): the battery, and the
  // frames with the moving default up, the first time this device shows it. Only ever moves DOWN to Nimrod, and only
  // while nobody has picked a theme (still "Best for this device" when it lands).
  let deviceSettle = null;
  if (!embedded && isDeviceTheme(shownTheme())) {
    try {
      deviceSettle = settleStartingTheme({ storage: storage || undefined, onChange: () => {
        if (torn || !isDeviceTheme(shownTheme())) return;
        applyKioskTheme(shownTheme(), { fade: true });
        try { if (menu?.isOpen?.()) menu.refresh(); } catch { /* no menu yet */ }
      } });
    } catch (err) { console.error('kiosk: device theme', err); }
  }
  // (row 2.930) The light scene a slow screen gets by itself, watched (scene_light.js). Chosen by name, it is left alone.
  if (!embedded) {
    try {
      lightWatch = createLightWatch({
        active: () => !torn && sceneMotion() === 'light' && sceneSetting(SCENE_MOTION_KEY) !== 'light',
        onChange: () => { if (!torn) syncSceneBehind(); },
      });
    } catch (err) { console.error('kiosk: the light scene', err); }
  }
  // SEASONS AND THE SKY (2026-10-05; sky.js): the time of day, and the weather from a Weather panel on this
  // screen, reach the theme's scene; "With the seasons" turns over by itself (a new day, a holiday starting).
  // After the first theme, so the first sky lands on a scene that is there. Guarded: it must never stop the
  // screen coming up. Reads (and follows) the screen's row for its two settings.
  let skyFollow = null;
  // (seasons, 2026-10-05) A change of look the DATE brings waits for a calm moment (Design's decision 3: not
  // mid-call, mid-game). `seasonCalm` is the version watch's hold list once it exists ("PICKING UP A NEW
  // VERSION" below sets it): the same answer to "would changing the screen now take something from somebody".
  // Before then, or with no version watch (an embed), always calm.
  let seasonCalm = null;
  try {
    skyFollow = followSky({ bus, read: readScreen, place: () => myPlace.get(),
      subscribe: (fn) => { const offs = [settings.subscribe(fn), myPlace.subscribe(fn)]; return () => { for (const off of offs) off?.(); }; },
      calm: () => { try { return !seasonCalm || seasonCalm() == null; } catch { return true; } },
      onTheme: (o) => { if (!torn && isFollowTheme(lastShownTheme)) applyKioskTheme(lastShownTheme, { fade: !!o?.fade }); },
      // (2026-11-28) Dusk to night and night to dawn change the after-dark theme by themselves: at a calm moment only (the
      // same hold list as the seasons), re-asked every minute until one comes, and faded.
      onTick: () => {
        if (torn || lastShownTheme === undefined) return;
        let want;
        try { want = nightThemeFor(lastShownTheme, readScreen()?.[NIGHT_THEME_KEY], nightTimeNow()); } catch { return; }
        if (want === paintedThemeId) return;
        let calm = true;
        try { calm = !seasonCalm || seasonCalm() == null; } catch { calm = true; }
        if (calm) applyKioskTheme(lastShownTheme, { fade: true });
      } });
  } catch (err) { console.error('kiosk: the sky', err); }
  applyLayout(settings.get());
  applyPanelSurface(settings.get());
  // The device level changed (the menu's "This device" rows): the chain re-resolves now.
  offDeviceRow = deviceRow?.subscribe?.(() => { if (!torn) { syncShownTheme(); syncHoldButton(); } }) || null;
  // ZOOM ON FOCUS (row 2.37 item 6): the focused panel grows a little. Off unless the screen's row says.
  applyZoomFocus(kioskEl, settings.get()?.zoomFocus);
  // A button moves, and clicks if the screen says so, when it is pressed (press_feel.js). The screen's row, read at each press.
  const pressFeel = attachPressFeel(kioskEl, { settings: () => settings.get() || {}, level: () => shortSoundLevel(audio) });
  const applyFit = (s) => {
    const v = s?.[FIT_KEY] === false ? 'off' : 'on', was = kioskEl.dataset.fitPanels;
    kioskEl.dataset.fitPanels = v;
    if (was && was !== v) for (const m of kioskEl.querySelectorAll('.mod-host')) { try { fitNow(m); } catch (err) { console.error('kiosk: fit', err); } }
  };
  applyFit(settings.get());
  // panel ring (2026-10-09; panel_ring.js argues the setting, its default and what brings the ring back): "Show
  // which panel is selected". Keys on the window for a real screen (a key with nothing focused lands on the body),
  // inside the box for an embed (a host page's keys are not ours). Guarded: never worth the screen not coming up.
  let panelRing = null;
  try {
    panelRing = createPanelRing({ el: kioskEl, root, keyTarget: embedded ? root : window, bus, timers: ringTimers });
    panelRing.apply(settings.get()?.[PANEL_RING_FIELD.key]);
  } catch (err) { console.error('kiosk: panel ring', err); }
  // (row 2.191) The panels' corner buttons: off unless this screen turns them on (panel_corners.js argues it).
  try { applyPanelCorners(kioskEl, cornersOnFrom(settings.get(), panelCornersDefault)); } catch (err) { console.error('kiosk: corners', err); }
  // The listening cue starts on its defaults (the visual cue on, the tone off, duck): the person's own
  // row replaces them once whoever this screen is for has been resolved (below).
  attachListen({});
  const barTheme = watchBarTheme(kioskEl, { dark: () => barLookFrom(settings.get()) === 'dark', plain: () => barLookFrom(settings.get()) === 'plain' });
  settings.subscribe((s) => {
    applyKioskTheme(shownTheme());
    barTheme.sync();
    applyLayout(s);
    applyPanelSurface(s);
    try { applyZoomFocus(kioskEl, s?.zoomFocus); } catch (err) { console.error('kiosk: zoom on focus', err); }
    applyFit(s);
    syncCarried();
    try { panelRing?.apply(s?.[PANEL_RING_FIELD.key]); } catch (err) { console.error('kiosk: panel ring', err); }   // panel ring
    try { applyPanelCorners(kioskEl, cornersOnFrom(s, panelCornersDefault)); } catch (err) { console.error('kiosk: corners', err); }   // row 2.191
    // (row 2.191) "Arrange buttons on the bar": both bars hear it now.
    try { syncPin(); } catch { /* not built yet: it is read once it is, below */ }
    try { plainTabs?.sync(); if (useDashboard) bus.publish(SHELL_STATE, { barTabs: true }); } catch { /* not built yet */ }
    try { paintGroups(); if (useDashboard) bus.publish(SHELL_STATE, { arrangeAlways: arrangeOpenFrom(s || {}, arrangeOpenDefault) }); } catch { /* not built yet */ }
    try { const was = audio.mutesAlarms(); if (audio.setMuteAlarms((s || {})[MUTE_ALARMS_KEY]) !== was) renderHush(); } catch { /* the default stands */ }
    // A volume or a mix changed from the menu, or from another device, is heard now.
    try { master?.sync(); } catch (err) { console.error('kiosk: master volume', err); }
    try { mixer?.sync(); } catch (err) { console.error('kiosk: mixer', err); }
    if (siteMusicOf(s) !== gameMusicWas) { gameMusicWas = siteMusicOf(s); try { bus.publish(GAME_MUSIC_CHANGED, {}); } catch (err) { console.error('kiosk: music in games', err); } }
    // ...and the call's effect on other sound (the setting, or "Let people follow" switched off mid-call).
    try { callSound?.sync(); } catch (err) { console.error('kiosk: call sound', err); }
    // A change made through the menu (turning burn-in protection on, off, or switching mode)
    // takes effect immediately — re-arming rather than waiting for the next activity event,
    // so switching it off actually clears an already-dimmed/drifting screen right away.
    // `pokeBurnIn` is a function DECLARATION defined further down in this same scope, hoisted
    // above this subscribe call — safe to reference here because this callback only ever RUNS
    // later, once a setting actually changes, by which point it exists.
    pokeBurnIn();
    try { quiet?.refresh(); } catch (err) { console.error('kiosk: quiet hours', err); }   // quiet hours: a row changed
    applyBarSize(s);   // (2026-11-08) the bar's size
  });
  applyBarSize(settings.get());
  settings.startPolling();

  // A LAYOUT, if the composer saved one. It wins for whatever it places: a module sitting
  // in a slot is rendered there, so camera/clock only fall back to being HUD overlays when
  // they were NOT placed. With no layout, everything below behaves exactly as it did
  // before this existed — every screen made before the composer keeps working.
  // A PREVIEW layout, if the composer sent one. It is a ONE-SHOT handoff in sessionStorage:
  // read once, cleared immediately, never written to the profile. This is what lets someone
  // try an arrangement — or swap to one temporarily — without committing it, which the
  // composer's save-then-open behavior otherwise took away.
  const previewLayout = embedded ? null : takePreviewLayout(profileId);
  // A layout THIS FILE wrote from the menu's Layout list and applies in place (`applyLayoutPreset`): the
  // 09-12 watch below notes it rather than reloading. Declared here, before the watch can ever run.
  let expectLayoutSig = null;

  // An embed shows ONE panel on the stage, never the screen's saved arrangement: a grid with the
  // picked module in one cell of it is not "the module, large".
  const savedLayout = previewLayout
    || (embedded ? (embedLayout || null) : (settings.get().kiosk || {}).layout);

  // *** STALE-CACHE CORRECTION FOR THE ARRANGEMENT. ***
  //
  // `settings` can be LOCAL-FIRST (state.js's `load()`, when this handle carries a
  // `cacheKey` — true for every signed-in kiosk): it renders a CACHED snapshot instantly
  // and corrects against the server in the background via `notify()`. Every other setting
  // reacts to that correction (`applyLayout`, above, re-runs on every `subscribe` fire) —
  // the SLOT ARRANGEMENT never did, because `savedLayout` above is read exactly once,
  // before boot, and nothing downstream re-resolves it later.
  //
  // Reported live, signed in (2026-09-12): the composer showed one arrangement (AAC board /
  // Word Forge / Quests, Main + two) and the kiosk rendered a different one — and Word Forge
  // "did not respond" to a tap, because the slot a tap landed in and the slot the input
  // system thought that module lived in had quietly diverged. Both are the same bug: a
  // kiosk that boots from a stale cached layout goes on showing it forever, because nothing
  // ever told the stage to re-mount.
  //
  // Fixed the general way rather than patching the symptom: if the CORRECTED layout ever
  // differs from the one already mounted, the screen was already wrong the moment it
  // painted, and the one guaranteed-correct recovery — same one this file already uses
  // elsewhere for "the world changed under us" (a newly picked media folder) — is to reload.
  // Guarded to fire at most once, and skipped entirely for a one-shot PREVIEW layout, which
  // is deliberately never written back to the profile and has nothing server-side to
  // "correct" against.
  //
  // *** CAPTURED HERE, IMMEDIATELY AFTER `settings.startPolling()` — NOT AFTER THE
  // `profiles.get()` BELOW, EVEN THOUGH NEITHER `previewLayout` NOR `savedLayout` NEEDS
  // `profile`. *** Found 2026-09-15, once `push` made settings converge fast: with a real
  // await (`profiles.get(profileId)`) sitting between reading `savedLayout` and registering
  // this watch, a push notification landing in that gap — the composer's OWN save, whose
  // publish this same `settings` handle is now subscribed to — could get treated as "the
  // layout changed since boot" on a kiosk that had only ever seen ONE value, and reload
  // itself before it had finished booting. Closing the gap to zero awaits between the read
  // and the watch is the actual fix; a kiosk that boots after a genuine change still reloads
  // exactly as designed, because there is no longer a window for the watch to start late.
  // Not in an embed: it boots with NO layout on purpose (see `savedLayout`), so "the corrected layout
  // differs from the one I booted with" is true of every real screen that has one, and the reaction
  // is a rebuild, which boots with no layout, which differs again. That is a loop, and it was one.
  if (!previewLayout && !embedded) {
    // *** STAGE R (2026-09-30): A PLACEMENT-ONLY CHANGE IS APPLIED IN PLACE, NOT BY A RELOAD. ***
    // With free placement every saved drag, typed X or snap changes `layout.placed`, and this watch
    // would reload the screen under somebody's finger on every move. `layoutChange` (layout.js) says
    // which kind of change it is: 'placement' goes to the arrangement's `applyPlaced` (the moved module
    // moves; nothing is remounted, nothing reloads); anything else reloads exactly as before -- and so
    // does a placement change the arrangement refuses. 'none' is exactly the old signature equality.
    // (`bootLayoutSig` keeps its name: kiosk_test's 09-15 structural check anchors on it. The watch
    // now compares against a COPY of the boot value, advanced by each placement applied in place.)
    const bootLayoutSig = JSON.stringify(savedLayout || null);
    let mountedLayout = JSON.parse(bootLayoutSig);
    let reloadedForLayout = false;
    settings.subscribe((s) => {
      if (reloadedForLayout) return;
      const now = (s.kiosk || {}).layout || null;
      const change = layoutChange(mountedLayout, now);
      if (change === 'none') return;
      // 2026-10-02: a layout THIS FILE just wrote from the menu's Layout list, and applies in place itself
      // (`applyLayoutPreset`) -- noted, never a reload under the person who picked it.
      if (expectLayoutSig !== null && JSON.stringify(now) === expectLayoutSig) {
        expectLayoutSig = null; mountedLayout = now; return;
      }
      // STAGE 4: on the dashboard path, while ANOTHER dashboard is showing (a swap), the boot screen's
      // arrangement is not on screen to correct -- and coming back mounts it fresh from this very doc
      // (`showScreen`). So the change is only noted, never applied to whatever IS showing, and never a
      // reload under somebody's call.
      // (2026-10-04: on this file's own path too. There a placement change to the BOOT screen was applied to
      // the swapped-in screen's arrangement, and any other change reloaded the page out of the swap. Coming
      // back reads the boot screen's doc afresh (`showScreen`), so noting it is enough.)
      if (profileId !== bootProfileId) { mountedLayout = now; return; }
      if (change === 'placement') {
        mountedLayout = now;
        Promise.resolve(arr.applyPlaced(now)).then((r) => {
          if (r && r.applied === false && !reloadedForLayout) { reloadedForLayout = true; reloadPage(); }
        }).catch((err) => console.error('kiosk: placement', err));
        return;
      }
      reloadedForLayout = true; reloadPage();
    });
  }
  // STAGE 4: THE PATH ITSELF CHANGED on this screen's row (the menu's row, another device, a script):
  // the two paths build different things, so it is applied the way a corrected arrangement is -- one
  // reload, latched. The subscribe's immediate replay is the boot value, so it never fires at boot.
  if (!embedded) {
    let reloadedForPath = false;
    settings.subscribe((s) => {
      if (reloadedForPath || torn) return;
      if (dashboardPathFor(s, dashboardDefault) === bootDashboardPath) return;
      reloadedForPath = true; reloadPage();
    });
  }

  // ---- partition modules: camera -> mirror, clock -> clock HUD, rest -> stage
  // cached so a server blip at boot still yields the last-known dashboard layout.
  // *** THE ARRANGEMENT HOLDS IT, AND A SWAP REPLACES IT IN PLACE (`arr.setProfile`). *** See `showScreen` below.
  // (An embed skips the cache, and it is not a nicety: `module_try.js` hands it a profile scoped to
  // ONE module, and that must never be written into `profile:<user>:<id>`, the last-known-good the
  // real kiosk falls back to when the server is down.)
  arr.setProfile((makeState || embedded)
    ? await profiles.get(profileId)        // local backend: it IS the source of truth
    : await cachedFetch(`profile:${user}:${profileId}`, () => profiles.get(profileId)));
  // WHOSE SCREEN, KNOWN BEFORE THE FIRST PANEL MOUNTS (see `personKnown`): this row names the person.
  try {
    const pidFromRow = arr.profile()?.person_id || null;
    personKnown.settle(pidFromRow, pidFromRow ? 'screen-row' : 'none');
  } catch (err) { console.error('kiosk: person from the screen row', err); }

  // This screen's links (port-order step 5): built and owned by the arrangement, with the reasoning
  // beside it in arrangement.js. The shell only syncs them once the modules exist, and unhooks them.
  const screenLinks = arr.screenLinks;

  // Resolve the saved arrangement against the modules that exist, repairing orphaned slots (G1-G3;
  // the whole story is beside `resolve` in arrangement.js).
  arr.resolve(savedLayout);

  if (previewLayout && arr.layout()) showPreviewBadge();

  arr.partition();

  // The HUD overlays -- the mirror, the corner clock, the ambient layer: mounted once, left running.
  // (`mountOverlay` in arrangement.js says why one that throws must leave no trace.)
  // (With a dashboard module, it mounts its own HUD, into its own hosts.)
  if (!useDashboard) await arr.mountOverlays();

  // The slots, the one-at-a-time stage and which panel the bar is about (`mountLayout`,
  // `showPrimary`, `focusedRec`, the unplaced swap, `paintFocus`) live in arrangement.js.

  // *** THE TRANSPORT BAR. *** Its chips -- which panels, which is lit, what pressing one does -- are
  // drawn by `transport_bar.js` (step 6 Stage 3b), the ONE implementation shared with the transport
  // bar a dashboard places; the comments on why each chip behaves as it does moved with that code.
  // This is the shell's own PLAIN bar drawing them.
  function renderMods() {
    // The panel button lives or dies with the same facts the bar is drawn from, so it is
    // refreshed here rather than at each of the four call sites that redraw the bar.
    try { syncPanelBtn?.(); } catch { /* declared later; harmless before first render */ }
    // (2026-12-10) A different set of panels can ask the moving theme scene to hold still, or let it move again.
    try { syncSceneBehind(); } catch { /* before the theme exists */ }
    // A remount, a swap or a new arrangement can put a different panel under the small clock (2026-10-14).
    try { dodgeClock(); } catch { /* declared later; harmless before first render */ }
    // What the bar lists is the arrangement's (arrangement.js); the bar itself is the shell's. Read
    // fresh on every draw, because a swap replaces all of it.
    // (2026-10-02: with the scan on a PIECE of the room, no panel's chip is lit -- the piece has one of its
    // own, lit, saying its name, and Back / Next dim. transport_bar.js does both, for both bars.)
    const piece = focusedPiece();
    try { paintSave(); paintSwap(); paintNotifySpace(); } catch { /* declared later; harmless before first render */ }
    drawChips(modsEl, barModel(arr, runtime, { audio }));
    try { soundSection?.paint(); } catch { /* declared later; harmless before first render */ }
    try { paintPieceInert(controlsEl, piece); } catch { /* not drawn yet */ }
    // Switch module: dimmed with no panel to switch (D16: never hidden) -- and while a piece of the room is
    // selected, since a piece is not a panel; its title says which. A LOCKED panel's stays pressable and
    // says so (`lockedNow`: the press explains where the key is).
    const sw = controlsEl?.querySelector?.('[data-act="switch"]');
    if (sw) {
      let rec = null;
      try { rec = arr.focusedRec(); } catch { rec = null; }
      // (voice open, 2026-10-12: dimmed while a module opened by voice shows -- it stands in no panel's place to switch.)
      let voiceUp = false;
      try { voiceUp = voiceOpen.isOpen(); } catch { voiceUp = false; }
      sw.disabled = !rec || !!piece || voiceUp;
      let locked = false;
      try { locked = !piece && !!rec && lockedNow(rec.id); } catch { locked = false; }
      sw.title = piece ? PIECE_SWITCH_TITLE(piece.label)
        : locked ? `${rec.title || rec.type} is locked on this dashboard (Unlock is on Home, under Change)`
          : 'show another module in the panel you picked';      // the markup's own title
    }
    // The Modules library standing in a panel's place goes with that panel: a rebuilt arrangement (a swap,
    // a new layout) has new boxes, and a library beside a box that is gone stands in for nothing.
    try { if (libOpen && (!libOpen.host.isConnected || !libOpen.slot.isConnected)) closeLibrary('gone'); } catch { /* declared later */ }
    // Pause / Play follows the selected panel (2026-10-02). Declared further down; harmless before then.
    try { syncPlayPause(); } catch { /* not built yet */ }
  }

  // *** WHAT IS SELECTED, WHEN IT MAY BE A PIECE OF THE ROOM (2026-10-02; Mike's list 09-30 ~1341). ***
  // arrangement.js `focusedTarget()` describes the stop the scan is on -- a panel, or a piece of the
  // dashboard's room -- and argues why `focusedRec()` keeps meaning "the panel" rather than changing. Here:
  //   DESCRIBING the selection (the bar's lit chip, the menu's "Settings for", the cat, the controls page)
  //   reads `focusedTargetNow()`, so a piece is named as itself;
  //   ACTING on "the selected panel" (Next, Back, Pause, bigger, Switch module with no panel named) reads
  //   `panelSubject()`: the focused panel, or NONE while a piece is selected. A piece has no next photo, and
  //   acting on the first panel while the bar names a door is the 09-05 failure ("a bar pointing at one panel
  //   while the switch drives another is worse than no bar"). Those buttons dim, as they do with no panel.
  function focusedTargetNow() {
    try { return arr.focusedTarget?.() || null; } catch { return null; }
  }
  function focusedPiece() {
    const t = focusedTargetNow();
    return t && t.kind === 'piece' ? t : null;
  }
  function panelSubject() {
    // voice open (2026-10-12): a module opened by voice IS the selected panel while it shows - it is the only stop in
    // the switch lap - so the bar's Pause, Next and Back and the menu's panel tab are about it, not a panel under it.
    const v = voiceOpen.rec();
    if (v) return v;
    // (2026-12-02) The notices are selected (notify_stop.js): no panel is, as with a piece of the room.
    if (notifyStop?.focused?.()) return null;
    return focusedPiece() ? null : focusedRec();
  }

  // ---------------------------------------------------------------------------------
  // *** SWAPPING THE WHOLE SCREEN, IN PLACE. ***
  //
  // Mike, 2026-08-29: *"different people's call kiosks will be different. If someone uses an
  // AAC board, they'll need that to use for the call."* That is the argument that settles it -
  // a call screen is not one layout, it is a PERSON'S layout, and somebody who talks through a
  // board needs the board DURING the call. So the state machine has to be able to swap the
  // whole module set, not just what is on the stage.
  //
  // *** WHY IN PLACE AND NOT `navigate('kiosk.html?profile=…')`. *** That path already exists -
  // `restart.js` uses it - but it is a FULL PAGE LOAD: it destroys the audio bus, the camera
  // owner, the input runtime and the drive socket and rebuilds them. For a call that is seconds
  // of black at the worst possible moment, the camera released and re-opened for nothing, and
  // both arbiters made useless across the boundary. Here, only the modules change.
  //
  // WHAT DELIBERATELY DOES NOT CHANGE: input bindings (per PERSON, not per screen), the drive
  // socket, the health watch, the output and audio buses, the camera owner. A screen swap
  // changes what is shown - not who she is, nor what she can press.
  const offsScreen = [];
  offsScreen.push(() => barTheme.destroy());
  let swapping = false;
  const screenStack = [];          // where to go back to

  // *** ROW 2.89: A PERSON'S SWITCH IS AN ACTUAL SWITCH (screen_switch.js argues it). *** Every way a person changes
  // dashboard - the bar's list, "go to <name>", Back, Home, the crumbs, the editor's and the map's Go - comes here.
  // With `reloadSwitch` (kiosk.html), and nothing live running, it is the dashboards page's own load
  // (`kiosk.html?profile=<id>`), the trail and Home carried across in this tab's sessionStorage. Otherwise, today's
  // in-place swap. The state machine's `kiosk/show` (a call's own screen) is not a person's switch: it stays in place.
  /** What is live right now that a reload would cut: 'call' | 'intercom' | 'checkin' | null. */
  function liveSession() {
    try { if (callTransport?.isLive?.() || callView) return 'call'; } catch { /* not built */ }
    try { if ((intercomRx?.sessions?.() || []).length) return 'intercom'; } catch { /* not built */ }
    try { if ((checkInRx?.sessions?.() || []).length) return 'checkin'; } catch { /* not built */ }
    return null;
  }
  /** `home`: going Home (the trail cleared). `remember: false`: the trail as it is (Back has already taken its step). */
  async function switchScreen(nextId, { remember = true, home = false } = {}) {
    if (!nextId || nextId === profileId || swapping) return null;
    if (!switchesByReload({ reload: reloadSwitch, embedded, live: liveSession() })) {
      return home ? goHomeInPlace() : showScreen(nextId, { remember });
    }
    const stack = home ? [] : (remember ? trailAfter(screenStack, profileId, nextId) : screenStack.slice());
    writeTrail({ to: nextId, stack, home: homeProfileId, names: Object.fromEntries(screenNames) }, { session });
    let search = '';
    try { search = launch?.search ?? (typeof location !== 'undefined' ? location.search : ''); } catch { search = ''; }
    navigate(switchURL(nextId, search));
    return nextId;
  }

  /** Show another screen here, keeping everything that is not a module.
   *  `remember: false` on the return leg, so going back does not stack up forever. */
  async function showScreen(nextId, { remember = true } = {}) {
    if (!nextId || nextId === profileId || swapping) return null;
    // voice open (2026-10-12): a module opened by voice was over THIS dashboard; it goes before another comes.
    try { voiceOpen.close('dashboard'); } catch { /* none open */ }
    // An embed's dashboard (Stage 3) is not swapped: an embed has no other screens to go to (its
    // `list()` is empty), so this refuses rather than half-swapping inside the module.
    if (useDashboard && embedded) return null;
    // A real screen's dashboard (Stage 4): load and mount the new one, destroy the old only on success.
    if (useDashboard && dash) return swapDashboard(nextId, { remember });
    swapping = true;
    const from = profileId;
    const trailBefore = screenStack.slice();
    let incoming = null;                 // the incoming screen's settings doc (kept while it shows: `swapDoc`)
    let adopted = false;
    try {
      const next = makeState
        ? await profiles.get(nextId)
        : await cachedFetch(`profile:${user}:${nextId}`, () => profiles.get(nextId));
      if (!next || !Array.isArray(next.modules)) throw new Error('that screen has no modules');
      if (remember) rememberSwap(from, nextId);
      nameScreen(nextId, next.name);
      profileId = nextId;
      arr.setProfile(next);
      // The incoming screen's own arrangement. A PREVIEW layout is a one-shot for the screen
      // it was handed to and must never follow a swap.
      //
      // Read from the INCOMING screen's settings doc. `settings` (above) is the handle opened for the
      // screen this kiosk BOOTED on and is never re-pointed, so reading it here applied the OLD
      // screen's slot ids to the NEW screen's modules -- none matched, every slot was orphaned, and
      // the panels fell back to module order instead of the arrangement somebody had made. (Reported
      // by the calculator-port agent 2026-09-28 and reproduced in kiosk_test before this fix.)
      // `stateFor` reads `profileId` when it is CALLED, and it has just been set to `nextId`.
      // Everything else on the boot handle -- theme, the panel fields in the menu -- deliberately stays
      // as it was: only the arrangement is documented as belonging to the incoming screen.
      // (2026-10-02: and the doc stays OPEN while that screen shows -- `swapDoc` -- so an edit to its room is
      // saved where it belongs, and its lock list is read. Going back to the boot screen needs none: that is
      // `settings`.)
      // The screen being left: its last room edit goes to the server FIRST, so coming straight back to it
      // reads that edit rather than the copy from before it.
      if (swapDoc) { try { await swapDoc.doc.flush?.(); } catch { /* offline: it stays pending */ } }
      // (2026-10-04: merged on a refused write, and a local change that could not be kept is said -- the
      // header above `swapDoc`.)
      incoming = stateFor('settings', {
        merge: (b, m, t) => mergeSettingsDoc(b, m, t, { prefer: CONFLICT_PREFER }),
        onLost: (lost) => sayLostEdit(nextId, lost),
      });
      let sl;
      let readable = false;
      try { await incoming.load(); sl = (incoming.get().kiosk || {}).layout; readable = true; }
      catch { sl = undefined; }      // unreadable: no arrangement, not the previous screen's
      arr.resolve(sl);
      await applyModules();
      // Up: the incoming doc replaces the last swapped-in one (a swap that failed above keeps the old one).
      const before = swapDoc;
      swapDoc = readable && nextId !== bootProfileId ? { id: nextId, doc: incoming, shown: sl ?? null, off: null } : null;
      adopted = !!swapDoc;
      if (before) closeSwapDoc(before);
      if (swapDoc) watchSwapDoc(swapDoc);
      bus.publish(SCREEN_SHOWN, { profileId: nextId, from });
      drawCrumbs();
      return nextId;
    } catch (err) {
      // *** A FAILED SWAP MUST LEAVE HER LOOKING AT SOMETHING. *** Put the id back and leave
      // what is already mounted alone: "the call did not open" is recoverable, a blank screen
      // in a room she cannot leave is not.
      console.error('kiosk: could not show screen', nextId, err);
      profileId = from;
      // (Row 2.38: the trail as it was -- a swap may have cut it as well as pushed onto it.)
      screenStack.splice(0, screenStack.length, ...trailBefore);
      return null;
    } finally {
      swapping = false;
      // A doc that is not kept (the boot screen, an unreadable one, a failed swap) is closed, as it always was.
      if (incoming && !adopted) { try { incoming.destroy(); } catch { /* already gone */ } }
    }
  }

  // *** THE SWAPPED-IN DOC, WATCHED (2026-10-04; the header above `swapDoc`). *** Polling starts with the watch,
  // and both stop when the doc is closed (`closeSwapDoc`). Changes are applied one at a time, in order.
  function watchSwapDoc(rec) {
    let chain = Promise.resolve();
    rec.off = rec.doc.subscribe((s) => {
      const now = ((s || {}).kiosk || {}).layout ?? null;
      if (JSON.stringify(now) === JSON.stringify(rec.shown ?? null)) return;
      chain = chain.then(() => applySwapLayout(rec, now))
        .catch((err) => console.error('kiosk: a swapped-in screen changed elsewhere', err));
    });
    try { rec.doc.startPolling?.(); } catch (err) { console.error('kiosk: polling the swapped-in screen', err); }
  }
  /** A layout saved elsewhere for the swapped-in screen that is showing: in place where the arrangement can
   *  (`applySaved`), else the arrangement rebuilt in place, as a swap builds it. Never a reload: that would
   *  land on the screen this kiosk booted on. */
  async function applySwapLayout(rec, now) {
    if (torn || swapping || swapDoc !== rec || profileId !== rec.id) return;
    const prev = rec.shown ?? null;
    if (JSON.stringify(now) === JSON.stringify(prev)) return;
    rec.shown = now;
    let r = null;
    try { r = await arr.applySaved(prev, now); } catch (err) { console.error('kiosk: applying a saved layout', err); r = null; }
    if (r && r.applied) return;
    if (torn || swapDoc !== rec || profileId !== rec.id) return;
    arr.resolve(now ?? undefined);
    await applyModules();
  }
  /** One quiet line: a change made here gave way to the same thing changed on another device (doc_merge.js). */
  function sayLostEdit(id, lost) {
    return sayNote(lostEditWords(lost, screenNames.get(id) || null));
  }

  /** Back to whatever was showing before the last swap. */
  async function showPreviousScreen() {
    const back = screenStack.pop();
    if (!back) return null;
    const got = await switchScreen(back, { remember: false });
    // Row 2.38: a back that did not happen leaves the trail as it was (the way back is still there).
    if (!got) screenStack.push(back);
    drawCrumbs();
    return got;
  }

  // ---------------------------------------------------------------------------------
  // *** ROW 2.38: THE TRAIL, AND THE WAY BACK OUT OF ANYTHING. ***
  //
  // Once a room's desk, a placed picture or a billboard can OPEN another dashboard (`dashboard/go`), a
  // person can be several dashboards deep -- and chat's note (room_as_home §7.3.4) is the rule: "A switch
  // user must never be stranded three levels down." So the back stack is a TRAIL (`trailAfter`,
  // dashboard_nest.js): going to a dashboard already on it goes back to it, which is what keeps a cycle
  // (A's door to B, B's door to A) from growing it forever. The ways back, all to the same two functions:
  //   pointer   the breadcrumb, top left, shown while the trail is longer than one ("⌂ Home › Room › Desk")
  //   scan      the dashboards tray: Back and Home are its first stops after Close
  //   switch    `kiosk/back` / `kiosk/home` (actions.js, bindable)
  //   voice     "go back" (the `back` verb, when the panel in front has nothing to cancel -- below) and
  //             "previous dashboard" / "go home" (dashboards.js NAV_ROUTES)
  // HOME is the dashboard this screen started on (`bootProfileId`), and going there clears the trail.
  const screenNames = new Map();
  function nameScreen(id, name) {
    if (id && typeof name === 'string' && name.trim()) screenNames.set(id, name.trim());
  }
  function rememberSwap(from, nextId) {
    const next = trailAfter(screenStack, from, nextId);
    screenStack.splice(0, screenStack.length, ...next);
  }
  const crumbsEl = embedded ? null : document.createElement('nav');
  const crumbs = crumbsEl ? createBreadcrumb(crumbsEl, {
    // A crumb `steps` levels up: straight there, the trail cut at it (`trailAfter` does the cutting).
    onJump: (id) => { if (id === homeProfileId) goHomeScreen().catch(() => {}); else switchScreen(id).catch(() => {}); },
  }) : null;
  if (crumbsEl) kioskEl.append(crumbsEl);
  const trailNow = () => [...screenStack, profileId].map((id) => ({ id, name: crumbName(id, screenNames) }));
  function drawCrumbs() {
    try { crumbs?.draw(trailNow()); } catch (err) { console.error('kiosk: breadcrumb', err); }
  }
  /** Home: the dashboard this screen started on, and the trail cleared. (Row 2.89: "started on" survives a switch that
   *  reloaded - `homeProfileId`, carried in the trail - so Home after a switch is still the first dashboard.) */
  async function goHomeScreen() {
    if (profileId === homeProfileId) {
      screenStack.length = 0; drawCrumbs();
      // (Mike, 2026-11-08: "The home button on the transport bar doesn't do anything.") Already on the first dashboard,
      // a press did nothing at all. Home now puts it back the way it starts -- every level made bigger comes down (a
      // panel taken full screen, a module opened by voice or from a book) -- and always says where it is, so a press
      // is never silent. Up to four levels: more than any screen has; a bound so a level that will not go cannot loop.
      let downs = 0;
      try { while (downs < 4 && promotedAny() && demotePanel()) downs += 1; } catch { /* declared later; nothing up */ }
      try { sayNote(`Home: ${crumbName(homeProfileId, screenNames) || 'this screen’s first dashboard'}.`); } catch { /* a courtesy */ }
      return profileId;
    }
    return switchScreen(homeProfileId, { remember: false, home: true });
  }
  /** ⌂ HOME ON THE BAR (row 2.172): "your home page". Signed in in a browser: the Home page (/home), where signing in
   *  lands. Signed out, or a preview on another page: this screen's first dashboard, the Home the breadcrumb, the tray and
   *  "go home" already mean.
   *  A PAIRED SCREEN GOES TO THE HOME PAGE TOO (Mike, 2027-01-01, at one: "it just says home ... It doesn't actually take
   *  me to my home page, which is what it should be doing"). It used to stay, for two reasons. That a screen has no Home
   *  page (it asks for a sign-in) is not so: the page is let in by the screen's own key, as this one is. That a screen
   *  sent off its dashboards strands whoever is at it still holds, and way_back.js answers it: one press back, and back by
   *  itself when nobody does anything. The site is asked first, as a page that does not open has no way back on it. A
   *  locked screen still refuses, and so does one in a call: leaving the page would end the call. */
  function homePageUrl() { return !embedded && user ? '/home' : null; }
  let goingHome = false;
  async function goHomePage() {
    const url = homePageUrl();
    if (!url) { goHomeScreen().catch(() => {}); return; }
    if (lockRefuses('leaving for your Home page') || goingHome) return;
    if (['call', 'intercom'].includes(liveSession())) { sayNote('You are on a call. Hang up first, then press Home.'); return; }
    if (screenKey) {
      goingHome = true;
      let ok = false;
      try { ok = await siteAnswers(); } catch { ok = false; }
      goingHome = false;
      if (torn) return;
      if (!ok) { sayNote('The site is not answering, so Home cannot open now. This dashboard stays here.'); return; }
    }
    rememberHere();
    try { openPage(url); } catch (err) { console.error('kiosk: home page', err); }
  }
  /** The page that opens next has a way back to this dashboard. */
  function rememberHere() {
    let href = '';
    try { href = new URL(switchURL(profileId, location.search), location.href).href; } catch { return; }
    rememberScreen({ href, name: crumbName(profileId, screenNames) || arr.profile?.()?.name || '', screen: screenKey });
  }
  if (!embedded) forgetScreen();
  async function goHomeInPlace() {
    const got = await showScreen(homeProfileId, { remember: false });
    if (got) { screenStack.length = 0; drawCrumbs(); }
    return got;
  }
  offsScreen.push(bus.subscribe(SCREEN_HOME, (p) => {
    try { p?.claim?.(); } catch { /* a publisher's claim must not stop the press */ }
    goHomeScreen().catch(() => {});
  }));
  // "Go back" is the `back` verb, and it already means "cancel" to whatever panel is in front (a quiz
  // skips, a lifted room panel goes back, a call hangs up). Only when that panel has NOTHING for it --
  // the router finds no target -- and there is somewhere to go back to, does it go back a dashboard.
  // FOR: "go back" is what a person says, and a press that does nothing is the failure respondsToVerbs
  // exists to prevent. AGAINST: the same switch means two things depending on the panel in front; but
  // that is what every verb already is ("whatever is in front of you decides"), and the trail is empty
  // -- so nothing changes -- on every screen nobody opened anything from.
  function backUnhandled(info) {
    // voice open (2026-10-12): `close` reaches here when the module in front has nothing for it (none does) -- "go back"
    // said while a module opened by voice shows is `close` (focusedVoice) -- and so does a switch's Back on a module with
    // no Back of its own. Either one closes it: the dashboard comes back.
    if (info && (info.verb === 'close' || info.verb === 'back') && !torn && voiceOpen.isOpen()) {
      voiceOpen.close(info.verb === 'close' ? 'said' : 'back');
      return { topic: SHELL_DEMOTE, fallback: 'voice-open-back' };
    }
    // 2026-10-02: a panel made bigger comes back down first, one level -- the nearer "back".
    if (info && info.verb === 'back' && !torn) {
      try { if (promotedAny() && demotePanel()) return { topic: SHELL_DEMOTE, fallback: 'demote' }; } catch { /* declared later */ }
      // 2026-10-02 (edit_mode.js): a panel being edited stops being edited -- the panel had nothing for it.
      try {
        if (arr.editing?.()) { bus.publish('shell/edit-panel', { on: false }); return { topic: 'shell/edit-panel', fallback: 'edit-leave' }; }
      } catch { /* no arrangement yet */ }
    }
    if (!info || info.verb !== 'back' || torn || !screenStack.length) return null;
    showPreviousScreen().catch(() => {});
    return { topic: SCREEN_BACK, fallback: 'dashboard-back' };
  }
  nameScreen(profileId, arr.profile()?.name);
  // Row 2.89: a switch that reloaded left the trail, Home and the crumbs' names for THIS page (read once, if fresh).
  if (carriedTrail) {
    screenStack.splice(0, screenStack.length, ...carriedTrail.stack);
    for (const [id, name] of Object.entries(carriedTrail.names)) if (!screenNames.has(id)) nameScreen(id, name);
  }
  drawCrumbs();

  // *** THE STATE MACHINE'S HANDLE ON THIS. *** It needs no new engine primitive: a state's
  // `enter` already publishes a topic with a payload, so `{publish: 'kiosk/show', payload:
  // '<screen id>'}` IS the verb. And that composes with `$back` for free - returning to the
  // previous STATE re-runs its enter, which re-publishes its screen.
  //
  // NOT ON THE DRIVE ALLOWLIST, and that is deliberate: `drive.py` carries a fixed list of
  // verbs a remote party may send, and "replace what is on this screen" is not something a
  // person on the other end of a socket should be able to do unasked.
  offsScreen.push(bus.subscribe(SCREEN_SHOW, (payload) => {
    const id = typeof payload === 'string' ? payload : payload?.profileId;
    showScreen(id).catch(() => {});
  }));
  offsScreen.push(bus.subscribe(SCREEN_BACK, () => { showPreviousScreen().catch(() => {}); }));

  // "next" within the current stage module — the director advances via segment/done,
  // everything else via <type>/next. Only the visible module is mounted, so this
  // never nudges a hidden one.
  // *** `Next` ADVANCES THE PANEL THAT HAS FOCUS. IT USED TO ADVANCE THE FIRST ONE. ***
  //
  // On a laid-out screen this read `slotRecs[0]` — so with focus on the third panel, pressing
  // Next skipped the FIRST panel's photo. The button and the ring described different screens,
  // which is the one thing `paintFocus` exists to prevent.
  function nextInPrimary() {
    // voice open (2026-10-12): the module opened by voice, addressed to it alone.
    if (voiceOpen.rec()) { sendPanelVerb(voiceOpen.rec(), 'next'); return; }
    // (2026-10-02: none while a piece of the room is selected -- `panelSubject`.)
    const rec = arr.layout() ? panelSubject() : arr.stageRec();
    if (!rec) return;
    if (rec.type === 'director') bus.publish('segment/done', { reason: 'skipped' });
    else bus.publish(`${rec.type}/next`);
  }

  // *** BACK: THE REVERSE OF `Next`, AND UNTIL NOW THERE WAS NO WAY TO GO BACKWARD AT ALL. ***
  //
  // `nextInPrimary` advances the CONTENT of the focused panel — the next photo, the next
  // video, the next question. Overshoot one and the only way back was cycling all the way
  // round through `next` again, which for someone pressing a single switch is a real cost
  // and not a shrug.
  //
  // Mirrors `nextInPrimary` exactly, on the same `rec`, the same `<type>/…` topic convention.
  // NOTHING NEW HAD TO BE BUILT for it to work: `MODULE_VERBS` in actions.js already lists a
  // `prev` target for `photos`, `personal`, `educational`, `youtube`, `wordforge`, `trivia`
  // and `interstitials` — because the keyboard's ArrowUp (`verb/prev`) has driven exactly
  // this the whole time, through the router. Those modules already answer `<type>/prev`; the
  // transport bar simply never asked them to.
  //
  // THE DIRECTOR IS THE ONE DELIBERATE GAP, same as it is for `nextInPrimary`'s special case.
  // It is a WEIGHTED-PICK state machine (see director.js), not a fixed sequence, so there is
  // no segment "before" the current one to return to — only ones that might get picked again.
  // `nextInPrimary` special-cases it to `segment/done` (a forward skip, with no backward
  // counterpart); this leaves it alone rather than publishing a topic nothing on the other
  // end can honor. A press that does nothing is the exact failure `respondsToVerbs` exists to
  // prevent elsewhere in the product — the way to honor that here, without touching
  // director.js, is to not make the press at all.
  function prevInPrimary() {
    if (voiceOpen.rec()) { sendPanelVerb(voiceOpen.rec(), 'prev'); return; }   // voice open, as Next
    const rec = arr.layout() ? panelSubject() : arr.stageRec();
    if (!rec || rec.type === 'director') return;
    bus.publish(`${rec.type}/prev`);
  }

  // *** MOVING BETWEEN PANELS, WHICH NOTHING COULD DO. ***
  //
  // G9, Mike: *"Next does not move between them."* It does not, and it should not — Next
  // advances the CONTENT of a panel, which is what somebody wants from it on a photo frame.
  // Two meanings need two controls.
  //
  // What was actually missing is that `router.focusNext()` existed and NOTHING in the product
  // called it: no key, no button. On an arranged screen the only way to change which panel a
  // switch acts on was to click its name on the bar with a mouse — and the person this is built
  // for has no mouse. This is that control.
  //
  // Only on an arranged screen. Without a layout there is one panel on the stage, `Next` moves
  // between the modules already, and a second button would be two names for one thing.
  function panelNext() {
    if (!arr.layout()) return;
    try { runtime?.router?.focusNext?.(); } catch { /* focus is not load-bearing */ }
    // (2026-12-02: landed on the notices: their own ring is up, and no panel's.)
    if (notifyStop?.focused?.()) { renderMods(); return; }
    // (2026-10-02: the stop focus landed on, a piece of the room included -- painting the first PANEL here
    // took the ring off a piece the moment the button reached one.)
    const id = focusedTargetNow()?.id;
    if (id) paintFocus(id);
    renderMods();
  }

  // MIRROR MODE (C): make the camera fill the whole screen (the mirror element
  // expands over the stage; press again to return). The camera stream stays mounted.
  let mirrorFull = false;
  /** What the bars' Mirror says (row 2.191): whether there is a camera to show, and whether it is showing. */
  function mirrorState() {
    let cam = null;
    try { cam = arr.cameraRec(); } catch { cam = null; }
    return { can: !!cam, on: !!cam && mirrorFull };
  }
  function toggleMirrorFull() {
    if (!arr.cameraRec()) return;
    mirrorFull = !mirrorFull;
    kioskEl.classList.toggle('mirror-full', mirrorFull);
    try { arr.cameraRec().instance.onResize?.(); } catch { /* noop */ }
    try { syncPlayPause(); } catch { /* not drawn yet */ }
  }
  // THE SCREEN'S ONE FULL-SCREEN TOGGLE (fullscreen.js): the bar's button, the menu's row, F and the bus's verb all call
  // this. (Mike, 2026-12-11, at a Pi the launcher had started full screen: the button "should do it". It could not: the
  // browser's own full screen is not a page's to leave, so it asked again for the page's, and nothing visible changed.)
  function fsOpts() {
    let el = null;
    try { el = fullscreenElement(); } catch { el = null; }
    return { element: el, browserFull: fsBrowserFull };
  }
  function toggleFs() {
    if (fullscreenKind(fsOpts()) === 'none') { enterFullscreen(root, { whole: true }); return; }
    // (2026-10-05, screen_lock.js: locked, full screen is entered but not left from here -- leaving it shows the browser.)
    if (lockRefuses('leaving full screen')) return;
    leaveFullscreen({ ...fsOpts(), helper: fsHelper }).then((r) => {
      if (torn) return;
      // The browser's own full screen with no helper on this computer: the person is told the key.
      if (r && r.reason === 'key') { try { sayNote(LEAVE_KEY_LINE); } catch { /* a courtesy */ } }
      try { menu.refresh(); } catch { /* not up */ }
    });
  }

  // A way OUT. The browser back button was the only route home, which is fine for a
  // paired bedside screen that never leaves the kiosk and wrong for everyone else.
  // It lives in the auto-hiding chrome, so an unattended screen still shows nothing.
  /**
   * *** G11: PRESSING `Screens` USED TO LEAVE FULL SCREEN, AND IT COULD NOT NOT. ***
   *
   * Mike, off the live site: *"Pressing Screens from the transport bar drops out of full screen
   * back into the browser window. If the site is itself a module, navigating home should not
   * unseat you."*
   *
   * He is right, and it was not fixable where it was: this was `location.href = '/home.html'`,
   * and **every browser exits full screen on a navigation, by design** — a page may not inherit
   * full screen from another one, and the new page cannot re-enter without its own user
   * gesture. There is no flag for it. The only fix is not to navigate.
   *
   * And there was no need to. `showScreen` already swaps the whole module set IN PLACE, for
   * exactly this reason — `restart.js`'s own note says a full page load *"destroys the audio
   * bus, the camera owner, the input runtime and the drive socket and rebuilds them"*, which
   * for a call is seconds of black at the worst moment. Choosing a screen goes through that
   * path now, so full screen, the arbiters and the socket all survive it.
   *
   * *** IT IS A STRIP, NOT A SCRIM, AND THAT IS THE SAFETY ARGUMENT. *** The invariant in
   * CLAUDE.md is that a screen must never enter a state only an input can leave when the person
   * in front of it cannot give that input. A modal over her photographs would be exactly that.
   * This sits above the control bar; the panels keep playing, stay visible, and are still being
   * driven. Nobody answering it costs nothing but a row of buttons on screen — and it closes
   * with the control bar's own auto-hide, with Escape, and by pressing Screens again.
   *
   * LEAVING is still possible and still leaves full screen, which is correct: the last row goes
   * to the composer, and going to another page is going to another page.
   */
  const screensEl = root.querySelector('[data-screens]');
  screensEl.setAttribute('aria-label', 'your dashboards');
  // (2026-10-05, screen_lock.js: locked, the way out to the composer is refused -- and the tray does not draw it.)
  const goHome = () => { if (lockRefuses('setting up dashboards')) return; rememberHere(); location.href = '/home.html'; };
  let screensOpen = false;
  let editScanHeld = false;        // row 2.38: the edit windows or the map hold the scan (see openEditView)
  let hostScanHeld = false;        // 2026-10-02: the host page's own controls hold it (see syncHostScan)
  let libOpen = null;              // 2026-10-02: the Modules library standing in a panel's place (openLibraryAt)
  let libScanHeld = false;         // ...holding the scan while it does
  let hostScanT = null;            // ...and their "nobody answering" wait
  let hostScanFresh = false;       // ...taken during THIS verb: the verb that took it is not also theirs

  // *** ROW 2.34: THE STRIP IS THE DASHBOARD PICKER NOW (dashboard_picker.js). *** The person's dashboards,
  // then the ready-made ones they have not made yet ("+ Room", "+ Basic", "+ Classic 2D" -- dashboards.js),
  // then the way out to the composer; its own Close first. The SAME strip on both paths: on the dashboard
  // path a pick swaps load-then-swap (`swapDashboard`) and brings that dashboard's theme; on today's path it
  // is today's `showScreen`, which swaps the modules and keeps the boot screen's look (see showScreen).
  let makerInst = null;
  function dashboardMaker() {
    if (makerInst) return makerInst;
    if (typeof profiles?.create !== 'function' || typeof profiles?.addModule !== 'function') return null;
    makerInst = createDashboardMaker({
      profiles,
      // No local-first cache (`cacheKey: null`): "is this one of the ready-made ones, and is it finished?"
      // must be the server's answer, not a copy cached before another device made it.
      makeSettings: (pid) => stateForProfile('settings', { cacheKey: null, ...SETTINGS_ROW }, pid),
      makeInstanceState: (pid, mid) => stateForProfile(mid, { cacheKey: null }, pid),
      // Whose: the person this screen is for (resolved after boot), else the screen record's own.
      personId: () => personId || arr.profile()?.person_id || '',
      personName: () => (whoState && whoState.name) || '',
      dashboardsBy: () => dashBy(),
    });
    return makerInst;
  }
  let pickerMaking = null;          // the ready-made key being made right now (the tray says so)
  let pickerNote = null;            // a sentence for the tray (a make that failed)
  const picker = createDashboardPicker(screensEl, {
    onClose: () => toggleScreens(false),
    onPick: async (id) => { toggleScreens(false); await switchScreen(id); },
    onMake: (key) => { goToPrebuilt(key, { fromPicker: true }).catch(() => {}); },
    onLeave: goHome,
    // Row 2.38: the way back along the trail, for a switch (the breadcrumb is the pointer's).
    onBack: () => { toggleScreens(false); showPreviousScreen().catch(() => {}); },
    onHome: () => { toggleScreens(false); goHomeScreen().catch(() => {}); },
  });

  async function listDashboards() {
    try { return offeredHere((await profiles.list()) || [], embedded ? null : keptNow(storage)); } catch (err) {
      console.error('kiosk: could not list screens', err);
      return null;                  // null = could not ask (offline), [] = asked, none
    }
  }

  // Never throws at its caller: a tray that cannot draw leaves the screen exactly as it was.
  function drawScreens() {
    drawScreensNow().catch((err) => console.error('kiosk: the dashboard picker', err));
  }
  async function drawScreensNow() {
    const got = await listDashboards();
    const list = got || [];
    if (got) restartScreens = got;     // after a restart (row 2.70): the row's list, kept current
    let offers = [];
    const maker = !embedded && got && offersOn(settings.get()) ? dashboardMaker() : null;
    if (maker) {
      try { offers = (await maker.offered(list)).map((k) => ({ key: k, ...PREBUILT_DASHBOARDS[k] })); }
      catch (err) { console.error('kiosk: ready-made dashboards', err); offers = []; }
    }
    if (!screensOpen || torn) return;
    for (const d of list) nameScreen(d?.id, d?.name);
    const prevId = screenStack[screenStack.length - 1];
    picker.draw({
      list, current: profileId, offers, making: pickerMaking, note: pickerNote,
      // (2026-10-05, screen_lock.js: locked, the dashboards still swap and a ready-made one is still made; only the
      // way out to the plain website pages, where the account's controls are, is gone.)
      leave: !screenLocked(),
      // Row 2.38: inside something an object opened -- Back (one step) and Home (the start), first.
      back: prevId ? { id: prevId, name: crumbName(prevId, screenNames) } : null,
      home: screenStack.length ? { id: homeProfileId, name: crumbName(homeProfileId, screenNames) } : null,
      // Offline, signed out, or a demo kiosk with no account. Saying so beats an empty box, and the way
      // out is still on the row below.
      empty: list.length || offers.length ? null : 'No other dashboards to show from here.',
    });
    // What the picker lists is what can be said: "go to <name>".
    applyDashboards(list);
  }

  function toggleScreens(want) {
    // With the bar's buttons in tabs the dashboards are one of them, and no strip comes up over the panels (bar_tabs.js).
    if (!embedded && !screensOpen && want !== false && theBar()?.dataset.tabs) { showBarTab('dashboards'); return; }
    const was = screensOpen;
    screensOpen = want === undefined ? !screensOpen : !!want;
    screensEl.hidden = !screensOpen;
    // WHILE IT IS OPEN IT TAKES THE SCAN (the menu's rule): the panel router is paused so next / prev /
    // select move and press the tray's cursor instead of the panel underneath. The menu is put away first
    // -- two things answering one "next" is the double-move the menu's own note warns about.
    if (screensOpen && !was) {
      try { if (menu?.isOpen?.()) menu.close(); } catch { /* not up yet */ }
      releaseHostScan();
      pickerNote = null;
      picker.reset();
      try { runtime?.router?.setPaused?.(true); } catch { /* no router yet */ }
    } else if (!screensOpen && was) {
      // (Row 2.38: not while the edit windows or the map hold the scan -- they give it back themselves. Nor
      // while the Modules library stands in a panel's place, 2026-10-02.)
      try { if (!menu?.isOpen?.() && !editScanHeld && !hostScanHeld && !libScanHeld && !callScanHeld) runtime?.router?.setPaused?.(false); } catch { /* gone */ }
    }
    // Row 2.38: opening gives the bar the tray's wait; closing gives it back its own (`armBarHide`). Not
    // when the bar is already hidden -- that is the bar's own timer putting the tray away.
    if (screensOpen !== was && !torn) {
      try { if (!controlsEl.classList.contains('hidden')) armBarHide(); } catch { /* not up yet */ }
    }
    if (screensOpen) drawScreens();
  }

  /** A ready-made dashboard: this person's if they have it, made once if not, then shown. By the tray's
   *  "+ Room", by voice ("go to my room") or by a `dashboard/go { prebuilt }` from anything else. */
  async function goToPrebuilt(key, { fromPicker = false } = {}) {
    const maker = dashboardMaker();
    if (!maker || !PREBUILT_DASHBOARDS[key]) return null;
    pickerMaking = key; pickerNote = null;
    if (screensOpen) drawScreens();
    let got = null;
    try { got = await maker.ensure(key); }
    catch (err) {
      console.error('kiosk: could not make the ready-made dashboard', key, err);
      pickerNote = `Could not make ${PREBUILT_DASHBOARDS[key].label} just now. Nothing on this screen changed.`;
    } finally { pickerMaking = null; }
    if (!got) { if (fromPicker && screensOpen) drawScreens(); return null; }
    if (screensOpen) toggleScreens(false);
    // It is in the list now: "go to my room" and its name are speakable from here on.
    listDashboards().then((l) => { if (l) applyDashboards(l); }).catch(() => {});
    return got.id === profileId ? got.id : switchScreen(got.id);
  }

  // The tray's scan: the same verbs the menu takes, only while it is open (and the menu is not).
  for (const [verb, fn] of [['next', () => picker.next()], ['prev', () => picker.prev()],
    ['select', () => picker.select()], ['back', () => toggleScreens(false)]]) {
    offsScreen.push(bus.subscribe(verbTopic(verb), () => {
      if (!screensOpen || torn) return;
      try { if (menu?.isOpen?.()) return; } catch { /* not up yet */ }
      fn();
      // A press is somebody using it: the tray does not put itself away under them (the bar's 3 s, poke).
      if (screensOpen) poke();
    }));
  }
  // The menu opening puts the tray away (subscribed BEFORE the menu's own handler, so the tray hands the
  // router back first and the menu then takes it): one thing holds the scan at a time.
  for (const t of [verbTopic('menu'), SHELL_MENU]) {
    offsScreen.push(bus.subscribe(t, () => { if (screensOpen) toggleScreens(false); }));
  }
  // "Go to <dashboard>" from speech, a bound switch, or a state machine: `{ id }` or `{ prebuilt }`. Not on
  // an embed: it has no other dashboards (and its showScreen refuses).
  if (!embedded) {
    offsScreen.push(bus.subscribe(DASHBOARD_GO_TOPIC, (p) => {
      if (!p || torn) return;
      // Row 2.38: a room object, a placed door or a nested dashboard asks with `claim()` -- answered here,
      // so it does not also say "nothing here answers that".
      if (p.prebuilt || p.id) { try { p.claim?.(); } catch { /* a publisher's claim must not stop the press */ } }
      if (p.prebuilt) goToPrebuilt(p.prebuilt).catch(() => {});
      else if (p.id) switchScreen(p.id).catch(() => {});
    }));
  }

  // ---------------------------------------------------------------------------------
  // *** ROW 2.38: THE EDIT VIEW AND THE MAP, BY SWITCH (Stage R left the way in unbuilt). ***
  //
  // `system/edit` (actions.js; bindable, and a room object's `edit.open`) opens THIS dashboard's edit
  // windows -- Transform, Layers, Opens and shows -- and, pressed again, closes them. `system/map` opens the
  // map of the person's dashboards; choosing one goes there. Pointer users reach both from the menu.
  //   * WHERE THE EDITOR COMES FROM: on the dashboard path, the dashboard module's own (`edit()`); on
  //     today's path, the same editor (dashboard_editor.js) over this file's own arrangement, saving into
  //     the SHOWING screen's settings doc (the boot screen's handle when it is the boot screen, so the
  //     09-12 watch and the editor never write the layout from two copies).
  //   * WHILE EITHER IS OPEN IT HOLDS THE SCAN (the tray's rule): the panel router is paused, and next /
  //     prev / select walk the windows (Close of the first window first -- the way out), back closes.
  //     One thing holds the scan at a time: the menu or the tray opening puts them away first.
  //   * NOBODY ANSWERING: each puts itself away after its wait (`editIdleMs`, argued in dashboard_nest.js;
  //     the map keeps the tray's), which hands the switch back to the panels. Nothing is lost: every edit
  //     is applied and saved as it is made.
  let kEditor = null;              // today's path: this file's own editor
  let kEditorDoc = null;           // ...and the settings handle it saves through, when not the boot one
  let editIdleT = null;
  let mapWin = null, mapHost = null, mapIdleT = null;
  const editorNow = () => {
    let e = null;
    try { e = dash?.impl?.editing?.() || null; } catch { e = null; }
    if (e && e.isOpen?.() !== false) return e;
    return kEditor && kEditor.isOpen() ? kEditor : null;
  };
  function syncEditScan() {
    const want = !torn && (!!editorNow() || !!mapWin);
    if (want === editScanHeld) return;
    editScanHeld = want;
    // The edit windows opening (Home's Transform… among the ways) take the scan from a host page's controls.
    if (want) releaseHostScan();
    try {
      if (want) runtime?.router?.setPaused?.(true);
      else if (!screensOpen && !menu?.isOpen?.() && !hostScanHeld && !libScanHeld && !callScanHeld) runtime?.router?.setPaused?.(false);
    } catch { /* no router yet */ }
  }
  function armEditIdle() {
    clearTimeout(editIdleT); editIdleT = null;
    if (!editorNow() || torn) return;
    let wait = 0;
    try { wait = editIdleMsFrom(settings.get() || {}); } catch { wait = 0; }
    if (!wait) return;
    editIdleT = setTimeout(() => { editIdleT = null; closeEditView(); }, wait);
  }
  const mapLoad = () => mapLoader({
    profiles,
    makeRow: (pid, key) => stateForProfile(key, { cacheKey: null }, pid),
    title: (t) => getManifest(t)?.title || t,
  })();
  // *** ROW 2.145 STEP 1 (2026-10-31): THE ONE EDITOR, BESIDE THE EDIT WINDOWS. *** `openEditView('scene')` opens the
  // scene tree and inspector (editor.js) in the edit view's slot -- the same `kEditor`, so everything below that holds
  // the scan, closes it after the wait, hands it next / prev / select / back and puts it away when the menu opens works
  // on it unchanged. Its placed panels go through the windows' own edit model with the SAME options as the windows
  // (`ownEditorOpts`), so there is one merge-save. Today's path only (a dashboard module's own `edit()` is the windows),
  // and only from the menu at "Everything" (the row is argued there); `system/edit` still opens the windows.
  /** The options the kiosk's own editor saves and moves things through (and the doc it saves into, when not the boot one). */
  function ownEditorOpts() {
    const own = profileId === bootProfileId;
    const edId = profileId;
    // (2026-10-04, later: a swapped-in screen's OWN doc, `swapDoc`, when it is open -- the doc that screen polls and
    // applies, so the save and the screen read one copy. A fresh handle only when there is none.)
    const swapRec = !own && swapDoc && swapDoc.id === profileId ? swapDoc : null;
    const doc = own ? settings : (swapRec ? swapRec.doc : stateForProfile('settings', { cacheKey: null, ...SETTINGS_ROW, onLost: (lost) => sayLostEdit(edId, lost) }, profileId));
    if (!own && !swapRec) { kEditorDoc = doc; doc.load?.().catch?.(() => {}); }
    const savable = !embedded && !previewLayout;
    return {
      arr, mountIn: kioskEl,
      baseLayout: () => ((doc.get?.() || {}).kiosk || {}).layout || arr.layout(),
      // *** MERGED ONTO THE DOC AS IT IS NOW (2026-10-04, later; the gap d40424f left). *** The windows hand the
      // base they last matched (dashboard_editor.js); a move made elsewhere while they were open is merged in, not
      // laid over (doc_merge.js `mergeLayoutSave`, CONFLICT_PREFER, the same quiet line). The watch on the doc is
      // told the merged layout first -- the 09-12 watch on the boot doc (`expectLayoutSig`), a swapped-in doc's
      // `shown` -- and the merge is handed back, so the windows move the screen to it in place. Never a reload.
      save: savable ? (next, base) => {
        if (!own && swapRec && swapDoc !== swapRec) return undefined;     // swapped away: that doc is closed
        const cur = (doc.get?.() || {}).kiosk || {};
        const m = mergeLayoutSave(base, next, cur.layout ?? null, LAYOUT_MERGE);
        if (own) { if (JSON.stringify(m.layout ?? null) !== JSON.stringify(cur.layout ?? null)) expectLayoutSig = JSON.stringify(m.layout ?? null); }
        else if (swapRec) swapRec.shown = m.layout ?? null;
        doc.set({ kiosk: { ...cur, layout: m.layout } });
        if (m.lost.length) sayLostEdit(edId, m.lost);
        return { layout: m.layout };
      } : null,
      watch: (fn) => doc.subscribe?.((s) => fn(((s || {}).kiosk || {}).layout || null)) || null,
      listDashboards: async () => (await listDashboards()) || [],
      createDashboard: !embedded && typeof profiles?.create === 'function'
        ? (name) => profiles.create(name, personId || arr.profile()?.person_id || '') : null,
      currentId: () => profileId,
      loadMap: !embedded && typeof profiles?.list === 'function' ? mapLoad : null,
      onGo: (id) => { closeEditView(); switchScreen(id).catch(() => {}); },
      hidePolicy: { personHid: (id) => { try { hideSound?.personHid?.(id); } catch { /* not load-bearing */ } } },
      onChange: () => { renderMods(); },
      automation,
      // Row 2.878: this dashboard's wires (wires_panel.js). Links are kept in the doc this editor saves into; rules through the engine, as ever.
      wiring: embedded || previewLayout ? null : {
        bus, automation,
        panels: () => (arr.profile()?.modules || []).filter((m) => m && m.id).map((m) => {
          const rec = arr.recFor?.(m.id) || null, manifest = getManifest(m.type) || null;
          return { id: m.id, type: m.type, name: rec?.title || manifest?.title || m.type, manifest, instance: rec?.instance || null };
        }),
        read: () => ({ links: (doc.get?.() || {}).kiosk?.links || [], automations: automation.list() }),
        setLinks: (links) => { doc.set({ kiosk: { ...((doc.get?.() || {}).kiosk || {}), links } }); arr.screenLinks?.sync(); },
        status: () => arr.screenLinks?.status() || [],
        rec: (id) => arr.recFor?.(id) || null,         // for a look inside one (module_inside.js)
        // The picture of them (node_graph.js): which are in a group together, and where a box was put.
        notes: { get: () => (doc.get?.() || {}).kiosk?.wireNotes || {}, set: (wireNotes) => { doc.set({ kiosk: { ...((doc.get?.() || {}).kiosk || {}), wireNotes } }); } },
      },
      // 2026-10-04: how a switch walks the Automation window follows the person's "How you choose things".
      chooseMode: () => { try { return chooseModeNow(); } catch { return chooseModeOf(null); } },
      // (row 2.145 step 5) The doc as it is now: the one editor reads its ready-made stamp (dashboards.js) from it.
      settingsNow: () => { try { return doc.get?.() || {}; } catch { return {}; } },
    };
  }
  function ownEditorClosed() {
    kEditor = null;
    // (Row 2.145, stage 2) The library its Add opened goes with it, the panel it stood in for shown as it was.
    if (libOpen && libOpen.mode === 'add') closeLibrary('keep');
    if (kEditorDoc) { try { kEditorDoc.flush?.()?.finally?.(() => {}); } catch { /* gone */ } try { kEditorDoc.destroy?.(); } catch { /* gone */ } kEditorDoc = null; }
    syncEditScan();
  }
  /** `kind`: 'windows' (the edit windows, as always) or 'scene' (the one editor, row 2.145).
   *  `words` (row 2.145 step 3): the one editor with its words shown (`?wording=1`, below). */
  function openEditView(kind = 'windows', { words = false } = {}) {
    if (torn) return null;
    const want = kind === SCENE_EDITOR_KIND && !dash?.impl?.edit ? SCENE_EDITOR_KIND : 'windows';
    const have = editorNow();
    if (have && (have.kind === SCENE_EDITOR_KIND ? SCENE_EDITOR_KIND : 'windows') === want) {
      if (words && want === SCENE_EDITOR_KIND) { try { have.showWords?.(true); } catch { /* the editor as it is */ } }
      syncEditScan(); armEditIdle(); return have;
    }
    if (have) closeEditView();                   // the other one is open: one editor at a time
    try { if (menu?.isOpen?.()) menu.close(); } catch { /* not up yet */ }
    if (screensOpen) toggleScreens(false);
    closeMap();
    let ed = null;
    try {
      if (want === SCENE_EDITOR_KIND) {
        const dashOpts = ownEditorOpts();
        ed = kEditor = openSceneEditor({
          arr, bus, mountIn: kioskEl, dashOpts,
          words: !!words,
          // (row 2.145 step 5) The site default of each panel: how the ready-made dashboard this one was made from starts it.
          // (5c) And whether this person may save one as the site's (only queued for Code; the server asks again).
          owner: siteOwner === true,
          ownerWhy: typeof ownerWhy === 'string' ? ownerWhy : '',
          siteDefaults: {
            startOf: (id) => prebuiltStartOf(dashOpts.settingsNow(), id),
            madeFrom: () => prebuiltMadeFrom(dashOpts.settingsNow()),
            // (5d) Where it puts its panels (a placed panel's and a page part's site default), and an owner's save of the
            // whole dashboard as its ready-made one's default. Both read what is already here: no request.
            layoutOf: () => prebuiltLayoutOf(dashOpts.settingsNow()),
            entryFor: (changed) => prebuiltDefaultEntry(dashOpts.settingsNow(), arr.layout(), changed),
          },
          level: () => complexity(),
          // (2026-11-02, adding a module, stage 1) A new module on this screen, and its Undo (`editorAdder`, below).
          adder: editorAdder(),
          notify: (text) => { try { output?.notify?.(text, { source: 'shell' }); } catch { /* the line still says it */ } },
          onClose: () => ownEditorClosed(),
          // A thing chosen in the view (a press there, not in the editor's own box) is somebody using it too.
          onActivity: () => { if (kEditor === ed) armEditIdle(); },
        });
      } else if (dash?.impl?.edit) ed = dash.impl.edit();
      else ed = kEditor = openDashboardEditor({ ...ownEditorOpts(), onClose: () => ownEditorClosed() });
    } catch (err) {
      console.error('kiosk: the edit view', err);
      ed = null;
    }
    if (!ed) return null;
    watchMenu();
    // Any press, key or pointer inside the windows is somebody using them: the wait starts again.
    for (const ev of ['pointerdown', 'keydown', 'input']) ed.el?.addEventListener?.(ev, () => armEditIdle());
    ed.scan?.reset?.();
    syncEditScan();
    armEditIdle();
    return ed;
  }
  function closeEditView() {
    clearTimeout(editIdleT); editIdleT = null;
    const ed = editorNow();
    if (ed) { try { ed.close(); } catch (err) { console.error('kiosk: closing the edit view', err); } }
    syncEditScan();
  }
  function toggleEditView() { if (editorNow()) closeEditView(); else openEditView(); }

  function armMapIdle() {
    clearTimeout(mapIdleT); mapIdleT = null;
    if (!mapWin || torn) return;
    let wait = 0;
    try { wait = trayOpenMsFrom(settings.get() || {}); } catch { wait = 0; }
    if (!wait) return;
    mapIdleT = setTimeout(() => { mapIdleT = null; closeMap(); }, wait);
  }
  function openMap() {
    if (torn || embedded || typeof profiles?.list !== 'function') return null;
    if (mapWin) { armMapIdle(); return mapWin; }
    try { if (menu?.isOpen?.()) menu.close(); } catch { /* not up yet */ }
    if (screensOpen) toggleScreens(false);
    closeEditView();
    mapHost = document.createElement('div');
    mapHost.className = 'k-map';
    mapHost.style.cssText = 'position:absolute;left:50%;top:8px;transform:translateX(-50%);width:min(760px,calc(100% - 16px));'
      + 'max-height:calc(100% - 16px);overflow:auto;z-index:var(--z-menus,600);pointer-events:auto';
    kioskEl.append(mapHost);
    mapWin = mountMapWindow(mapHost, {
      load: mapLoad, current: () => profileId,
      onGo: (id) => { closeMap(); switchScreen(id).catch(() => {}); },
      onClose: () => closeMap(),
    });
    for (const ev of ['pointerdown', 'keydown']) mapHost.addEventListener(ev, () => armMapIdle());
    watchMenu();
    syncEditScan();
    armMapIdle();
    return mapWin;
  }
  function closeMap() {
    clearTimeout(mapIdleT); mapIdleT = null;
    if (!mapWin) return;
    const w = mapWin;
    mapWin = null;
    try { w.destroy(); } catch { /* gone */ }
    mapHost?.remove(); mapHost = null;
    syncEditScan();
  }

  // The switch, while they hold the scan. (Not while the menu or the tray has it: one holder at a time.)
  for (const verb of ['next', 'prev', 'select', 'back']) {
    offsScreen.push(bus.subscribe(verbTopic(verb), () => {
      if (torn || screensOpen) return;
      try { if (menu?.isOpen?.()) return; } catch { /* not up yet */ }
      if (mapWin) {
        if (verb === 'back') closeMap();
        else if (verb === 'select') mapWin.select();
        else mapWin.focusStep(verb === 'next' ? 1 : -1);
        armMapIdle();
        return;
      }
      const ed = editorNow();
      if (!ed || !editScanHeld) return;
      // (Row 2.145, stage 2) The library the editor's Add opened has the switch until it goes (its handler, below).
      if (libOpen && libOpen.mode === 'add') return;
      // 2026-10-04: back comes out a level first (a row of the Automation window, its picker, the window
      // itself: edit_windows.js createWindowGroup `back`); only when nothing used it does it end the editing.
      if (verb === 'back') {
        let used = false;
        try { used = ed.scan?.back?.() === true; } catch (err) { console.error('kiosk: edit view back', err); }
        if (!used) { closeEditView(); return; }
        syncEditScan();
        armEditIdle();
        return;
      }
      if (verb === 'select') ed.scan?.select?.();
      else if (verb === 'next') ed.scan?.next?.();
      else ed.scan?.prev?.();
      syncEditScan();
      armEditIdle();
    }));
  }
  // The menu opening puts them away (the tray's rule: one thing holds the scan at a time).
  for (const t of [verbTopic('menu'), SHELL_MENU]) {
    offsScreen.push(bus.subscribe(t, () => { closeMap(); closeEditView(); releaseHostScan(); }));
  }

  // ---------------------------------------------------------------------------------
  // *** THE HOST PAGE'S OWN CONTROLS, BY SWITCH (2026-10-02: Home's edit bar). *** A page embedding this
  // kiosk (Home) may have controls of its own OUTSIDE the stage -- Home's edit bar (Scene / Add / Change…)
  // sits above it -- and a switch reaches them through this kiosk, because its input runtime is the one
  // that hears the switch. `host.scan` (see the option) is the same rule as the tray and the edit view:
  //   * WHILE THE PAGE SAYS IT HOLDS THE SCAN (`held()`, re-read whenever the host says it changed) next /
  //     prev / select / back are the page's, and the panel router is paused. The page draws the cursor
  //     and keeps its own way out first.
  //   * ONE HOLDER AT A TIME: the page taking it puts the menu, the tray, the edit windows and the map away;
  //     any of those opening tells the page to let go (`release()`).
  //   * NOBODY ANSWERING: after the edit view's own wait (`editIdleMs`, argued in dashboard_nest.js -- it IS
  //     an edit view, of the page's) the page is told to let go and the switch is the panels' again.
  //     Nothing is lost: a change on Home is made as it is pressed.
  const hostHolds = () => {
    if (!hostPage || torn) return false;
    try { return !!hostPage.scan?.held?.(); } catch { return false; }
  };
  function armHostScanIdle() {
    clearTimeout(hostScanT); hostScanT = null;
    if (!hostScanHeld || torn) return;
    let wait = 0;
    try { wait = editIdleMsFrom(settings.get() || {}); } catch { wait = 0; }
    if (!wait) return;
    hostScanT = setTimeout(() => { hostScanT = null; releaseHostScan(); }, wait);
  }
  function syncHostScan() {
    const want = hostHolds();
    if (want && !hostScanHeld) {
      hostScanHeld = true;
      // A menu row or a bar button pressed by `select` hands the page the scan in the middle of that verb's
      // delivery; the verb that took it is not also the page's (it would press its first stop). A bus publish is
      // delivered synchronously, so the flag clears once this delivery is over.
      hostScanFresh = true;
      queueMicrotask(() => { hostScanFresh = false; });
      try { if (menu?.isOpen?.()) menu.close(); } catch { /* not up yet */ }
      if (screensOpen) toggleScreens(false);
      closeMap();
      closeEditView();
      watchMenu();
      armHostScanIdle();
    } else if (!want && hostScanHeld) {
      hostScanHeld = false;
      clearTimeout(hostScanT); hostScanT = null;
      // Given back AFTER this verb has finished travelling, so the verb that let go is not also a panel's.
      queueMicrotask(() => {
        if (torn || hostScanHeld || screensOpen || editScanHeld || libScanHeld || callScanHeld) return;
        try { if (!menu?.isOpen?.()) runtime?.router?.setPaused?.(false); } catch { /* gone */ }
      });
    }
    if (hostScanHeld) { try { runtime?.router?.setPaused?.(true); } catch { /* no router yet */ } }
  }
  function releaseHostScan() {
    if (!hostScanHeld && !hostHolds()) return;
    try { hostPage?.scan?.release?.(); } catch (err) { console.error('kiosk: host scan release', err); }
    syncHostScan();
  }
  offsScreen.push(() => { clearTimeout(hostScanT); hostScanT = null; });
  if (hostPage) {
    for (const verb of ['next', 'prev', 'select', 'back']) {
      offsScreen.push(bus.subscribe(verbTopic(verb), () => {
        if (torn || hostScanFresh) return;
        syncHostScan();
        if (!hostScanHeld) return;
        try { hostPage.scan?.[verb]?.(); } catch (err) { console.error('kiosk: host scan', verb, err); }
        syncHostScan();
        armHostScanIdle();
      }));
    }
  }
  // Another screen came in: today's editor was about the screen that left; a dashboard's went with it.
  offsScreen.push(bus.subscribe(SCREEN_SHOWN, () => {
    if (kEditor) closeEditView();
    closeMap();
    syncEditScan();
  }));
  // The menu opening by ANY way (the gear, M, a door, the host) puts them away too: watched on its one
  // `hidden` attribute, as the dashboard path's SHELL_STATE watch does. Made on first use.
  let menuWatch = null;
  function watchMenu() {
    if (menuWatch || typeof MutationObserver === 'undefined') return;
    const scrim = kioskEl.querySelector('[data-settings] [data-scrim]');
    if (!scrim) return;
    menuWatch = new MutationObserver(() => { if (!scrim.hidden) { closeMap(); closeEditView(); releaseHostScan(); } });
    menuWatch.observe(scrim, { attributes: true, attributeFilter: ['hidden'] });
  }
  offsScreen.push(() => {
    try { menuWatch?.disconnect(); } catch { /* gone */ }
    clearTimeout(editIdleT); clearTimeout(mapIdleT);
    try { kEditor?.close(); } catch { /* gone */ }
    try { mapWin?.destroy(); } catch { /* gone */ }
    mapWin = null;
  });

  controlsEl.querySelector('[data-act="home"]').addEventListener('click', () => toggleScreens());
  controlsEl.querySelector('[data-act="gohome"]').addEventListener('click', () => goHomePage());
  // ▾ Hide (row 2.171): the T key's press, so its quiet period and every way back are the same (bar_toggle.js).
  controlsEl.querySelector('[data-act="hidebar"]').addEventListener('click', () => bus.publish(BAR_TOGGLE_TOPIC, { from: 'bar' }));
  controlsEl.querySelector('[data-act="back"]').addEventListener('click', prevInPrimary);
  controlsEl.querySelector('[data-act="next"]').addEventListener('click', nextInPrimary);
  const panelBtn = controlsEl.querySelector('[data-act="panel"]');
  panelBtn.addEventListener('click', panelNext);
  // Shown for a laid-out screen only, and only when there is more than one panel to move
  // between — a button that cycles a set of one is a press somebody spends finding that out.
  function syncPanelBtn() {
    const n = (runtime?.router?.reachable?.() || []).length;
    panelBtn.hidden = !arr.layout() || n < 2;
  }
  controlsEl.querySelector('[data-act="mirror"]').addEventListener('click', toggleMirrorFull);

  // *** THE MUTE BUTTON *** (Hush until 2026-12-27; it keeps that name in the topic and in `data-act`).
  //
  // IT IS A TOGGLE THAT SAYS WHAT IT IS DOING, and that matters more than it sounds: silence
  // with no visible cause reads as "the screen broke", and somebody who did not press it -
  // an aide arriving mid-shift - has to be able to see why there is no sound and undo it.
  // So the label changes and the button stays lit while it is on.
  const hushBtn = controlsEl.querySelector('[data-act="hush"]');
  function renderHush() {
    const on = !!audio?.isMuted?.();
    hushBtn.dataset.on = on ? '1' : '0';
    hushBtn.textContent = muteLabel(on, !!audio?.mutesAlarms?.());
    hushBtn.setAttribute('aria-label', 'Mute');
    hushBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    hushBtn.title = muteTitle(on, !!audio?.mutesAlarms?.());
    // A placed transport bar shows the same state (Stage 3b): told, whichever bar was pressed.
    if (useDashboard) bus.publish(SHELL_STATE, { hushed: on });
  }
  // KEPT ON THIS DEVICE, so a screen that restarts by itself in the night does not come back loud. FOR forgetting it: nobody finds a
  // silent screen days later. AGAINST, and it wins: the lit button says why it is silent. Not on the dashboard's row: the same
  // dashboard on another screen is in another room.
  const MUTE_STORE = 'nimrod.mute';
  const muteStore = () => { try { return storage || window.localStorage; } catch { return null; } };
  function setMute(on) {
    audio?.mute?.(on);
    try { if (on) muteStore()?.setItem(MUTE_STORE, '1'); else muteStore()?.removeItem(MUTE_STORE); } catch { /* it still mutes, until a reload */ }
    renderHush();
  }
  try { if (muteStore()?.getItem(MUTE_STORE) === '1') audio?.mute?.(true); } catch { /* starts with its sound on */ }
  hushBtn.addEventListener('click', () => { setMute(!audio?.isMuted?.()); });
  renderHush();
  // *** THE BAR'S BUTTONS IN TABS (bar_tabs.js, beta). *** What only the shell can do for them, the same for both bars.
  let plainTabs = null;
  function barTabsNow() { const s = settings.get() || {}; return { on: barTabsFrom(s, barTabsDefault), line: barLineFrom(s) }; }
  const barTabShell = {
    kept: { tab: null, page: 0 },         // the last tab picked on this screen, for its bars (bar_tabs.js)
    ...(embedded ? {} : {
      boards: async () => {
        const got = await listDashboards(), list = got || [], prev = screenStack[screenStack.length - 1], maker = got && offersOn(settings.get()) ? dashboardMaker() : null;
        let offers = [];
        try { if (maker) offers = (await maker.offered(list)).map((key) => ({ key, label: PREBUILT_DASHBOARDS[key].label, blurb: PREBUILT_DASHBOARDS[key].blurb })); } catch (err) { console.error('kiosk: ready-made dashboards', err); }
        for (const d of list) nameScreen(d?.id, d?.name);
        if (got) applyDashboards(list);
        return { list: list.map((d) => ({ id: d.id, name: d.name })), current: profileId, offers, leave: !screenLocked(),
          back: prev ? { id: prev, name: crumbName(prev, screenNames) } : null, home: screenStack.length ? { id: homeProfileId, name: crumbName(homeProfileId, screenNames) } : null };
      },
      goBoard: async (kind, id) => {
        if (kind === 'leave') { goHome(); return null; }
        if (kind === 'back') await showPreviousScreen();
        else if (kind === 'home') await goHomeScreen();
        else if (kind === 'offer') { pickerNote = null; await goToPrebuilt(id); return pickerNote ? { note: pickerNote } : null; }
        else await switchScreen(id);
        return null;
      },
      editDashboard: () => { if (!lockRefuses('changing this dashboard')) toggleEditView(); },
      editing: () => !!editorNow(),
    }),
    ...(makeState ? {} : { askMore: () => askMore() }),
    askWho: async () => { const m = await import('./ask_about.js'), found = await m.whoCanAnswer({ user }); return m.setUpHere(found) ? found[0].label : false; },
    help: () => explainHelp(),
    // The Themes tab: the settings' own list, and written where its Theme row writes (`lookWrite`), which says so the same way too.
    themes: () => ({ list: listThemes().map((t) => ({ id: t.id, label: t.label })), now: shownTheme() ?? pageTheme() }),
    pickTheme: (id) => {
      lookWrite('theme', id); rememberThemePick(id);
      try { syncShownTheme(); menu?.refresh?.(); } catch (err) { console.error('kiosk: a theme from the bar', err); }
      bus.publish('screen/theme-picked', { theme: id });
    },
    themeMenu: () => bus.publish(MENU_TAB_TOPIC, { tab: 'theme' }),
    barDark: (on) => { if (typeof on === 'boolean') settings.set({ [BAR_LOOK_KEY]: on ? 'dark' : 'theme' }); return barLookFrom(settings.get()) === 'dark'; },
    pin: () => settings.set({ [BAR_PIN_KEY]: !barPinned() }),
    pinned: () => barPinned(),
    say: (text) => { try { output?.say?.(text, { source: 'buttons' }); } catch { /* no voice yet */ } },
  };
  /** Bring the bar that is there up, on one of its tabs, with the switch on that tab's first button (as the strip took it). */
  function showBarTab(id) {
    showBarByKey();
    if (theBar() === controlsEl) plainTabs?.open(id); else bus.publish(SHELL_STATE, { barTab: id });
    barScan.enterPlaces();
  }
  // "Sound ▸": a row for each panel (sound_section.js). `arr` is read at the press; the first paint can come before it.
  let soundSection = null, musicSection = null, pdfSection = null, barRow = null;
  soundSection = createSoundSection({ bus, root: controlsEl, actions: controlsEl.querySelector('.k-actions'), mods: modsEl, audio,
    listen: (id) => fxReal?.listen(id) || null,
    model: () => { try { return barModel(arr, runtime, { audio }); } catch { return null; } }, onOpen: (on) => { if (on) { musicSection?.fold(); pdfSection?.fold(); barRow?.fold(); } } });
  // "Music ▸": the person's playlists, or a mood (music_section.js).
  musicSection = createMusicSection({ bus, root: controlsEl, actions: controlsEl.querySelector('.k-actions'), playlists: () => playlistsNow(), onOpen: (on) => { if (on) { soundSection?.fold(); pdfSection?.fold(); barRow?.fold(); } },
    hold: (on) => { if (on || !barScan?.held?.()) holdBar(on); } });      // a switch on the bar is holding it up as well
  // "Save as PDF ▸" (row 2.936). Not on a screen let in by its own key: the browser's print window would be left open there (save_pdf.js).
  function pdfNow() {
    if (screenKey) return null;
    let rec = null, name = '';
    try { rec = panelSubject(); } catch { /* no panel yet */ }
    try { name = arr.profile()?.name || ''; } catch { /* no dashboard yet */ }
    const el = rec?.el?.closest?.('.k-cell, .k-pcell, .k-voiceview') || rec?.el;
    return pdfChoices({ screen: kioskEl, dashboard: name, panel: el ? { el, name: panelName(rec) } : null });
  }
  if (!screenKey) pdfSection = createPdfSection({ root: controlsEl, actions: controlsEl.querySelector('.k-actions'), choices: pdfNow, onOpen: (on) => { if (on) { soundSection?.fold(); musicSection?.fold(); barRow?.fold(); } } });
  // A row the picked panel draws in (bar_row.js).
  const drawBarRow = (id, key, el) => barPanelImpl(id)?.barRow?.(key, el);
  barRow = createBarRow({ root: controlsEl, draw: drawBarRow, onOpen: () => { soundSection?.fold(); musicSection?.fold(); pdfSection?.fold(); } });
  plainTabs = createBarTabs({ root: controlsEl, actions: controlsEl.querySelector('.k-actions'), mods: modsEl, sections: () => ({ sound: soundSection, music: musicSection, pdf: pdfSection, row: barRow }),
    on: () => barTabsNow().on, line: () => barTabsNow().line, screen: () => kioskEl, shell: barTabShell, show: () => poke() });
  // Pause / Play (2026-10-02; `playPauseSelected` argues it): the selected panel's.
  controlsEl.querySelector('[data-act="playpause"]')?.addEventListener('click', () => { playPauseSelected(); });
  controlsEl.querySelector('[data-act="pageprev"]')?.addEventListener('click', () => { turnPagePanel(-1); });
  controlsEl.querySelector('[data-act="pagenext"]')?.addEventListener('click', () => { turnPagePanel(1); });
  controlsEl.querySelector('[data-act="shuffle"]')?.addEventListener('click', () => { shufflePress(); });
  for (const n of [0, 1, 2]) controlsEl.querySelector(`[data-act="shufflekeep${n}"]`)?.addEventListener('click', () => { shufflePress(n); });
  // (2026-11-08) Stop, Rewind and Fast forward, for the picked panel.
  for (const [act, verb] of [['mediastop', 'stop'], ['mediarewind', 'rewind'], ['mediaforward', 'forward'],
    ['mediatrackprev', 'track-prev'], ['mediatracknext', 'track-next']]) {   // (2026-11-10) Previous track, Next track
    controlsEl.querySelector(`[data-act="${act}"]`)?.addEventListener('click', () => { mediaPress(verb); });
  }
  controlsEl.querySelector('[data-act="bigger"]')?.addEventListener('click', () => { promotePanel(); });
  controlsEl.querySelector('[data-act="save"]')?.addEventListener('click', () => { saveDashboard(); });
  controlsEl.querySelector('[data-act="swap"]')?.addEventListener('click', () => { quickSwap(); });
  controlsEl.querySelector('[data-act="notifyspace"]')?.addEventListener('click', () => { setNotifySpace(); });
  controlsEl.querySelector('[data-act="smaller"]')?.addEventListener('click', () => { demotePanel(); });
  // (row 2.191) The corner's ✎ for the picked panel: no id, so the arrangement edits the focused panel (or the room, with
  // a piece of it picked), and a second press stops (EDIT_PANEL_TOPIC with no `on` toggles).
  controlsEl.querySelector('[data-act="editpanel"]')?.addEventListener('click', () => { bus.publish(EDIT_PANEL_TOPIC, { from: 'bar' }); });
  controlsEl.querySelector('[data-act="fs"]').addEventListener('click', toggleFs);

  // *** NIMROD, ON THE BAR (row 2.37, 2026-09-30). *** Press him and the cat explains whatever is
  // picked: the menu's cursor row when the menu is open, else the focused panel, else the screen. ONE
  // cat for the screen (`mountBarHelp`, transport_bar.js): the plain bar calls it, a placed bar says
  // SHELL_HELP and this answers. With "Cat help" off there is no button at all -- re-read whenever the
  // bar is brought up, since the setting lives with the cat's other preferences on this device.
  // (2026-10-02: a selected piece of the room is explained as the room's, standing on that piece.)
  const barHelp = mountBarHelp(kioskEl, { output: () => output, storage, focused: () => {
    const p = focusedPiece();
    return p ? { type: 'room', el: p.el || null } : focusedRec();
  } });
  const helpBtn = drawHelpButton(controlsEl.querySelector('.k-actions'), {
    before: controlsEl.querySelector('[data-act="settings"]'),
    onPress: () => { explainHelp(); },
  });
  let helpShown = null;
  function syncHelp() {
    const on = helpOn(storage);
    if (helpBtn) helpBtn.hidden = !on;
    if (on === helpShown) return;
    helpShown = on;
    if (useDashboard) bus.publish(SHELL_STATE, { help: on });
  }
  function explainHelp() {
    if (torn) return null;
    // OVER YOUR PEOPLE HE OPENS HIMSELF (2026-12-24, Mike: the big "Ask Nimrod" over Home "should just be maybe like a little
    // button on the transport bar"). The press asks what that button asked (HELPER_OPEN_TOPIC), and the page answers it. Only
    // with the page itself picked and the menu shut: anywhere else he explains what is picked, as he always has.
    if (!menu?.isOpen?.() && focusedRec()?.type === PEOPLE_TYPE) {
      let claimed = false;
      bus.publish(HELPER_OPEN_TOPIC, { source: 'bar', claim: () => { claimed = true; } });
      if (claimed) return true;
    }
    const said = barHelp.explain();
    if (!said) syncHelp();           // turned off since the bar was drawn: the button goes
    return said;
  }
  syncHelp();

  // ---- the universal settings menu ----------------------------------------
  //
  // The menu is driven by the INPUT BUS below, so opening it is a bindable verb and works
  // from a switch, not only a keyboard. The shell's imperative moves are what the bus calls
  // into, and remain the fallback for any surface that has no bus.
  //
  // The person's NAME is resolved in the background and never blocks the boot: a screen
  // that will not come up because a name lookup failed is strictly worse than a screen
  // that says "…" where a name goes.
  //
  // (`whoName` used to live here and was replaced by `whoState` below, which carries the
  // same name AND the difference between "still looking" and "nobody" — the difference that
  // made an empty header permanent.)
  // Escaping for the one page in this file that builds markup from account data. A person's
  // name is typed by a human and goes straight into innerHTML.
  const esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // COMPLEXITY LEVEL — essential / standard / advanced. It lives in the profile settings blob
  // for now, which is the `screen` level of the chain; when the chain arrives it becomes an
  // ordinary inherited setting like anything else, and Mike's point stands that a patient's
  // screen may run `essential` while the clinician's laptop runs `advanced` on one account.
  //
  // *** THERE IS A WAY TO SET IT NOW, AND THE ESCAPE SHIPPED IN THE SAME COMMIT. ***
  // This used to read "there is no way to set it from here yet, ON PURPOSE" — because a level
  // that hides settings can hide the setting that changes the level, and that door only locks
  // once somebody can close it. The condition was never "wait", it was "build the escape with
  // the switch, never after", and that is met: the row is in `SCREEN_FIELDS` declared at
  // `essential`, the most permissive level, so it renders at EVERY level including the one
  // that hides everything else. No setting of it can hide it. Home, Close and every other way
  // out remain unconditional in `settings.js` and this filter never sees them.
  // (row 2.94, 2026-10-17) While the menu is searched (`menuQuery`, the "Search the settings" row), every row is built
  // at "Everything" so a row the level hides can be found (settings.js "SEARCH"); `storedComplexity` is the level the
  // person chose, which the search compares against and the level row shows.
  let menuQuery = '';
  const storedComplexity = () => (settings.get() || {}).complexity || 'standard';
  let readingAll = false;   // (row 2.771) the settings being read as a list: every row there is, whatever the menu shows
  const complexity = () => (menuQuery || readingAll ? 'advanced' : storedComplexity());
  // *** THE MENU IS ABOUT THE SAME PANEL THE BAR AND THE RING ARE ABOUT. ***
  //
  // These three read `focusedRec()` now. They used to read `layout ? null : stageRec`, which is
  // why a grid kiosk's settings menu showed NO PANEL SETTINGS AT ALL — and the comment where
  // the null was said so honestly: *"the kiosk has no focus concept yet, so there is no single
  // subject and the menu says so rather than guessing at one."* There is one now, so it does
  // not have to guess.
  //
  // That one change closes what four rows were waiting on: the bar could not name a panel (G4),
  // the menu could not show one's settings, a tab model had nothing to call "current" (F15),
  // and a remote had nothing to aim at (F16).
  // (2026-10-02: or the piece of the room that is selected, by its own name -- `focusedTargetNow`.)
  const subjectName = () => { const t = focusedTargetNow(); return t ? t.label : ''; };

  // ---- the two UNIVERSAL sections, which used to be a frame with nothing in it ----------
  //
  // Mike's screenshot of the live kiosk: "SETTING UP FOR …" with no name after it, and a
  // SCREEN heading whose only row was "Close menu". Both headings are built by `settings.js`;
  // what fills them can only come from here, because only the kiosk knows which screen it is
  // and where a screen's settings live.

  // WHO — three states, and the third is the one that was being told as the first.
  // `null` means the lookup has not finished; `false` means it finished and this screen has
  // never been handed to a person. Rendering both as "…" is what made a permanent answer look
  // like a permanent wait.
  let whoState = null;                 // null = looking · false = nobody · { name } = somebody
  let peopleList = null;               // the account's people, fetched once the menu asks
  // The people's avatars for the "Who this screen is for" page: made on first draw, never at boot.
  // Null where there is no per-person state (a local backend): then nobody has a face and the page is
  // exactly what it was.
  let avatars = null;
  let whoAvatarOffs = [];
  function whoAvatars() {
    if (avatars || torn) return avatars;
    try {
      const mps = childCtx({ id: 'avatars' }).makePersonState;
      // Faces moving (ba4d79d): what this screen, the person looking and the starting-defaults layer allow,
      // read fresh at every draw.
      if (profiles.personStateURL) {
        avatars = createAvatarCache({ makePersonState: mps, user, context: () => avatarContextNow() });
      }
    } catch (err) { console.error('kiosk: avatars', err); avatars = null; }
    return avatars;
  }
  function offWhoAvatars() {
    for (const off of whoAvatarOffs.splice(0)) { try { off?.(); } catch { /* gone */ } }
  }
  // A LOCAL BACKEND HAS NO PEOPLE ENDPOINT (the dev harness, `makeState`). There is nothing to
  // pick from and no way to save a pick, so the row is not offered rather than offered and
  // broken.
  const canPickPerson = () => !!(profiles.people && profiles.moveToPerson);
  // ON A PAGE (2026-12-27): a dashboard shown inside Home cannot be handed to somebody (`moveToPerson` is withheld there),
  // but who the PAGE is for can change, as in the sidebar. `host.people()`: { list, personId, pick(id) }, or null.
  const pagePeople = () => {
    if (!hostPage || typeof hostPage.people !== 'function') return null;
    try { const p = hostPage.people(); return p && (p.list || []).length > 1 ? p : null; }
    catch (err) { console.error('kiosk: host people', err); return null; }
  };

  // THE PERSON BUTTON, BOTH BARS (ruling 34; transport_bar.js argues the row). Offered where the menu's "who" page can be: not on a
  // preview, not with no people to pick from, not on a locked screen (LOCK_PAGE_DROPS), and only once the lookup has an answer, so it
  // never says "Who?" about a screen that is still finding out. Players beside the person (the Players tab's seats) count as "+ N".
  function whoBarState() {
    if (embedded || !canPickPerson() || whoState === null || screenLocked()) return null;
    let row = null;
    try { row = settings.get() || {}; } catch { row = null; }
    if (row?.[BAR_PERSON_KEY] === false) return null;
    let others = 0;
    try { others = screenPlayersHost.seats().filter((s) => s.kind !== 'self').length; } catch { others = 0; }
    return whoWords(whoState && whoState.name, others);
  }
  // WHO THIS SCREEN IS FOR, WITHOUT CHANGING WHOSE A DASHBOARD IS (row 2.923; screen_person.js argues it). Picking somebody opens a
  // dashboard of theirs, in a new page, because their keys, voice, and calls are built at the start of one. Before, a pick gave
  // the dashboard on show to them on the whole account, so another screen showing it changed person too. That is still there, by
  // its own name ("Give this dashboard to somebody else"), and is what happens for somebody who has none.
  async function openAs(person, { keep = undefined } = {}) {
    const d = dashboardFor(await profiles.list(), person.id, storage);
    if (!d) return false;
    if (keep !== undefined) keepFor(keep ? person : null, storage);
    writeLastPerson(person.id, storage || undefined);
    if (d.id === profileId) { menu.refresh(); return true; }
    let search = '';
    try { search = launch?.search ?? location.search; } catch { /* no page */ }
    navigate(switchURL(d.id, search));
    return 'moving';
  }
  const screenPerson = screenKey && !embedded ? createScreenPerson({
    news: push ? { on: (path, fn) => push.subscribe(path, fn) } : null,
    now: () => ({ person_id: personKnown.get().personId || personId || '', locked: !!keptNow(storage) }),
    busy: () => torn || !personKnown.get().settled || !!liveSession(),
    apply: (want) => openAs({ id: want.person_id, name: want.name }, { keep: !!want.lock }),
    post: personPost || (async (body) => {
      const res = await fetch(PERSON_PATH, { method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...authHeaders(user) }, body: JSON.stringify(body) });
      return res.ok ? res.json() : null;
    }),
  }) : null;
  if (screenPerson) offsScreen.push(personKnown.subscribe(() => { screenPerson.tick(); }));
  let whoBarSig = '';
  function paintWhoBar() {
    if (torn) return;
    const s = whoBarState();
    paintWho(controlsEl.querySelector(`[data-act="${WHO_ACT}"]`), s);
    const sig = JSON.stringify(s);
    if (sig === whoBarSig) return;
    whoBarSig = sig;
    if (useDashboard) bus.publish(SHELL_STATE, { who: s });
  }
  function pressWho() {
    if (!whoBarState()) return;
    if (!menu.isOpen() && menu.open() === false) return;
    menu.openPage('who');
  }
  controlsEl.querySelector(`[data-act="${WHO_ACT}"]`).addEventListener('click', pressWho);
  try { settings.subscribe?.(() => paintWhoBar()); } catch (err) { console.error('kiosk: person button', err); }

  // "ALL SOUND PLAYS ON" (row 2.232, Mike's answer 2026-11-09; speakers.js argues it): the computer's own default speaker, by way of the helper on
  // this computer. Not a setting: it lives on the computer. Read at boot, when a speaker comes or goes, and after a choice; no helper, or an
  // older one: no row, and nothing else changes.
  let systemAudio = null, systemAudioNow = null;
  async function readSystemAudio(p = null) {
    if (!systemAudio) return;
    const got = await (p || systemAudio.read());
    if (torn) return;
    if (got || !p) systemAudioNow = got;
    try { menu.refresh(); } catch { /* not up yet */ }
  }
  // WHAT IS ON THE STAGE'S SCREEN (arrangement.js SPOTS), a row for each spot of the place behind this dashboard: the way to choose
  // it with a switch or a keyboard, which edit mode (presses) is not. No spots, no rows.
  function spotItems() {
    // (Not `canChangeLayout`: nothing is rebuilt, so a dashboard switched to on this screen has it too, saved to its own row.)
    if (embedded || previewLayout) return [];
    let list = [];
    try { list = arr.spots?.() || []; } catch { list = []; }
    return fieldItems(list.map((s) => normalizeField(s.field)).filter(Boolean), {
      values: () => Object.fromEntries((arr.spots?.() || []).map((s) => [s.id, s.holds || ''])),
      level: complexity(), idPrefix: 'spot:',
      onStep: (k, v) => { arr.putInSpot(k, String(v)).then(() => { try { menu.refresh(); } catch { /* closed */ } }); },
    }).concat(signItems(), paintItems()).map((it) => ({ ...it, ...MENU_TAB.display(0) }));
  }
  // ...and what its scrolling signs show.
  function signItems() {
    const s = arr.signs?.();
    return s ? fieldItems(s.fields.map((f) => normalizeField(f)).filter(Boolean), {
      values: () => arr.signs?.()?.values || {}, level: complexity(), idPrefix: 'signs:',
      onStep: (k, v) => { arr.setSigns({ [k]: String(v) }).then(() => { try { menu.refresh(); } catch { /* closed */ } }); },
    }) : [];
  }
  // ...and what is painted behind the panels.
  function paintItems() {
    const p = arr.paint?.();
    return p ? fieldItems(p.fields.map((f) => normalizeField(f)).filter(Boolean), {
      values: () => arr.paint?.()?.values || {}, level: complexity(), idPrefix: 'paint:',
      onStep: (k, v) => { arr.setPaint({ [k]: String(v) }).then(() => { try { menu.refresh(); } catch { /* closed */ } }); },
    }) : [];
  }
  // ...and the same words under Theme, where a person changes how the screen looks (sign_words.js signRows). Only while there is a stage to
  // read them on: the theme's, or this dashboard's place.
  function themeSignRows() {
    if (!signEdit || embedded || !personSign.here()) return [];
    return fieldItems(signEdit.fields().map((f) => normalizeField(f)).filter(Boolean), {
      values: () => signEdit.values(), level: complexity(), idPrefix: 'sign:',
      onStep: (k, v) => { setSignEdit({ [k]: String(v) }).then(() => { try { menu.refresh(); } catch { /* closed */ } }); },
    }).map((it) => ({ ...it, ...MENU_TAB.theme(0), scope: 'person' }));      // the person's own: the same on every screen of theirs
  }
  function allSoundRows() {
    const a = systemAudioNow;
    if (!a || a.sinks.length < 2) return [];   // one speaker: nothing to choose, and a stop on a switch's walk for nothing
    const options = a.sinks.map((s) => ({ value: s.name, label: sinkWords(s) }));
    if (a.now && !options.some((o) => o.value === a.now)) options.push({ value: a.now, label: 'A speaker this list does not show' });
    return fieldItems([normalizeField({ key: ALL_SOUND_ROW, label: 'All sound plays on', kind: 'choice', level: 'standard', default: a.now || options[0].value, options,
      note: 'This computer’s own speaker: videos, music, calls and the voice all follow it, unless one is sent elsewhere below. It stays with this computer.' })].filter(Boolean), {
      values: () => ({ [ALL_SOUND_ROW]: a.now }),
      level: complexity(),
      onStep: (k, v) => { readSystemAudio(systemAudio.choose(String(v))); },
    }).map((it) => ({ ...it, ...MENU_TAB.devices(4) }));
  }

  // ---- THE MENU'S TABS (2026-10-02; settings.js "TABS" is the mechanism) -------------------------------
  //
  // Mike: "The settings menu needs to be broken up into tabs. The choice for what to show should be at
  // the top above the tabs and then tabs for things like the active module, audio, video, devices,
  // users, etc." THE SET, argued, and every existing row is in exactly one (kiosk_test checks):
  //   <the panel>   its own settings, "Switch module", its background - named for the panel, because
  //                 "the active module" is a thing, not a category. FIRST, and where the menu opens.
  //   Accessibility (row 2.913, 2026-12-30) the big cursor, then movement and flashing.
  //   Sound         the panel's own sound first (its volume, "sound like it's in the room", a TV's
  //                 things, what hiding it does), then the screen's master and mixer, then Amplify.
  //   Display       Mike's "video": colours, backgrounds, burn-in, the room, the
  //                 background's own settings, subtitles.
  //   Theme         (themes, 2026-10-06) the theme and everything about it, moved out of Display (MENU_TAB_DEFS).
  //   Devices       spoken commands and what they listen with, the voice recording, how long a switch
  //                 is held for the plain bar, "what can I press" / "why nothing happened", connections.
  //   People        who this screen is for, and the intercom.
  //   Players       (players, 2026-10-06) who is playing on this screen right now (MENU_TAB_DEFS).
  //   This page     a host page's own rows (Home's Save, Save as, History...): only on such a page.
  //   This screen   its name, the dashboard rows, Edit and the Map, when something stops working, and
  //                 where a cold boot lands.
  // AGAINST more tabs (a Room tab): each tab is a press on the tab row before its rows, and
  // a tab of two rows costs more presses than it saves. AGAINST fewer: Sound and Display are where
  // somebody standing at the screen goes first; folding them into "This screen" was the old menu.
  // VOICE HAS ITS OWN TAB (Mike, 2026-12-10: "Voice settings should probably have their own tab in the settings menu").
  // This comment argued against one; Mike reversed it. It is not a two-row tab: spoken commands, what listens and what
  // checks it, the account's speech checker, who is talking and the recording are a long section that made Devices the
  // longest walk in the menu. Subtitles stay on Display and Amplify on Sound (words on the screen; sound through the
  // speaker), where the 2026-10-02 split put them.
  // ABOVE THE TABS: "Settings for: <panel>" and "How much this menu shows" (Mike's "the choice for what to
  // show"). The SUBJECT is a panel on this screen - the one with focus when the menu opens, steppable to
  // any other. Not "this screen" or "a person": those are tabs already, and the same choice in two places
  // is two things that can disagree.
  // `rank` orders sections WITHIN a tab (settings.js sorts by it), since one tab gathers rows from several
  // of the shell's slots.
  const tagTab = (tab) => (rank = 0) => ({ tab, rank });
  const MENU_TAB = {
    calls: tagTab('calls'),   // (row 2.913)
    module: tagTab('module'), access: tagTab('access'), audio: tagTab('audio'), display: tagTab('display'), devices: tagTab('devices'),
    voice: tagTab('voice'),   // (2026-12-10) Mike: voice settings get their own tab
    people: tagTab('people'), page: tagTab('page'), screen: tagTab('screen'),
    theme: tagTab('theme'),   // themes (2026-10-06)
    players: tagTab('players'),   // players (2026-10-06)
  };
  const MENU_TAB_DEFS = () => [
    // (2026-10-02: with a LEVEL chosen in "Settings for", the first tab is that level's -- "This screen".)
    { id: 'module', label: (() => {
      const lv = menuLevel();
      // (row 2.771) At a step of the path the first tab holds what that level keeps of its own.
      if (lv === 'module') return levelTitle(lv);
      if (lv !== 'instance') return 'Look and layout';
      const pc = menuPiece();
      if (pc) return pc.label;
      const r = menuSubjectRec(); return r ? (r.title || r.type) : 'This panel';
    })() },
    // ACCESSIBILITY, SECOND (row 2.913; Mike, 2026-12-30: "finding the bigger cursor should be something that should be easy to
    // do, because when you need it, you need it"). It was the last section but one of Devices, the third tab Mike looked on.
    // What somebody needs in order to use the rest of the menu goes here, the cursor first. SECOND and not first: the menu
    // opens on the panel it was opened for, and this is then the next thing along, one press by mouse or by switch.
    { id: 'access', label: 'Accessibility' },
    { id: 'audio', label: 'Sound' },
    // (row 2.913; Mike, 2026-12-30: "should be under calls ... break that into a different part of the menu and
    // always have it be there") Everything about being called, from This screen, Display, Sound and People: `MOVED` below.
    { id: 'calls', label: 'Calls' },
    { id: 'display', label: 'Display' },
    // themes (2026-10-06; Mike: "its own themes module that is also a tab on the settings menu"). The Theme row (its
    // list is the theme gallery, the same list the Themes panel shows), "why this look" under it while it follows the
    // seasons, the holiday rows, and "Wallpaper follows the sky outside" - every row about the theme, moved here from
    // Display, each still in exactly one place. Beside Display, where they were. AGAINST a "Theme…" row left on
    // Display that opens this tab: a second door to one row is a stop on every Display lap for something one press
    // along the tab row already reaches. At "Just the essentials" it is the Theme row alone (the others are standard).
    { id: 'theme', label: 'Theme' },
    { id: 'devices', label: 'Devices' },
    { id: 'voice', label: 'Voice' },   // (2026-12-10) beside Devices, where its rows were
    { id: 'people', label: 'People' },
    // players (2026-10-06; Mike: "Players should be its own tab in settings"). Who is playing on this screen right now,
    // for every game that has players (a game can still pick its own, in its own "Players" row). Beside People: it is
    // about people. AGAINST folding it into People: that tab is who the SCREEN is for and what follows them; this one
    // changes from one game to the next, and a tab of its own is one press along the tab row from anywhere.
    { id: 'players', label: 'Players' },
    { id: 'page', label: 'This page' },
    { id: 'screen', label: 'This screen' },
  ];
  // Which tab (and section) each of the screen's own rows is on.
  const SCREEN_FIELD_TABS = {
    theme: ['theme', 0], burnIn: ['display', 0], panelSurface: ['display', 0], panelGap: ['display', 0], [PANEL_LINES_KEY]: ['display', 0], [FIT_KEY]: ['display', 0],   // themes: theme on Theme
    ...Object.fromEntries(QUIET_FIELDS.map((f) => [f.key, ['display', 0]])),   // quiet hours: beside burn-in's dim
    [SMALL_CLOCK_KEY]: ['display', 0], [CLOCK_GAMES_KEY]: ['display', 0],
    [PANEL_RING_FIELD.key]: ['display', 0],   // panel ring: "How it looks", with the panels' framing
    [PANEL_CORNERS_FIELD.key]: ['display', 0],   // row 2.191: the corner buttons, beside the ring
    ...Object.fromEntries(SCENE_WEATHER_KEYS.map((k) => [k, ['theme', 0]])),   // (row 2.781) with the sky's
    [HOLIDAYS_KEY]: ['theme', 0], [SKY_FOLLOW_KEY]: ['theme', 0],   // seasons and the sky (sky.js); themes: on Theme
    [NIGHT_THEME_KEY]: ['theme', 0],   // (2026-11-28) the after-dark theme, with the sky's
    [THEME_AUTO_KEY]: ['theme', 0],   // beside the scene's movement: both are about what this device can run
    [SCENE_MOTION_KEY]: ['theme', 0],   // (2026-11-02) the scene's movement, with the scene
    [VILLAGE_LOOK_KEY]: ['theme', 0], [VILLAGE_PEOPLE_KEY]: ['theme', 0],   // (2026-11-03) the village's own, with it
    ...Object.fromEntries(HOLIDAY_FIELDS.map((f) => [f.key, ['theme', 0]])),   // seasons: one row per holiday; themes: on Theme
    plainBarHoldMs: ['devices', 1], hideAskTimeoutMs: ['audio', 2],
    // bar toggle (2026-10-06): the bar's key and whether it comes up by itself, under "The bar" on Devices.
    [BAR_QUIET_FIELD.key]: ['devices', 2], [BAR_SELF_FIELD.key]: ['devices', 2], [BAR_PIN_FIELD.key]: ['devices', 2],
    [ARRANGE_OPEN_FIELD.key]: ['devices', 2],   // (row 2.191) under "The bar", with how it comes and goes
    [BAR_TABS_FIELD.key]: ['devices', 2], [BAR_LINE_FIELD.key]: ['devices', 2],   // tabs on the bar, under "The bar"
    [BAR_PERSON_KEY]: ['devices', 2],   // (ruling 34) the person button
    [BAR_SIZE_FIELD.key]: ['devices', 2],   // (2026-11-08) the bar's size, under "The bar"
    [BAR_PLAY_FIELD.key]: ['devices', 2],   // bar while playing (row 2.65): under "The bar" with the other two
    // play on (row 2.68, Mike: "Speakers should be under devices"): under "Speakers", after the rest of Devices.
    ...Object.fromEntries(SPEAKER_KINDS.map((k) => [k.key, ['devices', 4]])),
    // which microphone (2026-10-26, notes CW/CX): under "Microphone", after Speakers.
    [MIC_KEY]: ['devices', 5],
    [LIGHT_BRIGHT_KEY]: ['devices', 6], [LIGHT_GAP_KEY]: ['devices', 6],   // real lights: under "Lights", after Microphone
  };
  const tagged = (rows, tab, rank = 0) => rows.map((it) => ({ ...it, tab, rank }));
  // THE SUBJECT: the panel the menu's panel rows are about. The focused one unless "Settings for" was
  // stepped to another; a panel that has gone since is the focused one again.
  // (2026-10-03: "the menu" is whichever VIEW of it is being drawn or pressed -- the ⚙ menu, or a Settings
  // panel's, each with its own "Settings for" (`settingsMenuFor`).)
  const menuView = () => viewNow || menu;
  // (row 2.767) What was opened over the dashboard (a game chosen in the Game jam) is the panel the menu is about while it shows,
  // first in "Settings for". Mike, in a game: "You can't get to the settings menu": the menu opened on the Game jam's own rows.
  const openedRec = () => { try { return voiceOpen?.rec?.() || null; } catch { return null; } };
  function menuPanelRecs() {
    try {
      if (arr.layout()) return arr.panelRecs();
      return [arr.stageRec()].filter(Boolean);
    } catch { return []; }
  }
  // (row 2.771) The panel (or piece) the menu is about: the last one chosen, which a step of the path leaves alone. Read as kept,
  // never through `subjectId`: that asks for the path, and the path asks this.
  const menuTargetId = () => { try { return menuView()?.contextId?.() || null; } catch { return null; } };
  function menuSubjectRec() {
    const id = menuTargetId();
    // (2026-10-02: a piece of the room is not a panel: no panel rows -- `menuPiece` has its own.)
    if (isPieceSubject(id)) return null;
    const over = openedRec();
    if (id) { const r = [over, ...menuPanelRecs()].find((x) => x && x.id === id); if (r) return r; }
    return panelSubject();
  }
  // *** A PIECE OF THE ROOM AS THE MENU'S SUBJECT (2026-10-02; Mike's list 09-30 ~1341). *** With the scan on
  // a piece, "Settings for" starts on THAT piece (`levelSubjects`, `defaultSubject`) and the first tab is its
  // options: exactly the rows edit mode shows when the piece is pressed with ✎ (arrangement.js `roomTargets`,
  // ca64e17 -- "Opens" for a piece; for a stop that is not an object of its own, a book or a way back, the
  // room's own rows), written where edit mode writes them. One set of rows, reached two ways.
  const isPieceSubject = (id) => typeof id === 'string' && id.startsWith(ROOM_PIECE_PREFIX);
  function menuPiece() {
    const id = menuTargetId();
    if (!isPieceSubject(id)) return null;
    try { return arr.pieceTarget?.(id) || null; } catch { return null; }
  }
  const pieceSubject = (p) => ({ id: p.id, label: p.whole ? `${p.label} (the room)` : p.label });
  let pieceWaitFor = null;                 // the piece whose rows the menu is waiting on (`pieceRows`)
  function pieceRows(p) {
    const t = MENU_TAB.module(0);
    const tg = p.target;
    const head = { kind: 'heading', id: 'piece-head', ...t,
      label: p.whole ? `${p.label} is part of the room: the room’s own settings` : `${p.label}, in the room` };
    let rows = [];
    if (tg && Array.isArray(tg.fields)) {
      rows = fieldItems(tg.fields.map(normalizeField).filter(Boolean), {
        values: () => { try { return tg.values?.() || {}; } catch { return {}; } },
        level: complexity(),
        onStep: (key, value) => { try { tg.set?.({ [key]: value }); } catch (err) { console.error('kiosk: a piece of the room', err); } },
      }).map((it) => ({ ...it, ...t }));
    }
    // The room's own rows load on first use (arrangement.js): the menu draws again when they are in -- ONCE
    // per piece, so a load that keeps failing (offline) cannot turn into a redraw that asks again forever.
    let waiting = null;
    try { waiting = arr.roomTargetsPending?.() || null; } catch { waiting = null; }
    if (waiting && pieceWaitFor !== p.id) {
      pieceWaitFor = p.id;
      waiting.then(() => { try { if (!torn && menu?.isOpen?.()) menu.refresh(); } catch { /* gone */ } if (!torn) refreshViews(); });
    }
    // Its buttons (row 2.110: "Take it out", "Undo"), the same ones edit mode draws under its rows. A link (a brick
    // build's "Open its bricks") is edit mode's only: a menu walked by a switch does not open a new tab.
    const acts = (tg && Array.isArray(tg.actions) ? tg.actions : []).filter((a) => a && a.id && a.label && typeof a.run === 'function')
      .map((a) => ({ kind: 'item', id: `piece-act-${a.id}`, label: a.label, ...(a.note ? { hint: a.note } : {}), ...t,
        run: () => {
          Promise.resolve().then(() => a.run()).catch((err) => console.error('kiosk: a piece of the room', err))
            .then(() => { try { if (!torn && menu?.isOpen?.()) menu.refresh(); } catch { /* gone */ } });
        } }));
    rows = [...rows, ...acts];
    if (!rows.length) {
      rows = [{ kind: 'item', id: 'piece-none', disabled: true, ...t,
        label: waiting ? 'Loading its settings…' : `Nothing to set for ${p.label}` }];
    }
    // The same piece, chosen in edit mode in place (the ✎ corner's press, for a scan). Not at "Just the
    // essentials", for "Edit this panel"'s reason. The menu closes first: it would cover the room.
    const edit = complexity() !== 'essential' && p.rec ? [{ kind: 'item', id: 'piece-edit', ...t,
      label: 'Edit the room', hint: `${p.whole ? 'the room' : p.label}, right where it is: press a piece to see its options`,
      run: () => {
        try { menu.close(); } catch { /* already closed */ }
        bus.publish('shell/edit-panel', { id: ROOM_PANEL_ID, on: true, target: p.objectId || null, from: 'menu' });
      } }] : [];
    return [head, ...rows, ...edit];
  }

  // ---- "SETTINGS FOR" CHOOSES THE LEVEL (2026-10-02; settings.js "LEVELS" is the rule) ----------------
  //
  // Mike: "You should really be able to edit something at whatever level you're editing. That should
  // probably be a dropdown at the top of the settings menu along with how much to show." So the row above
  // the tabs, beside "How much this menu shows", steps through, in this order:
  //     <the selected panel>        this panel (as before: everything the menu always showed)
  //     Every <module> panel        the module level: the kind's own settings, for every panel of it here
  //     This dashboard              only while a dashboard other than this screen's own is showing
  //     This screen                 the screen's row
  //     This device                 this browser's own row (not on an embed)
  //     <the person>                the person this screen is for, once known
  //     <the other panels>          each other panel on the screen, as before
  // The levels come straight after the selected panel because "this, then everything like it, then the
  // screen..." is the chain read outward; the other panels follow because stepping to a SIBLING is the
  // rarer want. FOR putting the levels in a second row: one row stays one stop on the switch walk; a second
  // row would be a stop on every lap for something set once.
  // AT A LEVEL, the first tab is that level's rows: each SHOWS AND EDITS THE VALUE AT THAT LEVEL and, where
  // the level has not set it, says what it follows ("Following: this device — Blue"); its first choice is
  // "Follow <the level above>", so a choice is always undone in the same lap. The other tabs are the
  // screen's and the person's rows as before (a setting with one home has one place).
  // WHICH SETTINGS HAVE LEVELS TODAY, and why only these: Colours and Panel backgrounds (DECISIONS.md
  // 2026-09-30, "theme at every level", and the backgrounds already lived at three), every module's own
  // settings (panel / every panel of its kind), "When this panel is hidden" (the same), and the Layout
  // (the dashboard's, or this screen's). A setting gets a level the day something READS it there --
  // a row offered at a level nothing reads would be a control that does nothing.
  // NOT AT "JUST THE ESSENTIALS": that level is legibility and the ways out, so "Settings for" steps the
  // panels only, as before.
  const LEVEL_PREFIX = 'level:';
  function menuLevel() {
    let id = null;
    try { id = menuView()?.subjectId?.() || null; } catch { id = null; }
    return typeof id === 'string' && id.startsWith(LEVEL_PREFIX) ? id.slice(LEVEL_PREFIX.length) : 'instance';
  }
  const panelName = (r) => (r ? (r.title || r.type) : 'this panel');
  function levelName(lv) {
    if (lv === 'module') return moduleLevelName(menuSubjectRec() || focusedRec());
    if (lv === 'dashboard') return 'this dashboard';
    if (lv === 'screen') return 'this screen';
    if (lv === 'device') return 'this device';
    if (lv === 'person') return whoState && whoState.name ? whoState.name : 'this person';
    return 'this panel';
  }
  const levelTitle = (lv) => { const s = levelName(lv); return s.charAt(0).toUpperCase() + s.slice(1); };
  function levelSubjects() {
    const over = openedRec();
    const recs = over ? [over, ...menuPanelRecs()] : menuPanelRecs();
    const panel = (r) => ({ id: r.id, label: r.title || r.type });
    // (2026-10-02: with the scan on a piece of the room, THAT piece comes first -- the selected thing -- and
    // then every panel; "Every <module> panel" is a panel's level, so it is not offered for a piece.)
    const pc = over ? null : focusedPiece();
    if (complexity() === 'essential') return [...(pc ? [pieceSubject(pc)] : []), ...recs.map(panel)];
    const f = pc ? null : over || focusedRec();
    const out = [];
    if (pc) out.push(pieceSubject(pc));
    if (f) out.push(panel(f), { id: `${LEVEL_PREFIX}module`, label: levelTitle('module') });
    for (const lv of levelsHere()) out.push({ id: `${LEVEL_PREFIX}${lv}`, label: levelTitle(lv) });
    for (const r of recs) if (!f || r.id !== f.id) out.push(panel(r));
    return out;
  }
  // *** THE PATH AT THE TOP OF THE MENU (row 2.771, 2026-12-24; settings.js `path`). *** Mike: "at the top you can have like who
  // you're applying it to ... have like the tree up there ... maybe it defaults to account, and then you switch it down".
  //     Your account › <the person> › This device › This screen › This dashboard › Every Photos › This Photos
  // Widest first, a tree read from its trunk. "Your account" shows EVERY setting, and is where the menu opens. FOR opening on
  // the account's own rows alone, as the words say: nothing for anybody else could be changed by mistake. AGAINST, and it
  // decides it: hardly a row is stored for the account today, so the menu would open on a nearly empty page. The other steps
  // show that step's rows, on every tab; what a level keeps of its own (theme, panel backgrounds, a module's settings) is on
  // the first tab, as "Settings for" has shown it since 2026-10-02.
  // Not at "Just the essentials", for the reason above: "Settings for" steps the panels only.
  function menuPath() {
    if (storedComplexity() === 'essential') return [];
    const pc = menuPiece();
    const rec = pc ? null : menuSubjectRec();
    // (A page with no panel to be about, like Modules, has the path too: "Your account" stands for itself there.)
    const id = openedRec()?.id || focusedTargetNow()?.id || rec?.id || pc?.id || 'every-setting';
    const has = new Set(levelsHere());
    const step = (scope, label, always = has.has(scope)) => ({ id: `${LEVEL_PREFIX}${scope}`, scope, label, always });
    const about = pc ? pc.label : rec ? (rec.title || rec.type) : '';
    return [
      // (Pressed, it is about the panel the path is about; stepped to, about the selected one.)
      { id, crumb: menuTargetId() || id, scope: null, label: 'Your account', note: 'Every setting there is' },
      step('person', levelTitle('person')),
      step('device', 'This device'),
      step('screen', 'This screen'),
      ...(dashDistinct() ? [step('dashboard', 'This dashboard')] : []),
      ...(rec ? [step('module', `Every ${about}`, true)] : []),
      ...(about ? [step('instance', pc ? about : `This ${about}`, true)] : []),
    ];
  }
  const menuNames = () => {
    const pc = menuPiece();
    const r = pc ? null : menuSubjectRec();
    return { person: whoState?.name || '', module: pc ? pc.label : r ? (r.title || r.type) : '' };
  };
  // WHO EACH ROW IS FOR: where its value is KEPT, read from the write path of each slot (whoItems, fields, extras,
  // screenItems below). A slot's rows are one scope but for the ids here.
  const DEVICE_ROW_IDS = new Set(['restart-open', `set:${ALL_SOUND_ROW}`, 'speaker-test', 'mic-test', 'user-folders', 'go-desktop',
    'screen-lock', 'screen-lock-pin', 'screen-lock-state', 'set:screenRelockHours']);
  const ACCOUNT_ROW_IDS = new Set(['claude-page', 'search-page', 'reviews-page']);
  const PERSON_ROW_IDS = new Set(['history-place', 'game', 'controls', 'activity', REPLY_WORDS_KEY, CLASS_PAGE]);
  const SCREEN_WHO_IDS = new Set(['conversation', 'who-pick', 'who-none', 'screen-players', ...PLAY_AS_FIELDS.map((f) => `set:${f.key}`),
    ...VOICE_OPEN_FIELDS.map((f) => `set:${f.key}`), 'set:booksOpen']);
  const CHOICE_ROW_IDS = new Set([`set:${MY_PLACE_KEY}`, 'place-find', `set:${CHOOSE_MODE_KEY}`, `set:${BAR_SCAN_FIELD.key}`, `set:${BETA_KEY}`, `set:${DIAL_POPUP_KEY}`]);
  const ACCOUNT_THEME_ID = 'account:theme';   // (row 2.781)
  const LEVEL_LOOK_IDS = new Set(['set:theme', 'set:panelSurface']);
  const LOOK_ROW_IDS = new Set([...LEVEL_LOOK_IDS, `set:${THEME_AUTO_KEY}`, 'set:panelGap', `set:${PANEL_LINES_KEY}`, ...SCENE_KEYS.map((k) => `set:${k}`)]);
  function rowScope(slot, it) {
    const id = String(it.id || '');
    if (id === ACCOUNT_THEME_ID) return 'account';
    if (id === `set:${THEME_EVERYWHERE_KEY}`) return 'person';
    if (id === `set:${THEME_KEEP_KEY}`) return dashDistinct() ? 'dashboard' : 'screen';
    if (slot === 'fields') {
      const lv = menuLevel();
      if (lv !== 'instance') return lv;
      const rec = menuSubjectRec();
      if (!rec || !it.field || id.startsWith('turn:')) return 'instance';
      // A panel on the shared setup writes to it, so the change is for every panel of its kind (shared_settings.js).
      try {
        if (rec.state?.hasShared?.() && (rec.state.get() || {})[SETUP_FROM_KEY] !== 'panel'
          && shareableKeys(rec.instance.manifest).has(it.key)) return 'module';
      } catch { /* its own */ }
      return 'instance';
    }
    if (slot === 'who') {
      if (id.startsWith('ck:') || id === 'speech-checker-own') return 'account';
      if (SCREEN_WHO_IDS.has(id)) return 'screen';
      return CHOICE_ROW_IDS.has(id) && !menuPerson() ? 'screen' : 'person';
    }
    if (DEVICE_ROW_IDS.has(id)) return 'device';
    if (ACCOUNT_ROW_IDS.has(id)) return 'account';
    if (PERSON_ROW_IDS.has(id)) return 'person';
    if (LOOK_ROW_IDS.has(id)) {   // `lookWrite`'s own rule
      const key = id === `set:${THEME_AUTO_KEY}` ? 'theme' : id.slice(4);   // the automatic row is a view of the theme
      const from = key === 'theme' && keptTheme() ? 'dashboard' : resolveLevel(key, levelLayers(), { from: 'person', order: LOOK_ORDER }).at;
      if ((from === 'person' || id === 'set:panelSurface' || id === `set:${PANEL_LINES_KEY}`) && typeof lookRow()?.set === 'function') return 'person';
      return dashDistinct() ? 'dashboard' : 'screen';
    }
    if (dashDistinct() && ['edit-view', 'scene-editor', 'edit-room', 'edit-background', `set:${BAR_PLACE_FIELD.key}`].includes(id)) return 'dashboard';
    return 'screen';
  }
  // *** "THIS SCREEN" AND "PEOPLE", IN SECTIONS (row 2.771). *** This screen had become where anything without a place went: 49 rows
  // at "Everything", do not disturb and calls and editing and folders under one heading that said "Screen". Same tab, same rows,
  // same ids, so nothing anybody learned to find has moved to another tab; each now sits under a heading that names it. `rank`
  // is the order down the tab (settings.js rowsOf); a row not named here keeps the one it had.
  const SECTIONS = {
    screen: [
      { rank: 1, id: 'dashboards-head', label: 'Dashboards and editing',
        has: /^(edit-view|scene-editor|dashboard-map|set:(dashboard|edit|nestLive).*)$/ },
      { rank: 1.5, id: 'games-rules-head', label: 'Games and lessons', has: /^(game|lesson-topics|reviews-page|set:wordLevel)$/ },
      { rank: 2.4, id: 'follow-head', label: 'Watching along from another screen', has: /^set:(letFollow|follow.*)$/ },
      { rank: 2.5, id: 'folders-head', label: 'Files and folders', has: /^(user-folders|set:backupSource)$/ },
      { rank: 2.6, has: /^(recovery-head|set:(on|graceMs|rebootWindowMs|quietBelow|pickUpVersions))$/ },
      { rank: 3.5, has: /^(beta-head|set:showBeta)$/ },
    ],
    calls: [
      { rank: 1, id: 'calls-head', label: 'When a call comes in, and during it', has: /^set:(call(?!DuringIntercom$)|speakerCalls$)/ },
      { rank: 2, id: 'dnd-head', label: 'Do not disturb', has: /^set:dnd/ },
      { rank: 4, has: /^set:(intercom|callDuringIntercom$)/ },
      { rank: 5, has: /^set:checkIn/ },
    ],
    access: [
      { rank: 2, id: 'choose-head', label: 'Choosing and pressing', has: new RegExp(`^set:(${CHOOSE_MODE_KEY}|${BAR_SCAN_FIELD.key})$`) },
    ],
    people: [
      { rank: 0.3, id: 'place-head', label: 'Your location and weather', has: /^(set:(myPlace|weatherAsk\w*)$|place-)/ },
      { rank: 0.5, has: /^(games-start-head|person:(start|gamesReadAloud|kid|wordLevel))$/ },
      { rank: 0.6, id: 'replies-head', label: 'Things to say back', has: /^reply-words$/ },
      { rank: 0.7, id: 'history-head', label: 'Scores and history', has: /^history-place$/ },
    ],
  };
  const SECTION_HEADS = Object.entries(SECTIONS).flatMap(([tab, list]) => list.filter((s) => s.id)
    .map((s) => ({ kind: 'heading', id: s.id, label: s.label, tab, rank: s.rank - 0.01 })));   // just above its own rows
  // *** ROWS THAT LIVE SOMEWHERE ELSE NOW (row 2.913). *** Still built where they always were, by what makes them; here is only which tab
  // shows them. Calls: every row about being called, which were on four tabs. Accessibility: what somebody needs to see, hear or
  // press the rest, which had been under Display, Sound and Devices by what each is made of. Same ids, so a guide, a spoken
  // "search settings for", and a bound switch asking for one by name still land on it.
  const MOVED = [
    { tab: 'calls', rank: 1, has: /^(call|dnd|intercom|checkIn|speakerCalls$)/ },
    { tab: 'access', rank: 2, has: new RegExp(`^(${CHOOSE_MODE_KEY}|${BAR_SCAN_FIELD.key})$`) },
    { tab: 'access', rank: 3, has: /^subtitles/ },
    { tab: 'access', rank: 4, has: /^amplify/ },
  ];
  const MOVED_HEADS = { 'intercom-head': ['calls', 4], 'checkin-head': ['calls', 5], 'subtitles-head': ['access', 3], 'amplify-head': ['access', 4] };
  const moved = (it) => {
    const head = it.kind === 'heading' ? MOVED_HEADS[it.id] : null;
    if (head) return { ...it, tab: head[0], rank: head[1] };
    if (it.kind === 'heading' || !String(it.id || '').startsWith('set:')) return it;
    const m = MOVED.find((x) => x.has.test(it.id.slice(4)));
    return m ? { ...it, tab: m.tab, rank: m.rank } : it;
  };
  /** A slot's rows: each with who it is for and its section. */
  const placed = (slot, rows) => (rows || []).map((was) => {
    if (!was) return was;
    const it = moved(was);
    const sec = (SECTIONS[it.tab] || []).find((s) => s.has.test(String(it.id || '')));
    const out = sec ? { ...it, rank: sec.rank } : { ...it };
    if (it.kind === 'heading') return out;
    out.scope = it.scope || rowScope(slot, it);
    // A look row here says what is in force; at a step of the path that level's own row for it is on the first tab.
    if (slot === 'screen' && LEVEL_LOOK_IDS.has(it.id)) out.notAtLevel = true;
    return out;
  });
  // Where each level's row is written. The dashboard's is the showing dashboard's own doc.
  function levelWriter(lv) {
    if (lv === 'dashboard') return (k, v) => themeDoc().set({ [k]: v });
    if (lv === 'screen') return (k, v) => settings.set({ [k]: v });
    if (lv === 'device') return (k, v) => deviceRow?.set({ [k]: v });
    if (lv === 'person') return (k, v) => personInputs?.set?.({ [k]: v });
    return () => {};
  }
  // The settings that have a level above the panel (see above). Their options are the Display tab's.
  // (seasons, 2026-10-05) While the Colours follow the seasons, a row under them says why this look and what
  // comes next (seasons.js seasonsWhy: "Halloween is on, and it wins over the fall scene." / "Coming up: Fall on
  // Nov 1."). Design: "People trust a theme change more when it says why." Disabled, so it is read, never a
  // stop on the switch walk (the "This screen: <name>" row's shape). For the look SHOWING (seasons.js `at`).
  // (2026-12-27) What the automatic choice picked and why is on its own row now (`themeAutoField`), not here.
  const themeIsAuto = () => isDeviceTheme(shownTheme() ?? DEVICE_THEME);
  function themeAutoField() {
    let p = null;
    try { p = startingTheme(); } catch { /* it says Yes without the name */ }
    const name = p ? String(listThemes().find((t) => t.id === p.theme)?.label || p.theme).split(' — ')[0] : '';
    return { key: THEME_AUTO_KEY, label: 'Pick the theme for this device automatically', kind: 'toggle', level: 'standard', default: true,
      onLabel: name ? `Yes: ${name}` : 'Yes', offLabel: 'No, use the theme I picked',
      status: themeIsAuto() && p ? `because ${BECAUSE_WORDS[p.because] || BECAUSE_WORDS.able}` : undefined };
  }
  const seasonsWhyItems = () => {
    const out = [];
    const shown = shownTheme();
    if (!followsSeasons(shown)) return out;
    try {
      const c = seasonContext();
      const w = seasonsWhy(new Date(c.at ?? Date.now()), c);
      return [...out, { kind: 'item', id: 'seasons-why', disabled: true, label: w.reason, hint: w.next }];
    } catch { return out; }
  };
  // (row 2.781) A PANEL'S OWN THEME, on the panel and on "Every Photos". '' is "the theme around it": on one panel that is a
  // real choice, for the one that should match the screen when every other of its kind does not.
  const panelThemeField = (kind = false) => ({ key: PANEL_THEME_KEY, kind: 'choice', level: 'standard', preview: 'theme', default: '',
    themed: '', label: kind ? 'Theme for these panels' : 'This panel’s theme',
    options: [...(kind ? [] : [{ value: '', label: 'The theme around it' }]), ...themeOptions()],
    status: (() => { try { return contrastFirst() ? 'High contrast is on, and it comes first' : undefined; } catch { return undefined; } })() });
  // The Theme tab's two rows under Theme: this dashboard keeps it, and the account's own. Neither at "Just the essentials".
  function themeWhoRows() {
    if (complexity() === 'essential' || (embedded && !realRow)) return [];
    const at = { tab: 'theme', rank: 0 };
    const kept = () => { try { return (themeDoc().get() || {})[THEME_KEEP_KEY] === true; } catch { return false; } };
    const everywhere = themeEverywhere();
    const rows = typeof lookRow()?.set !== 'function' ? [] : fieldItems([normalizeField({ key: THEME_EVERYWHERE_KEY, label: 'Use my theme everywhere it can',
      kind: 'toggle', level: 'standard', default: false, onLabel: 'Yes: themes picked for one dashboard or module wait until this is off',
      offLabel: 'No, a dashboard or module can have its own' })], {
      values: () => ({ [THEME_EVERYWHERE_KEY]: themeEverywhere() }), level: complexity(), onStep: () => setThemeEverywhere(!themeEverywhere()) });
    if (!everywhere) rows.push(...fieldItems([normalizeField({ key: THEME_KEEP_KEY, label: 'Keep this theme on this dashboard', kind: 'toggle', level: 'standard',
      default: false, onLabel: 'Yes', offLabel: 'No, follow whoever is looking' })], {
      values: () => ({ [THEME_KEEP_KEY]: kept() }), level: complexity(), onStep: () => setThemeKeep(!kept()) }));
    if (accountLook) {
      // Not a theme somebody made for themself: the others on the login do not have it.
      rows.push(...levelFieldItems([{ key: 'theme', label: 'Theme for the whole account', kind: 'choice', level: 'standard', preview: 'theme',
        default: DEVICE_THEME, options: themeOptions().filter((t) => !THEMES[t.value]?.custom) }], {
        level: 'account', order: ['account'], layers: () => ({ account: accountLook.get() || {} }), complexity: complexity(),
        labels: levelLabels(), idPrefix: 'account:', defaultLabel: 'the usual',
        write: (k, v) => { accountLook.set({ [k]: v }); try { syncShownTheme(); } catch { /* its own subscribe re-applies it */ } } })
        .map((it) => ({ ...it, hint: `${it.hint || ''} · seen by anyone who has not chosen their own` })));
    }
    return rows.map((it) => ({ ...it, ...at }));
  }
  const LEVEL_LOOK_FIELDS = () => [
    // themes (2026-10-06): "Theme", not "Colours" (Mike: "Colours should change to theme"); the key is unchanged.
    // (2026-10-07) Each with its default, so the top level's "Following: the default — …" names what is in force:
    // "Best for this device" and clear panels (theme_default.js; PANEL_SURFACE_DEFAULT above).
    { key: 'theme', label: 'Theme', kind: 'choice', level: 'essential', default: DEVICE_THEME,
      options: themeOptions() },
    { key: 'panelSurface', label: 'Panel backgrounds', kind: 'choice', level: 'standard', default: PANEL_SURFACE_DEFAULT,
      options: [{ value: 'solid', label: 'Solid' }, { value: 'veil', label: 'See-through' }, { value: 'clear', label: 'Fully clear' }] },
  ];
  const levelLabels = () => ({ module: levelName('module'), dashboard: levelName('dashboard'), screen: levelName('screen'),
    device: levelName('device'), person: levelName('person') });
  // A module's own settings, as the module level offers them: the ones a switch can step (a text box or a
  // picture is a per-panel thing -- a caption, a photo -- and stays on the panel).
  function typeFields(rec) {
    let fs = [];
    try { fs = fieldsFor(rec.instance.manifest, rec.instance) || []; } catch { fs = []; }
    return fs.filter((f) => f && f.cycleable && f.kind !== 'picture' && !f.readOnly);
  }
  // *** "SEE REVIEWS…" UNDER "INCLUDE UNREVIEWED QUESTIONS" (2026-10-04; page_links.js). *** Trivia's row turns
  // reviewing on; the list of what has been reviewed, flagged and is still waiting was a page nothing linked to.
  // A ROW OF ITS OWN straight under it (after its "follow" row, if any), not words in its hint: a hint is not a
  // control, and a switch has to be able to reach it. Keyed by the SETTING, not by "trivia", so any module that
  // declares the same review setting gets the same link. Off a screen it opens /reviews.html in a new tab; on a
  // screen it shows the address and a code (the menu page). Not at "Just the essentials". In place, on `rows`.
  const REVIEW_SETTING_KEY = 'includeUnreviewed';
  // "ASK FOR MORE…" (row 2.710): on every game that uses words or questions, whatever it is showing now (ask_more.js).
  function withAskRow(rows, rec) {
    if (makeState || !ASK_MENU_TYPES.includes(rec?.type)) return rows;
    rows.push({ kind: 'item', id: 'ask-more', label: `${ASK_LABEL}…`, hint: 'a book, a topic or a lesson', ...MENU_TAB.module(0),
      closesMenu: true, ...closingRun({ closesMenu: true, run: () => askMore({ from: rec.type }) }) });
    return rows;
  }
  function withReviewsLink(rows) {
    if (complexity() === 'essential') return rows;
    const at = rows.findIndex((it) => it && it.kind === 'item'
      && (it.key === REVIEW_SETTING_KEY || /(^|:)includeUnreviewed$/.test(String(it.id || ''))));
    if (at < 0) return rows;
    const base = String(rows[at].id || '');
    let end = at;
    while (end + 1 < rows.length && base && String(rows[end + 1]?.id || '').startsWith(`${base}:`)) end += 1;
    rows.splice(end + 1, 0, pageRow('reviews', { isScreen: !embedded,
      over: { id: 'see-reviews', label: 'See reviews…', ...MENU_TAB.module(0) } }));
    return rows;
  }
  function levelRows(lv) {
    const t = MENU_TAB.module(0);
    const tag = (rows) => rows.map((it) => ({ ...it, ...t }));
    if (lv === 'module') {
      const rec = menuSubjectRec() || focusedRec();
      if (!rec) return [{ kind: 'item', id: 'level-none', disabled: true, label: 'No panel selected', ...t }];
      const name = panelName(rec);
      const sounds = makesSound({ instanceId: rec.id, audio, manifest: rec.instance.manifest });
      const fields = [...typeFields(rec), panelThemeField(true),
        ...(sounds ? [{ ...WHEN_HIDDEN_FIELD, default: whenHiddenDefault(rec.instance.manifest) }] : []),
        // (2026-12-10) the theme scene behind every panel of this module, while the theme on screen has one.
        ...((() => { try { return paintedTheme(shownTheme())?.scene; } catch { return false; } })() ? [sceneBehindField(rec.instance.manifest)] : [])];
      const rows = levelFieldItems(fields.filter((f) => f.themed === undefined || !themeEverywhere()), {
        level: 'module', order: ['module'], layers: () => ({ module: typeDefaults(rec.type) || {} }),
        write: (k, v) => { writeTypeDefault(rec.type, k, v); if (k === SCENE_BEHIND_KEY) { try { syncSceneBehind(); } catch { /* no theme */ } } },
        complexity: complexity(),
        labels: levelLabels(), idPrefix: 'level:module:', defaultLabel: `${name}’s own default`,
      });
      withReviewsLink(rows);
      return tag([
        { kind: 'heading', id: 'level-head', label: `Every ${name} panel on this screen. A panel that has not made its own choice follows these` },
        ...(rows.length ? rows : [{ kind: 'item', id: 'level-none', disabled: true, label: `Nothing to set for every ${name} panel` }]),
      ]);
    }
    const order = levelsHere();
    // (row 2.771) A step the path offers for its rows on the other tabs, that keeps no look of its own here (a page's menu).
    if (!order.includes(lv)) return [];
    const rows = levelFieldItems(LEVEL_LOOK_FIELDS(), {
      level: lv, order, layers: () => levelLayers(), complexity: complexity(), labels: levelLabels(),
      idPrefix: `level:${lv}:`, defaultLabel: 'the default',
      write: (k, v) => {
        levelWriter(lv)(k, v);
        try { syncShownTheme(); } catch { /* the settings subscribe re-applies it too */ }
        // A theme picked by somebody at this screen (the board's symbol-set offer listens; see the Colours row).
        if (k === 'theme' && v) bus.publish('screen/theme-picked', { theme: v, level: lv });
      },
    });
    // The Layout row: at the dashboard's level, or at the screen's when the dashboard IS the screen.
    const layoutHere = (lv === 'dashboard' || (lv === 'screen' && !dashDistinct())) && canChangeLayout();
    return tag([
      { kind: 'heading', id: 'level-head', label: `${levelTitle(lv)}. Used when nothing more particular has made its own choice` },
      ...rows,
      ...(layoutHere ? [layoutRow(), ...saveRows()] : []),
      ...(lv === 'device' ? [...deviceLookRows(), ...localVoiceRows(), ...sentRows()] : []),
    ]);
  }

  // *** "USE THIS COMPUTER'S VOICE PROGRAM" (row 2.233, note FI). *** Until now only the kiosk launcher's `?localVoice=on`
  // turned it on, so a Pi used as an ordinary computer, its site in an ordinary browser window, spoke with the browser's
  // own voice, which a Pi does not have: silence. A row of "Settings for: This device", because the program is on THIS
  // computer (local_voice.js "PER DEVICE"), the same storage the launcher's word is kept in. Off by default, as before.
  // Turning it on asks the program once (`check`), from the press: a browser that asks before a site reaches this computer
  // puts its question in front of the person who just pressed, never on a screen nobody is at. Not reached or refused:
  // still on, and the row says why; every sentence it cannot make is the browser's voice, as always.
  // (localVoiceClient is declared beside the speech channel's wiring, which needs it first.)
  let localVoiceNote = '';
  function localVoiceRows() {
    if (!deviceRow) return [];
    let on = false;
    try { on = localVoiceClient().enabled(); } catch { return []; }
    return [{ kind: 'heading', id: 'lv-head', label: 'Voice on this device' },
      { kind: 'item', id: 'local-voice', label: `Use this computer’s voice program: ${on ? 'yes' : 'no'}`,
        hint: localVoiceNote || (on ? 'What this screen says is made by the voice program on this computer; press to use the browser’s own voice'
          : 'This screen speaks with the browser’s own voice. A computer with the Nimrod voice program (a Raspberry Pi set up with it) '
            + 'needs this on, or it is silent; the browser may ask once to let this site reach this computer'),
        run: () => {
          const next = !on;
          try { localVoiceClient().setSettings({ on: next }); } catch (err) { console.error('kiosk: local voice', err); return; }
          localVoiceNote = next ? 'Asking the voice program…' : '';
          redrawMenu();
          if (!next) return;
          Promise.resolve(localVoiceClient().check()).then((h) => {
            localVoiceNote = h && h.ok ? `On: the voice program answered (${h.engine || 'a voice'})`
              : `On, but ${String((h && h.reason) || 'the voice program did not answer.').replace(/^./, (c) => c.toLowerCase())} Until it does, the browser’s own voice is used`;
            redrawMenu();
          }, () => { localVoiceNote = 'On, but the voice program could not be asked'; redrawMenu(); });
        } }];
  }

  // *** A MODULE SENT HERE FROM ANOTHER DEVICE (Mike, 2026-12-10: "go on browser screens"; screen_sent.js argues it). ***
  // Only a screen let in by its own key has a row on the site to be sent things through, so only it has the row and
  // asks. Off until somebody turns it on (SENT_FIELD, a row of "Settings for: This device"); then the site is asked
  // every SENT_EVERY_MS, and a new pick opens full screen through the voice opener, staying until somebody leaves it.
  // Nothing opens over a call: it waits and is asked again after (`retry`).
  const sentOn = () => {
    try { return !!(screenKey && !embedded && deviceRow && (deviceRow.get() || {})[SENT_FIELD.key] === true); }
    catch { return false; }
  };
  const sent = screenKey && !embedded && deviceRow ? createScreenSent({
    enabled: sentOn,
    storage: storage || (typeof localStorage !== 'undefined' ? localStorage : null),
    ...(Number(sentEveryMs) > 0 ? { everyMs: Number(sentEveryMs) } : {}),
    post: sentPost || (async (body) => {
      const res = await fetch('/api/device/shows', { method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...authHeaders(user) }, body: JSON.stringify(body) });
      return res.ok ? res.json() : null;
    }),
    open: async (type) => {
      if (torn) return { opened: false };
      if (callView) return { retry: true };
      const r = voiceOpen.open(type, { place: 'full', stay: true });
      if (!r || r.ok === false) return { opened: false };
      return { opened: !!(await r.ready) };
    },
    close: (type) => { if (voiceOpen.current()?.type === type) voiceOpen.close('sent-back'); },
  }) : null;
  const sentFirst = sent ? setTimeout(() => { sent.tick(); }, SENT_FIRST_MS) : null;
  function sentRows() {
    let on = null;
    try { on = sent; } catch { return []; }   // a menu drawn before this part of the mount ran: no row yet
    if (!on) return [];
    const rows = fieldItems([normalizeField(SENT_FIELD)], {
      values: () => { try { return deviceRow.get() || {}; } catch { return {}; } },
      level: complexity(),
      onStep: (key, value) => {
        try { deviceRow.set({ [key]: value }); } catch (err) { console.error('kiosk: sent modules', err); return; }
        sent.tick();   // said to the site now, not in half a minute
      },
    });
    return rows.length ? [{ kind: 'heading', id: 'sent-head', label: 'Sent from another device' }, ...rows] : [];
  }

  // *** "FONT ON THIS DEVICE" AND "COLOUR LOOK", FOR A SWITCH (2026-10-02; 1392018 / b8d918e). *** They lived
  // only on the "Your own folders" page, which a switch cannot walk (that page argues why: its folder
  // buttons open dialogs the browser draws). Both are THIS DEVICE's choices (this browser's storage, like the
  // device row), so they are rows of "Settings for: This device" -- the same rows, storage and write path as
  // the page (user_folders_page.js `createDeviceLookRows`). A switch steps a short list; a long one opens
  // the choice picker, which it scans. Nothing found here: each row is still shown, dimmed, saying why.
  // WHY HERE AND NOT THE DISPLAY TAB (argued): Display's rows are the screen's and follow the screen to
  // whoever opens it; these follow the DEVICE (a font file is on this computer, not on the account), and
  // the device level is where the menu already says "this device". AGAINST: one more press to reach them
  // ("Settings for" to This device). A font is set once, so the press is spent once.
  // Read when the menu first draws them, once per opening (`onClose` forgets the reading), and the menu
  // redraws when the reading or a write settles. Never prompts.
  let deviceLookCtl = null;
  let deviceLookRead = null;
  const redrawMenu = () => { try { if (!torn && menu?.isOpen?.()) menu.refresh(); } catch { /* gone */ } if (!torn) refreshViews(); };
  function deviceLookRows() {
    if (!deviceRow) return [];
    if (!deviceLookCtl) {
      try { deviceLookCtl = createDeviceLookRows({ ...(deviceLooks || {}), onChange: () => redrawMenu() }); }
      catch (err) { console.error('kiosk: device font and look rows', err); return []; }
    }
    if (!deviceLookRead) deviceLookRead = Promise.resolve(deviceLookCtl.read()).then(() => redrawMenu(), () => redrawMenu());
    let rows = [];
    try { rows = deviceLookCtl.rows(); } catch (err) { console.error('kiosk: device font and look rows', err); rows = []; }
    return [{ kind: 'heading', id: 'uf-head', label: 'Font and color look on this device' }, ...rows];
  }

  // *** "IN THE SWITCH SCAN: YES / NO" FOR A PLACED PANEL (2026-10-02; c93a1ec). *** A panel placed freely
  // can be left out of the switch lap (its layout entry's `scan: false`, or a module that declares
  // `overlayScan: 'skip'`, as the floating scoreboard does). The only way back in was a button ON that
  // panel - which a switch cannot reach while the panel is out of the lap. "Settings for" does reach every
  // panel, in the lap or not (arrangement.js `panelRecs`), so the choice is a row of the panel's own tab,
  // and it writes exactly what the panel's button writes: `shell/place { id, scan }`, which the dashboard
  // showing it applies in place and saves (arrangement.js "A PANEL ASKS TO FLOAT").
  //   On a placed panel, and (2026-11-30) on a panel in a grid slot (`placedHere` below).
  //   AT EVERY LEVEL OF "How much this menu shows", "Just the essentials" included, argued: it is the switch's
  //   only way back to a panel it cannot reach, and that is what that level keeps (the ways out). AGAINST: one
  //   more stop on the panel's tab - but only for a placed panel, and only while it is the menu's subject.
  //   The row says what is true NOW (the lap as the dashboard has it: `focusRing`), not what was last asked.
  let lapNote = null;                      // { id, text }: the last change nobody answered
  // (2026-11-30, Mike: "yes to the scan option") A panel in a GRID SLOT has the row too now, on a laid-out screen: a
  // clock in a panel answers keys, so it is a stop, and somebody may want it out (arrangement.js `setSlotScan`).
  const placedHere = (id) => { try {
    return (arr.placedRecs || []).some((r) => r && r.id === id) || (!!arr.layout() && (arr.slotRecs || []).some((r) => r && r.id === id));
  } catch { return false; } };
  const inLapNow = (id) => { try { return (focusRing() || []).some((s) => s && s.id === id); } catch { return true; } };
  function inLapRow(rec) {
    if (!rec || !placedHere(rec.id)) return null;
    const on = inLapNow(rec.id);
    const note = lapNote && lapNote.id === rec.id ? lapNote.text : '';
    return { kind: 'item', id: 'scan-lap', ...MENU_TAB.module(0),
      label: `In the switch scan: ${on ? 'yes' : 'no'}`,
      hint: note || (on ? `${panelName(rec)} is one of the stops when a switch steps through the screen; press to leave it out`
        : `${panelName(rec)} is left out when a switch steps through the screen; press to put it back in`),
      run: () => setInLap(rec.id, !on) };
  }
  function setInLap(id, on) {
    let taken = false;
    lapNote = null;
    try {
      bus.publish(PLACE_REQUEST_TOPIC, { id, scan: !!on, claim: () => { taken = true; },
        reply: (r) => {
          lapNote = r && r.ok === false ? { id, text: `that did not change (${r.reason || 'the dashboard said no'})` } : null;
          redrawMenu();
        } });
    } catch (err) { console.error('kiosk: in the switch scan', err); }
    if (!taken) { lapNote = { id, text: 'nothing on this screen answered, so nothing changed' }; redrawMenu(); }
  }

  // ---- THE LAYOUT, FROM THE MENU (2026-10-02). Mike: "an easy way to change the layout of any dashboard.
  // Probably more choices for layouts." ----------------------------------------------------------------
  // "Layout: <what it is>…" on the dashboard's level opens a short list in the same tab (the "Switch module"
  // shape: Keep first, where the cursor starts, then each arrangement), so a switch walks it and Back leaves
  // it. NOT a row that cycles: every arrangement remounts the panels, and a cycle would remount them on
  // every press on the way to the one wanted. Picking one writes the dashboard's own row and rebuilds the
  // panels IN PLACE (no reload: full screen, a call, the camera all carry on); the panels keep their places
  // in order, a bigger arrangement fills from the panels not shown, a smaller one keeps the rest for when it
  // is bigger again (layout.js `withPreset`). Offered where a rebuild in place exists: this screen's own
  // dashboard on either path, or any dashboard showing on the dashboard path; not a preview or an embed.
  let layoutOpen = false;
  function canChangeLayout() {
    if (embedded || previewLayout) return false;   // a preview's arrangement is a one-shot, never saved
    if (useDashboard) return !!dash;
    return profileId === bootProfileId;
  }
  function layoutDoc() { return useDashboard ? themeDoc() : settings; }
  function currentPreset() {
    const l = arr.layout();
    return l ? (LAYOUT_PRESETS.find((p) => p.id === l.preset) || null) : null;
  }
  // *** SAVE THIS DASHBOARD (row 2.109, Mike 2026-10-18). *** "There should be an option to save/update the dashboard, as
  // well as save as. Maybe buttons/dropdown on the transport bar." A switch made from the bar (Switch module, a quick swap)
  // shows at once and lasts until the dashboard is saved (arrangement.js `unsaved`): Save on the bar, or here; "Put it
  // back as it was" undoes them. Not in a preview or the Modules page's try box (`canChangeLayout`): nothing is saved there.
  const unsavedCount = () => { try { return (arr.unsavedSwitches?.() || []).length; } catch { return 0; } };
  // What Save can do now, for both bars (transport_bar.js `paintSave`; a placed bar hears it on SHELL_STATE `save`).
  function saveState() {
    const n = canChangeLayout() ? unsavedCount() : 0;
    return { n, title: !canChangeLayout() ? 'nothing here is saved to a dashboard'
      : n ? `save this dashboard: ${n === 1 ? 'a panel was' : `${n} panels were`} switched since it was saved`
        : 'nothing has changed on this dashboard' };
  }
  function paintSave() {
    const s = saveState();
    paintSaveBtn(controlsEl?.querySelector?.('[data-act="save"]'), s);
    if (useDashboard) { try { bus.publish(SHELL_STATE, { save: s }); } catch { /* not load-bearing */ } }
    try { paintGroups(); } catch { /* (row 2.191) declared below; the next repaint draws the dot */ }
  }
  function saveDashboard() {
    if (!canChangeLayout() || !unsavedCount()) { paintSave(); return false; }
    let ok = false;
    try { ok = !!arr.saveSwitches?.(); } catch (err) { console.error('kiosk: save the dashboard', err); }
    paintSave();
    if (ok) { try { output?.notify?.('Saved.', { source: 'shell' }); } catch { /* said nothing */ } }
    try { if (menu.isOpen()) menu.refresh(); } catch { /* the menu may be gone */ }
    return ok;
  }
  // "Save as a new dashboard" (dashboard_copy.js): a copy of what shows now, switches included; this dashboard goes back to
  // as it was saved, and the screen moves to the copy (on the dashboard path), so the person carries on with what they made.
  // The copy is named "<name> copy": renamed on the Dashboards page. [A guess: no name box in a menu a switch walks.]
  let savingAs = false;
  async function saveAsDashboard() {
    if (!canChangeLayout() || savingAs) return null;
    savingAs = true;
    try { if (menu.isOpen()) menu.refresh(); } catch { /* closed */ }
    let res = null;
    try {
      const modules = (arr.profile()?.modules || []).map((m) => ({ id: m.id, type: m.type, ...(m.stateKey ? { stateKey: m.stateKey } : {}) }));
      res = await copyDashboard({ profiles, fromId: profileId, modules, personId: screenPersonNow(),
        makeSettings: (pid) => stateForProfile('settings', { ...SETTINGS_ROW }, pid),
        makeInstanceState: (pid, key) => stateForProfile(key, {}, pid) });
    } catch (err) { res = { ok: false, reason: String(err?.message || err) }; }
    savingAs = false;
    if (!res || !res.id) {
      try { output?.notify?.('The copy could not be made.', { source: 'shell' }); } catch { /* said nothing */ }
      try { if (menu.isOpen()) menu.refresh(); } catch { /* closed */ }
      return res;
    }
    try { await arr.revertSwitches?.(); } catch { /* this one stays as it shows; nothing was saved to it */ }
    paintSave();
    try { output?.notify?.(`Saved as “${res.name}”.`, { source: 'shell' }); } catch { /* said nothing */ }
    if (useDashboard && dash) {
      try { menu.close(); } catch { /* closed */ }
      try { await swapDashboard(res.id); } catch (err) { console.error('kiosk: open the copy', err); }
    } else { try { if (menu.isOpen()) menu.refresh(); } catch { /* closed */ } }
    return res;
  }
  function saveRows() {
    const n = unsavedCount();
    const t = MENU_TAB.module(0);
    return [
      { kind: 'item', id: 'dash-save', label: 'Save this dashboard', ...t, disabled: !n,
        hint: n ? `${n === 1 ? 'a panel was' : `${n} panels were`} switched since it was saved` : 'nothing has changed since it was saved',
        run: () => { saveDashboard(); } },
      { kind: 'item', id: 'dash-save-as', label: 'Save as a new dashboard', ...t, disabled: savingAs,
        hint: savingAs ? 'making the copy…' : 'a copy of what is showing now; this one stays as it was saved',
        run: () => { saveAsDashboard().catch((err) => console.error('kiosk: save as', err)); } },
      { kind: 'item', id: 'dash-revert', label: 'Put it back as it was', ...t, disabled: !n,
        hint: n ? 'the panels go back to what was saved' : 'nothing to put back',
        run: () => { Promise.resolve(arr.revertSwitches?.()).catch((err) => console.error('kiosk: put back', err))
          .then(() => { paintSave(); try { menuView().refresh(); } catch { /* closed */ } }); } },
    ];
  }
  function layoutRow() {
    const p = currentPreset();
    return { kind: 'item', id: 'layout-pick', label: `Layout: ${p ? p.label : 'One at a time'}…`,
      hint: 'more ways to arrange the panels', run: () => { layoutOpen = true; const v = menuView(); v.refresh(); v.focusRow('layout-keep'); } };
  }
  function layoutRows() {
    const cur = currentPreset();
    const t = MENU_TAB.module(0);
    return [
      { kind: 'heading', id: 'layout-head', label: 'Arrange the panels as', ...t },
      { kind: 'item', id: 'layout-keep', label: `Keep ${cur ? cur.label : 'one at a time'}`, hint: 'leave it as it is', ...t,
        run: () => { layoutOpen = false; const v = menuView(); v.refresh(); v.focusRow('layout-pick'); } },
      ...LAYOUT_PRESETS.map((p) => ({ kind: 'item', id: `layout:${p.id}`, label: p.label, ...t,
        hint: `${p.slots} panel${p.slots === 1 ? '' : 's'}${cur && cur.id === p.id ? ' · now' : ''}`,
        run: () => { applyLayoutPreset(p.id).catch((err) => console.error('kiosk: layout', err)); } })),
      ...sizeRows(t),
      ...tabRows(t),
    ];
  }
  // (row 2.878) PANELS IN ONE PLACE, AS TABS: which go behind the panel that is picked now. One switch can walk these, and once they are
  // there the bar's chips bring each forward.
  function tabRows(t) {
    const l = arr.layout(), front = arr.focusedRec?.()?.id;
    if (!arr.canSize?.() || !front || !l.slots.includes(front)) return [];
    const mods = arr.profile()?.modules || [], name = (id) => { const d = mods.find((m) => m.id === id); return d ? arr.instanceTitle(d) : id; };
    const mine = tabsOf(l, front), placed = new Set((l.placed || []).map((e) => e.id));
    const others = mods.filter((m) => m.id !== front && !mine.includes(m.id) && !placed.has(m.id) && getManifest(m.type)?.mount !== 'ambient');
    const row = (id, label, hint, run) => ({ kind: 'item', id, label, hint, ...t,
      run: () => { Promise.resolve(run()).catch((err) => console.error('kiosk: tabs', err)).then(() => { try { const v = menuView(); v.refresh(); v.focusRow('layout-keep'); } catch { /* closed */ } }); } });
    const rows = [...mine.filter((id) => id !== front).map((id) => row(`tab-out:${id}`, `Take ${name(id)} out from behind ${name(front)}`, 'it stays on this dashboard, with its button on the bar', () => arr.takeFromTabs(id))),
      ...others.map((m) => row(`tab-in:${m.id}`, `Put ${name(m.id)} behind ${name(front)}`, l.slots.includes(m.id) ? 'as a tab; its own place is left empty' : tabInFront(l, m.id) ? `as a tab; now behind ${name(tabInFront(l, m.id))}` : 'as a tab', () => arr.putBehind(m.id, front)))];
    return rows.length ? [{ kind: 'heading', id: 'tabs-head', label: 'Panels in one place, as tabs', ...t }, ...rows] : [];
  }
  // (row 2.878) THE EDGES BETWEEN THE PANELS, for one switch and for a finger: the same change a mouse makes by dragging one.
  function sizeRows(t) {
    if (!arr.canSize?.()) return [];
    const seen = new Set();
    const rows = [];
    for (const { axis, at } of linesOf(arr.layout().preset)) {
      if (seen.has(`${axis}${at}`)) continue;        // one edge drawn in two pieces is one edge
      seen.add(`${axis}${at}`);
      const words = () => lineWords(axis, at, gridSizes(arr.layout())[axis === 'col' ? 'cols' : 'rows']);
      for (const way of [1, -1]) {
        const id = `size:${axis}${at}:${way}`;
        rows.push({ kind: 'item', id, ...t, hint: words(),
          label: `Move ${axis === 'col' ? 'the upright' : 'the level'} edge${at > 1 ? ` ${at}` : ''} ${axis === 'col' ? (way > 0 ? 'right' : 'left') : (way > 0 ? 'down' : 'up')}`,
          run: () => { arr.keepSizes(movedSizes(arr.layout(), axis, at, way * LINE_STEP)); const v = menuView(); v.refresh(); v.focusRow(id); } });
      }
    }
    if (!rows.length) return [];
    return [{ kind: 'heading', id: 'size-head', label: 'How big the panels are', ...t }, ...rows,
      ...(arr.layout().sizes ? [{ kind: 'item', id: 'size-back', label: 'Put the sizes back', hint: 'as this layout comes', ...t,
        run: () => { arr.keepSizes(null); const v = menuView(); v.refresh(); v.focusRow('layout-keep'); } }] : [])];
  }
  async function applyLayoutPreset(id) {
    if (!canChangeLayout()) return false;
    const doc = layoutDoc();
    const cur = (doc.get?.() || {}).kiosk || {};
    const mods = arr.profile()?.modules || [];
    const next = withPreset(cur.layout, id, mods, { spareOk: (m) => getManifest(m.type)?.mount !== 'ambient' });
    layoutOpen = false;
    // (2026-10-04: NO BASE NEEDED HERE, checked -- read above and written below with nothing waited on between, so
    // a change already heard is in `cur`; one not yet heard is the server's refusal, merged by the doc itself
    // (doc_merge.js `mergeSettingsDoc`). kiosk_test's "last writers" section proves the first.)
    // Told FIRST: the 09-12 watch hears this write synchronously, and must not reload for a change this
    // file is about to apply in place.
    expectLayoutSig = JSON.stringify(next);
    doc.set({ kiosk: { ...cur, layout: next } });
    try {
      if (useDashboard && dash) {
        await doc.flush?.().catch?.(() => {});
        await swapDashboard(profileId, { remember: false });
      } else {
        arr.resolve(next);
        await applyModules();
      }
    } catch (err) { console.error('kiosk: rearranging', err); }
    try { if (menu.isOpen()) { menu.refresh(); menu.focusRow('layout-pick'); } } catch { /* the menu may be gone */ }
    refreshViews();
    renderMods();
    return true;
  }

  const SCREEN_FIELDS = () => [
    // COLOURS. Themes are already per-screen (`theme.js`, DECISIONS.md) and the kiosk already
    // applies one — there was simply no way to change it from the screen it applies to.
    // `essential`, because on a bedside screen this is a legibility control, not decoration:
    // it is the row somebody reaches for when the person in front of it cannot read what is
    // there.
    // (2026-10-03: its list -- every theme a tile in its own colours, choice_picker.js -- is what the Settings
    // panel's old Theme page drew, so that page is now this row's own list: the guide's 'sc-theme' opens it.)
    // (themes, 2026-10-06: called "Theme" now, on the Theme tab; its list is the theme gallery - a still of every
    // theme, the holidays included, with search, order and filters - and the Themes panel shows the same list.)
    // (2026-10-07: the default is "Best for this device", theme_default.js; the row under this one says what it
    // picked here and why.)
    { key: 'theme', label: 'Theme', kind: 'choice', level: 'essential',
      default: DEVICE_THEME,
      options: themeOptions(),
      // (row 2.164, PERSON FIRST) when the person this screen is for has chosen, a pick here does not show; said so.
      status: (() => { try { return personLookNote('theme'); } catch { return undefined; } })() },
    // *** HOW MUCH THIS MENU SHOWS — the switch, and its escape, in the same commit. ***
    //
    // The comment above `complexity` said this had no control ON PURPOSE: "a level that hides
    // settings can hide the setting that changes the level, and that door only locks once
    // somebody can close it. The escape gets built in the same commit as the switch, never
    // after." That constraint is met here rather than waived — the field is declared at
    // `essential`, the most permissive level, so it shows at EVERY level including the one
    // that hides everything else. There is no setting of it that can hide it.
    { key: 'complexity', label: 'How much this menu shows', kind: 'choice', level: 'essential',
      default: 'standard',
      options: [
        { value: 'essential', label: 'Just the essentials' },
        { value: 'standard', label: 'The usual' },
        { value: 'advanced', label: 'Everything' },
      ] },
    // SEARCH THE SETTINGS (row 2.94, 2026-10-17; settings.js "SEARCH"). Above the tabs, beside the level row. Not kept:
    // a search is this visit's. AT "THE USUAL" AND UP, NOT "JUST THE ESSENTIALS", argued: typing needs a keyboard, and
    // "Just the essentials" is the level a person stepping with one switch is most likely to be on - there the row is
    // a stop on every lap that does nothing for them. FOR showing it there too: it is the way to a hidden setting.
    // AGAINST, and it decides it: from "Just the essentials" the level row above it is that way already (one press).
    { key: 'menuSearch', label: 'Search the settings', kind: 'text', level: 'standard', default: '',
      note: 'Type a word, like “volume” or “theme”. Every setting with it is listed, even ones this menu’s level hides.' },
    // BURN-IN PROTECTION (MIKE_CHANGE_LIST.md 2.18), off by default. Always-on dashboards
    // burn in on OLED — most tablets and phones, not the LCD this has mostly been tested on,
    // which is exactly why it was invisible so far. `standard`, not `essential`: unlike theme
    // and complexity this is not a legibility or escape-hatch control, it is a preference, and
    // it should not crowd the row somebody reaches for on a screen they cannot read.
    //
    // Deliberately two options, not three. A third, content-HIDING screensaver was considered
    // and left out on purpose — hiding everything is a state only an input can leave, and
    // the person it was first built for cannot give one. `dim` and `drift` both keep every pixel of content on screen
    // the whole time, so neither is a gate anybody could get stuck behind. See the DECIDE row
    // for whether a hide mode is ever wanted, for a screen where someone genuinely can dismiss
    // it themselves.
    { key: 'burnIn', label: 'Screen burn-in protection', kind: 'choice', level: 'standard',
      default: 'off',
      options: [
        { value: 'off', label: 'Off' },
        { value: 'dim', label: 'Dim after 10 minutes idle' },
        { value: 'drift', label: 'Slowly shift the picture when idle (for OLED screens)' },
      ] },
    // QUIET HOURS (2026-11-07, readiness plan problem 6; quiet_hours.js argues every row): off by default, the screen's.
    // Not on an embed: it dims and caps the whole screen, which an embed does not own.
    ...(realRow ? QUIET_FIELDS.map((f) => ({ ...f, ...(f.options ? { options: f.options.map((o) => ({ ...o })) } : {}) })) : []),
    // Mike, 2026-09-23: "I would make the backgrounds transparent/translucent wherever
    // possible." `standard`, not `essential`, matching `burnIn` above -- a preference, not a
    // legibility escape hatch. (2026-10-07: the default is `clear`, PANEL_SURFACE_DEFAULT, argued there.)
    { key: 'panelSurface', label: 'Panel backgrounds', kind: 'choice', level: 'standard',
      default: PANEL_SURFACE_DEFAULT,
      // Where the value is from (row 2.169, panelSurfaceNote).
      status: (() => { try { return panelSurfaceNote(); } catch { return undefined; } })(),
      options: [
        { value: 'solid', label: 'Solid' },
        { value: 'veil', label: 'See-through' },
        { value: 'clear', label: 'Fully clear' },
      ] },
    // SEASONS AND THE SKY (2026-10-05; sky.js argues both defaults). Each row only where it changes something
    // anybody can see -- a row tuning a thing that is off is a stop on the switch walk for nothing: "Holiday
    // looks" while the Colours follow the seasons, "Wallpaper follows the sky outside" while the scene showing
    // answers to the weather or the time of day (seasons.js SCENE_SKY). So on any other theme the menu's rows
    // are exactly what they were.
    // (seasons, 2026-10-05) "Holiday looks" is now one row per holiday (sky.js HOLIDAY_FIELDS argues the eleven
    // stops), each naming its next dates ("Halloween look, Oct 25 to Oct 31"). A screen that saved the old
    // single "Off" shows them all off.
    // (2026-11-07, row 2.241) ...and now ONE row, "Holiday looks", a list of ticks (screenItems' 'holiday-looks' and
    // `holidayLooksPage`): Mike, "Kind of like how you filter in Excel". The keys and what they hold are unchanged.
    ...(sceneTakesSky(paintedTheme(shownTheme()).scene) ? [{ ...SKY_FIELD, options: SKY_FIELD.options.map((o) => ({ ...o })) }] : []),
    // (row 2.781) This theme's own rain and snow, and the snow on Winter's and Christmas's ground.
    ...sceneWeatherFields(paintedTheme(shownTheme())?.scene, settings.get()?.[SKY_FOLLOW_KEY]),
    // (2026-11-28, row 2.361) "After dark, change the theme to": on every theme, since it is the one way the time of day
    // reaches a theme with no scene. Off by default (sky.js argues it).
    { ...NIGHT_THEME_FIELD, options: NIGHT_THEME_FIELD.options.map((o) => ({ ...o })) },
    themeAutoField(),
    // (2026-11-02) "Moving theme scene": only while the theme on screen has a scene to move.
    ...(paintedTheme(shownTheme())?.scene ? [{ ...SCENE_MOTION_FIELD, options: SCENE_MOTION_FIELD.options.map((o) => ({ ...o })) }] : []),
    // (2026-11-03) The village's look and people: only while the village is the scene on screen.
    ...(paintedTheme(shownTheme())?.scene === 'medieval' ? [{ ...VILLAGE_LOOK_FIELD, options: VILLAGE_LOOK_FIELD.options.map((o) => ({ ...o })) },
      { ...VILLAGE_PEOPLE_FIELD }] : []),
    // Space between panels (2026-10-02 evening): none by default, so four up is four quarters.
    { ...PANEL_GAP_FIELD, options: PANEL_GAP_FIELD.options.map((o) => ({ ...o })) },
    { ...PANEL_LINES_FIELD },
    { ...FIT_FIELD },   // (fit_box.js) a panel a little too tall is drawn a little smaller
    // panel ring (2026-10-09; panel_ring.js argues it): "Show which panel is selected" -- always, for a while after a
    // press (the default), or never. Beside "Space between panels": both are about how the panels are framed. The
    // SCREEN's, as "Grow the panel the cursor is on" is: what a room's screen shows is the place's to choose.
    { ...PANEL_RING_FIELD, options: PANEL_RING_FIELD.options.map((o) => ({ ...o })) },
    // (row 2.191, Mike 2026-11-02) The corner buttons retire to the bar; a screen may still have them.
    { ...PANEL_CORNERS_FIELD, default: !!panelCornersDefault },
    // Do not disturb's frame (note HI 2, dnd.js): on by default, so DND is obvious; the screen's to turn off.
    ...(realRow ? DND_FIELDS.map((f) => ({ ...f, ...(f.kind === 'picture' ? { sources: listedSources(screenPersonNow()) } : {}) })) : []),
    // "Show a small clock" (2026-10-03; arrangement.js SMALL_CLOCK_FIELD argues it): off or a corner. Only where
    // it can act (`canOverlayHere`: Home, or a screen whose arrangement this menu may change).
    ...(hostHandles('smallclock') || canAddHere() ? [{ ...SMALL_CLOCK_FIELD, options: SMALL_CLOCK_FIELD.options.map((o) => ({ ...o })) }, { ...CLOCK_GAMES_FIELD }] : []),
    // 2026-10-02 (room_lod.js): how much detail 3D rooms draw on THIS device -- measured, or chosen by somebody
    // who knows better (a fast Pi 5, a slow laptop on battery). `advanced`, as room_lod.js declares it.
    { ...DETAIL_FIELD },
    // HOW LONG TO HOLD A SWITCH FOR THE PLAIN BAR (Stage 3b; only where there is a plain bar -- the
    // dashboard path). Design's 1.5 s, settable 1-3 s (Rule 1: a setting, not a constant). `essential`:
    // like the complexity row, it is part of the way OUT, and a way out that a level can hide is not one.
    ...(useDashboard ? [{ key: 'plainBarHoldMs', label: 'Hold a switch this long for the plain bar',
      kind: 'choice', level: 'essential', default: PLAIN_BAR_HOLD_DEFAULT_MS,
      options: [1000, 1500, 2000, 2500, 3000].map((ms) => ({ value: ms, label: `${ms / 1000} seconds` })) }] : []),
    // bar toggle (2026-10-06; bar_toggle.js argues both rows and why there are two). The SCREEN's, beside the hold row:
    // they are about the keys and the hands in front of this device, the same reason that row is the screen's.
    // First under "The bar", so the old bar is easy to get back (Mike, 2027-01-01: "leave an option to switch between the old version for now").
    { ...BAR_TABS_FIELD, default: !!barTabsDefault },
    ...(barTabsNow().on ? [{ ...BAR_LINE_FIELD, options: BAR_LINE_FIELD.options.map((o) => ({ ...o })) }] : []),
    { ...BAR_LOOK_FIELD, options: BAR_LOOK_FIELD.options.map((o) => ({ ...o })) },
    { ...BAR_PIN_FIELD },
    { ...BAR_QUIET_FIELD, options: BAR_QUIET_FIELD.options.map((o) => ({ ...o })) },
    { ...BAR_SELF_FIELD, options: BAR_SELF_FIELD.options.map((o) => ({ ...o })) },
    // (row 2.191) "Arrange buttons on the bar": folded behind "Arrange ▸" (default) or always shown.
    ...(barTabsNow().on ? [] : [{ ...ARRANGE_OPEN_FIELD, default: !!arrangeOpenDefault }]),      // with tabs there is nothing folded
    BAR_PERSON_FIELD,   // (ruling 34) the person button on the bar
    // (Mike, 2026-11-08: "I need a way to resize the transport bar. It looks very small on the TV.") The SCREEN's, like
    // the other bar rows: a TV across a room and a monitor at arm's length want different sizes. Normal by default.
    BAR_SIZE_FIELD,
    // bar while playing (row 2.65; bar_toggle.js argues the default): the screen's too, for the same reason.
    { ...BAR_PLAY_FIELD, options: BAR_PLAY_FIELD.options.map((o) => ({ ...o })) },
    // play on (row 2.68; speakers.js argues the rows): where this screen's music goes. Its first choice is the computer's
    // own default speaker, so nothing needs setting up; the choices are read fresh each time the menu draws.
    ...speakerFields(),
    ...lightFields(cueLights, thingName),   // (2026-12-27) real lights, only where this screen has some
    // which microphone (2026-10-26): offered once this computer has two or more named ones (mic_choice.js micField).
    ...(micField() ? [micField()] : []),
    // Hide = mute (ad7dc49): how long the "hidden panel: keep playing / mute / pause?" card waits.
    HIDE_ASK_TIMEOUT_FIELD,
    // STEP 6 STAGE 4: which way a real screen is put together (`dashboardPathFor`). `advanced`: it is a
    // switch for whoever is testing the change, not something a person sets up a screen with. Picking
    // the other one restarts the screen (the path watch), because the two build different things.
    ...(realRow ? [{ key: DASHBOARD_MODULE_KEY,
      label: 'Put this screen together as one dashboard (new, being tested; restarts the screen)',
      kind: 'toggle', level: 'advanced', default: !!dashboardDefault, onLabel: 'Yes', offLabel: 'No' }] : []),
    // ROW 2.34: whether Home's picker offers the ready-made dashboards (dashboards.js argues the default).
    ...(realRow ? [{ ...DASHBOARD_OFFERS_FIELD }] : []),
    // ROW 2.88 (2026-10-15): a dashboard by its bare name - a setting, on by default (dashboards.js).
    ...(realRow ? [{ ...DASHBOARD_BARE_FIELD }] : []),
    // ROW 2.38: how long the dashboards tray waits between presses, and how many levels of a dashboard
    // shown inside a dashboard move live. Both argued in dashboard_nest.js; both the SCREEN's (the
    // device pays for live levels; the tray belongs to this screen's bar).
    ...(realRow ? [{ ...TRAY_OPEN_FIELD }, { ...NEST_LIVE_DEPTH_FIELD }] : []),
    // ROW 2.38, the map editor: how long the edit windows wait with nobody pressing (dashboard_nest.js).
    { ...EDIT_IDLE_FIELD },
    // (2026-11-26, Mike: "Please make them a setting.") How far Edit's keys move and size the chosen thing.
    ...EDIT_STEP_FIELDS.map((f) => ({ ...f, options: f.options.map((o) => ({ ...o })) })),
    // 2026-10-02 (call_notice.js): a call to this screen when it has no Call panel - a notice to answer or
    // decline (the default), or no ring here at all. The SCREEN's: it is about this room (a bedroom screen
    // that should not ring at night, a hallway one that should), not the person, who rings on every screen.
    // Not on an embed (an embed never has the drive socket a call arrives on).
    ...(realRow ? [{ ...CALL_NOTICE_FIELD }] : []),
    // call loadouts (2026-10-09; call_loadouts.js argues both): what that call opens as - video, audio only, or
    // either with a talk board - and captions of the person on it. The SCREEN's, beside the row above, for its
    // reason: a bedside screen with a board and a hallway screen without one are different rooms.
    ...(realRow ? [{ ...CALL_OPENS_FIELD, options: CALL_OPENS_FIELD.options.map((o) => ({ ...o })) },
      ownHere(CALL_CAPTIONS_FIELD, 'Captions on calls, only on this screen', { ...callRowDecided('in') }),
      // row 2.144 (2026-10-28): subtitles a caller made of their own voice - theirs by default (Mike's rule).
      { ...CALL_THEIR_CAPTIONS_FIELD, options: CALL_THEIR_CAPTIONS_FIELD.options.map((o) => ({ ...o })) },
      // row 2.144 step 2 (2026-10-31): subtitles of what is said HERE, sent to the person on the call.
      ownHere(CALL_OWN_CAPTIONS_FIELD, 'Send subtitles of what is said here, only on this screen', { ...callRowDecided('out') })] : []),
    // 2026-10-04 (version_watch.js argues it; since 2026-12-31 a screen that never chose goes by the account): this screen restarts itself once
    // for a new version of the site, only when nothing is going on. The SCREEN's: it is about this device and its room. Not on an
    // embed (an embed never reloads the page it sits on).
    ...(realRow ? [{ ...PICK_UP_FIELD }, { ...RELOAD_CHIP_FIELD }] : []),
    // watching along (row 2.79; play_sync.js argues both): whether people who may see this screen can play the same
    // YouTube video - and since 2026-10-12 see the same picture - in step on their own computer, and how often it says
    // where it is while they do. The SCREEN's: it is about what this room is watching. Not on an embed (no drive socket
    // there). photos in step: which one they see when a video and a slideshow both play (FOLLOW_MAIN_FIELD, 'advanced'
    // like the heartbeat, so the one-switch lap is unchanged).
    ...(realRow ? [{ ...FOLLOW_FIELD }, { ...FOLLOW_BEAT_FIELD, options: FOLLOW_BEAT_FIELD.options.map((o) => ({ ...o })) },
      { ...FOLLOW_MAIN_FIELD, options: FOLLOW_MAIN_FIELD.options.map((o) => ({ ...o })) }] : []),
  ];

  // *** THE SCREEN'S SOUND (2026-09-30). *** The master as master_volume.js declares it (Volume is
  // `essential`: on a patient screen it is the one sound control), then the mixer. THE MIXER'S ROWS ARE
  // ALL SHOWN AT "EVERYTHING" (advanced) HERE, though mixer.js declares the faders `standard`. Argued:
  //   * FOR standard (mixer.js's reading): a caregiver who wants the game beeps quieter should not have
  //     to know a menu has levels.
  //   * AGAINST, and it wins for now: five faders on "The usual" is five more stops on a one-switch walk
  //     through the menu every time, for a control set once; the master is already there for "too loud";
  //     and the mix is new today, unheard on a real screen. Moving the faders back to `standard` is one
  //     line here once somebody has used them. On Mike's list.
  const SOUND_FIELDS = () => [
    ...MASTER_FIELDS,
    { ...GAME_MUSIC_SITE_FIELD, options: GAME_MUSIC_SITE_FIELD.options.map((o) => ({ ...o })) },
    { ...PRESS_SOUND_FIELD },                    // off to begin with (press_feel.js argues it)
    { ...MUTE_ALARMS_FIELD },                    // what the bar's Mute leaves sounding (audio_bus.js argues it)
    ...MIXER_FIELDS.map((f) => ({ ...f, level: 'advanced' })),
    // the hear half of mirroring (2026-10-12; call_sound.js argues both): during a call, other sound pauses, or
    // plays quietly under the voices while somebody watches along (the default), or always; and how quiet. Not on
    // an embed: there is no drive socket there, so nobody can watch along and no call reaches it.
    ...(realRow ? CALL_SOUND_FIELDS.map((f) => ({ ...f, options: f.options.map((o) => ({ ...o })) })) : []),
  ];
  // *** MOVEMENT AND FLASHING (2026-09-30): zoom on focus (row 2.37 item 6) and the flash limit (rows
  // 2.43/2.48), under their own heading after the screen's rows and before Sound. *** Argued:
  //   * WHY TOGETHER: both are about what moves or changes on this screen, and the person looking for
  //     "things flash" is the person who also wants to know whether things grow when focused.
  //   * WHY THE SCREEN'S ROW, not the person's: a screen in a room is seen by everybody in it, so the
  //     limit belongs to the place (flashLimitFrom also reads the person's row, and the stricter of the
  //     two wins - a person's own lower choice still protects them on any screen). AGAINST: somebody
  //     who needs 1 a second has to set it on each screen they use. On Mike's list.
  //   * WHY `standard` (as both files declare it), not `essential`: neither is a way out or a legibility
  //     control, and "Just the essentials" is kept to those. (8a89e31: the flash limit defaults to NO
  //     limit; the row shows what the starting-defaults layer set -- a screen whose photosensitivity box
  //     set 3 reads 3 here -- via `flashLimitFieldWith`.)
  //   * Faces moving (ba4d79d) sits with them: it is the same question, what moves on this screen.
  //   * Other people's own avatars (OTHERS_AVATAR_FIELDS, 2026-10-02) sit with faces moving: the screen's
  //     copy is offered only where it has one (`ownHere`); "no" in either is no (avatar_display.js argues it).
  //   * "Warn before games that can flash" (row 2.124, 2026-10-25) sits under the flash limit: the same question, and
  //     the note is how somebody who never opened this tab learns the limit is there (flash_warning.js argues it).
  const MOTION_FIELDS = () => [ZOOM_FOCUS_FIELD, flashLimitFieldWith(startingLayer()), FLASH_WARNING_FIELD, PRESS_MOVE_FIELD, AVATAR_MOTION_FIELD,
    ...OTHERS_AVATAR_FIELDS.map((f) => ownHere(f, `${f.label}, only on this screen`, { onLabel: 'As the person chose' }))];

  // *** ONE SETTING, THE PERSON'S, AND A SCREEN'S OWN ONLY WHERE IT HAS ONE (row 2.913, 2026-12-31). *** Mike: "it's like too
  // much in some spots", and set things for the account, not screen by screen. Five settings were in the menu twice, on the
  // screen and on the person, with nearly the same words, and which one won was different for each. Now the person's row is
  // the setting. The screen's copy ("..., only on this screen") is offered at Everything, or wherever this screen already has a
  // choice of its own, so nothing somebody set is out of sight. THE RULE: "no", or the stricter choice, on a screen
  // holds on that screen; but captions somebody READS on a call follow the person, who may need them. A screen with nobody to follow has only its own row, under its own old name.
  // A choice row gets "As the person chose" first, stored as '': without it a screen given a choice could not give it up.
  function ownHere(f, label, over = {}) {
    const copy = { ...f, ...(f.options ? { options: f.options.map((o) => ({ ...o })) } : {}) };
    if (!menuPerson()?.set) return copy;
    const raw = (settings.get() || {})[f.key];
    const options = copy.options;
    const has = options ? options.some((o) => o.value === raw) : raw === false;
    return { ...copy, ...over, label, level: has ? f.level : 'advanced',
      ...(options ? { default: '', options: [{ value: '', label: 'As the person chose' }, ...options] } : {}) };
  }

  // THE ROOM ON THIS SCREEN, if any: the focused panel when it is a room, else the first room mounted.
  // Only a MOUNTED room -- its reactions editor opens inside it, so a room that is not on the screen
  // has nowhere to open one.
  function roomRec() {
    const f = focusedRec();
    if (f?.type === 'room') return f;
    return [arr.stageRec(), ...(arr.slotRecs || []), ...(arr.placedRecs || [])].find((r) => r?.type === 'room') || null;
  }
  // THE BAR ON THE ROOM'S LOW CABINET (room_bar.js): offered only where it can happen -- a real screen's
  // dashboard whose room has an object that holds the bar (its placed bar is the one that moves).
  function barCanSitOnCabinet() {
    if (!useDashboard || embedded || !dash) return false;
    try { return !!dash.impl.canHoldBar?.(); } catch { return false; }
  }
  // "Moving materials…" (Mike, 2027-01-01): how each is made, in the picture of boxes and wires, with what it makes beside it. Loaded when it is opened.
  async function openMoving() {
    try { menu.close(); } catch { /* already closed */ }
    try {
      const { openGraph } = await import('./node_graph.js'); if (torn) return;
      const picture = (el, of) => { const p = createPaints({ flashLimit: flashLimitNow, still: askCalm }); p.put(el, { kind: 'shader', of }); return () => p.destroy(); };
      openGraph(kioskEl, { ...movingBook({ keep: (map) => settings.set({ [MINE_KEY]: map }), picture }), backTo: 'Done', open: dndMovingOf(settings.get() || {}, artThemeId || 'default') });
    } catch (err) { console.error('kiosk: moving materials', err); }
  }
  // "Room reactions…": the room's own editor (room_notify_editor.js), opened in THAT room -- addressed to
  // its instance (bus.js `instanceTopic`), so a screen with two rooms opens one. The menu closes first:
  // the editor is in the room, under where the menu was.
  function openRoomReactions() {
    const rec = roomRec();
    if (!rec) return;
    try { menu.close(); } catch { /* already closed */ }
    const topic = typeof bus.instanceTopic === 'function' ? bus.instanceTopic(rec.id, 'room/reactions') : 'room/reactions';
    bus.publish(topic, { from: 'menu' });
  }

  // *** THE SAME SETTING, ONE LEVEL MORE SPECIFIC. *** Mike, 2026-09-23, on the screen-wide
  // version above: "You should be able to change it at different levels like if you only want
  // it for certain modules." This is the instance level of the inheritance chain this file's
  // own `fields()` comment already names (instance, module, screen, device, person, account) —
  // Slice 2 there writes screen settings to the instance for the SAME reason this does: it is
  // the most specific level, so it is correct under any chain order that ever gets built.
  // `'default'` (inherit whatever the screen says) keeps a freshly placed panel unchanged from
  // today until somebody opens ITS OWN settings and picks something else — the per-instance row
  // never overrides anything silently. Written into the panel's own state row (the same one its
  // own declared settings live in) under this reserved key; a module never reads it and never
  // declares a field by this name, so there is nothing for it to collide with.
  // `instancePanelSurface`, not `panelSurface` -- `screenItems()` and `fields()` are combined
  // into ONE flat menu by the settings shell, so the two would collide on the SAME item id
  // (`set:panelSurface`) and the screen-level row would become unreachable. Different key,
  // same reserved-namespace idea: still nothing a module ever declares or reads.
  // *** QUICK SWAP (row 2.109, Mike 2026-10-18). *** "It would also be nice to set up modules as quick swap modules that
  // can have a button or shortcut to quickly swap between two modules on a dashboard." A panel's "Quick swap with" names
  // its other module; "⇄ Swap" on the bar, a bound switch or key (actions.js `menu/quick-swap`) or "quick swap" said aloud
  // flips the panel between its own module and that one. The pair is kept on the DASHBOARD (`quickSwaps: { panelId:
  // type }`), not the panel's row: a switched panel reads another row, and the pair must be the same either way. A swap
  // is a switch like any other: shown at once, kept when the dashboard is saved (paintSave).
  const QUICK_SWAP_KEY = 'quickSwaps';
  const QUICK_SWAP_FIELD_KEY = 'quickSwapWith';
  const quickSwapOptions = () => (MODULE_CATALOG || [])
    // In alpha (alpha.js): only for a login that is shown those, or where it is already a panel's pair.
    .filter((c) => c && c.type && getManifest(c.type) && c.type !== 'library'
      && (isOffered(c.type) || Object.values(quickSwaps()).includes(c.type)))
    .map((c) => ({ value: c.type, label: c.title || getManifest(c.type)?.title || c.type }))
    .sort((a, b) => a.label.localeCompare(b.label));
  function quickSwaps() { try { const q = (layoutDoc().get?.() || {})[QUICK_SWAP_KEY]; return q && typeof q === 'object' && !Array.isArray(q) ? q : {}; } catch { return {}; } }
  const quickSwapFor = (id) => (id && typeof quickSwaps()[id] === 'string' ? quickSwaps()[id] : '');
  function setQuickSwap(id, type) {
    if (!id) return;
    const next = { ...quickSwaps() };
    if (type) next[id] = String(type); else delete next[id];
    try { layoutDoc().set?.({ [QUICK_SWAP_KEY]: next }); } catch (err) { console.error('kiosk: quick swap', err); }
    try { paintSwap(); renderMods(); } catch { /* not drawn yet */ }   // renderMods: the panel's own swap button too
  }
  /** Swap panel `id` (else the selected one) between its own module and its quick-swap partner. */
  async function quickSwap(id = null) {
    let rec = null;
    try { rec = id ? (menuPanelRecs().find((r) => r.id === id) || null) : focusedRec(); } catch { rec = null; }
    if (!rec) return false;
    const partner = quickSwapFor(rec.id);
    if (!partner) { try { sayNote(`${rec.title || rec.type} has no quick swap. Choose one in its settings: Quick swap with.`); } catch { /* said nothing */ } return false; }
    // Between what the panel is SAVED as (a saved switch, else its own module) and its partner.
    const base = arr.baseTypeOf?.(rec.id) || rec.type;
    const home = arr.savedTypeOf?.(rec.id) || base;
    let to = rec.type === partner ? home : partner;
    if (to === rec.type) to = base;
    const ok = await doSwitch(rec.id, to);
    try { paintSwap(); paintSave(); paintNotifySpace(); } catch { /* not drawn yet */ }
    return ok;
  }
  // *** THE NOTIFICATIONS SPACE (chat note HK 2 c, 2026-12-01; Mike, row 2.387: "You could select the module you want
  // notifications to switch out with and then click the set notifications button. Then when you get a notification, it
  // replaces whatever is in that space."). *** Kept on the DASHBOARD (`notifySpace: panelId`), like the quick-swap pairs:
  // it is about this arrangement, not a panel's row. Used only by a person who chose "In a space on the dashboard"
  // (notify.js `showOf`); for them, while something waits, that panel becomes the Notifications module through the
  // stall switch's own transient swap (never saved), and goes back by itself when nothing does. Pressed on the panel that
  // already is the space, it stops being it. A dashboard with none picked: the pop-up (notify_host.js).
  const NOTIFY_SPACE_KEY = 'notifySpace';
  const notifySpaceChosen = () => { try { const v = (layoutDoc().get?.() || {})[NOTIFY_SPACE_KEY]; return typeof v === 'string' && v && arr.recFor?.(v) ? v : ''; } catch { return ''; } };
  // *** THE USUAL SPACE (Mike, 2026-12-13: "There should be somewhere notifications default to on every dashboard. In case
  // you want them set in dashboard, but forget to set up where on a dashboard. Maybe just make it the first square from
  // the top left."). *** A dashboard with no space picked uses the grid panel nearest the top-left corner: the highest,
  // then the leftest (panels whose tops are within NOTIFY_ROW_PX count as one row). Overlays (the corner clock) and
  // panels placed in a room are never it: only the grid's. ONE PANEL ON THE DASHBOARD: no usual space, the pop-up as
  // before. Argued: FOR the panel, the rule is the same everywhere. AGAINST, and it decides it: the only panel is the
  // whole screen (a video, the photos), and swapping it out for a notice is heavier than a pop-up over it; a person who
  // wants that picks it with Set notifications. Picked by hand, a space always wins.
  const NOTIFY_ROW_PX = 8;
  function notifySpaceUsual() {
    let recs = [];
    try { recs = (arr.slotRecs || []).filter((r) => r && r.id && arr.recFor?.(r.id)); } catch { recs = []; }
    if (recs.length < 2) return '';
    const where = (r) => { try { const b = r.el?.getBoundingClientRect?.(); return b && (b.width || b.height) ? b : null; } catch { return null; } };
    const measured = recs.map((r) => ({ r, b: where(r) })).filter((x) => x.b);
    if (measured.length < recs.length) return recs[0].id;   // not laid out yet: the grid's first panel
    measured.sort((a, b) => (Math.abs(a.b.top - b.b.top) > NOTIFY_ROW_PX ? a.b.top - b.b.top : a.b.left - b.b.left));
    return measured[0].r.id;
  }
  const notifySpaceId = () => notifySpaceChosen() || notifySpaceUsual();
  let notifySwapped = '';          // the panel the Notifications module is standing in for right now
  async function setNotifySpace(id = null) {
    let rec = null;
    try { rec = id ? (menuPanelRecs().find((r) => r.id === id) || null) : focusedRec(); } catch { rec = null; }
    if (!rec) { try { sayNote('Pick a panel first, then press Set notifications.'); } catch { /* said nothing */ } return false; }
    const was = notifySpaceChosen();
    const next = was === rec.id ? '' : rec.id;
    if (notifySwapped && notifySwapped !== next) await notifySpaceShow(0);   // the old space goes back first
    try { layoutDoc().set?.({ [NOTIFY_SPACE_KEY]: next }); } catch (err) { console.error('kiosk: notifications space', err); return false; }
    // (row 2.590) The PANEL, not the module in it: the module can change, the place does not.
    try { sayNote(next ? `Notifications will show in this panel (now ${rec.title || rec.type}) when they come.` : `This panel (now ${rec.title || rec.type}) is no longer where notifications show.`); }
    catch { /* said nothing */ }
    try { paintNotifySpace(); notifyHost?.paint(); } catch { /* not drawn yet */ }
    return true;
  }
  // The screen's notify host says how many wait for the space after each paint: swap it in, or put the panel back.
  async function notifySpaceShow(count) {
    const id = notifySpaceId() || notifySwapped;
    if (torn || !id) return;
    if (count > 0 && !notifySwapped) {
      if (!getManifest('notifications') || !arr.recFor(id)) return;
      notifySwapped = id;
      let ok = false;
      try { ok = await swapPanel(id, 'notifications', { stateKey: `${id}--notify`.slice(0, 64) }); } catch (err) { console.error('kiosk: notifications in the space', err); }
      if (!ok) notifySwapped = '';
    } else if (count === 0 && notifySwapped) {
      const back = notifySwapped;
      notifySwapped = '';
      // Only when the Notifications module is still what stands there (the arrangement may have been rebuilt).
      if (arr.recFor(back)?.type === 'notifications') { try { await remountPanel(back); } catch (err) { console.error('kiosk: the space back', err); } }
    }
  }
  function notifySpaceState() {
    let rec = null;
    try { rec = focusedRec(); } catch { rec = null; }
    const sid = notifySpaceChosen();
    const on = !!rec && (rec.id === sid || (!!sid && rec.id === notifySwapped));
    const usual = !sid && !!rec && rec.id === notifySpaceUsual();
    return { can: !!rec, on, title: !rec ? 'no panel is picked'
      : on ? `notifications show in this panel (now ${rec.title || rec.type}); press to stop`
        : usual ? `notifications show in this panel (now ${rec.title || rec.type}; the usual place: the top-left panel); press to keep them here`
        : `show notifications in this panel (now ${rec.title || rec.type}), for people who chose “In a space on the dashboard”` };
  }
  function paintNotifySpace() {
    const s = notifySpaceState();
    paintNotifySpaceBtn(controlsEl?.querySelector?.('[data-act="notifyspace"]'), s);
    if (useDashboard) { try { bus.publish(SHELL_STATE, { notifySpace: s }); } catch { /* not load-bearing */ } }
  }
  // What ⇄ Swap can do now, for both bars (transport_bar.js `paintSwap`; a placed bar hears it on SHELL_STATE `swap`).
  function swapState() {
    let rec = null;
    try { rec = focusedRec(); } catch { rec = null; }
    const partner = rec ? quickSwapFor(rec.id) : '';
    const name = (t) => getManifest(t)?.title || t;
    return { can: !!partner, title: !rec ? 'no panel is picked'
      : !partner ? `${rec.title || rec.type} has no quick swap (set it in its settings: Quick swap with)`
        : `swap ${rec.title || rec.type} with ${name(rec.type === partner ? (arr.savedTypeOf?.(rec.id) || arr.baseTypeOf?.(rec.id) || rec.type) : partner)}` };
  }
  function paintSwap() {
    const s = swapState();
    paintSwapBtn(controlsEl?.querySelector?.('[data-act="swap"]'), s);
    if (useDashboard) { try { bus.publish(SHELL_STATE, { swap: s }); } catch { /* not load-bearing */ } }
  }
  // (row 2.878) Somebody's drawings, for "Which drawing": looked for when that row is shown, and again when "One of your drawings" is picked.
  let drawingBook = null, drawingBookRead = false, drawingWhy = '';
  function myDrawings() {
    if (!drawingBook) { drawingBook = stateFor(DRAWING_BOOK); const mine = drawingBook; Promise.resolve(mine.load?.()).catch(() => {}).then(() => { if (drawingBook === mine) { drawingBookRead = true; menuAgain(); try { const a = arr.editing?.(); if (a?.id === ROOM_PANEL_ID) arr.editSelect(a.target || null); } catch { /* not being edited */ } } }); }
    return drawingBookRead ? drawingsIn(drawingBook.get()) : null;
  }
  function dropDrawings() { try { drawingBook?.destroy?.(); } catch { /* gone */ } drawingBook = null; drawingBookRead = false; }
  function behindRows(rec) {
    const row = rec?.state?.get?.() || {}, kind = row[BEHIND.kind];
    let contrast = false; try { contrast = contrastFirst(); } catch { /* not yet */ }
    let base = ''; try { base = shownPanelSurface(settings.get()); } catch { /* not yet */ }
    const own = row.instancePanelSurface, solid = (['solid', 'veil', 'clear'].includes(own) ? own : base) === 'solid';
    const rows = behindFields(row, { mine: kind === 'drawing' ? myDrawings() : null, solid, contrast });
    if (drawingWhy && kind === 'drawing') rows.at(-1).status = drawingWhy;
    return rows;
  }
  // ...and behind the whole dashboard (place_paint.js), on the background's card in edit mode and on the ⚙ menu's Display tab.
  let placeKind = '', placeWhy = '';
  function placePaintRows(row) {
    const kind = row?.[BEHIND.kind] || ''; if (kind !== placeKind) { placeKind = kind; placeWhy = ''; if (kind === 'drawing') dropDrawings(); }
    let contrast = false, solid = false; try { contrast = contrastFirst(); solid = shownPanelSurface(settings.get()) === 'solid'; } catch { /* not yet */ }
    const rows = behindFields(row, { place: true, mine: kind === 'drawing' ? myDrawings() : null, solid, contrast });
    if (placeWhy && kind === 'drawing') rows.at(-1).status = placeWhy;
    return rows;
  }
  function pickPlacePaint(id) { const got = pickBehind(id, myDrawings(), { most: PAINT_DRAWING_MOST, where: 'a dashboard' }); placeWhy = got.why || ''; return got; }
  const PANEL_INSTANCE_FIELDS = (rec = null) => [
    // ADVANCED ("Everything"), argued: FOR standard, it is where Mike would look. AGAINST, and it decides it: every
    // panel's tab is walked one stop at a time by a switch user, and this is chosen once, by whoever sets the dashboard
    // up; "⇄ Swap" itself is on the bar at every level. [On Mike's list.]
    { key: QUICK_SWAP_FIELD_KEY, label: 'Quick swap with', kind: 'choice', level: 'advanced', default: '',
      options: [{ value: '', label: 'Nothing (no quick swap)' }, ...quickSwapOptions()],
      note: '“⇄ Swap” on the bar (or a switch, a key, or “quick swap” said aloud) flips this panel between its own module '
        + 'and this one. Save the dashboard to keep the one showing.' },
    panelThemeField(),
    { key: 'instancePanelSurface', label: 'This panel’s background', kind: 'choice', level: 'standard',
      default: 'default',
      options: [
        { value: 'default', label: 'Follow the main setting' },
        { value: 'solid', label: 'Solid' },
        { value: 'veil', label: 'See-through' },
        { value: 'clear', label: 'Fully clear' },
      ] },
    ...behindRows(rec),
    // A page that scrolls (row 2.127): offered only while the dashboard is laid out as one - elsewhere it would change
    // nothing, and a row that changes nothing is a stop on the switch walk for nothing.
    ...(isPagePreset(arr?.layout?.()?.preset) ? [PAGE_HEIGHT_FIELD] : []),
  ];

  // *** THE VOICE, IN THE MENU (2026-09-30, second wiring pass). *** The PERSON's settings, so they sit
  // under the who heading ("Setting up for ...") and write to that person's own row -- only when this
  // screen has one (a person, signed in, not an embed); a row that could save nowhere is not offered.
  //
  // THE ONE-SWITCH WALK, argued, because every row here is a stop on it:
  //   * "Just the essentials": NOTHING added. That level is the handful of rows that make a screen
  //     readable and get somebody out (colours, how much the menu shows, volume). These are set once,
  //     by whoever sets a person up, who can pick "The usual" for it. FOR putting Subtitles there: it
  //     is a legibility control, like Colours. It loses for now because it is also a mode that writes
  //     down a room; on Mike's list.
  //   * "The usual": THREE stops while everything is off -- Spoken commands, Subtitles, Amplify. A
  //     mode's own rows appear only while that mode is on (and a row that tunes something else that is
  //     off -- the wait for a command with the two-step path off, the question's wording with "did you
  //     mean" off, how long misses are kept with the list off -- only while that is on). A row tuning a
  //     thing that is off is a stop that changes nothing anybody can see.
  //   * "Everything": the same rule, plus each file's own advanced rows (wake phrases, grammar mode...).
  const VOICE_DEPENDS = {
    speechWindowMs: (r) => speechOptionsFrom(r).twoStep,
    // two-step: "Say it again?" opens a window, so it means nothing with the two-step path off; its line, only while it asks.
    speechRetries: (r) => speechOptionsFrom(r).twoStep,
    speechRetryLine: (r) => speechOptionsFrom(r).twoStep && speechOptionsFrom(r).retries > 0,
    speechNearMissLine: (r) => speechOptionsFrom(r).nearMiss,
    speechNearMissWindowMs: (r) => speechOptionsFrom(r).nearMiss,
    speechMissKeepDays: (r) => r.speechMissLog === true,
    // The ranked list's rows (rows 2.46/2.47): none for the browser's own; a computer's rows only while
    // a pass uses it; the third pass only after a second.
    speechPass2: (r) => !usesBrowser(r),
    speechPass3: (r) => !usesBrowser(r) && passUses(r).length > 1,
    speechRemote1Name: (r) => passUses(r).includes('remote1'),
    speechRemote1Url: (r) => passUses(r).includes('remote1'),
    speechRemote1Key: (r) => passUses(r).includes('remote1'),
    speechRemote2Name: (r) => passUses(r).includes('remote2'),
    speechRemote2Url: (r) => passUses(r).includes('remote2'),
    speechRemote2Key: (r) => passUses(r).includes('remote2'),
    speechLocalUrl: (r) => passUses(r).includes('local'),
    // The stand-in (speech_engines.js `fallback`) only exists while no pass is this computer's own speech program:
    // another computer first, or this person's own voice model in its place.
    speechFallback: (r) => !usesBrowser(r) && (!passUses(r).includes('local') || r.voiceModelOn === true),
    speechSureAt: (r) => !usesBrowser(r),
    speechWaitMs: (r) => !usesBrowser(r),
    speechEndMs: (r) => !usesBrowser(r),
    speechEars: (r) => !usesBrowser(r),
    speechQuietVoice: (r) => !usesBrowser(r) && r.speechEars !== 'room',
    // Which of this screen's own microphones hears speech: none of it applies with only a phone listening.
    speechMic: (r) => !usesBrowser(r) && r.speechEars !== 'phone',
    speechMicName: (r) => !usesBrowser(r) && r.speechEars !== 'phone' && ['chosen', 'both'].includes(r.speechMic),
  };
  const usesBrowser = (r) => speechSwitchFrom(r).engine === 'browser';
  // Every slot the person put in the list, with or without an address (so the address row can appear).
  function passUses(r) {
    if (usesBrowser(r)) return [];
    const list = [speechSwitchFrom(r).engine, r.speechPass2, r.speechPass3];
    return [...new Set(list.filter((s) => ['local', 'remote1', 'remote2'].includes(s)))];
  }
  function voiceStatusItem() {
    const r = menuPersonRow() || {};
    const browser = speechSwitchFrom(r).engine === 'browser';
    const row = (label, hint) => ({ kind: 'item', id: 'voice-status', page: MIC_PAGE, label, ...(hint ? { hint } : {}) });
    // What the ranked recogniser reports (rows 2.46/2.47): which engines answer, and where the sound goes.
    let st = null;
    try { st = speechRec?.status?.() || null; } catch { st = null; }
    const ready = (st?.engines || []).filter((e) => e.state === 'ready');
    const firstPass = (st?.engines || [])[0] || null;
    const away = ready.filter((e) => e.slot !== 'local').map((e) => e.name);
    const maker = browserVoiceMaker();
    const goes = browser ? `the room’s sound goes to ${maker === 'the browser’s maker' ? maker : `${maker}, the browser’s maker`}`
      : away.length ? `the room’s sound goes to: ${away.join(', ')}` : '';
    const online = onlineCap ? 'subtitles also send the room’s sound to the browser’s maker' : '';
    const mics = browser ? '' : micStatusHint(st?.mics);   // which of this screen's microphones hears speech
    // A computer the plan left out (no address, or a ws:// address a secure page cannot use) and one marked
    // `caution` that is not answering (speech_engines.js `addressRefusal`): said, with what to change, not left silent.
    const left = browser ? '' : [...(st?.skipped || []).map((s) => skippedSays(s).unused),
                                 ...(st?.engines || []).map(cautionSays)].filter(Boolean).join('; ');
    const hints = (...xs) => xs.filter(Boolean).join('; ');
    // A CHOSEN COMPUTER NOT ANSWERING WHILE THIS SCREEN STILL LISTENS (2026-10-14): said, not left quiet - with this
    // screen's own speech program listening (a chosen "this screen" pass, or speech_engines.js's stand-in), "Desktop
    // isn't answering; using this screen's own listening"; with another chosen computer listening, just who is away.
    const notAnswering = (st?.engines || []).filter((e) => e.state !== 'ready').map((e) => e.name);
    const ownListening = !!st?.fallback?.used || ready.some((e) => e.slot === 'local');
    const awayNow0 = !notAnswering.length ? ''
      : ownListening ? fallbackSays(notAnswering) : `${notAnswering.join(', ')} ${notAnswering.length > 1 ? 'aren’t' : 'isn’t'} answering`;
    // (chat note HN 3, 2026-12-02) THE PERSON'S OWN VOICE MODEL turned on (off by default, voice_model.js) and not
    // answering: said where it is turned off, so the line can be about what is actually listening. Not turned off for
    // them: it may be a model they run only some evenings.
    const ownDown = r.voiceModelOn === true && (st?.engines || []).some((e) => e.slot === 'local' && e.state !== 'ready');
    const awayNow = ownDown ? hints(awayNow0, 'not running your own voice model? Turn off “Use my own voice model” in this section') : awayNow0;
    // The stand-in is not answering either: one more thing a person at a screen that hears nothing should know.
    const standInDown = st?.fallback && st.fallback.state !== 'ready' ? 'no speech program is answering on this computer either' : '';
    if (speechStatus === 'no-local') {
      if (st && !(st.engines || []).length && (st.skipped || []).length) {
        const says = skippedSays(st.skipped[0]);
        return row(`Not listening: ${says.line}`, hints(says.hint, st.skipped[0].why === 'not secure' ? 'the room’s sound is not sent anywhere' : '', standInDown));
      }
      // REFUSED IS NOT "NOT RUNNING" (HL 3b, 2026-12-01): a speech program with a pass phrase set answers a screen that
      // gives the wrong one (or none) with a refusal; saying "no speech program is running" sent Mike looking for the
      // wrong thing. ('refused' on a pass is always the pass phrase: the other refusal is a wake detector's own.)
      const refusedHere = (firstPass && firstPass.slot === 'local' && firstPass.state === 'refused')
        || (!firstPass && st?.fallback?.state === 'refused');
      if (refusedHere) {
        return row('Not listening: the speech program on this computer refused this screen: wrong or missing pass phrase',
          hints('a pass phrase is set in the Nimrod Helper on this computer; clear it there, or give this screen the same one', 'the room’s sound is not sent anywhere'));
      }
      if (firstPass && firstPass.slot !== 'local') {
        const away = firstPass.state === 'refused' ? `${firstPass.name} refused this screen: wrong or missing pass phrase` : `${firstPass.name} is not answering`;
        return row(`Not listening: ${away}`, hints('nothing is recorded until it answers', cautionSays(firstPass), standInDown));
      }
      return row('Not listening: no speech program is running on this computer', hints('the room’s sound is not sent anywhere', online));
    }
    if (speechStatus === 'no-browser') return row('Not listening: this browser cannot turn speech into words by itself');
    // (note HZ 1, voice_lock.js) one Nimrod page listens on a computer: the one clicked into last.
    if (speechStatus === 'elsewhere') return row('Not listening here: another Nimrod page on this computer is listening',
      hints('click into this page to listen here instead', 'it listens again here by itself when the other page closes'));
    if (speechStatus === 'no-mic') {
      const p = micProblem(st?.micError || '');
      return row(`Not listening: ${p.line}`, hints(p.fix, '“Test the microphones” in Settings, Devices, shows which one hears you'));
    }
    if (speechStatus === 'no-net') return row('Not listening: the browser’s voice typing did not answer', 'it needs the internet; it is tried again every few seconds');
    if (speechStatus === 'blocked') return row('Not listening yet: the browser is holding sound until the screen is touched');
    // THE MICROPHONE CHECK (row 2.400, speech_engines.js `hearingFrom`): "Listening" while no sound reaches the page,
    // or only the exact silence of a muted microphone, is the failure Mike's desktop showed - said, with what to try.
    // (chat note HO, 2026-12-03) Which microphone, by name: "the usual one" on a computer with four inputs, two of them
    // virtual, does not say which one to look at.
    const which = st?.opened ? `: ${st.opened}` : '';
    const deaf = st?.hearing === 'nothing'
      ? { line: `no sound is reaching it from the microphone${which}`, hint: 'choose another one with “Test the microphones” in Settings, Devices, or reload the page' }
      : st?.hearing === 'silent'
        ? { line: `the microphone sends only silence${which}`, hint: 'it may be muted in this computer’s sound settings or on the microphone itself; “Test the microphones” in Settings, Devices, shows which one hears you' }
        // (2027-01-01) Heard, and answered too late to act on: a command then does nothing, or does it long after (speech_engines.js `lateFrom`).
        : st?.late
          ? { line: `the speech program is slow: its answers come ${st.late} seconds late or more`, hint: 'the computer running it is busy or short of power: use the power supply made for it, and close other tabs and programs' }
          : null;
    // WORDS IN THE WAKE PROGRAM'S ADDRESS BOX (HL addendum 3): ignored by the plan (not ws:// or wss://), so said here.
    const wakeAddr = String(r.speechWakeUrl || '').trim();
    const wakeWords = wakeAddr && !/^wss?:\/\//i.test(wakeAddr)
      ? `“${wakeAddr.slice(0, 40)}” in the wake-phrase program’s address is not an address and is ignored; the wake phrase itself is set in “Wake phrase”`
      : '';
    if (speechStatus === 'listening') {
      const lead = `Listening for “${speech?.wakePhrases?.()?.[0] || 'the wake phrase'}”`;
      if (deaf) return row(`${lead}, but ${deaf.line}`, hints(deaf.hint, mics, awayNow, wakeWords));
      return row(lead, hints(awayNow, goes, online, mics, left, wakeWords));
    }
    if (speechStatus === 'subtitles-only') {
      if (deaf) return row(`Writing down what is said, but ${deaf.line}`, hints(deaf.hint, mics, awayNow));
      return row('Writing down what is said (spoken commands are off)', hints(awayNow, goes, online, mics, left));
    }
    return null;
  }
  // *** CONVERSATION MODE, FROM THE MENU (row 2.776). *** Saying it needs the wake phrase, and a switch of its own needs a
  // second switch; this row is what somebody with one switch can reach. It starts it or stops it, whichever it is not, on the
  // topic the actions use. Starting closes the menu first: the panel being talked to would open behind it. Dimmed, saying
  // why, where it cannot start (nothing listening, or an engine that hears only its own list).
  function conversationItem() {
    const on = !!speech?.conversing;
    const cannot = on ? '' : !speech || speechStatus !== 'listening' ? 'it can start once this screen is listening for spoken commands'
      : speech.canDictate?.() === false ? 'this screen can only hear its own commands, so it cannot start' : '';
    return { kind: 'item', id: 'conversation', disabled: !!cannot, label: on ? 'Stop conversation mode' : 'Start conversation mode',
      hint: cannot || (on ? 'on: listening without the wake phrase' : 'keep talking to your AI without the wake phrase'),
      run: () => {
        if (!speech?.conversing) menu.close();
        bus.publish(CONVERSATION_SET_TOPIC, { on: 'toggle' });
      } };
  }
  // *** NO SPEECH PROGRAM ON THIS COMPUTER: SAY HOW TO GET ONE, AND OFFER THE NO-INSTALL CHOICE (DECISIONS 2026-10-07
  // item 3; nimrod_helper.js). *** Under the status row, two rows a person can press: the helper's page (a screen shows
  // its address and a code, page_links.js), and this browser's own voice typing, its row naming who receives the
  // sound. Only for "this computer" being the one not answering - a chosen other computer, or one with no address,
  // has its own status line and nothing here would fix it. Nothing switches to the browser's by itself.
  function noSpeechProgramHere() {
    if (speechStatus !== 'no-local') return false;
    let st = null;
    try { st = speechRec?.status?.() || null; } catch { st = null; }
    if (st && !(st.engines || []).length && (st.skipped || []).length) return false;
    const firstPass = (st?.engines || [])[0] || null;
    return !firstPass || firstPass.slot === 'local';
  }
  function noSpeechProgramItems() {
    if (!noSpeechProgramHere()) return [];
    const rows = [pageRow('helper', { isScreen: !embedded })];
    if (browserHasVoiceTyping()) {
      rows.push({ kind: 'item', id: 'voice-use-browser', label: browserVoiceLabel(browserVoiceMaker()),
        hint: 'nothing to install; it is used only once you choose it here',
        run: () => { try { menuPerson()?.set?.({ speechEngine: 'browser' }); } catch (err) { console.error('kiosk: voice typing', err); } } });
    }
    return rows.filter(Boolean);
  }
  // *** SETTING UP AND FORGETTING THIS PERSON'S VOICE ON THIS COMPUTER (row 2.56, voice_id.js). *** Under the Voice
  // heading, only when the speech program answering here offers it: "Set up my voice" - THE OPT-IN, reading five
  // sentences aloud - and, once set up, "Forget my voice". The voiceprint is kept by the speech program, on its own
  // computer; this page never holds it. Never a lock: nothing on the site is allowed or refused by it.
  function voiceIdItems(r) {
    if (!personId || !speechRec?.voiceId || !voiceIdOptionsFrom(r).on) return [];
    let able = false;
    try { able = !!speechRec.voiceId.available(); } catch { able = false; }
    if (!able) return [];
    const name = (whoState && whoState.name) || '';
    const mine = (voicePrints || []).some((p) => p.person === String(personId));
    const rows = [{ kind: 'item', id: 'voice-id-setup',
      label: mine ? 'Set up my voice again' : 'Set up my voice, so what I say is labeled with my name',
      hint: 'read five sentences aloud; only numbers that describe the voice are kept, on this computer',
      run: () => startEnrolment(name) }];
    if (mine) {
      rows.push({ kind: 'item', id: 'voice-id-forget', label: 'Forget my voice on this computer',
        hint: 'deletes it; what you say is still written down, as "Unknown"',
        run: () => { try { speechRec?.voiceId?.forget(String(personId)); } catch (err) { console.error('kiosk: forget voice', err); } } });
    }
    return rows;
  }
  function startEnrolment(name) {
    try { menu.close(); } catch { /* already closed */ }
    try { enrolment?.cancel(); } catch { /* already over */ }
    try { enrolPanel?.close(); } catch { /* already closed */ }
    const voice = speechRec?.voiceId;
    if (!voice || !personId) return;
    const mine = createEnrolment({ voice, person: String(personId), name,
      onChange: (s) => { if (enrolment === mine) { try { enrolPanel?.draw(s); } catch { /* panel gone */ } } } });
    enrolment = mine;
    try { enrolPanel = mountEnrolment(kioskEl, mine, { onClosed: () => { if (enrolment === mine) { enrolment = null; enrolPanel = null; } } }); }
    catch (err) { console.error('kiosk: voice set-up panel', err); enrolPanel = null; }
    mine.start();
  }
  // subtitle learning (2026-10-09): fix a line by hand, and see or forget what corrections taught. Each opens a panel
  // (subtitle_learning.js) that goes by itself; the menu closes first so the panel is not under it.
  function subtitleLearningItems() {
    if (!subLearn) return [];
    const open = (fn) => () => { try { menu.close(); } catch { /* already closed */ } try { fn(); } catch (err) { console.error('kiosk: subtitle learning', err); } };
    return [
      { kind: 'item', id: 'subtitles-fix-line', label: 'Fix a subtitle line',
        hint: 'pick a recent line and type, or pick, what was really said', run: open(() => subLearn.openFix()) },
      { kind: 'item', id: 'subtitles-learned-words', label: 'Words it has learned',
        hint: 'kept on this screen; forget any of them', run: open(() => subLearn.openWords()) },
    ];
  }
  // *** THE ACCOUNT'S SPEECH CHECKER, IN THE MENU (2026-12-10). *** Its own heading on the Voice tab: the address, the
  // pass phrase and (at Everything) the name, then one row per screen on the account, "Uses it" or "Keeps its own".
  // Set from ANY signed-in screen, once, for all of them (Mike: not "every device"). A screen in a room may read it but
  // not change it (the server refuses, speech_checker.py): there it is one line saying what is set and where to change it.
  // The per-screen rows only once there is an address (a tick for a checker that does not exist changes nothing).
  const CHECKER_FIELDS = [
    { key: 'ckUrl', label: 'Check what every screen hears with: its address', kind: 'text', default: '', level: 'standard',
      note: 'One computer for the whole account, for example wss://your-desktop.your-tailnet.ts.net/speech. Every room’s screen sends what it hears there to be checked, unless it is set to keep its own below. Empty: none.' },
    { key: 'ckKey', label: 'Its pass phrase', kind: 'text', default: '', level: 'standard', secret: true, showTail: false },
    { key: 'ckName', label: 'Its name', kind: 'text', default: '', level: 'advanced', maxLength: 40,
      placeholder: 'The desktop upstairs', note: 'What the screens call it. Empty: “the account’s speech checker”.' },
  ];
  function speechCheckerItems(r) {
    if (!speechChecker) return [];
    const c = checkerFrom(checkerRowNow());
    const set = !!c.url;
    const head = { kind: 'heading', id: 'speech-checker-head', label: 'Speech checker for every screen' };
    const mine = ['speechPass2', 'speechPass3'].some((k) => r[k] !== undefined && r[k] !== null && r[k] !== '');
    const ownNote = mine ? 'this person chose their own in “Then check what it heard with”, and theirs is used for them' : '';
    if (!checkerScreens.canChange) {
      if (!set) return [];
      const here = checkerScreens.me && c.off.includes(checkerScreens.me) ? 'this screen keeps its own' : 'this screen uses it';
      return [head, { kind: 'item', id: 'speech-checker-info', disabled: true, label: `${c.name}: ${here}`,
        hint: ['change it from your own phone or computer, signed in', ownNote].filter(Boolean).join('; ') }];
    }
    const screens = set ? checkerScreens.list : [];
    const fields = [...CHECKER_FIELDS.filter((f) => f.key === 'ckUrl' || set),
      ...screens.map((s) => ({ key: `ckScreen_${s.id}`, label: `${s.label || 'A screen'}${s.this ? ' (this one)' : ''}`,
        kind: 'toggle', default: true, level: 'standard', onLabel: 'Uses it', offLabel: 'Keeps its own' }))];
    const values = () => {
      const now = checkerFrom(checkerRowNow());
      const v = { ckUrl: now.url, ckKey: (checkerRowNow() || {}).key || '', ckName: (checkerRowNow() || {}).name || '' };
      for (const s of screens) v[`ckScreen_${s.id}`] = !now.off.includes(s.id);
      return v;
    };
    const items = fieldItems(fields.map(normalizeField).filter(Boolean), {
      values,
      level: complexity(),
      idPrefix: 'ck:',
      onStep: (key, value) => {
        const row = checkerRowNow() || {};
        let patch = null;
        if (key === 'ckUrl') patch = { url: String(value || '').trim() };
        else if (key === 'ckKey') patch = { key: String(value ?? '') };
        else if (key === 'ckName') patch = { name: String(value || '').trim() };
        else if (key.startsWith('ckScreen_')) {
          const id = key.slice('ckScreen_'.length);
          const off = new Set(Array.isArray(row.off) ? row.off : []);
          if (value === false) off.add(id); else off.delete(id);
          patch = { off: [...off] };
        }
        if (!patch) return;
        try { speechChecker?.set?.(patch); } catch (err) { console.error('kiosk: speech checker', err); }
      },
    });
    if (!items.length) return [];
    const status = set && ownNote ? [{ kind: 'item', id: 'speech-checker-own', disabled: true, label: 'For this person: their own choice', hint: ownNote }] : [];
    return [head, ...items, ...status];
  }
  async function setWaited(key, value) {
    if (waitedBusy) return;
    const recording = key === 'voiceRecording';
    const stopping = recording && value !== true;
    waitedBusy = true;
    waitedSaid.clear();
    waitedSaid.set(key, SAVE_WORDS.saving);
    if (stopping) recordingPaused(true);
    menu.refresh();
    const r = await saveAccess(menuPerson(), () => ({ [key]: value }));
    waitedBusy = false;
    if (torn) return;
    waitedSaid.clear();
    if (!r.ok) waitedSaid.set(key, `${notSavedLine(r)}${stopping ? ' This screen has stopped recording until this page is opened again.' : ''}`);
    else if (recording) recordingPaused(false);
    menu.refresh();
  }
  function voiceItems() {
    const mine = menuPerson();
    if (!mine) return [];
    const r = mine.get?.() || menuPersonRow() || {};
    const sw = speechSwitchFrom(r);
    const subsOn = r.subtitlesOn === true;
    const ampOn = r.amplifyOn === true;
    const keep = (f) => !VOICE_DEPENDS[f.key] || VOICE_DEPENDS[f.key](r);
    const fields = [
      ...SPEECH_ON_FIELDS.filter((f) => f.key === 'speechOn'),
      ...(sw.on || subsOn ? SPEECH_ON_FIELDS.filter((f) => f.key !== 'speechOn') : []),
      ...(sw.on || subsOn ? SPEECH_PASS_FIELDS.filter(keep) : []),
      // THIS PERSON'S OWN VOICE MODEL (voice_model.js): with the other "what listens" rows, while anything listens.
      ...(sw.on || subsOn ? VOICE_MODEL_FIELDS : []),
      // WHO IS TALKING (voice_id.js, row 2.56): the switch while anything listens; "how sure" only while it is on.
      ...(sw.on || subsOn ? VOICE_ID_FIELDS.filter((f) => f.key === 'voiceIdOn' || voiceIdOptionsFrom(r).on) : []),
      ...(sw.on ? [...SPEECH_FIELDS, ...LISTENING_FIELDS, ...MISS_FIELDS].filter(keep) : []),
      ...SUBTITLES_FIELDS.filter((f) => f.key === 'subtitlesOn' || (subsOn && (!/^subtitles(Shrink|SmallestPx)$/.test(f.key) || r.subtitlesStyle === 'eyechart' || subtitles?.style?.() === 'eyechart'))),
      // subtitle learning: its switch while subtitles are on; its two other rows only while it learns.
      ...(subsOn ? SUBTITLE_LEARNING_FIELDS.filter((f) => f.key === 'subtitlesLearn' || r.subtitlesLearn !== false) : []),
      // row 2.144 (2026-10-31): subtitles on this person's calls, outgoing and incoming - theirs, on every screen and the
      // call page (call_loadouts.js). Always shown: they are not part of the room's subtitles mode above.
      ...callSubsPersonFields(),
      // (row 2.290) "I have something to say": how the room is told to wait, and when it stops (the person's, at Everything).
      ...WANTS_FIELDS,
      ...AMPLIFY_FIELDS.filter((f) => f.key === 'amplifyOn' || ampOn),
      // VOICE RECORDING (row 2.44): the switch always (so anybody can SEE it is off, and a guardian
      // can find it); its retention rows only while it is on - the same rule as every mode above.
      ...VOICE_RECORDING_FIELDS.filter((f) => f.key === 'voiceRecording' || r.voiceRecording === true),
      // THE INTERCOM'S rows only once somebody is on its approved list (edited on the home page, where
      // the grants are): with nobody approved there is no intercom to tune.
      // (The rows wait for a tick - screen_permissions.js `intercomTicked`: Auto answer, or an older tick - so a screen nobody set up
      // an intercom for keeps a short menu. The defaults then apply, auto answer on and sound only.)
      ...(intercomTicked(r) ? INTERCOM_FIELDS : []),
      // THE QUIET CHECK-IN'S rows (Mike, 2026-10-14: its settings "also go in the screen's own menu" - "Probably"):
      // the same three as the Remote page (checkin_options.js CHECKIN_FIELDS, each argued in checkin.js), editing the
      // same keys on the same row. On the intercom's rule, only once somebody is ticked to check in (screen_permissions.js
      // `checkInTicked`), so a screen nobody set a check-in up
      // for keeps a short menu, and the owner still has them on the Remote page. Who may check in is not here: that
      // is a permission, and permissions are given on the Remote page, where the grants are.
      ...(checkInTicked(r) ? CHECKIN_FIELDS : []),
      // OTHER PEOPLE'S OWN AVATARS, the PERSON's copy (avatar_display.js; the screen's copy is on Display,
      // with faces moving, where it has a choice of its own; "no" in either is no). On the People tab, argued: FOR Display (it is about
      // what is drawn): the screen's copy is already there, and the same row twice on one tab reads as a
      // duplicate. FOR People (chosen): it is this person's say about OTHER PEOPLE showing up on their
      // screens, which is what the tab is for, beside who may talk in on the intercom.
      ...OTHERS_AVATAR_FIELDS,
    ];
    const items = fieldItems(fields.map(normalizeField).filter(Boolean).map(waitedField), {
      values: () => menuPerson()?.get?.() || {},
      level: complexity(),
      onStep: (key, value) => { if (WAITED_ROWS.has(key)) { setWaited(key, value); return; } try { menuPerson()?.set?.({ [key]: value }); } catch (err) { console.error('kiosk: voice setting', err); } },
    });
    if (!items.length) return [];
    const listensHere = !embedded || realRow;   // a module that is only tried does not listen, so nothing is said about how it is going
    const status = listensHere ? voiceStatusItem() : null;
    // *** THE TABS (2026-10-02): the voice section is four things, and each goes where somebody would
    // look for it. *** Spoken commands, what they listen with and the voice recording are VOICE (their own
    // tab since 2026-12-10, Mike; they were on Devices, as an input like a switch); subtitles are DISPLAY (words
    // on the screen); amplify is SOUND (a hearing aid through the speaker); the intercom is PEOPLE (who may talk
    // in). Every row is in exactly one, under its own heading; the rules above for which rows show are unchanged.
    const keyOf = (it) => String(it.id || '').replace(/^set:/, '');
    const SUBS = new Set([...SUBTITLES_FIELDS, ...SUBTITLE_LEARNING_FIELDS, ...CALL_SUBS_PERSON_FIELDS].map((f) => f.key));   // + subtitle learning, + calls (row 2.144)
    const AMP = new Set(AMPLIFY_FIELDS.map((f) => f.key));
    const IC = new Set(INTERCOM_FIELDS.map((f) => f.key));
    const CI = new Set(CHECKIN_FIELDS.map((f) => f.key));   // the quiet check-in (2026-10-14)
    const OTH = new Set(OTHERS_AVATAR_FIELDS.map((f) => f.key));
    const group = (set) => items.filter((it) => set.has(keyOf(it)));
    const subs = group(SUBS), amp = group(AMP), ic = group(IC), ci = group(CI), oth = group(OTH);
    const dev = items.filter((it) => !SUBS.has(keyOf(it)) && !AMP.has(keyOf(it)) && !IC.has(keyOf(it)) && !CI.has(keyOf(it))
      && !OTH.has(keyOf(it)));
    const t = MENU_TAB;
    return [
      ...(dev.length || status ? [{ kind: 'heading', id: 'voice-head', label: 'Voice', ...t.voice(0) },
        ...(status ? [{ ...status, ...t.voice(0) }] : []),
        ...(listensHere ? noSpeechProgramItems() : []).map((it) => ({ ...it, ...t.voice(0) })),
        ...(sw.on && listensHere ? [{ ...conversationItem(), ...t.voice(0) }] : []),
        ...holdItems().map((it) => ({ ...it, ...t.voice(0) })),
        ...dev.map((it) => ({ ...it, ...t.voice(0) })),
        ...((sw.on || subsOn) && listensHere ? voiceIdItems(r).map((it) => ({ ...it, ...t.voice(0) })) : [])] : []),
      // (2026-12-10) the account's speech checker, after this person's own rows (it is the account's, not theirs).
      ...speechCheckerItems(r).map((it) => ({ ...it, ...t.voice(1) })),
      ...(subs.length ? [{ kind: 'heading', id: 'subtitles-head', label: 'Subtitles', ...t.display(4) },
        ...subs.map((it) => ({ ...it, ...t.display(4) })),
        ...callAskForgetItems().map((it) => ({ ...it, ...t.display(4) })),   // row 2.144 step 3
        ...(subsOn ? subtitleLearningItems().map((it) => ({ ...it, ...t.display(4) })) : [])] : []),
      ...(amp.length ? [{ kind: 'heading', id: 'amplify-head', label: 'Amplify the room', ...t.audio(3) },
        ...amp.map((it) => ({ ...it, ...t.audio(3) }))] : []),
      ...(ic.length ? [{ kind: 'heading', id: 'intercom-head', label: 'Intercom', ...t.people(1) },
        ...ic.map((it) => ({ ...it, ...t.people(1) }))] : []),
      // The quiet check-in: on People, beside the intercom (both are about who may reach into the room).
      ...(ci.length ? [{ kind: 'heading', id: 'checkin-head', label: 'Quiet check-in', ...t.people(1) },
        ...ci.map((it) => ({ ...it, ...t.people(1) }))] : []),
      ...(oth.length ? [{ kind: 'heading', id: 'others-avatars-head', label: 'Other people’s avatars', ...t.people(2) },
        ...oth.map((it) => ({ ...it, id: `person:${keyOf(it)}`, ...t.people(2) }))] : []),
    ];
  }

  // THE PERSON'S USUAL STARTING LEVEL FOR QUESTION GAMES (2026-10-06; adaptive_play.js openPersonLadder argues it).
  // Mike: a start changed in a game's own menu is for that person in that game, "Not the global settings". This is
  // the global one: the person's, on their own `ratings` row, for every game with no start of its own for them. On
  // the People tab, under its own heading. Opened the first time the menu is built for this person.
  let usualStart = null;
  // "This is a kid", and the words the games may use for them (word_filter.js "AND PER PERSON"): on the person's own row.
  const wordPersonRows = () => (!menuPerson()?.set ? [] : fieldItems([GAMES_ALOUD_FIELD, ...PERSON_WORD_FIELDS].map(normalizeField).filter(Boolean).map(waitedField), {
    values: () => menuPerson()?.get?.() || {},
    level: complexity(),
    onStep: (key, value) => { if (WAITED_ROWS.has(key)) { setWaited(key, value || null); return; } try { menuPerson()?.set?.({ [key]: value || null }); } catch (err) { console.error('kiosk: words for a person', err); } },
  }));
  const underGames = (rows) => (rows.length ? [{ kind: 'heading', id: 'games-start-head', label: whoState?.name ? `Games: for ${whoState.name} only` : 'Games: for the person this screen is for', ...MENU_TAB.people(3) },
    ...rows.map((it) => ({ ...it, id: `person:${String(it.id || '').replace(/^set:/, '')}`, ...MENU_TAB.people(3) }))] : []);
  // (rows 2.345, 2.899, beta) THEIR OWN WORDS FOR THINGS TO SAY BACK, a page: nineteen boxes would bury the rest of the tab.
  const replyWordsCtx = () => (embedded ? { get personId() { return menuPid(); }, makePersonState: embedPersonState } : childCtx({ id: REPLY_WORDS_KEY }));
  const replyWordsItems = () => (!menuPerson()?.set || !menuPid() ? [] : [{ kind: 'item', id: REPLY_WORDS_KEY, page: REPLY_WORDS_KEY, label: 'Whose words to offer (beta)',
    hint: 'your own words for each kind of message, for the communication boards', ...MENU_TAB.people(3) }]);
  // (row 2.890, beta) THE CLASS THEY ARE IN GAMES, a page: each needs a line to say what it is.
  const classItems = () => (!menuPerson()?.set || !menuPid() ? [] : [{ kind: 'item', id: CLASS_PAGE, page: CLASS_PAGE, label: 'Your class in games (beta)',
    hint: 'a knight, a bard, a scout, a healer, a wizard, or none', ...MENU_TAB.people(3) }]);
  function usualStartItems() {
    const pid = menuPid();
    if (!pid || torn) return [];
    if (usualStart?.personId !== pid) {
      try { usualStart?.destroy(); } catch { /* gone */ }
      try {
        usualStart = openUsualStart({ makePersonState: embedded ? embedPersonState : childCtx({ id: 'games' }).makePersonState, personId: pid,
          onChange: () => { if (!torn) menu.refresh(); } });
      } catch (err) { console.error('kiosk: usual starting level', err); usualStart = null; }
    }
    if (!usualStart) return underGames(wordPersonRows());
    const rows = fieldItems([normalizeField(personStartField())], {   // "Hard: an adult" (person_start.js)
      values: () => usualStart?.values() || {},
      level: complexity(),
      onStep: (key, value) => { try { usualStart?.set(value); } catch (err) { console.error('kiosk: usual starting level', err); } },
    });
    return underGames([...rows, ...wordPersonRows()]);
  }

  // ---- players (2026-10-06): THE PLAYERS TAB (MENU_TAB_DEFS argues the tab; player_picker.js the picker) ----------
  // ONE ROW, "Players", on the screen's own row (`screenPlayers`): a press opens the shared player picker (how many, and
  // who sits where: this login's people, the people connected to it, guests). Empty is the screen's person alone, which
  // is what every game did before, so nothing changes for anybody who never opens it. STANDARD, not essential: the
  // games' own "Players" rows are standard, and a menu kept to the essentials is one kept short for the person at the
  // screen, not one somebody sets a game up from. [A guess, on Mike's list.]
  const SCREEN_PLAYERS_FIELD = Object.freeze({
    key: SCREEN_PLAYERS_KEY, label: 'Players', kind: 'players', follow: false, max: MAX_SEATS, level: 'standard',
    note: 'Every game with players uses these, unless its own “Players” picks others.',
  });
  // The picker's people: as the person this screen is for sees them (their own "I call them" first), kept for names.
  function playerHostNow() {
    const self = screenPlayersHost.self();
    return {
      self,
      screenSeats: screenPlayersHost.seats(),
      guests: playerGuestsOnScreen(),
      people: profiles.people
        ? () => Promise.resolve(self.id ? profiles.people(self.id) : profiles.people())
          .catch(() => profiles.people())      // a host whose list takes no viewer: the login's names
          .then((list) => { playerPeople = list || []; return playerPeople; })
        : null,
    };
  }
  // Guest names already used on this screen (its own players and every panel's), offered again without typing.
  function playerGuestsOnScreen() {
    const out = [];
    const add = (v) => { for (const s of normalizeSeats(v)) if (s.kind === 'guest') out.push(s.name); };
    try { add((settings.get() || {})[SCREEN_PLAYERS_KEY]); } catch { /* not yet */ }
    for (const r of menuPanelRecs()) { try { add(r?.state?.get?.()?.players); } catch { /* a panel without state */ } }
    return out;
  }
  // A players row's words, with the screen's person's name and the people's names as this login knows them now.
  function withPlayerNames(rows) {
    const selfName = screenPlayersHost.self().name;
    return rows.map((it) => {
      if (!it || !it.players) return it;
      const words = playersValueLabel(it.players.value, { follow: it.players.follow, selfName, people: playerPeople });
      const note = it.field?.note;
      // (A row following "every <it> panel" keeps saying so.)
      const h = typeof it.hint === 'string' ? it.hint : '';
      const follow = h.startsWith('Following: ') && h.includes(' — ') ? h.slice(0, h.indexOf(' — ') + 3) : '';
      return { ...it, hint: follow + [words, note].filter(Boolean).join(' · ') };
    });
  }
  function playersItems() {
    if (torn) return [];
    const t = MENU_TAB.players;
    // play as (row 2.80): "who plays when nobody is named" and its three neighbours follow the Players row (play_as.js).
    const rows = fieldItems([normalizeField(SCREEN_PLAYERS_FIELD), ...PLAY_AS_FIELDS.map((f) => normalizeField(f))], {
      values: () => { try { return settings.get() || {}; } catch { return {}; } },
      level: complexity(),
      onStep: (key, value) => { try { settings.set({ [key]: value }); } catch (err) { console.error('kiosk: players', err); } },
    });
    return rows.length ? [{ kind: 'heading', id: 'players-head', label: 'Who is playing on this screen', ...t(0) },
      ...withPlayerNames(rows).map((it) => ({ ...it, ...(it.players ? { id: 'screen-players' } : {}), ...t(0) }))] : [];
  }
  // voice open (2026-10-12; voice_open.js VOICE_OPEN_FIELDS argues each default): where a module asked for by voice
  // opens, what "in the corner" means, when it goes back by itself, and whether it says so. The screen's own row, on the
  // This screen tab under its own heading. Not on an embed (it has no speech of its own).
  function voiceOpenItems() {
    if (torn || !realRow) return [];
    const rows = fieldItems(VOICE_OPEN_FIELDS.map((f) => normalizeField(f)), {
      values: () => { try { return settings.get() || {}; } catch { return {}; } },
      level: complexity(),
      onStep: (key, value) => { try { settings.set({ [key]: value }); } catch (err) { console.error('kiosk: voice open', err); } },
    });
    const t = MENU_TAB.screen;
    // (row 2.187) A book on a room's shelf: the same opener, so its choice lives beside these.
    const books = fieldItems([normalizeField(BOOKS_OPEN_FIELD)], {
      values: () => { try { return settings.get() || {}; } catch { return {}; } },
      level: complexity(),
      onStep: (key, value) => { try { settings.set({ [key]: value }); } catch (err) { console.error('kiosk: books', err); } },
    });
    return [
      ...(rows.length ? [{ kind: 'heading', id: 'voice-open-head', label: 'Asked for by voice', ...t(2) },
        ...rows.map((it) => ({ ...it, ...t(2) }))] : []),
      ...(books.length ? [{ kind: 'heading', id: 'books-open-head', label: 'Books on a shelf', ...t(2) },
        ...books.map((it) => ({ ...it, ...t(2) }))] : []),
    ];
  }
  // *** A BOOK OPENS ITS MODULE OVER THE ROOM, OR IN ITS PLACE (row 2.187, 2026-11-02). *** Mike: "There should be an option
  // for when you select a book to have it over the module or replace the module, like the first screenshot shows on the
  // module page. I think it should default to over the module bc you could use the promote button to move it to full
  // screen if you want." Over: the opener above (Back, Smaller and quiet put it away; Bigger takes it full screen). In its
  // place: the room's panel becomes that module, as Switch module does (the room's settings are kept for changing back,
  // and it lasts until the dashboard is saved). A room that is the dashboard's own backdrop, not a panel, has no place to
  // give, so its books open over it either way; so does a locked panel.
  const BOOKS_OPEN_FIELD = Object.freeze({
    key: 'booksOpen', label: 'A book opens its module', kind: 'choice', default: 'over', level: 'standard',
    options: [
      { value: 'over', label: 'Over the room (Back goes back to the room)' },
      { value: 'here', label: 'In the room’s place (Switch module changes it back)' },
    ],
    note: 'For a module that is not already on this dashboard. A book whose module is here goes to it.',
  });

  // ---- "SWITCH MODULE": THE MODULES LIBRARY IN THE PANEL'S PLACE (2026-10-02) ------------------------
  //
  // Mike: "modules on a dashboard should be as hot swappable as possible. Maybe a switch module button on
  // the transport bar for the selected module." And then, on the short list this used to open in the menu:
  // "It should probably open the modules module in the place of the module you selected to switch. Then you
  // could double click on the module you want in the modules module and it would replace the modules
  // module." So, reached five ways — the bar's "Switch module" (both bars), the panel tab's "Switch <panel>
  // to another module…", a bound switch (`menu/switch-module`), "switch module" said aloud, and the AI's
  // place / swap (`PLACE_MODULE_TOPIC`) — one thing happens:
  //   1. THE LIBRARY STANDS IN THE PANEL'S PLACE (`openLibraryAt`): the `library` module, mounted in a
  //      box beside the panel's own, in the same cell / spot / stage, and the panel's box hidden (not torn
  //      down: told `onHide`, so the hide policy mutes or pauses it as for any hidden panel). Its first
  //      button is "Keep <panel>" — the way out, first. While it is open it holds the scan (the screens
  //      tray's rule): the panel router is paused and next / prev / select / back walk the library.
  //   2. ONE PRESS SHOWS A THING, A SECOND (or a double click) PUTS IT THERE: `switchPanel` (same id, same
  //      place; a fresh row for the new type; the old one's row kept for switching back; remembered on the
  //      dashboard), then the box is shown again, holding the new module, and the library goes.
  //   3. "KEEP <PANEL>", BACK, OR NOBODY TOUCHING IT FOR ITS `idleMs` (library.js decision 5): the library
  //      goes and the panel is shown exactly as it was (`onShow`).
  // A host page with its OWN switch (Home) still gets the press (`hostSwitch`), and may open the same
  // library itself with its own pick (`kiosk.openLibrary(id, { onPick })`): one chooser, however reached.
  // RECENT: the last six modules switched to (SWITCH_RECENT_MAX, argued: one row, one scan lap), and how
  // often each was (`switchCounts`, for "most used"), kept on the PERSON's row when the screen has one
  // (they are that person's habits, and follow them), else on the screen's.
  const SWITCH_RECENT_MAX = 6;
  const SWITCH_RECENT_KEY = 'switchRecent';
  const SWITCH_COUNTS_KEY = 'switchCounts';
  // The tally keeps the sixty most-used types: more than the library has modules, so nothing real falls
  // off; a bound only so a row cannot grow without end. A mechanism's limit, not a preference.
  const SWITCH_COUNTS_MAX = 60;
  // The library's own row when it stands in a panel's place (sort, category, scan, card size, its wait):
  // one per screen, so it opens the way it was left wherever it opens.
  const LIBRARY_ROW = 'library-switch';
  // (`libOpen` / `libScanHeld` are declared with `screensOpen`, further up: the tray and the edit view read
  // them, and a `let` read before its own line throws.)
  const switchRow = () => (personInputs && personRow ? (personInputs.get?.() || {}) : (settings.get() || {}));
  function switchRecent() {
    const v = switchRow()[SWITCH_RECENT_KEY];
    return Array.isArray(v) ? v.filter((t) => typeof t === 'string' && getManifest(t)) : [];
  }
  function switchCounts() {
    const v = switchRow()[SWITCH_COUNTS_KEY];
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  }
  function rememberSwitch(type) {
    const next = [type, ...switchRecent().filter((t) => t !== type)].slice(0, SWITCH_RECENT_MAX);
    const counts = { ...switchCounts() };
    counts[type] = (Number(counts[type]) || 0) + 1;
    const keys = Object.keys(counts);
    if (keys.length > SWITCH_COUNTS_MAX) {
      keys.sort((a, b) => (Number(counts[a]) || 0) - (Number(counts[b]) || 0));
      for (const k of keys.slice(0, keys.length - SWITCH_COUNTS_MAX)) if (k !== type) delete counts[k];
    }
    const patch = { [SWITCH_RECENT_KEY]: next, [SWITCH_COUNTS_KEY]: counts };
    try {
      if (personInputs && personRow) personInputs.set?.(patch);
      else settings.set(patch);
    } catch (err) { console.error('kiosk: switch recent', err); }
  }
  const libraryUsage = () => ({ recent: switchRecent(), counts: { ...switchCounts() } });

  // ---- A LOCKED PANEL STAYS WHERE IT IS (2026-10-02; Mike's list 09-30 ~1060) ---------------------------
  // The tutorial dashboard locks Nimrod and the settings into its bottom two places "against accidents"
  // (dashboards.js LOCKED_KEY: instance ids on the dashboard's settings doc; home_profile.js says what a lock
  // means and why it has a key). Home's edit bar honoured it; this file's Switch module did not. Now every way
  // this file switches a panel asks `lockedNow` first -- the same check as Home's own -- and a locked panel
  // stays, with a notice saying why and where the key is (Home's Change tray, Unlock):
  //   the bar's Switch module (both bars), the menu's "Switch <panel>…", a bound switch, "switch module" said
  //   aloud, the AI's place / swap (`openLibraryAt`), and a pick that would put another module there
  //   (`doSwitch`: the library's pick, a Modules panel's own pick, `kiosk.switchPanel`).
  // WHICH LIST: the SHOWING dashboard's -- on the dashboard path its own doc (`themeDoc`); on this file's path
  // the swapped-in screen's (`swapDoc`), or `settings` on the screen it booted on. Read at the press, never
  // cached, so an Unlock is honoured as soon as this screen's copy of the doc has it.
  // NOT ASKED: recovery's swap (arrangement.js `swapPanel` replaces a panel that FAILED; the lock is against
  // accidents, not against keeping a screen alive), and a host page's own pick (Home asks its own `lockedNow`
  // before it opens the library, `onPick`).
  // THE BAR'S BUTTON STAYS PRESSABLE on a locked panel and its title says why: a press then SAYS why, where a
  // dimmed button would give a switch user nothing at all for the press (Home's tray dims, because Unlock is
  // the next button along there; here the key is on another page). On Mike's list.
  function lockedIdsNow() {
    let row = null;
    try {
      if (useDashboard && dash) row = themeDoc().get?.() || null;
      else if (profileId !== bootProfileId) row = swapDocNow()?.get?.() || null;
      else row = settings.get() || null;
    } catch { row = null; }
    const v = row && row[LOCKED_KEY];
    return Array.isArray(v) ? v : [];
  }
  // (A declaration, not a const: the bar asks it on its first draw, long before this line runs.)
  function lockedNow(id) { return !!id && lockedIdsNow().includes(id); }
  const lockedWords = (rec) => `${rec ? (rec.title || rec.type) : 'This panel'} is locked on this dashboard, so it stays `
    + 'where it is. To unlock it: on Home, choose it, press Change, then Unlock.';
  // THE NOTICE: a line over the screen, read out to a screen reader (role=status), gone by itself -- never a
  // thing anybody has to dismiss. HOW LONG, argued: long enough to read it SLOWLY. LOCK_NOTE_WPM is a slow
  // reader's pace (a hundred words a minute is about half an adult's ordinary silent reading speed), with a
  // floor (LOCK_NOTE_MIN_MS) so a short title still leaves time to look up. The sentence above is ~25 words:
  // about 15 s. Guesses, on Mike's list. Drawn in the theme's own tokens; above the menu (`menus + 1`), since
  // the menu's own "Switch <panel>…" row is one of the presses that shows it.
  const LOCK_NOTE_WPM = 100;
  const LOCK_NOTE_MIN_MS = 6000;
  let lockNoteEl = null;
  let lockNoteT = null;
  function sayLocked(rec) { return sayNote(lockedWords(rec)); }
  // The same quiet line, for anything else this screen has to say once (2026-10-04: an edit that gave way to
  // another device's, `sayLostEdit`). Same timing rule, same place.
  function sayNote(text) {
    if (torn || typeof document === 'undefined') return text;
    if (!lockNoteEl) {
      lockNoteEl = document.createElement('div');
      lockNoteEl.setAttribute('role', 'status');
      lockNoteEl.setAttribute('aria-live', 'polite');
      lockNoteEl.dataset.lockNote = '';
      lockNoteEl.style.cssText = 'position:absolute;left:50%;bottom:14%;transform:translateX(-50%);'
        + `z-index:${LAYERS.menus + 1};max-width:min(80%,640px);padding:12px 18px;border-radius:12px;`
        + 'pointer-events:none;text-align:center;font:600 clamp(15px,2.1vmin,22px)/1.4 system-ui,-apple-system,Segoe UI,sans-serif;'
        + 'background:var(--surface);color:var(--text);border:2px solid var(--focus)';
      kioskEl.append(lockNoteEl);
    }
    lockNoteEl.textContent = text;
    lockNoteEl.hidden = false;
    clearTimeout(lockNoteT);
    const words = text.split(/\s+/).filter(Boolean).length;
    const ms = Math.max(LOCK_NOTE_MIN_MS, Math.round((words * 60000) / LOCK_NOTE_WPM));
    lockNoteT = setTimeout(() => { if (lockNoteEl) lockNoteEl.hidden = true; }, ms);
    return text;
  }
  // A board somebody made on a dashboard shared with them, and the site did not keep. The board says so before it is edited
  // (board.js `theirs`), so this is for a page opened before that, or before the dashboard was shared. Boards only: a game's
  // row leaves things out of an ordinary save too, and nobody there has lost any work.
  const BOARD_WORK = ['board', 'moreBoards', 'boardDraft'];
  function sayBoardNotKept(names, id) {
    try { bus.publish('board/not-kept', { id, names }); } catch (err) { console.error('kiosk: board not kept', err); }      // its editor said "Saved"
    if (names.some((n) => BOARD_WORK.includes(n))) sayNote('That board was not saved. This dashboard is shared with you, and its boards can only be changed on the login it is on.');
  }
  function hostSwitch() {
    if (!hostPage || typeof hostPage.press !== 'function' || typeof hostPage.barItems !== 'function') return false;
    try { return (hostPage.barItems() || []).some((it) => it && it.act === 'switch'); } catch { return false; }
  }
  /** Switch module for panel `id` (default: the focused one; or, when the press names a module `type`,
   *  the first panel of that type -- Nimrod the guide's "Replace the pictures"). */
  function openSwitch(id = null, p = null) {
    if (torn) return false;
    if (hostSwitch()) {
      try { hostPage.press('switch', { from: 'switch-module', ...(p && p.type ? { type: p.type } : {}) }); }
      catch (err) { console.error('kiosk: host switch', err); }
      return true;
    }
    const recs = menuPanelRecs();
    const rec = id ? recs.find((r) => r.id === id) || null
      : (p && p.type ? recs.find((r) => r.type === p.type) : null) || panelSubject();
    if (!rec) { if (!menu.isOpen()) menu.open(); return false; }
    openLibraryAt(rec.id).catch((err) => console.error('kiosk: switch module', err));
    return true;
  }
  /** Hold the scan for the library (the router paused), or give it back when nothing else holds it. */
  function holdLibraryScan(on) {
    libScanHeld = !!on;
    try {
      if (on) runtime?.router?.setPaused?.(true);
      else if (!screensOpen && !menu?.isOpen?.() && !editScanHeld && !hostScanHeld && !callScanHeld) runtime?.router?.setPaused?.(false);
    } catch { /* no router yet */ }
  }
  /** Put the Modules library in panel `id`'s place. `onPick(item)`: a host page's own switch (Home) -- the
   *  library goes and the host does the rest; without it a pick is this screen's `switchPanel`. `onCancel`:
   *  told when it goes without a pick. `focus` / `autoPlace`: a module asked for by name (the AI).
   *  `mode` 'add' (row 2.145, adding a module, stage 2): the one editor's Add -- see `chooseFromEditor`. */
  async function openLibraryAt(id, { onPick = null, onCancel = null, focus = null, autoPlace = false, mode = 'switch' } = {}) {
    if (torn || typeof document === 'undefined') return false;
    const adding = mode === 'add';
    const rec = menuPanelRecs().find((r) => r.id === id) || null;
    const host = rec && rec.el;
    if (!rec || !host || !host.parentNode) return false;
    // A locked panel stays where it is (see `lockedNow`). A host page's own pick asked its own lock first. Adding changes
    // nothing on the panel the library stands in for, so its lock is not asked.
    if (!onPick && !adding && lockedNow(rec.id)) { sayLocked(rec); return false; }
    if (libOpen) {
      if (libOpen.id === rec.id && !focus) return true;
      closeLibrary('replaced');
    }
    try { if (menu.isOpen()) menu.close(); } catch { /* not up */ }
    const slot = document.createElement('div');
    slot.className = 'k-mod k-libslot';
    slot.dataset.libraryFor = rec.id;
    host.after(slot);
    const lo = { id: rec.id, host, slot, hiddenStyle: host.style.display, onPick, onCancel, inst: null, state: null,
      promoted: false, picking: false, mode: adding ? 'add' : 'switch' };
    host.style.display = 'none';
    try { rec.instance?.onHide?.({ by: 'auto' }); } catch (err) { console.error('kiosk: hiding a panel for the library', err); }
    libOpen = lo;
    holdLibraryScan(true);
    // Adding: a press on the library is somebody using the editor too, so the editor's own wait starts again.
    if (adding) for (const ev of ['pointerdown', 'keydown']) slot.addEventListener(ev, () => armEditIdle());
    const target = { id: rec.id, type: rec.type, title: rec.title || rec.type, base: arr.baseTypeOf?.(rec.id) || rec.type };
    const libHost = adding ? {
      // No target (nothing is switched), no Bigger, no "Over the dashboard": a pick is added (library.js LIBRARY_ADD_WORDS).
      mode: 'add', target: null, focus: null, autoPlace: false,
      usage: libraryUsage,
      place: (item) => pickInPlace(lo, item),
      cancel: (why) => { if (libOpen === lo) closeLibrary(why || 'keep'); },
    } : {
      mode: 'switch', target, focus, autoPlace,
      usage: libraryUsage,
      place: (item) => pickInPlace(lo, item),
      cancel: (why) => { if (libOpen === lo) closeLibrary(why || 'keep'); },
      bigger: () => { if (libOpen !== lo) return; lo.promoted = !!promotePanel(rec.id) || lo.promoted; },
      // 2026-10-03: "Over the dashboard" -- the library goes, the panel it stood in for is shown as it was, and
      // the pick is put over the dashboard (`overlayHere`). Only where that can be done (`canOverlayHere`).
      ...(canOverlayHere() ? { overlay: async (item) => {
        if (libOpen !== lo || !item || !item.type) return false;
        closeLibrary('keep');
        return overlayHere(item.type);
      } } : {}),
    };
    try {
      lo.state = withTypeLayer(stateFor(LIBRARY_ROW), LIBRARY_TYPE);
      lo.inst = mountModule(LIBRARY_TYPE, extendCtx(childCtx({ id: `library:${rec.id}`, type: LIBRARY_TYPE }), {
        mount: slot, state: lo.state, events: null, libraryHost: () => libHost,
      }));
      await lo.state.load().catch(() => {});
      if (libOpen !== lo) return false;          // closed while its row loaded
      await lo.inst.init();
      if (libOpen !== lo) return true;           // already picked (an AI's request) or closed
      lo.state.startPolling?.();
    } catch (err) {
      console.error('kiosk: the library would not open', err);
      if (libOpen === lo) closeLibrary('failed');
      return false;
    }
    renderMods();
    return true;
  }
  /** What a Modules panel of its own is handed (`childCtx.libraryHost`): a pick turns THAT panel into the
   *  pick, in its place (Mike: "it would replace the modules module"). On a host page with its own switch
   *  (Home) the host is asked to do it, as for the AI's place. */
  function libraryHostFor(instanceId) {
    if (!instanceId) return null;
    const rec = () => menuPanelRecs().find((x) => x.id === instanceId) || null;
    return {
      mode: 'panel',
      get target() {
        const r = rec();
        return r ? { id: r.id, type: r.type, title: r.title || r.type, base: arr.baseTypeOf?.(r.id) || r.type } : null;
      },
      usage: libraryUsage,
      place: async (item) => {
        if (!item || !item.type || torn) return false;
        if (hostSwitch()) {
          try { hostPage.press('place', { id: instanceId, type: item.type, from: 'library' }); return true; }
          catch (err) { console.error('kiosk: host place', err); return false; }
        }
        return doSwitch(instanceId, item.type, item.settings || null);
      },
      // 2026-10-03: "Over the dashboard" -- this Modules panel stays, and the pick goes over the dashboard.
      ...(canOverlayHere() ? { overlay: (item) => (item && item.type && !torn ? overlayHere(item.type) : false) } : {}),
    };
  }

  // =================================================================================================
  // *** OVER THE DASHBOARD, AND "SHOW A SMALL CLOCK", FROM THIS SCREEN (2026-10-03). ***
  // Mike: "Where are the overlays? I'd like to make a dashboard that's full screen photos with a small clock
  // overlay somewhere." layout.js `addAsOverlay` argues where an overlay goes (a free corner, out of the lap);
  // arrangement.js SMALL_CLOCK_FIELD argues the corner clock's row. Two ways to do either:
  //   ON HOME (a host page with its own switch, `hostSwitch`): Home's settings are drafted and its arrangement
  //     is Home's to write (with Undo), so the press goes to the page -- `overlay { type }`, `smallclock { corner }`.
  //   ON A SCREEN OF ITS OWN (kiosk.html, a Pi), where this file may change the arrangement (`canChangeLayout`):
  //     the module is added to the screen (`profiles.addModule`), the layout or the corner is written where the
  //     Layout row writes (`layoutDoc`), and the screen is put together again the way the Layout row does it --
  //     a remount, like any arrangement change from this menu. A clock that is already the corner clock is
  //     never added twice: its corner is set, and 'off' hides it (its module and its settings kept).
  //   ANYWHERE ELSE (a preview, an embed with no page behind it): neither is offered -- a row or a button that
  //     cannot do what it says is not drawn.
  // =================================================================================================
  // (Declarations, not consts: a menu drawn before this line runs asks them, as it asks `lockedNow`.)
  function canAddHere() { return !torn && canChangeLayout() && typeof profiles?.addModule === 'function' && typeof profiles?.get === 'function'; }
  // The host page says which of these presses it answers (`host.handles(act)`; Home: 'overlay' and 'smallclock',
  // on the dashboard filling the window too, where its bar has no Switch module for `hostSwitch` to find).
  function hostHandles(act) {
    try { return !!hostPage && typeof hostPage.press === 'function' && hostPage.handles?.(act) === true; } catch { return false; }
  }
  function canOverlayHere() { return hostHandles('overlay') || canAddHere(); }
  /** The HUD module of `type` (an unplaced clock or camera) on this screen, or null. */
  function hudHere(type, layout) {
    const held = new Set([...((layout && layout.slots) || []), ...((layout && layout.placed) || []).map((p) => p && p.id)]);
    return (arr.profile()?.modules || []).find((m) => m.type === type && !held.has(m.id)) || null;
  }
  /** Put this screen together again with a new module and/or layout (the Layout row's way, `applyLayoutPreset`).
   *  `base`: the `kiosk` key as it was read before the wait (2026-10-04, later) -- see below. */
  async function rebuildHere(doc, kioskIn, base = undefined) {
    // *** THE WAIT IS MERGED, NOT LAID OVER (2026-10-04, later; the gap d40424f left). *** Both callers read the key,
    // wait on the server to add a module, then write the whole key back: a change heard in that wait (another device
    // -- a placement, a corner, the room) was gone. It is merged onto the key as it is now (doc_merge.js
    // `mergeKioskSave`, CONFLICT_PREFER), and a choice made here that gave way is said on the quiet line. What is
    // rebuilt below is the merge, so the screen shows what was saved.
    const now = (doc.get?.() || {}).kiosk || {};
    const m = mergeKioskSave(base, kioskIn, now, { prefer: CONFLICT_PREFER });
    const kiosk = m.kiosk;
    if (m.lost.length) sayLostEdit(profileId, m.lost);
    // Told FIRST, as the Layout row does: the 09-12 watch hears this write synchronously and must not reload for
    // a change this file applies itself. Only when the layout really changes (an unchanged one is never heard).
    const before = now.layout ?? null;
    if (JSON.stringify(before) !== JSON.stringify(kiosk.layout ?? null)) expectLayoutSig = JSON.stringify(kiosk.layout ?? null);
    doc.set({ kiosk });
    try {
      if (useDashboard && dash) {
        await doc.flush?.().catch?.(() => {});
        await swapDashboard(profileId, { remember: false });
      } else {
        arr.setProfile(await profiles.get(profileId));
        arr.resolve(kiosk.layout);
        await applyModules();
      }
    } catch (err) { console.error('kiosk: putting the screen together again', err); }
    try { if (menu.isOpen()) menu.refresh(); } catch { /* the menu may be gone */ }
    refreshViews();
    renderMods();
  }
  /** A module of `type` over the dashboard. Resolves true when it was done (or handed to the page). */
  async function overlayHere(type) {
    if (torn || !type) return false;
    if (hostHandles('overlay')) {
      try { hostPage.press('overlay', { type, from: 'library' }); return true; }
      catch (err) { console.error('kiosk: host overlay', err); return false; }
    }
    if (!canAddHere()) return false;
    const doc = layoutDoc();
    const cur = (doc.get?.() || {}).kiosk || {};
    try {
      if (HUD_TYPES.includes(type)) {
        const have = hudHere(type, cur.layout);
        const c = clockCornerOf({ kiosk: cur });
        // A corner clock that is off is turned on where it was set: what "over the dashboard" means for it.
        const next = type === 'clock' && (!have || c === 'off')
          ? { ...cur, clock: { ...(cur.clock || {}), corner: c === 'off' ? SMALL_CLOCK_FIELD.default : c } } : cur;
        if (have) {
          if (next !== cur) doc.set({ kiosk: next });       // only the corner: nothing remounts
          return true;
        }
        await profiles.addModule(profileId, type);
        await rebuildHere(doc, { ...next }, cur);      // (the base: read before the wait, merged in `rebuildHere`)
        return true;
      }
      const mod = await addMine(type);
      // *** PLACED ON THE KEY AS IT IS AFTER THE WAIT (2026-10-04, later), not the one read before it. *** "Put W
      // over the dashboard" is a choice that can be made again on whatever the layout now is (`addAsOverlay` is
      // pure), so it is: a panel moved elsewhere meanwhile stays moved, and W takes a corner that is free NOW.
      //   FOR this over merging (as `rebuildHere` does for the corner clock): adding an entry changes the placed
      //   list's shape, and doc_merge.js merges a list element by element only when its shape is unchanged -- so a
      //   merge would call ANY placement change elsewhere a clash and drop W. AGAINST: none found; there is nothing
      //   here a clash could be about. (The base still goes to `rebuildHere`, so it is one rule if this ever waits again.)
      const now = (doc.get?.() || {}).kiosk || {};
      const avoid = [];
      if (hudHere('clock', now.layout) && clockCornerOf({ kiosk: now }) !== 'off') avoid.push(clockCornerOf({ kiosk: now }));
      if (hudHere('camera', now.layout)) avoid.push((now.mirror && now.mirror.corner) || 'tr');
      const r = addAsOverlay(now.layout || null, mod.id, { type, avoid });
      // The one-at-a-time stage has nothing to float over: the new module simply joins it.
      await rebuildHere(doc, r.entry ? { ...now, layout: r.layout } : { ...now }, now);
      return true;
    } catch (err) {
      console.error('kiosk: over the dashboard', err);
      return false;
    }
  }
  /** "Small clock and mirror over a full-screen game" (arrangement.js CLOCK_GAMES_FIELD): beside the clock's corner. */
  function clockGamesHere(on) {
    if (torn) return;
    try {
      if (hostHandles('smallclock')) { hostPage.press('smallclock', { overGames: on, from: 'menu' }); return; }
      const doc = layoutDoc();
      const cur = (doc.get?.() || {}).kiosk || {};
      doc.set({ kiosk: { ...cur, clock: { ...(cur.clock || {}), overGames: on } } });
    } catch (err) { console.error('kiosk: small clock over games', err); }
  }
  /** "Show a small clock": `corner` is one of CLOCK_CORNERS. A corner with no corner clock adds one. */
  async function smallClockHere(corner) {
    if (torn || !CLOCK_CORNERS.includes(corner)) return false;
    if (hostHandles('smallclock')) {
      try { hostPage.press('smallclock', { corner, from: 'menu' }); return true; }
      catch (err) { console.error('kiosk: host small clock', err); return false; }
    }
    if (!canAddHere()) return false;
    const doc = layoutDoc();
    const cur = (doc.get?.() || {}).kiosk || {};
    const have = hudHere('clock', cur.layout);
    const next = { ...cur, clock: { ...(cur.clock || {}), corner } };
    if (have || corner === 'off') {
      // Only the corner: applied by the settings subscribe (arrangement.js applyLayout), nothing remounts.
      doc.set({ kiosk: next });
      try { if (menu.isOpen()) menu.refresh(); } catch { /* the menu may be gone */ }
      return true;
    }
    try { await profiles.addModule(profileId, 'clock'); } catch (err) { console.error('kiosk: adding a small clock', err); return false; }
    await rebuildHere(doc, next, cur);                 // (the base: read before the wait, merged in `rebuildHere`)
    return true;
  }
  // =================================================================================================
  // *** A NEW MODULE FROM THE ONE EDITOR (row 2.145, adding a module, stage 1; 2026-11-02). *** What the editor's
  // `adder` does (editor.js `addModule`): the module is added to this screen (`profiles.addModule`), placed ON THE
  // SCREEN on top of what is placed there (its spot and size the render-time defaults, layout.js PLACED_DEFAULTS, so
  // nothing is written for them), and the screen put together again the way "Over the dashboard" does (`rebuildHere`).
  // A clock or a camera becomes the corner clock or the mirror, as it does from the library; one already there is
  // not added twice (Undo would then have to tell "added" from "only turned on"). The one-at-a-time stage takes the
  // module as one more turn. Its Undo (`remove`) takes the module off the screen and puts it together again.
  // NOT WHILE A CALL IS ON (proposed, proposal_editor_add_module_20261102.md): putting the screen together again
  // remounts every panel, and a call is the one thing that cannot be restarted without the other person.
  // Only on a screen of its own (`canAddHere`), not on the dashboard path, whose editor is the windows.
  // =================================================================================================
  const EDITOR_ADD_WORDS = Object.freeze({
    notHere: 'Modules are not added to this screen from here.',
    unknown: 'There is no module of that kind.',
    call: 'It waits until the call ends: adding puts the screen together again.',
    corner: 'This screen has one in a corner already.',
    failed: 'It could not be added. Nothing changed.',
    takeBack: 'It could not be taken away from here.',
    // (stage 2) Nothing on the screen for the library to stand in for.
    nowhere: 'There is no panel here for the list of modules to open in.',
  });
  // A call on or ringing: the same test the version hold makes (`versionHold`, 'call') -- the notice object exists all the
  // time, so it is whether it SHOWS; a Call panel's ring counts until the caller's own give-up time and a margin.
  const callOnNow = () => {
    try {
      return !!(callTransport?.isLive?.() || callView || callNotice?.showing?.()
        || (vRingingAt !== null && Date.now() - vRingingAt < NOTICE_RING_MS + 30 * 1000));
    } catch { return true; }
  };
  function editorAdder() {
    if (embedded || previewLayout) return null;
    return { add: (type, opts) => addFromEditor(type, opts), remove: (id) => takeBackFromEditor(id), choose: (near) => chooseFromEditor(near) };
  }
  // *** STAGE 2 (2026-11-02): WHAT IS ADDED IS CHOSEN IN THE MODULES LIBRARY, the one chooser this site has (Mike's list
  // 2026-11-02 item 14: A, Code's suggestion, built as the default while Mike decides; B, a list in the dashboard's row, is
  // the other way). `openLibraryAt` in its 'add' mode, standing in the chosen panel's place (or the first one's, for the
  // dashboard itself): its own title and Cancel; no Over the dashboard, no Bigger, no lock refusal; it TAKES the switch
  // from the editor while it is open and gives it back; a press on it starts the editor's wait again; the editor's
  // "press a panel to choose it" leaves it alone (editor.js); closing the editor closes it. Resolves { ok, type, settings }
  // on a pick (the library gone first), { ok: false, cancelled: true } on Cancel / back / its own wait, or { ok: false, why }.
  function chooseFromEditor(nearId = null) {
    if (torn) return Promise.resolve({ ok: false, why: '' });
    if ((useDashboard && dash) || !canAddHere()) return Promise.resolve({ ok: false, why: EDITOR_ADD_WORDS.notHere });
    if (callOnNow()) return Promise.resolve({ ok: false, why: EDITOR_ADD_WORDS.call });
    const recs = menuPanelRecs().filter((r) => r && r.el && r.el.parentNode);
    const rec = (nearId && recs.find((r) => r.id === nearId)) || recs[0] || null;
    if (!rec) return Promise.resolve({ ok: false, why: EDITOR_ADD_WORDS.nowhere });
    return new Promise((resolve) => {
      let done = false;
      const fin = (v) => { if (!done) { done = true; resolve(v); } };
      openLibraryAt(rec.id, {
        mode: 'add',
        onPick: (item) => { fin({ ok: true, type: item.type, settings: item.settings || null }); return true; },
        onCancel: () => fin({ ok: false, cancelled: true, why: '' }),
      }).then((ok) => { if (!ok) fin({ ok: false, why: EDITOR_ADD_WORDS.failed }); })
        .catch(() => fin({ ok: false, why: EDITOR_ADD_WORDS.failed }));
    });
  }
  /** `settings` (stage 2): some cards are a module with choices made (library.js `presetItems`), made on the new panel's
   *  row as a switch does (`doSwitch`). A pick counts toward the library's Recent and Most used, as a switch's does. */
  async function addFromEditor(type, { settings = null } = {}) {
    const r = await addFromEditorNow(type);
    if (r.ok && !torn) {
      rememberSwitch(type);
      if (settings && typeof settings === 'object') {
        try { menuPanelRecs().find((x) => x.id === r.id)?.state?.set?.(settings); } catch (err) { console.error('kiosk: a scene’s setting', err); }
      }
    }
    return r;
  }
  async function addFromEditorNow(type) {
    if (torn) return { ok: false, why: '' };
    if (!type || !getManifest(type)) return { ok: false, why: EDITOR_ADD_WORDS.unknown };
    if ((useDashboard && dash) || !canAddHere()) return { ok: false, why: EDITOR_ADD_WORDS.notHere };
    if (callOnNow()) return { ok: false, why: EDITOR_ADD_WORDS.call };
    const doc = layoutDoc();
    const cur = (doc.get?.() || {}).kiosk || {};
    try {
      if (HUD_TYPES.includes(type)) {
        if (hudHere(type, cur.layout)) return { ok: false, why: EDITOR_ADD_WORDS.corner };
        const c = clockCornerOf({ kiosk: cur });
        const next = type === 'clock' && c === 'off' ? { ...cur, clock: { ...(cur.clock || {}), corner: SMALL_CLOCK_FIELD.default } } : cur;
        const mod = await profiles.addModule(profileId, type);
        await rebuildHere(doc, { ...next }, cur);
        return { ok: true, id: mod.id, where: 'corner' };
      }
      const mod = await addMine(type);
      // Placed on the key as it is AFTER the wait, as `overlayHere` does (its reasoning holds: a placement is a choice
      // that can be made again on whatever the layout now is).
      const now = (doc.get?.() || {}).kiosk || {};
      if (!now.layout) { await rebuildHere(doc, { ...now }, now); return { ok: true, id: mod.id, where: 'stage' }; }
      const placed = Array.isArray(now.layout.placed) ? now.layout.placed : [];
      const layers = placed.filter((p) => p && p.place === 'screen' && Number.isFinite(Number(p.layer))).map((p) => Number(p.layer));
      const onTop = placed.some((p) => p && p.place === 'screen') ? (layers.length ? Math.max(...layers) : 0) + 1 : 0;
      const entry = { id: mod.id, place: 'screen', ...(onTop ? { layer: onTop } : {}) };
      await rebuildHere(doc, { ...now, layout: { ...now.layout, placed: [...placed, entry] } }, now);
      return { ok: true, id: mod.id, where: 'placed' };
    } catch (err) {
      console.error('kiosk: adding a module from the editor', err);
      return { ok: false, why: EDITOR_ADD_WORDS.failed };
    }
  }
  async function takeBackFromEditor(id) {
    if (torn || !id) return { ok: false, why: '' };
    if ((useDashboard && dash) || !canAddHere() || typeof profiles?.removeModule !== 'function') return { ok: false, why: EDITOR_ADD_WORDS.takeBack };
    if (callOnNow()) return { ok: false, why: EDITOR_ADD_WORDS.call };
    const doc = layoutDoc();
    const cur = (doc.get?.() || {}).kiosk || {};
    const L = cur.layout;
    const next = L ? { ...cur, layout: { ...L,
      ...(Array.isArray(L.placed) ? { placed: L.placed.filter((p) => p && p.id !== id) } : {}),
      ...(Array.isArray(L.slots) ? { slots: L.slots.map((s) => (s === id ? null : s)) } : {}) } } : cur;
    try {
      await profiles.removeModule(profileId, id);
      await rebuildHere(doc, next, cur);
      return { ok: true };
    } catch (err) {
      console.error('kiosk: taking back a module added from the editor', err);
      return { ok: false, why: EDITOR_ADD_WORDS.takeBack };
    }
  }
  /** What the row shows: the corner clock's corner, or Off when this screen has none. */
  function smallClockNow() {
    let cur = {};
    try { cur = (layoutDoc().get?.() || {}).kiosk || {}; } catch { cur = {}; }
    if (!hudHere('clock', arr.layout() || cur.layout)) return 'off';
    return clockCornerOf({ kiosk: cur });
  }
  async function pickInPlace(lo, item) {
    if (libOpen !== lo || lo.picking || !item || !item.type) return false;
    lo.picking = true;
    try {
      if (lo.onPick) {
        closeLibrary('picked-host');
        return (await lo.onPick(item)) !== false;
      }
      const ok = await doSwitch(lo.id, item.type, item.settings || null);
      // On success the box holds the new module: shown again, the library gone. On failure the arrangement
      // put the old module back in the box; the library stays and says nothing changed.
      if (ok && libOpen === lo) closeLibrary('picked');
      return ok;
    } catch (err) {
      console.error('kiosk: switching from the library', err);
      return false;
    } finally { lo.picking = false; }
  }
  /** The library goes; the panel's box is shown again. Returns false when there was none. */
  function closeLibrary(why = 'keep') {
    const lo = libOpen;
    if (!lo) return false;
    libOpen = null;
    if (lo.inst) { try { lo.inst.destroy(); } catch (err) { console.error('kiosk: closing the library', err); } }
    else { try { lo.state?.destroy?.(); } catch { /* gone */ } }
    try { lo.slot.remove(); } catch { /* gone */ }
    try { lo.host.style.display = lo.hiddenStyle || ''; } catch { /* gone */ }
    // The panel it stood in for, as it was. Not after a switch: that box holds a new module that never hid.
    if (why !== 'picked' && why !== 'gone') {
      try { menuPanelRecs().find((r) => r.id === lo.id)?.instance?.onShow?.({ by: 'auto' }); } catch (err) { console.error('kiosk: showing a panel again', err); }
    }
    if (lo.promoted) { try { demotePanel(); } catch { /* already smaller */ } }
    if (!torn) holdLibraryScan(false);
    if (why !== 'picked' && why !== 'picked-host' && typeof lo.onCancel === 'function') {
      try { lo.onCancel(why); } catch (err) { console.error('kiosk: library cancel', err); }
    }
    if (!torn) renderMods();
    return true;
  }
  async function doSwitch(id, type, apply = null) {
    // A locked panel is not switched, however the pick arrived (see `lockedNow`).
    if (lockedNow(id)) { sayLocked(menuPanelRecs().find((r) => r.id === id) || null); return false; }
    let ok = false;
    try { ok = !!(await arr.switchPanel(id, type)); } catch (err) { console.error('kiosk: switch module', err); ok = false; }
    if (ok) {
      rememberSwitch(type);
      // Some cards are a module with choices made (library.js `presetItems`): made on the panel's new row.
      if (apply && typeof apply === 'object') {
        try { menuPanelRecs().find((r) => r.id === id)?.state?.set?.(apply); } catch (err) { console.error('kiosk: a scene’s setting', err); }
      }
    }
    try { if (menu.isOpen()) menu.refresh(); } catch { /* the menu may be gone */ }
    refreshViews();
    renderMods();
    return ok;
  }
  // While the library stands in a place it takes the verbs (the router is paused): the same nine a panel
  // would get, and the panel-step pair as next / prev, so the arrow keys and a two-switch setup walk it.
  for (const [verb, as] of [['next', 'next'], ['prev', 'prev'], ['select', 'select'], ['back', 'back'], ['up', 'up'],
    ['down', 'down'], ['left', 'left'], ['right', 'right'], ['focus-next', 'next'], ['focus-prev', 'prev']]) {
    offsScreen.push(bus.subscribe(verbTopic(verb), () => {
      // (A call notice or a hosted call over the panels has the scan while it shows: see `holdCallScan`.)
      // (Row 2.145, stage 2: opened by the one editor's Add, it takes the switch FROM the editor while it is open.)
      if (!libOpen || torn || screensOpen || (editScanHeld && libOpen.mode !== 'add') || callScanHeld) return;
      try { if (menu?.isOpen?.()) return; } catch { /* not up yet */ }
      try { libOpen.inst?.impl?.verb?.(as); } catch (err) { console.error('kiosk: library verb', err); }
      if (libOpen?.mode === 'add') armEditIdle();
    }));
  }

  // ---- A TV'S THINGS, ON THE SOUND TAB (2026-10-02; panel_sound.js) -----------------------------------
  // For a panel that is a dashboard showing another one: one row per thing on it that makes sound, "On" /
  // "Muted", kept on the TV's own row. The things are what the bus knows is playing ON the TV (its
  // `within`), named by the TV's own dashboard where it can say.
  function nestedSoundRows(rec) {
    let inner = [];
    try { inner = audio.ownersWithin?.(rec.id) || []; } catch { inner = []; }
    if (!inner.length) return [];
    let names = new Map();
    try {
      const a = rec.instance?.impl?.arrangement?.();
      const recs = a ? [a.stageRec?.(), ...(a.slotRecs || []), ...(a.placedRecs || [])].filter(Boolean) : [];
      names = new Map(recs.map((r) => [r.id, r.title || r.type]));
    } catch { names = new Map(); }
    const muted = () => nestedMutedFrom(rec.state.get() || {});
    return inner.map((id) => ({
      kind: 'item', id: `nested-sound:${id}`,
      label: `On it: ${names.get(id) || 'something playing'}`,
      hint: muted()[id] ? 'Muted' : 'On',
      run: () => {
        const cur = { ...muted() };
        if (cur[id]) delete cur[id]; else cur[id] = true;
        try { rec.state.set({ [NESTED_MUTED_KEY]: cur }); } catch (err) { console.error('kiosk: TV sound', err); }
      },
    }));
  }

  // ---- PAUSE / PLAY: ONE BUTTON FOR THE SELECTED PANEL (2026-10-02) -------------------------------------
  //
  // Mike: "Modules shouldn't really have a pause. That's a universal function. If anything, stuff like that
  // should maybe belong to the transport bar? Is that a sensible approach? Should continuing to play be the
  // default for everything? Is there already a standard for different things."
  //
  // THE STANDARD ALREADY EXISTED, and it is why this is small: the `pause` and `play` VERBS (actions.js
  // MEDIA_VERBS). A spoken "pause", a bound switch and the router already send them to the focused panel,
  // and YouTube, Karaoke, Music and Brick breaker already answer them. What was missing was a BUTTON.
  //
  // BOTH SIDES, argued:
  //   FOR a pause on each module (what there was): a module knows what "paused" means for it -- a game
  //     freezes its ball, a video holds its frame, a quiz stops its timer -- and can draw its own state.
  //   FOR one universal pause on the bar (chosen): pausing is the same act everywhere to the person doing it,
  //     a switch user should not have to find a different pause inside every panel, and ONE place to press
  //     it means one thing to bind, one word to say and one button to learn. The module still decides what
  //     pause MEANS -- the verb arrives and it does its own thing -- so nothing a module knows is lost.
  // WHO CAN PAUSE: a module that answers BOTH verbs in the verb map (MODULE_VERBS; `answersPause`). ARGUED
  //   against a manifest flag (`pausable: true`): the map is already the declaration the router acts on, and a
  //   second list could say "pausable" about a module the verb never reaches -- a button that looks live and
  //   is not, which is worse than a dimmed one. A module that answers neither gets a DIMMED button saying so
  //   (D16: never hidden).
  // WHICH WAY IT IS: no module reports "am I paused" (module.js has no such contract), so the shell
  //   remembers what IT last sent each panel, and also what a spoken or switched pause / play sent while that
  //   panel had focus. If the module was paused some other way (YouTube's own controls), the button may say
  //   "Pause" over a paused video: pressing it sends `pause` again, which is harmless (the verbs are
  //   idempotent), and the next press is "Play". Never a wrong action, at worst one extra press.
  // KEEP PLAYING IS THE DEFAULT FOR EVERYTHING, as it is today: nothing pauses unless somebody presses, and a
  //   hidden panel keeps playing unless its own "when this panel is hidden" says otherwise (hide_sound.js;
  //   its "pause it" now uses these same verbs).
  // MENU AND ROUTER: sent straight to the panel's own instance topic, not through the router, so the menu's
  //   row works while the menu holds the switch (the router is paused then).
  const pausedPanels = new Set();
  const canPausePanel = (rec) => {
    if (!rec) return false;
    try { const own = ownVerbsOf(rec.id); return ['pause', 'play'].every((v) => !!verbTarget(rec.type, v) || !!own?.[v]); } catch { return false; }
  };
  function playPauseState() {
    let rec = null;
    try { rec = panelSubject(); } catch { rec = null; }      // (none while a piece of the room is selected)
    // (2026-11-08) A panel that SAYS whether it is paused (`mediaControls`, Music today) is believed over the shell's memory: it
    // may have been paused on the panel itself, by voice, or have stopped.
    const m = mediaOf(rec);
    return { can: m ? m.canPlay !== false : canPausePanel(rec), paused: m ? !!m.paused : (!!rec && pausedPanels.has(rec.id)),
      name: rec ? panelName(rec) : null, id: rec ? rec.id : null };
  }
  // *** STOP, REWIND, FAST FORWARD (Mike, 2026-11-08: "There should be play/pause, stop, fast forward, and rewind buttons on the
  // transport bar when the music module is selected."). *** The pages' pattern: the panel's own `mediaControls()` says what it
  // can do, the bars show the three only for such a panel (so every other panel's bar and switch walk are as they were), and
  // a press goes to the panel as a verb (actions.js MODULE_VERBS), the same one a bound switch sends.
  function mediaOf(rec) {
    try { return rec?.instance?.impl?.mediaControls?.() || null; } catch { return null; }
  }
  function mediaState() {
    let rec = null;
    try { rec = voiceOpen.rec() || panelSubject(); } catch { rec = null; }
    const m = mediaOf(rec);
    if (m) return { ...m, id: rec.id, name: panelName(rec) };
    // (row 2.894) Something somebody built answers the ones it has a name for. One of its own buttons on the bar that calls the
    // same name is that button already: two that do one thing would be two stops for a switch.
    const all = rec ? ownVerbsOf(rec.id) : null, own = {};
    for (const v of OWN_MEDIA_VERBS) if (all?.[v] && !all[v].onBar) own[v] = { label: all[v].label, ...(all[v].near ? { near: true } : {}) };
    return Object.keys(own).length ? { own, id: rec.id, name: panelName(rec) } : null;
  }
  // *** WHAT A PANEL SAYS SOME OF NIMROD'S VERBS DO IN IT (row 2.894; Mike, 2026-12-29: "this function is called rewind, and then
  // anything ... that calls rewind in that ends up being that function"). *** `ownVerbs()` is { verb: { label, onBar?, near? } }, and
  // `pressVerb(verb)` does it, both on the module (modules/made.js, from maker_play.js). ASKED OF THE PANEL each time, and not kept
  // in MODULE_VERBS: every made thing is one type, and two of them may mean different things by Rewind.
  function ownVerbsOf(id) { try { return barPanelImpl(id)?.ownVerbs?.() || null; } catch { return null; } }
  function pressOwnVerb(id, verb) {
    try { return !!barPanelImpl(id)?.pressVerb?.(verb); } catch (err) { console.error('kiosk: a verb of its own', err); return false; }
  }
  function mediaPress(verb) {
    if (torn) return false;
    let rec = null;
    try { rec = voiceOpen.rec() || panelSubject(); } catch { rec = null; }
    if (!rec || !(mediaOf(rec) || ownVerbsOf(rec.id))) return false;
    return sendPanelVerb(rec, verb);
  }
  function sendPanelVerb(rec, verb) {
    const t = verbTarget(rec.type, verb);
    if (!t) return pressOwnVerb(rec.id, verb);
    const topic = typeof bus.instanceTopic === 'function' ? bus.instanceTopic(rec.id, t.topic) : t.topic;
    bus.publish(topic, t.payload, { from: 'transport' });
    return true;
  }
  function playPauseSelected(id = null) {
    if (torn) return null;
    let rec = null;
    try { rec = id ? (menuPanelRecs().find((r) => r.id === id) || null) : panelSubject(); } catch { rec = null; }
    if (!canPausePanel(rec)) return null;
    const said = mediaOf(rec);
    const verb = (said ? said.paused : pausedPanels.has(rec.id)) ? 'play' : 'pause';
    sendPanelVerb(rec, verb);
    if (verb === 'pause') pausedPanels.add(rec.id); else pausedPanels.delete(rec.id);
    syncPlayPause();
    return verb;
  }
  // *** A GAME'S OWN BUTTONS ON THE PLACED BAR (row 2.718; shell_verbs.js SHELL_GAME_BAR_* has the whole hand-over). ***
  // ONLY A GAME THAT IS ALL THERE IS TO SEE (`panelFillsScreen`). With other panels beside it the bar is everybody's, and one
  // that changed its buttons and its height each time a panel was picked would move under the person pressing it.
  function gameBarState() {
    let rec = null;
    // (row 2.767) One opened over the dashboard and filling it is all there is to see too, with the button back to the page it was
    // chosen on first (voice_open.js mountView argues it).
    let over = null;
    try { over = voiceOpen.current(); } catch { over = null; }
    try { rec = voiceOpen.rec() || (over ? null : panelSubject()); } catch { rec = null; }
    if (!rec || !(over ? over.place === 'full' : panelFillsScreen(rec.id))) return null;
    if (!over && rec.instance?.impl?.barWith === 'picked') return null;     // it joins the usual bar (pickedBarState, below)
    let items = null;
    try { items = rec.instance?.impl?.barButtons?.() || null; } catch { items = null; }
    // Plain words and yes or no, and nothing else a game has on its own list: another screen can be sent this (a phone that shows the bar).
    items = (Array.isArray(items) ? items : []).map(({ key, label, on, off, chosen, near }) => ({ key, label, on: !!on, off: !!off, ...(chosen == null ? {} : { chosen: !!chosen }), ...(near ? { near: true } : {}) }));
    if (over?.backTo) items = [{ key: BAR_BACK_KEY, label: `\u25C2 ${over.backTo}` }, ...items];
    // The menu, one press away in every game, not behind "More" (Mike: "there is no settings menu", with it there).
    if (items.length) items = [...items, ...fullScreenItem(), { key: BAR_SETTINGS_KEY, label: '\u2699 Settings' }];
    return items.length ? { id: rec.id, name: over?.name || panelName(rec), items, over: rec.instance?.impl?.barOver === true } : null;
  }
  const BAR_BACK_KEY = 'shell-back', BAR_SETTINGS_KEY = 'shell-settings', BAR_FULL_KEY = 'shell-full';     // the shell's own among a game's: never handed to the game
  // FULL SCREEN BESIDE IT (Mike, 2026-12-27: with the word games "the full screen button isn't on the transport bar. There's like a
  // separate full screen button for some reason"). It was on the bar, behind More, so the Modules page's own was the only one to be seen.
  // Not where the browser itself was started full screen (a Pi's launcher): it is full already, and a press would close the window under
  // the game. There it stays behind More. Nor in a browser that has none to give (an iPhone's).
  function fullScreenItem() {
    const kind = fullscreenKind(fsOpts());
    if (kind === 'browser' || (kind === 'none' && !canEnterFullscreen(root))) return [];
    return [{ key: BAR_FULL_KEY, label: kind === 'page' ? '\u26F6 Leave full screen' : '\u26F6 Full screen' }];
  }
  const barPanelImpl = (id) => {
    try {
      const over = voiceOpen.rec();
      return (over?.id === id ? over : menuPanelRecs().find((r) => r.id === id))?.instance?.impl || null;
    } catch { return null; }
  };
  // *** THE PICKED PANEL'S OWN FEW BUTTONS, ON EITHER BAR (panel_buttons.js has the hand-over, and the argument). ***
  // PICKED as the Settings panel means it (`notePicked`): the panel last pressed, or the one a switch or its name on the bar moved to.
  // Not `panelSubject()` alone: a press inside a panel does not move that one, so a finger on the weather would never have brought them up.
  function pickedBarState() {
    let rec = null, subject = null;
    try { subject = panelSubject(); } catch { subject = null; }
    try { rec = voiceOpen.rec() || menuPanelRecs().find((r) => r.id === pickedId) || subject; } catch { rec = subject; }
    const lent = (r) => {
      const impl = r?.instance?.impl;
      if (impl?.barWith !== 'picked') return null;
      let list = null;
      try { list = impl.barButtons?.() || null; } catch { list = null; }
      return Array.isArray(list) && list.length ? list : null;
    };
    // A PRESS ON A PANEL WITH NOTHING FOR THE BAR LEAVES THE LIT TAB'S BUTTONS THERE (2026-12-29). The tab is `panelSubject()`, and a
    // press does not move it. The buttons went, the tab still said the panel they belong to, and that panel had put its own away for
    // the bar, so they were nowhere. ARGUED against moving the tab with the press: it says what a switch works, and somebody else's
    // touch on another panel would change that. Touch a panel with buttons of its own and those come up, under its own name.
    let items = lent(rec);
    if (!items && subject && subject.id !== rec?.id) { rec = subject; items = lent(rec); }
    if (!items) return null;
    // Back and Next are put away only when they would do the same thing to the same panel.
    const nav = subject?.id === rec.id && ['prev', 'next'].every((d) => items.some((it) => it.does === d));
    return { id: rec.id, name: panelName(rec), items, nav };
  }
  let pickedCarried = null;       // whether panels were last told that a bar can come up with their buttons on it
  // A bar that is away for a moment can still come up at a touch. One put away by its key, or that waits to be asked, cannot: then
  // the panels draw their own, so there is no screen where the buttons are nowhere.
  const barCanCarry = () => barMayPopUp() || (embedded && barShowing());
  function tellPicked() {
    if (torn) return;
    const s = pickedBarState();
    paintPickedBar(controlsEl.querySelector('.k-actions'), s, (id, key) => bus.publish(SHELL_GAME_BAR_PRESS, { id, key, from: 'kiosk' }));
    barRow?.sync(s);
    if (useDashboard) bus.publish(SHELL_STATE, { pickedBar: s });
    const on = barCanCarry();
    pickedCarried = on;
    for (const r of new Set([...menuPanelRecs(), voiceOpen.rec()])) {
      const impl = r?.instance?.impl;
      if (impl?.barWith === 'picked') { try { impl.barCarries?.(on); } catch (err) { console.error('kiosk: picked panel', err); } }
    }
  }
  function syncCarried() { try { if (barCanCarry() !== pickedCarried) tellPicked(); } catch { /* not built yet */ } }
  function tellGameBar() {
    try { tellPicked(); } catch { /* not built yet: the next repaint says it */ }
    if (!useDashboard || torn) { barNumbers?.sync(); return; }
    let gb = null;
    try { gb = gameBarState(); } catch { gb = null; }
    try { bus.publish(SHELL_STATE, { gameBar: gb }); } catch { /* not load-bearing */ }
    try { barNumbers?.sync(); } catch (err) { console.error('kiosk: bar numbers', err); }
  }
  let barNumbers = null;           // hardware buttons 1 to 8, for what is on the bar (made below, once there is a bar)
  let gameBarOn = null;            // the panel whose buttons the bar is showing now
  function gameBarShown(id) {
    if (id === gameBarOn) return;
    const was = gameBarOn; gameBarOn = id || null;
    for (const [who, on] of [[was, false], [gameBarOn, true]]) {
      if (who && barPanelImpl(who)?.barWith !== 'picked') { try { barPanelImpl(who)?.barCarries?.(on); } catch (err) { console.error('kiosk: game bar', err); } }
    }
    try { voiceOpen.barCarries(!!gameBarOn && gameBarOn === voiceOpen.current()?.id); } catch { /* nothing is open */ }
  }
  // *** PAGES (row 2.190). *** The picked panel's pages (its boards or views), from its own `pages()`: { count, at, label,
  // locked }, or null for a module with one face. The bars show Previous page / Next page only for count > 1 (so the bar
  // and a switch walk stay short everywhere else), dimmed while locked. A press goes to the panel as `page-next` /
  // `page-prev` (actions.js MODULE_VERBS), the same topic a bound switch sends.
  function pagesState() {
    let rec = null;
    try { rec = voiceOpen.rec() || panelSubject(); } catch { rec = null; }
    let p = null;
    try { p = rec?.instance?.impl?.pages?.() || null; } catch { p = null; }
    return p && p.count > 1 ? { count: p.count, at: p.at, label: p.label || '', locked: !!p.locked, id: rec.id } : null;
  }
  function turnPagePanel(d) {
    if (torn) return false;
    let rec = null;
    try { rec = voiceOpen.rec() || panelSubject(); } catch { rec = null; }
    if (!rec) return false;
    const ok = sendPanelVerb(rec, d > 0 ? 'page-next' : 'page-prev');
    setTimeout(() => { try { syncPlayPause(); } catch { /* gone */ } }, 0);
    return ok;
  }
  function paintPages(s) {
    for (const [act, say] of [['pageprev', 'the board or view before this one'], ['pagenext', 'the next board or view']]) {
      const b = controlsEl?.querySelector?.(`[data-act="${act}"]`);
      if (!b) continue;
      b.hidden = !s;
      b.disabled = !!s?.locked;
      b.title = s ? (s.locked ? 'locked: unlock it to change its page' : `${say} (now: ${s.label}, ${s.at + 1} of ${s.count})`) : say;
    }
  }
  // *** SHUFFLE (row 2.714). *** The picked panel's own, read like its pages: shell_verbs.js SHELL_SHUFFLE has the hand-over.
  function shuffleOf() {
    try { return (voiceOpen.rec() || panelSubject())?.instance?.impl?.shuffle?.() || null; } catch { return null; }
  }
  function shuffleState() {
    const s = shuffleOf();
    return s ? { others: s.others, keep: s.keep.map(({ key, label, on }) => ({ key, label, on: !!on })) } : null;
  }
  function shufflePress(n = null) {
    if (torn) return false;
    const s = shuffleOf();
    if (!s) return false;
    const ok = n === null ? s.go() : (s.keep[n] ? s.set(s.keep[n].key) : false);
    try { syncPlayPause(); } catch { /* gone */ }
    return ok;
  }
  // (row 2.894) What the bar last said about a made panel's own verbs. Panels say "my buttons changed" at every step of a light, so
  // the whole bar is painted again only when these differ.
  let ownSaid = '';
  function syncOwnVerbs() {
    let now = '';
    try { now = JSON.stringify([mediaState()?.own || null, playPauseState().can]); } catch { return; }
    if (now !== ownSaid) syncPlayPause();
  }
  function syncPlayPause() {
    const s = playPauseState();
    try { paintPlayPause(controlsEl.querySelector('[data-act="playpause"]'), s); } catch { /* not drawn yet */ }
    let pg = null;
    try { pg = pagesState(); paintPages(pg); } catch { pg = null; /* not drawn yet */ }
    if (useDashboard) { try { bus.publish(SHELL_STATE, { pages: pg }); } catch { /* not load-bearing */ } }
    let sh = null;
    try { sh = shuffleState(); paintShuffle(controlsEl, sh); } catch { sh = null; /* not drawn yet */ }
    if (useDashboard) { try { bus.publish(SHELL_STATE, { shuffle: sh }); } catch { /* not load-bearing */ } }
    // (2026-11-08) Stop, Rewind and Fast forward follow the same selection.
    let md = null;
    try { md = mediaState(); paintMediaButtons(controlsEl, md); } catch { md = null; /* not drawn yet */ }
    try { ownSaid = JSON.stringify([md?.own || null, s.can]); } catch { /* asked before this panel is built */ }
    if (useDashboard) { try { bus.publish(SHELL_STATE, { media: md }); } catch { /* not load-bearing */ } }
    // (row 2.191) Mirror: dimmed on a dashboard with no camera panel, where it used to look live and do nothing.
    let mi = null;
    try { mi = mirrorState(); paintMirror(controlsEl.querySelector('[data-act="mirror"]'), mi); } catch { mi = null; /* not drawn yet */ }
    if (useDashboard && mi) { try { bus.publish(SHELL_STATE, { mirror: mi }); } catch { /* not load-bearing */ } }
    // Bigger / Smaller follows the same selection (2026-10-02 evening; transport_bar.js paintBigger).
    let b = null;
    try {
      b = biggerState();
      paintBigger(controlsEl.querySelector('[data-act="bigger"]'), b);
      paintSmaller(controlsEl.querySelector('[data-act="smaller"]'), b);
    } catch { b = null; /* not built yet */ }
    if (useDashboard) { try { bus.publish(SHELL_STATE, b ? { playPause: s, bigger: b } : { playPause: s }); } catch { /* not load-bearing */ } }
    // (row 2.191) ✎ Edit panel follows the same selection, and says when a panel is being edited.
    let ep = null;
    try { ep = editPanelState(); paintEditPanel(controlsEl.querySelector('[data-act="editpanel"]'), ep); } catch { ep = null; /* not built yet */ }
    if (useDashboard && ep) { try { bus.publish(SHELL_STATE, { editPanel: ep }); } catch { /* not load-bearing */ } }
    paintGroups();
    tellGameBar();
    return s;
  }
  // (row 2.191) THE PLAIN BAR'S GROUPS, SEEN, AND "ARRANGE ▸" (transport_bar.js argues both). `arrangeOpen` is this bar's
  // own: opened by its button, folded by `foldArrange` when the bar hides or the switch scan lets go. The screen's
  // "Arrange buttons on the bar: Always shown" keeps it open. Guarded: paintSave can run before this line has.
  let arrangeOpen = false;
  function paintGroups() {
    try {
      const actionsEl = controlsEl.querySelector('.k-actions');
      drawArrangeToggle(actionsEl, () => { arrangeOpen = !arrangeOpen; paintGroups(); });
      let b = null;
      try { b = biggerState(); } catch { b = null; }
      paintBarGroups(actionsEl, { open: arrangeOpen || arrangeOpenFrom(settings.get() || {}, arrangeOpenDefault), byHand: arrangeOpen, waiting: arrangeWaiting(saveState(), b) });
    } catch { /* not built yet: the next repaint draws it */ }
  }
  // `both`: the switch scan let go, which is about whichever bar it held, so a placed bar is told too. The plain bar's own
  // hiding is not: it says nothing about a placed bar somebody may be using.
  function foldArrange(both = false) {
    try {
      plainTabs?.rest();
      soundSection?.fold(); musicSection?.fold(); pdfSection?.fold(); barRow?.fold();
      for (const r of new Set([...menuPanelRecs(), voiceOpen.rec()])) { const impl = r?.instance?.impl; if (impl?.barWith === 'picked') impl.barFold?.(); }
      if (arrangeOpen) { arrangeOpen = false; paintGroups(); }
      if (both && useDashboard) bus.publish(SHELL_STATE, { arrangeFold: true });
    } catch { /* not built yet: nothing is open */ }
  }
  // What the bars' ✎ Edit panel says (row 2.191). `on`: a panel is being edited in place now (whichever arrangement shows
  // the panels marks its box `data-editing`, edit_mode.js), so the press stops it; else the picked panel can be edited.
  function editPanelState() {
    let rec = null;
    try { rec = panelSubject(); } catch { rec = null; }
    let on = false;
    try { on = !!kioskEl.querySelector('[data-editing]'); } catch { on = false; }
    // A module opened by voice is not a panel of this dashboard, so there is nothing for the press to edit (Bigger's rule).
    let voiceUp = false;
    try { voiceUp = voiceOpen.isOpen(); } catch { voiceUp = false; }
    return { can: on || (!!rec && !voiceUp), on, name: rec ? panelName(rec) : null };
  }
  // Editing starts and stops by many roads (the bar, the menu, a switch, a voice, the corner, a quiet while), and every
  // one of them marks the panel's box. So the bars watch the mark rather than each road.
  try {
    let queued = false;
    new MutationObserver(() => {
      if (queued) return;
      queued = true;
      queueMicrotask(() => { queued = false; try { syncPlayPause(); } catch { /* not built yet */ } });
    }).observe(kioskEl, { subtree: true, attributes: true, attributeFilter: ['data-editing'] });
  } catch { /* no MutationObserver: the button follows the selection only */ }
  // What the bars' Bigger and Smaller say (2026-10-03, Mike: "no way to demote it"). Bigger: the selected
  // panel, one level up; dimmed at the top (it already fills the screen). Smaller: one level down, live
  // whenever ANYTHING is bigger -- before, the one button said Smaller only at the screen level, so a panel
  // filling its dashboard had no way back on either bar. Two buttons, both always drawn (dimmed, never hidden).
  function biggerState() {
    let rec = null;
    try { rec = panelSubject(); } catch { rec = null; }
    let promoted = false;
    try { promoted = promotedAny(); } catch { promoted = false; }
    // (voice open: Bigger dims while a module opened by voice shows -- it is already over the dashboard; Smaller is lit.)
    let voiceUp = false;
    try { voiceUp = voiceOpen.isOpen(); } catch { voiceUp = false; }
    // (row 2.187, 2026-11-02) ...except one opened in a box (a book's room): Bigger takes it to the whole screen.
    let boxed = false;
    try { const c = voiceOpen.current(); boxed = !!c && c.place !== 'full'; } catch { boxed = false; }
    return { can: (!!rec && !voiceUp) || boxed, top: (voiceUp && !boxed) || (!!rec && promotedScreen === rec.id), promoted,
      name: rec ? panelName(rec) : null, id: rec ? rec.id : null };
  }

  // ---- MAKE THE SELECTED PANEL BIGGER, ONE LEVEL AT A TIME (2026-10-02; arrangement.js has its half) ----
  //   level 1   the panel fills its dashboard (the arrangement: `promote`)
  //   level 2   the panel fills the SCREEN: the mirror and the corner clock step aside and the screen goes
  //             full screen (when the browser allows it -- from a press it does; from a voice it may not, and
  //             the panel still fills the window)
  // DOWN, one level a press: the corner (which reads "smaller" at the top), "make it smaller", a bound
  // switch, Escape, or Back where the panel itself has nothing for Back (the trail's own rule, below).
  // Leaving full screen any other way (the browser's own Escape) drops the screen level too.
  let promotedScreen = null;          // the panel taken up to the screen, or null
  let fsByPromote = false;            // this file asked for full screen for it (so it is this file's to leave)
  // (voice open, 2026-10-12: a module opened by voice counts as a level up, so Smaller, Escape and "make it smaller" --
  // every way down -- take it away first, one level a press. `demotePanel` below.)
  const promotedAny = () => !!promotedScreen || !!(arr.promotedId?.()) || voiceOpen.isOpen();
  function syncPromote() {
    if (promotedScreen) kioskEl.dataset.promoted = 'screen'; else delete kioskEl.dataset.promoted;
    try { arr.setPromoteTop?.(promotedScreen); } catch { /* not load-bearing */ }
    try { if (menu?.isOpen?.()) menu.refresh(); } catch { /* not up */ }
    refreshViews();
    try { syncPlayPause(); } catch { /* the bars' Bigger / Smaller; not load-bearing */ }
    try { liftCorners(); } catch { /* the corners moved with the panel; not load-bearing */ }
  }
  function promotePanel(id = null) {
    if (torn) return null;
    // voice open: nothing goes bigger over a module opened by voice. One opened in a box (a book's room, row 2.187;
    // Mike: "you could use the promote button to move it to full screen") goes to the whole screen itself.
    if (voiceOpen.isOpen()) {
      let c = null;
      try { c = voiceOpen.current(); } catch { c = null; }
      if (c && c.place !== 'full' && voiceOpen.move('full')) { syncPromote(); return 'voice-full'; }
      return null;
    }
    let rec = null;
    try { rec = id ? (menuPanelRecs().find((r) => r.id === id) || null) : panelSubject(); } catch { rec = null; }
    if (!rec) return null;
    // The corner of a panel already at the top reads "smaller": the same press goes back down.
    if (promotedScreen === rec.id) return demotePanel();
    let r = null;
    try { r = arr.promote?.(rec.id) || null; } catch { r = null; }
    if (r && r.level === 'dashboard') { promotedScreen = null; syncPromote(); return 'dashboard'; }
    // At the top of its dashboard already (or a one-at-a-time stage, or a room's module): the screen.
    promotedScreen = rec.id;
    // Not in the app on a phone: it has no address bar to be rid of, and asking brings the browser's own "to exit full screen"
    // message over the panel for some seconds, which no page can close (2026-12-25). The Full screen button still asks.
    if (!fullscreenElement() && !(isStandalone(window) && isTouchFirst())) {
      fsByPromote = true;
      enterFullscreen(root, { whole: true }).then((r) => { if (!r.ok) fsByPromote = false; });
    }
    syncPromote();
    return 'screen';
  }
  function demotePanel() {
    // voice open (2026-10-12): the nearest level down is the module opened by voice -- it goes, the dashboard comes back.
    // (row 2.187) One that Bigger took to the whole screen goes back to its box first, then closes on the next press.
    if (voiceOpen.isOpen()) {
      let c = null;
      try { c = voiceOpen.current(); } catch { c = null; }
      if (c && c.place === 'full' && c.from && voiceOpen.move(c.from)) { syncPromote(); return 'voice-box'; }
      voiceOpen.close('bar');
      return 'voice';
    }
    if (promotedScreen) {
      promotedScreen = null;
      // (2026-10-05, screen_lock.js: locked, the screen stays in full screen; the panel still goes back down.)
      // Only the page's own full screen that Bigger made: going back down never restarts a browser (pageOnly).
      if (fsByPromote && fullscreenElement() && !screenLocked()) leaveFullscreen({ element: fullscreenElement(), pageOnly: true });
      fsByPromote = false;
      syncPromote();
      return 'screen';
    }
    let done = false;
    try { done = !!arr.demote?.(); } catch { done = false; }
    if (done) { syncPromote(); return 'dashboard'; }
    return null;
  }
  // The browser left full screen by its own means: the screen level goes with it (the panel still fills
  // its dashboard, one level down, exactly as a press of "smaller" would leave it).
  const onFsChange = () => {
    if (!fullscreenElement() && promotedScreen && fsByPromote) { fsByPromote = false; promotedScreen = null; syncPromote(); }
    embedSceneInFull();
    tellGameBar();                            // a game's bar says which way its full screen button goes
  };
  // *** THE THEME BEHIND A MODULE IN FULL SCREEN (Mike, 2026-12-23: "I don't know why it always has a solid background
  // ... I was hoping to see the theme behind it"). *** An embed that wears no theme of its own shows the PAGE's scene
  // through its clear panels. The browser's full screen shows only the box, and the page's scene is outside it, so every
  // module there sat on a flat colour whatever its background was set to. While the box is full screen it draws the
  // page's scene itself, and stops when it comes back.
  function embedSceneInFull() {
    if (!embedded || torn || shownTheme()) return;
    const full = !!fullscreenElement()?.contains?.(kioskEl);
    const wears = full ? pageTheme() : null;
    let sceneSettings;
    try { sceneSettings = sceneSettingsFrom(sceneRow()); } catch { sceneSettings = sceneSettingsFrom({}); }
    try { syncScene(kioskEl, wears ? paintedTheme(wears) : null, { flashLimit: flashLimitNow, motion: sceneMotion(), sceneSettings }); themeHasSigns = !!wears && paintedTheme(wears)?.scene === 'concert'; wearThemeSign(); }
    catch (err) { console.error('kiosk: the scene in full screen', err); }
  }
  if (typeof document !== 'undefined') document.addEventListener('fullscreenchange', onFsChange);
  // ESCAPE DEMOTES while something is made bigger -- before anything else hears it (capture, on the window):
  // the menu verb and the plain bar would otherwise take the same key. Not while typing, not with the menu
  // open (it is the menu's), and on an embed only for a key inside its box -- OR A KEY WITH NOTHING FOCUSED
  // (2026-10-03). Measured on Home's landing with real keys: after a press on a panel nothing is focused, the
  // key lands on the body, and "inside its box" threw it away, so Escape did nothing there. A panel made
  // bigger is on screen and the key went to no field of the host page's: it is this screen's.
  const onEscDemote = (e) => {
    if (e.key !== 'Escape' || !promotedAny() || isTyping(e.target)) return;
    try { if (menu.isOpen()) return; } catch { return; }
    const t = e.target;
    const nothingFocused = typeof document !== 'undefined' && (t === document || t === document.body || t === document.documentElement || t === window);
    if (embedded && !nothingFocused && !(t instanceof Node && root.contains(t))) return;
    e.preventDefault(); e.stopImmediatePropagation();
    demotePanel();
  };
  window.addEventListener('keydown', onEscDemote, true);
  // *** THE CORNERS COME UP WITH A PRESS (2026-10-02 evening; arrangement.js's corner header has the bug). ***
  // The corners showed on hover or focus only, so a screen with no hover (touch) never showed one. A tap
  // brings one up for the bar's own time (BAR_HIDE_MS) -- the same press that brings the bar up -- and the
  // next press, on a corner, takes it. Set AFTER the click, never on pointerdown: a corner appearing under a
  // press already under way would take its release or its tap, and the press meant for the panel is lost.
  // corner on hover (Mike, 2026-10-09: "should only show when you have the cursor in the area"): no longer
  // EVERY panel's corner after ANY click -- the panel under the mouse (with a short grace), the one a finger
  // tapped. panel_corners.js has the whole rule and its numbers. (Row 2.155, Mike 2026-10-31: and for a mouse only
  // near the bottom right, not anywhere over the panel; the corners' `:hover` rule is gone, the watcher marks them.)
  const cornerWatch = watchCorners(root, { tapMs: BAR_HIDE_MS, onChange: () => { if (!torn) liftCorners(); } });
  // A FINGER IS NOT A HOVER. Chrome gives the spot under a finger `:hover` before it hit-tests the tap, so
  // the corner's hover rule woke a hidden corner just in time to take a tap meant for the panel under it
  // (measured, real touch input). The hover rules (arrangement.js, edit_mode.js) stand down while the last
  // press was a finger or a pen; a mouse's press brings them back. Capture, so it is set before the tap.
  // (Row 2.155: the corners no longer have a hover rule; `data-press` stays for anything else that reads it.)
  const onPressKind = (e) => {
    try { document.documentElement.dataset.press = e.pointerType === 'touch' || e.pointerType === 'pen' ? 'touch' : 'mouse'; }
    catch { /* no document */ }
  };
  root.addEventListener('pointerdown', onPressKind, { capture: true, passive: true });
  const onPressPick = (e) => {
    if (!(e.target instanceof Element) || e.target.closest('[data-not-picked]')) return;
    const rec = menuPanelRecs().find((r) => r.el?.contains?.(e.target));
    if (rec) notePicked(rec.id, { pressed: true });
  };
  root.addEventListener('pointerdown', onPressPick, { capture: true, passive: true });
  // NEVER UNDER THE BAR. A bottom-row corner can sit under the transport bar (a 2x2's lower-left one, under
  // the placed bar: measured at 1920x1080). Any corner (⤢ or ✎) that overlaps a bar that is showing is
  // lifted just above it, through `--k-corner-lift` on that button; every other one is 0. Run whenever a
  // bar or the corners come up or go, a panel is made bigger, and when a pointer comes onto a panel (a
  // mouse's hover shows a corner without any press).
  const CORNER_GAP_PX = 6;            // the corner's own inset (arrangement.js `right:6px`), kept above the bar too
  function shownBarRects() {
    const out = [];
    const bars = [controlsEl, ...kioskEl.querySelectorAll('.tb-bar')];
    for (const b of bars) {
      if (!b || !b.isConnected) continue;
      if (b === controlsEl && (b.classList.contains('hidden') || b.classList.contains('k-plain-off'))) continue;
      const cs = getComputedStyle(b);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
      const r = b.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) out.push(r);
    }
    return out;
  }
  function liftCorners() {
    if (torn || typeof document === 'undefined') return;
    try { dodgeClock(); } catch { /* the clock's corner; not load-bearing */ }
    let bars = [];
    try { bars = shownBarRects(); } catch { bars = []; }
    // One panel's corners move together: they sit side by side, and moved apart they could land on each other.
    const byPanel = new Map();
    for (const btn of kioskEl.querySelectorAll('.k-promote, .k-editc, .k-barc')) {
      const list = byPanel.get(btn.parentElement) || [];
      list.push(btn);
      byPanel.set(btn.parentElement, list);
    }
    for (const [panel, btns] of byPanel) {
      // Where each would sit unmoved: its box now, moved back by the lift and the shift it has.
      const rows = btns.map((btn) => {
        const had = parseFloat(btn.style.getPropertyValue('--k-corner-lift')) || 0;
        const hadShift = parseFloat(btn.style.getPropertyValue('--k-corner-shift')) || 0;
        const r = btn.getBoundingClientRect();
        const top = r.top + had, bottom = r.bottom + had, right = r.right + hadShift, left = r.left + hadShift;
        let lift = 0, over = null;
        for (const b of bars) {
          if (right > b.left && left < b.right && bottom > b.top && top < b.bottom) {
            const need = Math.ceil(bottom - b.top + CORNER_GAP_PX);
            if (need > lift) { lift = need; over = b; }
          }
        }
        return { btn, had, hadShift, top, bottom, right, left, lift, over, shift: 0 };
      });
      // *** THEY STAY IN THEIR OWN PANEL (2026-11-09). *** On a small screen with a tall bar, the lift took a corner right out of its panel and
      // behind the one above, where a press landed on that panel instead. Too tall to go above: all of them beside the bar, where there is
      // room. No room: as high as the panel lets them, under the bar, which has its own Bigger and Smaller.
      const cell = panel?.getBoundingClientRect?.();
      const tooHigh = cell ? rows.filter((o) => o.over && o.top - o.lift < cell.top + CORNER_GAP_PX) : [];
      if (tooHigh.length) {
        const beside = Math.max(...tooHigh.map((o) => Math.ceil(o.right - o.over.left + CORNER_GAP_PX)));
        const fits = rows.every((o) => o.left - beside >= cell.left + CORNER_GAP_PX);
        for (const o of rows) {
          if (fits) { o.shift = beside; o.lift = 0; }
          else if (o.over) o.lift = Math.min(o.lift, Math.max(0, Math.floor(o.top - cell.top - CORNER_GAP_PX)));
        }
      }
      for (const o of rows) {
        if (o.lift === o.had && o.shift === o.hadShift) continue;
        if (o.lift > 0) o.btn.style.setProperty('--k-corner-lift', `${o.lift}px`);
        else o.btn.style.removeProperty('--k-corner-lift');
        if (o.shift > 0) o.btn.style.setProperty('--k-corner-shift', `${o.shift}px`);
        else o.btn.style.removeProperty('--k-corner-shift');
      }
    }
  }
  // *** THE SMALL CLOCK'S CORNER, KEPT CLEAR (2026-10-14, seen on the bench at 1920x1080: Quiz mix's "Play together"
  // bar sat UNDER the top-right corner clock, unreadable and unpressable). *** The clock floats over the panels, so a
  // module cannot know it is there. Each panel the clock overlaps gets how far to keep away from it, on the corner it
  // overlaps: `--k-dodge-tr` / `-tl` / `-br` / `-bl` (px; unset = 0). A module's own corner controls add it
  // (game_together.js's bar: `top: calc(<its inset> + var(--k-dodge-tr, 0px))`). Full-bleed content (photos, a video)
  // ignores it and stays full size: only controls move. Measured, not assumed, because the clock's size is the
  // theme's and the screen's. Runs with `liftCorners` and whenever the screen, a panel or the clock changes size.
  const DODGE_VARS = Object.freeze({ tr: '--k-dodge-tr', tl: '--k-dodge-tl', br: '--k-dodge-br', bl: '--k-dodge-bl' });
  // EVERY corner clock, not only this screen's own: a dashboard opened inside the screen draws its own small clock in its
  // own view (`.view[data-clock-corner]`, kiosk.css), over its own panels.
  function dodgeClock() {
    if (torn || typeof document === 'undefined') return;
    const clocks = [];
    try {
      for (const el of root.querySelectorAll('.k-clock')) {
        const view = el.closest('[data-clock-corner]');
        if (!view || view.dataset.clockCorner === 'off') continue;
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        if (cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0) clocks.push(r);
      }
    } catch { /* none measurable: every panel is told 0 */ }
    for (const cell of kioskEl.querySelectorAll('.k-cell, .k-pcell, .k-stage')) {
      const want = {};
      const r = clocks.length ? cell.getBoundingClientRect() : null;
      for (const c of clocks) {
        if (c.right > r.left && c.left < r.right && c.bottom > r.top && c.top < r.bottom) {
          const right = (c.left + c.right) / 2 > (r.left + r.right) / 2;
          const top = (c.top + c.bottom) / 2 < (r.top + r.bottom) / 2;
          const k = `${top ? 't' : 'b'}${right ? 'r' : 'l'}`;
          want[k] = Math.max(want[k] || 0, Math.ceil(top ? c.bottom - r.top : r.bottom - c.top) + CORNER_GAP_PX);
        }
      }
      for (const [k, v] of Object.entries(DODGE_VARS)) {
        const px = want[k] > 0 ? `${want[k]}px` : '';
        if (cell.style.getPropertyValue(v) === px) continue;
        if (px) cell.style.setProperty(v, px); else cell.style.removeProperty(v);
      }
    }
  }
  let dodgeWatch = null;
  try {
    if (typeof ResizeObserver !== 'undefined') {
      dodgeWatch = new ResizeObserver(() => { try { dodgeClock(); } catch { /* not load-bearing */ } });
      for (const el of [root, stageEl, clockEl]) if (el) dodgeWatch.observe(el);
    }
  } catch { dodgeWatch = null; }
  // The clock moved to another corner (or off): same size, so no resize to hear - the corner attribute changing is.
  let dodgeCorner = null;
  try {
    if (typeof MutationObserver !== 'undefined' && kioskEl) {
      dodgeCorner = new MutationObserver(() => { try { dodgeClock(); } catch { /* not load-bearing */ } });
      dodgeCorner.observe(kioskEl, { attributes: true, subtree: true, attributeFilter: ['data-clock-corner', 'data-game-alone'] });
    }
  } catch { dodgeCorner = null; }
  // A panel's name changed (row 2.87: a Lineup moved to its next turn, "YouTube (Lineup)"): the bar and an open menu
  // name it again. The name itself is read live from the panel (`rec.title`).
  const offPanelTitle = bus.subscribe(PANEL_TITLE_TOPIC, () => {
    if (torn) return;
    try { renderMods(); } catch { /* not drawn yet */ }
    try { if (menu?.isOpen?.()) menu.refresh(); } catch { /* not up */ }
  });
  const onPointerOverForCorners = (e) => {
    const t = e.target;
    if (t instanceof Element && t.closest('.k-cell, .k-pcell, .k-stage')) liftCorners();
  };
  root.addEventListener('pointerover', onPointerOverForCorners, { capture: true, passive: true });
  // AND AGAIN WHEN THE PLAIN BAR HAS FADED IN (2026-10-03, measured with real CDP presses at 1920x1080 and
  // 1280x720): the press that wakes the bar brings the corners up while the bar is still at opacity 0, so
  // `shownBarRects` skipped it and a 2x2's lower-left corner stayed under the bar for that whole wake. Its
  // own transition ending is the moment it is really there (no timer guessing kiosk.css's fade).
  const onBarFaded = (e) => { if (e.target === controlsEl && e.propertyName === 'opacity') liftCorners(); };
  controlsEl.addEventListener('transitionend', onBarFaded);

  // ---- A LIVE CALL'S CONTROLS (2026-10-02; modules/call.js answers, actions.js CALL_ACTIONS) ------------
  // Drawn on the plain bar here and on a placed bar by itself, from the call panel's own report; offered as
  // rows at the top of the menu's first tab while a call is live, so a scan reaches them too.
  let callState = null;
  function sendCallControl(payload) { try { bus.publish(CALL_CONTROL_TOPIC, { ...payload, from: 'kiosk' }); } catch (err) { console.error('kiosk: call control', err); } }
  function drawPlainCallControls() {
    // call loadouts (2026-10-09): and Hang up, last (transport_bar.js HANG_CONFIRM_MS argues its one press).
    try { drawCallControls(controlsEl.querySelector('[data-call-controls]'), callState, sendCallControl, hangUpCallView); }
    catch (err) { console.error('kiosk: call controls', err); }
  }
  function callRows() {
    const s = callState;
    if (!s || !s.live) return [];
    const t = { ...MENU_TAB.module(-1) };
    const row = (id, label, hint, payload, disabled = false) => ({ kind: 'item', id: `call-ctl:${id}`, label, hint, disabled, ...t,
      run: () => sendCallControl(payload) });
    const pct = Math.round((Number(s.volume) || 0) * 100);
    return [
      { kind: 'heading', id: 'call-ctl-head', label: 'This call', ...t },
      row('mic', s.mic ? 'Mute my microphone' : 'Unmute my microphone', s.mic ? 'they can hear this room' : 'muted: they cannot hear you', { mic: 'toggle' }, s.hasMic === false),
      row('speaker', s.speaker ? 'Mute the speaker' : 'Unmute the speaker', s.speaker ? 'their voice plays here' : 'muted in this room', { speaker: 'toggle' }),
      row('their', s.theirVideo ? 'Hide their video' : 'Show their video', s.video ? (s.theirVideo ? 'showing' : 'hidden: their name shows instead') : 'an audio call', { theirVideo: 'toggle' }, !s.video),
      row('mine', s.myVideo ? 'Hide my video' : 'Show my video', s.sending ? (s.myVideo ? 'they can see you' : 'they cannot see you') : 'no camera on this call', { myVideo: 'toggle' }, !s.sending),
      row('quieter', 'Call quieter', `now ${pct}%`, { volume: -1 }),
      row('louder', 'Call louder', `now ${pct}%`, { volume: 1 }),
    ];
  }

  // ---- A CALL TO A SCREEN WITH NO CALL PANEL (2026-10-02; call_notice.js) ------------------------------
  // The notice rings over the panels; its Answer claims the call and hands it HERE, where the Call module is
  // mounted over the panels to host it - its full view, the bar's live-call controls (it reports them, as a
  // panel does), the camera and microphone opened only once the claim is won - until somebody hangs up. Then
  // the view goes, and the screen is exactly as it was: nothing underneath was hidden, swapped or remounted.
  //
  // *** WHY AN OVERLAY, NOT THE CALL IN A PANEL'S PLACE (the library's `openLibraryAt`). Argued: ***
  //   FOR a panel's place: it reuses the library's box-beside-the-panel mechanism, and it is what the old Cici
  //   design did (the call overrode the clock quadrant).
  //   AGAINST, and it wins: it has to CHOOSE a panel to stand in for, and every choice is wrong somewhere - a
  //   one-panel screen loses its photos; a locked panel may not be touched; a TV or a room has no "place" a
  //   call fits; the panel promoted to full screen is the one somebody is looking at. Cici's clock quadrant
  //   was a choice for one fixed layout, and no layout here is fixed. A dashboard swap mid-ring would also
  //   tear an in-place notice down with the panel it stood in. An overlay chooses nothing, survives a swap,
  //   is always the same size and place, and "everything returns as it was" is just removing it.
  // THE CALL VIEW is in the `floating` band, BEFORE the mirror in the document: the mirror (same band, later)
  // stays on top of it, because the mirror IS the self-view (call.js header) - a call never draws a second
  // view of this room. The bar (above it) keeps its live-call controls. The NOTICE is above the menu, so a
  // ring is never hidden behind it; while the menu is open a switch drives the menu, and pointer and voice
  // still reach the notice.
  // WHILE EITHER SHOWS IT HAS THE SCAN (the library's rule): the panel router is paused, the dashboards tray
  // and a host page's controls let go, and next / prev / select / back walk the notice (Decline first, see
  // call_notice.js) or the call view (its Hang up). The menu, the edit view and the map keep the scan while
  // they are open - whoever has them open is at the screen.
  const CALL_VIEW_ROW = 'call-notice';     // the hosted call's own row: its volume, kept for this screen
  const CALL_VIEW_ID = 'call:notice';
  // call loadouts (2026-10-09): the talk board in the call view - its own row (empty unless somebody sets it; it
  // follows the screen's "every AAC board panel" settings through the type layer) and its own instance id.
  const CALL_BOARD_ROW = 'call-board';
  const CALL_BOARD_ID = 'call:board';
  function holdCallScan(want) {
    // The intercom's notice holds it too: a call ending, or its notice going, does not take it from an open intercom.
    let on = !!want;
    try { if (!torn && intercomNote?.holding?.()) on = true; } catch { /* not mounted */ }
    callScanHeld = on;
    try {
      if (on) {
        if (screensOpen) toggleScreens(false);
        releaseHostScan();
        runtime?.router?.setPaused?.(true);
      } else if (!screensOpen && !menu?.isOpen?.() && !editScanHeld && !hostScanHeld && !libScanHeld) {
        runtime?.router?.setPaused?.(false);
      }
    } catch { /* no router yet */ }
  }
  // LET GO AFTER THE PRESS THAT ENDED IT (2026-12-29). The panels' router hears every verb after this does, so giving the
  // scan back at once let the same press through: turning a call away with a switch also pressed whatever panel was
  // underneath (or, with Back, could go back a dashboard), and so did hanging up. A microtask runs once the whole press has been handled, and before the next one can arrive.
  function letGoCallScan() {
    queueMicrotask(() => { if (!torn && !callView && !callNotice?.showing?.()) holdCallScan(false); });
  }
  // While the call view shows: one stop, Hang up. Nothing is lit at first (a stray select does nothing);
  // `back` hangs up, as it does on a Call panel (actions.js `call: { back: 'call/back' }`, which hangs up there too).
  // call loadouts (2026-10-09): WITH A TALK BOARD in the call view, next / prev / select are the BOARD's (its own
  // scan and select, addressed to that one board - never a Board panel under the view), and `back` still hangs up.
  // Argued: the board is what a switch user is there to press during a call, and Hang up stays reachable by `back`,
  // the bar, a pointer and "hang up" said. A board stop before Hang up would cost every word a press.
  //
  // *** WITH A GAME OPEN IN THE CALL VIEW ("play this game together", 2026-10-12): THE LAP IS THE GAME, THEN HANG UP. ***
  // Before this the switch went to the call view's one stop (or its board), so somebody answering with a switch could
  // not answer the game a caller asked for. Now, while the game shows, the call view's lap has TWO stops, as two panels
  // on a dashboard do, and moves between them the way a dashboard's lap does (`focus-next` / `focus-prev`):
  //   THE GAME FIRST, and lit the moment it opens: next / prev / select reach it exactly as the router reaches a Quiz mix
  //     panel (actions.js `quiz_mix`, addressed to this one instance, the press's own meta carried through), so its
  //     answers are walked and chosen by one switch's Next + Select, or two switches as "Select is Yes, Next is No" -
  //     the game's own `twoSwitch` row decides, as it does on a dashboard. ARGUED: the caller asked, the game came up,
  //     and the next press is far likelier an answer than a hang-up; Hang up first would cost every answer a press.
  //   HANG UP AFTER IT, one `focus-next` away (or `focus-prev`: two stops, either way is one step). On it, select
  //     hangs up and next / prev step back into the game (two stops: there is nowhere else to step).
  //   BACK ON THE GAME STEPS OUT TO HANG UP (lit); BACK ON HANG UP HANGS UP. Argued against the two plain readings:
  //     - the game's own Back, as on a dashboard (`quiz_mix/skip`): then nothing a switch's Back does reaches Hang up
  //       while the game shows, and a person who learned "Back hangs up a call" skips a question instead, unawares;
  //     - Back hangs up at once, as in the call view without a game: then a Back meant as "skip this question" ENDS THE
  //       CALL - the same switch, very different stakes.
  //     Stepping out is the nearer back first (the rule `backUnhandled` already keeps: a panel made bigger comes down
  //     a level before Back leaves the dashboard), it keeps "Back, Back hangs up" with Hang up lit in between to see,
  //     and it gives somebody with only Select and Back a switch way to Hang up. The cost: a switch's Back does not
  //     skip a question in a call's game (the game's own Skip by touch does, and a together turn passes by itself
  //     when its time is up - quiz_mix.js's turn timer).
  //   HANG UP STAYS REACHABLE whatever is lit: `focus-next`, Back twice, the bar's Hang up, a pointer, "hang up" said.
  //   NO STATE ONLY AN INPUT CAN LEAVE: the game in a call still closes by itself after a game together ends
  //     (CALL_GAME_LINGER_MS), and with it the lap goes back to how it was - nothing lit, the board's when there is one.
  //   THE RING (29b238e's rule: a "which one" ring only when there is more than one stop to move to): the game's half
  //     gets one while it is the lit stop, because with Hang up beside it the question is real. Hang up keeps its own
  //     lit look, as before. (4px, the theme's scan-ring colour: the same width Hang up's lit look already uses, so the
  //     two stops look like one lap. Drawn inside the half - outline-offset -4px - because the half clips its edges.)
  // Without a game nothing here changes: `focus-next` / `focus-prev` are next / prev, as they always were in a call view.
  //
  // *** THE OTHER END ASKING FOR SUBTITLES (row 2.144, 2026-11-01): WHILE ITS BOX IS UP, IT HAS THE WALK. ***
  // Before this a switch could not reach the box's buttons at all (it went by itself: a no). Now every verb here goes to
  // the box while it is up (call_caption_ask.js argues it, against its buttons as more stops after Hang up): next / prev
  // (and focus-next / focus-prev) light its buttons, nothing lit at first, select presses the lit one, back says "No" for
  // this call. So no single press can end the call while it is asked, whatever was lit, board, game or Hang up.
  // Hang up's (or the game's) lit look is put away meanwhile, so only one thing looks lit; `cv.at` is not touched, so when
  // the box goes - answered, or by itself after its 30 s, which walking it never holds - the lap is exactly what it was.
  const callLap = (cv) => (cv?.game ? ['game', 'hangup'] : ['hangup']);
  const callAsking = (cv) => { try { return !!cv?.subtitles?.asking?.(); } catch { return false; } };
  function callGameVerb(cv, v, meta) {
    const t = verbTarget(cv.game.type, v);
    if (!t) return false;
    try { bus.publish(typeof bus.instanceTopic === 'function' ? bus.instanceTopic(CALL_GAME_ID, t.topic) : `${t.topic}#${CALL_GAME_ID}`, t.payload, meta); }
    catch (err) { console.error('kiosk: call game verb', err); }
    return true;
  }
  function callViewVerb(raw, meta) {
    const cv = callView;
    if (!cv) return;
    if (callAsking(cv)) {
      cv.subtitles.askVerb(raw === 'focus-next' ? 'next' : raw === 'focus-prev' ? 'prev' : raw);
      paintCallView(cv);
      return;
    }
    if (cv.game) {
      const lap = callLap(cv);
      if (raw === 'focus-next' || raw === 'focus-prev') {
        const at = Math.max(0, lap.indexOf(cv.at));
        cv.at = lap[(at + (raw === 'focus-prev' ? -1 : 1) + lap.length) % lap.length];
      } else if (cv.at === 'game' || !cv.at) {
        cv.at = 'game';
        if (raw === 'back') cv.at = 'hangup';
        else callGameVerb(cv, raw, meta && typeof meta === 'object' ? meta : { from: 'kiosk' });
      } else if (raw === 'select' || raw === 'back') {
        hangUpCallView();
      } else if (raw === 'next' || raw === 'prev') {
        cv.at = 'game';
      }
      paintCallView(cv);
      return;
    }
    const v = raw === 'focus-next' ? 'next' : raw === 'focus-prev' ? 'prev' : raw;
    if (cv.boardInst && v !== 'back') {
      if (v === 'prev') return;          // the board's scan only goes forward (board.js `board/next`)
      const topic = v === 'select' ? 'board/select' : 'board/next';
      try { bus.publish(typeof bus.instanceTopic === 'function' ? bus.instanceTopic(CALL_BOARD_ID, topic) : `${topic}#${CALL_BOARD_ID}`, { from: 'kiosk' }); }
      catch (err) { console.error('kiosk: call board', err); }
      return;
    }
    if (v === 'next' || v === 'prev') cv.at = 'hangup';
    else if (v === 'select') { if (cv.at === 'hangup') hangUpCallView(); }
    else if (v === 'back') hangUpCallView();
    paintCallView(cv);
  }
  function paintCallView(cv) {
    if (!cv?.hang) return;
    const asking = callAsking(cv);      // the subtitles request has the walk: its lit button is the only lit thing
    const on = !asking && cv.at === 'hangup';
    if (on) cv.hang.dataset.lit = '1'; else delete cv.hang.dataset.lit;
    cv.hang.style.boxShadow = on ? '0 0 0 4px var(--scan-ring, var(--focus))' : '';
    const slot = cv.game?.slot;
    if (slot) {
      const ring = !asking && cv.at === 'game' && callLap(cv).length > 1;
      if (ring) slot.dataset.lit = '1'; else delete slot.dataset.lit;
      slot.style.outline = ring ? '4px solid var(--scan-ring, var(--focus))' : '';
      slot.style.outlineOffset = ring ? '-4px' : '';
    }
  }
  // Hang up the hosted call the way every other way does: the topic the Call module listens on.
  function hangUpCallView() { try { bus.publish(CALL_HANGUP_TOPIC, { from: 'kiosk' }); } catch (err) { console.error('kiosk: hang up', err); } }
  for (const [verb, as] of [['next', 'next'], ['prev', 'prev'], ['select', 'select'], ['back', 'back'],
    ['focus-next', 'next'], ['focus-prev', 'prev']]) {
    offsScreen.push(bus.subscribe(verbTopic(verb), (_p, _t, meta) => {
      if (torn || !callScanHeld || screensOpen || editScanHeld) return;
      try { if (menu?.isOpen?.()) return; } catch { /* not up yet */ }
      try {
        if (callNotice?.showing?.()) callNotice.verb(as);
        // The call view gets the verb as pressed: with a game open, focus-next moves between its stops (see above).
        else if (callView) callViewVerb(verb, meta);
        else intercomNote?.verb?.(as);
      } catch (err) { console.error('kiosk: call verb', err); }
    }));
  }
  // THE INTERCOM BY SWITCH (2026-12-29; intercom.js mountIntercomNotice). Its walk is in the loop above. Here: Back while the
  // panels have the switch still ends it; and a switch or a phrase bound to "Call: answer / decline / hang up" works the
  // intercom too when no call is ringing or on, so nobody needs a second set.
  offsScreen.push(bus.subscribe(verbTopic('back'), () => {
    if (torn || callScanHeld || screensOpen || editScanHeld) return;
    try { if (menu?.isOpen?.()) return; } catch { /* not up yet */ }
    try { intercomNote?.verb?.('back'); } catch (err) { console.error('kiosk: intercom back', err); }
  }));
  let panelRings = false;
  offsScreen.push(bus.subscribe(CALL_INCOMING, () => { panelRings = true; }));
  offsScreen.push(bus.subscribe(CALL_ENDED, () => { panelRings = false; }));
  const callHasThem = () => {
    try { return panelRings || !!callView || !!callNotice?.showing?.() || !!callTransport?.isLive?.() || dialingOut !== 'idle'; }
    catch { return true; }
  };
  offsScreen.push(bus.subscribe(CALL_ANSWER_TOPIC, () => { if (!torn && !callHasThem()) intercomRx?.accept?.(); }));
  offsScreen.push(bus.subscribe(CALL_DECLINE_TOPIC, () => { if (!torn && !callHasThem()) intercomRx?.decline?.(); }));
  offsScreen.push(bus.subscribe(CALL_HANGUP_TOPIC, () => { if (!torn && !callHasThem()) intercomRx?.endAll?.('room-ended'); }));
  offsScreen.push(bus.subscribe(EDGE_TOPIC, (e) => { if (e && e.phase === 'down') intercomNote?.pressed?.(); }));
  // A Call panel calling out (row 2.167): a call to this screen meanwhile is refused as busy (the transport's `busy`),
  // and one that connects is a call like any other - voice recording holds, an intercom or a check-in gives way.
  offsScreen.push(bus.subscribe(CALL_OUTGOING_TOPIC, (p) => {
    const next = p && (p.state === 'dialing' || p.state === 'connected') ? p.state : 'idle';
    const was = dialingOut;
    dialingOut = next;
    if ((was === 'connected') !== (next === 'connected')) onCallLive(next === 'connected');
  }));
  function attachCallNotice() {
    if (callNotice || torn || embedded || typeof document === 'undefined') return;
    const t = callTransportNow();
    if (!t || typeof t.onRing !== 'function') return;
    try {
      callNotice = createCallNotice({
        transport: t, host: kioskEl, bus,
        mode: () => callNoticeModeOf(settings.get() || {}),
        output: () => output,
        holdScan: (on) => { if (on) holdCallScan(true); else letGoCallScan(); },
        openCall: (from, opts) => openCallView(from, opts),
        // Mike, 2026-10-12: a caller on the person's "May drop in" list is answered by itself after the person's own
        // countdown (`dropInSeconds`, 10 s by default); everybody else waits for Answer. null = wait.
        // (row 2.167, 2026-11-02; Mike: "good") a call placed from a screen rings and waits: no countdown for it.
        // (quiet hours, 2026-11-07) ...and during quiet hours, as its "a drop-in call" row says (rings and waits by default).
        dropIn: (from) => (mayDropInNow(from) && quietDropInAnswers(quiet?.state?.())
          ? dropInSecondsOf(personRow || {}) : null),
        // (quiet hours) The one alert a call makes, left out when the night's "calls ring for" row says so. The card still shows.
        silent: (from) => !quietRingAllows(quiet?.state?.(), mayDropInNow(from)) || dndCallNow().quiet,   // (row 2.456) and DND
        onShow: () => { try { quiet?.refresh(); } catch { /* none */ } },   // a ring lifts quiet hours at once
        // row 2.167: the caller's picture, from the card the server named (the same faces "Who this screen is for" draws).
        avatars: () => whoAvatars(),
        zIndex: LAYERS.menus + 50,
      });
    } catch (err) { console.error('kiosk: call notice', err); callNotice = null; }
  }
  /** Host an answered call over the panels: the Call module, handed the call (call.js `takeCall`). */
  async function openCallView(from, { ringStartedAt = null, byItself = false } = {}) {
    if (torn || typeof document === 'undefined') return false;
    if (callView) closeCallView('replaced');
    // voice open (2026-10-12): an answered call outranks a module opened by voice; it goes, and the call comes up.
    try { voiceOpen.close('call'); } catch { /* none open */ }
    const box = document.createElement('div');
    box.className = 'k-callview';
    box.dataset.callView = '';
    box.setAttribute('role', 'region');
    box.setAttribute('aria-label', 'Call');
    // call loadouts (2026-10-09; call_loadouts.js): what this call opens as - the call alone, or the call and a
    // talk board side by side (one above the other on a tall screen), with captions or not. layout.js's own grid.
    let plan = null;
    try {
      plan = callViewPlan(settings.get() || {}, { width: kioskEl.clientWidth || window.innerWidth || 0,
        height: kioskEl.clientHeight || window.innerHeight || 0,
        person: embedded ? null : personRow });   // row 2.144: the person's own subtitle choice decides on or off
    } catch (err) { console.error('kiosk: call loadout', err); plan = null; }
    if (!plan) plan = { key: 'video', camera: true, theirVideo: true, board: false, captions: 'off', preset: 'full', grid: { cols: '1fr', rows: '1fr' } };
    box.dataset.loadout = plan.key;
    box.style.cssText = `position:absolute;inset:0;z-index:${LAYERS.floating};pointer-events:auto;background:var(--bg);`
      + `display:grid;grid-template-columns:${plan.grid.cols};grid-template-rows:${plan.grid.rows}`;
    // The call's half: the Call module, its captions under it, and Hang up over it.
    const area = document.createElement('div');
    area.dataset.callArea = '';
    area.style.cssText = 'position:relative;min-width:0;min-height:0;overflow:hidden';
    const slot = document.createElement('div');
    slot.style.cssText = 'position:absolute;inset:0';
    // The way out, on the screen the whole call (a pointer, a scan, "hang up" said, `back`).
    const hang = document.createElement('button');
    hang.type = 'button';
    hang.dataset.callHangup = '';
    hang.textContent = 'Hang up';
    hang.style.cssText = 'position:absolute;top:2.5vmin;left:50%;transform:translateX(-50%);z-index:3;'
      + 'min-height:56px;min-width:8em;padding:.5em 1.4em;border-radius:12px;cursor:pointer;'
      + 'font:600 clamp(16px,2.4vmin,26px) system-ui,-apple-system,Segoe UI,sans-serif;'
      + 'background:var(--surface);color:var(--text);border:2px solid var(--focus)';
    hang.addEventListener('click', () => hangUpCallView());
    area.append(slot, hang);
    // The board's half, when the loadout has one. In the plan's order (call_loadouts.js: side by side the board is
    // left and the call right, under the mirror's corner; stacked, the call is on top).
    let boardSlot = null;
    if (plan.board) {
      boardSlot = document.createElement('div');
      boardSlot.dataset.callBoard = '';
      boardSlot.style.cssText = 'position:relative;min-width:0;min-height:0;overflow:hidden;background:var(--surface)';
    }
    for (const s of (plan.slots || ['call'])) box.append(s === 'board' ? boardSlot : area);
    if (!area.parentNode) box.append(area);
    if (mirrorEl && mirrorEl.parentNode === kioskEl) kioskEl.insertBefore(box, mirrorEl);
    else kioskEl.append(box);
    // `at`: the lit stop of the call view's switch lap - null (nothing lit: a stray select does nothing), 'hangup', or
    // 'game' while a game is open in it (see callViewVerb).
    const cv = { box, slot, hang, area, boardSlot, plan, inst: null, state: null, events: null, at: null, offs: [],
                 boardInst: null, subtitles: null };
    callView = cv;
    holdCallScan(true);
    try {
      cv.state = withTypeLayer(stateFor(CALL_VIEW_ROW), 'call');
      // Its own record, so an answer from the notice is recorded with its ring-to-answer time, as a panel's is.
      cv.events = eventsFor(CALL_VIEW_ROW);
      cv.inst = mountModule('call', extendCtx(childCtx({ id: CALL_VIEW_ID, type: 'call' }), {
        // It hosts the call it was handed and closes with it: no list of people to call (row 2.167) in this view.
        mount: slot, state: cv.state, events: cv.events, dialOut: null,
        // row 2.144: the call view makes this call's subtitles itself (below, in the call's half), so the module it
        // hosts must not make a second set.
        callSubtitles: null,
      }));
      await cv.state.load?.().catch?.(() => {});
      if (callView !== cv) return false;
      await cv.inst.init();
      if (callView !== cv) return false;
      cv.state.startPolling?.();
    } catch (err) {
      console.error('kiosk: the call view would not open', err);
      if (callView === cv) closeCallView('failed');
      return false;
    }
    const live = () => { try { return !!cv.inst?.impl?.controls?.()?.live; } catch { return false; } };
    // IT GOES WHEN THE CALL ENDS, however it ends: the module's own `call/ended` (a hang-up here or there, a
    // dropped connection, a failed answer), or the transport saying the call is no longer live (a Call panel
    // mounted mid-call by a dashboard swap would take the transport's end from this module).
    cv.offs.push(bus.subscribe(CALL_ENDED, () => { if (callView === cv && !live()) closeCallView('ended'); }));
    try {
      cv.offs.push(callTransport?.onLive?.((on) => { if (!on && callView === cv) queueMicrotask(() => { if (callView === cv && !live()) closeCallView('ended'); }); }) || (() => {}));
    } catch { /* no transport */ }
    // call loadouts: the board and the captions come up beside the call. Neither may stop the call: a failure in
    // either is logged and the call goes on without it.
    if (cv.boardSlot) mountCallBoard(cv).catch((err) => console.error('kiosk: call board', err));
    // row 2.144: the call's subtitles (callSubtitlesFor), in the call's half. Incoming ones start now; outgoing ones
    // once the call is answered (only then is there a microphone track going into it).
    cv.subtitles = callSubtitlesFor({ host: area, transport: callTransportNow(), plan, from, live: () => callView === cv,
      // The other end's request for subtitles takes the switch while it is up (callViewVerb): the lit look follows it.
      onAsking: () => { if (callView === cv) paintCallView(cv); } });
    let took = false;
    try { took = await cv.inst.impl.takeCall(from, { ringStartedAt, byItself, camera: plan.camera, theirVideo: plan.theirVideo }); }
    catch (err) { console.error('kiosk: answering in the call view', err); took = false; }
    if (callView === cv && !took && !live()) closeCallView('failed');
    // After answering: the microphone track the call was answered with (call.js mutes by switching that very track
    // off, so mute stops them too; a board word's clip mixed in later goes out as a mixed track, and the subtitles
    // keep to the plain microphone under it).
    // Step 3: and the other end is asked for subtitles of its own voice, when this screen wants them (call_caption_ask.js).
    if (callView === cv && took) cv.subtitles?.answered();
    return true;     // the module had the call: whatever became of it, it hung up its own way
  }
  // row 2.144 (2026-10-31): ALL OF A CALL'S SUBTITLES - made here of the caller, sent by the caller, made here of this
  // room and sent - are call_captions.js `attachCallSubtitles`, shared with a Call panel on a dashboard (ctx.callSubtitles)
  // so the two cannot drift. Before 2026-10-31 the same three pieces lived here, for the call view only.
  //   `plan`   call_loadouts.js callSubtitlesPlan: the PERSON's own choice where they made one, else this screen's rows.
  //   `who`    the caller's name, as the call gave it.
  // The caption box goes in `host` (the call's half here; the panel itself on a dashboard). Neither may stop the call.
  // Step 3 (2026-11-01, call_caption_ask.js): asking the other end, and answering its asking. Who they are (the account the
  // server stamped, else their card), the answers this screen's person said "Always" / "Never" to (their own row; none on
  // a screen with no person row - then only Yes and No are offered), and whether a speech program is known to be missing.
  function callSubtitlesFor({ host, transport, plan, from, live, onAsking = null }) {
    try {
      const askName = (from && typeof from.name === 'string' && from.name.trim()) || '';
      return attachCallSubtitles({
        transport, host, plan, live, onAsking,
        row: personRow || settings.get() || {},
        who: () => askName || 'On the call',
        recognizer: callCaptionRecognizer, flashLimit: flashLimitNow,
        askKey: askKeyOf(from), askName, answers: callAskAnswers(),
        able: () => !noSpeechProgramHere(),
      });
    } catch (err) { console.error('kiosk: call subtitles', err); return null; }
  }
  function callAskAnswers() {
    if (embedded || !personInputs) return null;
    return {
      get: () => (personInputs?.get?.() || {})[CALL_SUBS_ASKED_KEY] || {},
      set: (m) => { try { personInputs?.set?.({ [CALL_SUBS_ASKED_KEY]: m }); } catch (err) { console.error('kiosk: subtitle answers', err); } },
    };
  }
  // The answers remembered for people who asked, under the Subtitles heading, so an "Always" or a "Never" can be undone
  // (shown only when there is one). One row forgets them all: the next time any of them asks, the screen asks again.
  function callAskForgetItems() {
    if (!menuPerson()) return [];
    const m = rememberedAnswers((menuPersonRow() || {})[CALL_SUBS_ASKED_KEY]);
    const list = Object.values(m).map((v) => `${v.name || 'someone'} (${v.answer === 'yes' ? 'always' : 'never'})`);
    if (!list.length) return [];
    return [{ kind: 'item', id: 'call-subs-asked-forget',
      label: 'Forget my answers to requests for subtitles on calls',
      hint: `answered for: ${list.join(', ')}; they will be asked again`,
      run: () => { try { menuPerson()?.set?.({ [CALL_SUBS_ASKED_KEY]: {} }); } catch (err) { console.error('kiosk: subtitle answers', err); } } }];
  }
  // The screen's "Captions on calls" / "Send subtitles of what is said here" once the person has made their own choice:
  // the row then decides only WHERE the words are worked out, and says so after its value (a row that went on saying
  // "Off" while the person's "on" ran would be a row that lies).
  function callRowDecided(which) {
    const p = personCallSubsOf(menuPersonRow() || {}, which);
    if (p === null) return {};
    if (!p) return { status: 'the person chose off, so it is off here too' };
    return { status: which === 'in' ? 'the person chose on, so it is on here; this row says only where the words are worked out'
      : 'the person chose on; Off here keeps it off on this screen' };
  }
  // The person's own two rows (call_loadouts.js CALL_SUBS_PERSON_FIELDS), on the menu's Subtitles heading. Not chosen yet,
  // each shows what this screen's own row does now, and says that it is not chosen yet.
  function callSubsPersonFields() {
    const screenSays = (key) => (key === CALL_SUBS_IN_KEY ? callCaptionsOf(settings.get() || {}) : callOwnCaptionsOf(settings.get() || {})) !== 'off';
    return CALL_SUBS_PERSON_FIELDS.map((f) => {
      const chosen = personCallSubsOf(menuPersonRow() || {}, f.key === CALL_SUBS_IN_KEY ? 'in' : 'out') !== null;
      // (row 2.913) What this screen does otherwise is said here, on the row people see.
      const held = f.key !== CALL_SUBS_IN_KEY && callSubtitlesPlanNow().held;
      return { ...f, defaultFrom: () => screenSays(f.key),
        ...(held ? { status: 'off on this screen, by its own choice' }
          : chosen || !screenSays(f.key) ? {} : { status: 'on here by this screen’s own choice' }) };
    });
  }
  // The plan for one call: this screen's rows and its person's own choice (call_loadouts.js argues which wins).
  function callSubtitlesPlanNow() {
    try { return callSubtitlesPlan(settings.get() || {}, embedded ? null : personRow); }
    catch { return { captions: 'off', ownCaptions: 'off', theirCaptions: 'theirs' }; }
  }
  // call loadouts (2026-10-09): the talk board in the call view. Words chosen on it go into the call (board.js
  // `intoCall`, with the recorded clip when there is one) and are spoken in the room as on any board. Its record is
  // routed like a Board panel's (history_place.js 'words').
  async function mountCallBoard(cv) {
    const state = withTypeLayer(stateFor(CALL_BOARD_ROW), 'board');
    const events = historyHost.route('words', eventsFor(CALL_BOARD_ROW), { key: CALL_BOARD_ROW });
    const inst = mountModule('board', extendCtx(childCtx({ id: CALL_BOARD_ID, type: 'board' }), {
      mount: cv.boardSlot, state, events,
    }));
    cv.boardInst = inst;
    await state.load?.().catch?.(() => {});
    await events.load?.().catch?.(() => {});
    if (callView !== cv) return;
    await inst.init();
    state.startPolling?.();
  }
  // ---- "PLAY THIS GAME TOGETHER", asked from a call (2026-10-12) ----------------------------------------------------
  // The caller pressed "Play Quiz mix together" on their call page; the ask is past the person's input gate already.
  // WHERE THE GAME GOES, argued. A call answered over the panels (the call view) COVERS the panels, so a Quiz mix panel
  // under it could open a room nobody here can see: the game opens IN THE CALL VIEW instead, in the half the talk board
  // uses (beside the call on a wide screen, under it on a tall one - call_loadouts.js boardPreset), the board set
  // aside while the game is on and back when it ends. With no call view (a Call panel on the dashboard holds the
  // call), the first game panel that takes the ask opens it where it is. Neither: nothing opens, and the caller's
  // page says so after its own wait (call_page.js GAME_ASK_WAIT_MS).
  const CALL_GAME_ROW = 'call-game';
  const CALL_GAME_ID = 'call:game';
  // Word Builder since 2026-10-12 (the same one-press way; its room mode is game_together.js's, as Quiz mix's is).
  const CALL_GAME_TYPES = Object.freeze(['quiz_mix', 'word_builder']);
  // How long the game's half stays after the game together is over (its last table, the note saying why), before the
  // call view goes back to how it opened. = game_together.js NOTE_MS: read, then gone by itself.
  const CALL_GAME_LINGER_MS = 20000;
  function routeGameAsk(ask) {
    if (torn || !ask || !CALL_GAME_TYPES.includes(ask.game)) return false;
    if (callView) { openCallGame(callView, ask).catch((err) => console.error('kiosk: call game', err)); return true; }
    for (const fn of [...gameAskSubs]) {
      try { if (fn(ask) === true) return true; } catch (err) { console.error('kiosk: a game ask', err); }
    }
    return false;
  }
  async function openCallGame(cv, ask) {
    // ANOTHER game asked for while one is open in this call (Quiz mix, then Word Builder): the caller's page only offers
    // its buttons when no game is going there, so the open one is over or abandoned - it goes (its room left as it
    // goes), and the new one takes the half.
    if (cv.game && cv.game.type !== ask.game) closeCallGame(cv);
    if (cv.game) {
      // Already open in this call: hand it the new ask (a game together that ended, asked for again).
      if (cv.game.lingerTimer) { clearTimeout(cv.game.lingerTimer); cv.game.lingerTimer = null; }
      try { cv.game.inst?.impl?.askTogether?.(ask); } catch (err) { console.error('kiosk: call game ask', err); }
      return;
    }
    const slot = document.createElement('div');
    slot.dataset.callGame = '';
    slot.style.cssText = 'position:relative;min-width:0;min-height:0;overflow:auto;background:var(--surface)';
    const g = { slot, type: ask.game, inst: null, state: null, lingerTimer: null,
                grid: { cols: cv.box.style.gridTemplateColumns, rows: cv.box.style.gridTemplateRows } };
    cv.game = g;
    // The switch lap: the game, then Hang up - the game lit, so the next press answers it (callViewVerb argues it).
    cv.at = 'game';
    if (cv.boardSlot) {
      // The board's half: the game takes it while it is on (the board kept, only hidden, so nothing on it is lost).
      cv.boardSlot.style.display = 'none';
      cv.box.insertBefore(slot, cv.boardSlot);
    } else {
      const preset = boardPreset({ width: kioskEl.clientWidth || window.innerWidth || 0, height: kioskEl.clientHeight || window.innerHeight || 0 });
      const p = LAYOUT_PRESETS.find((x) => x.id === preset) || LAYOUT_PRESETS[0];
      cv.box.style.gridTemplateColumns = p.cols;
      cv.box.style.gridTemplateRows = p.rows;
      // As the board would sit: left of the call side by side, under it stacked (the mirror stays in the call's corner).
      if (preset === 'side') cv.box.insertBefore(slot, cv.area); else cv.area.after(slot);
    }
    cv.box.dataset.game = '1';
    paintCallView(cv);
    // Its own row, like the call view's board: rounds and kinds of question set for games on calls. The player's level
    // is the person's own row (makePersonState), the same one every Quiz mix of theirs uses. It never starts by itself
    // and never runs its demo: it starts when the asker joins (quiz_mix.js).
    const base = withTypeLayer(stateFor(CALL_GAME_ROW), ask.game);
    const pin = (row) => ({ ...(row || {}), autostart: false, attract: false });
    g.state = Object.assign({}, base, {
      get: () => pin(base.get()),
      subscribe: (fn) => (typeof fn === 'function' ? base.subscribe((row) => fn(pin(row))) : () => {}),
    });
    try {
      g.inst = mountModule(ask.game, extendCtx(childCtx({ id: CALL_GAME_ID, type: ask.game }), {
        mount: slot, state: g.state, events: eventsFor(CALL_GAME_ROW),
        onGameAsk: null,              // the asks come through routeGameAsk, not a second subscription
        onTogetherEnd: () => {
          if (callView !== cv || cv.game !== g) return;
          if (g.lingerTimer) clearTimeout(g.lingerTimer);
          g.lingerTimer = setTimeout(() => { g.lingerTimer = null; if (callView === cv && cv.game === g) closeCallGame(cv); }, CALL_GAME_LINGER_MS);
        },
      }));
      await g.state.load?.().catch?.(() => {});
      if (callView !== cv || cv.game !== g) return;
      await g.inst.init();
      if (callView !== cv || cv.game !== g) return;
      g.state.startPolling?.();
    } catch (err) {
      console.error('kiosk: the call game would not open', err);
      if (callView === cv && cv.game === g) closeCallGame(cv);
      return;
    }
    let took = false;
    try { took = g.inst.impl?.askTogether?.(ask) === true; } catch (err) { console.error('kiosk: call game ask', err); }
    if (!took) closeCallGame(cv);
  }
  function closeCallGame(cv) {
    const g = cv?.game;
    if (!g) return;
    cv.game = null;
    if (g.lingerTimer) { clearTimeout(g.lingerTimer); g.lingerTimer = null; }
    try { g.inst?.destroy(); } catch (err) { console.error('kiosk: closing the call game', err); }
    if (!g.inst) { try { g.state?.destroy?.(); } catch { /* gone */ } }
    try { g.slot.remove(); } catch { /* gone */ }
    if (cv.boardSlot) cv.boardSlot.style.display = '';
    else { cv.box.style.gridTemplateColumns = g.grid.cols; cv.box.style.gridTemplateRows = g.grid.rows; }
    delete cv.box.dataset.game;
    // The switch lap goes back to how the call view opened: nothing lit (the board's, when there is one).
    cv.at = null;
    paintCallView(cv);
  }
  function closeCallView(why = 'ended') {
    const cv = callView;
    if (!cv) return false;
    callView = null;
    // "play this game together": the game goes with the call (its room is left as it goes).
    closeCallGame(cv);
    cv.offs.splice(0).forEach((off) => { try { off?.(); } catch { /* gone */ } });
    // call loadouts: the board and the captions go with the call (captions keep nothing).
    try { cv.subtitles?.stop(); } catch { /* gone */ }   // row 2.144: all of them, and their box
    if (cv.boardInst) { try { cv.boardInst.destroy(); } catch (err) { console.error('kiosk: closing the call board', err); } }
    // A call still live is hung up by the module itself on the way out (call.js `destroy`).
    if (cv.inst) { try { cv.inst.destroy(); } catch (err) { console.error('kiosk: closing the call view', err); } }
    else { try { cv.state?.destroy?.(); } catch { /* gone */ } }
    try { cv.events?.destroy?.(); } catch { /* gone */ }
    try { cv.box.remove(); } catch { /* gone */ }
    letGoCallScan();
    void why;
    return true;
  }

  // `:scope >` is not decoration. The camera module draws its OWN hidden `[data-settings]` inline
  // panel inside the mirror overlay, which comes EARLIER in document order, so a bare
  // `querySelector('[data-settings]')` mounted this menu inside it: open, but hidden by its
  // ancestor and 0x0 wide, on every screen that has a camera.
  // "HOW YOU CHOOSE THINGS" (2026-10-02, 6fd7575; settings_fields.js CHOOSE_MODE_FIELD): point and click (long
  // lists open as a list) or step through (for a switch). The person's row when the screen has one (it is
  // how THEY choose, and follows them), else the screen's. On the Devices tab, after the voice rows.
  const choiceRow = () => menuPerson() || settings;
  // (row 2.159 step 2, 2026-10-31) WHILE NOBODY HAS CHOSEN, THE MODE FOLLOWS THE INPUT SETUP: a switch bound to walk
  // the screen starts in Step through (settings_fields.js `chooseModeFrom`, input.js `switchWalks` - the rule and its
  // argument). Read from the bindings IN FORCE (the person's, else the shipped defaults), at every read, so binding a
  // switch on home.html moves an unchosen mode here within a poll and a stored pick is never touched. EVERY reader of
  // the mode in this file goes through `chooseModeNow` - the menu, the folder page, the bar's scan, ctx.chooseMode -
  // so there is one answer, not copies.
  const switchSetUpNow = () => { try { return switchWalks(runtime?.input?.listBindings?.() || []); } catch { return false; } };
  // (row 2.767) WHAT IS SET FOR THE PERSON, ELSE FOR THE SCREEN: a person who has not chosen gets the screen's own choice, so a
  // screen set to Step through scans for whoever uses it. FOR nobody's pick is overruled; AGAINST a visitor on it steps too, and
  // it is what the screen was set up for.
  // A LINK CAN ASK FOR IT: `scan=1` in the address (`/modules?m=beanstalk&scan=1`), so a link sent to somebody with one key or one
  // switch and no account opens ready to play. For this page only, and never saved; choosing in the menu here ends it.
  let linkScan = (() => { try { return new URLSearchParams(launch?.search ?? location.search).get('scan') === '1'; } catch { return false; } })();
  const chooseModeInForce = () => {
    if (linkScan) return { mode: 'step', picked: false, why: 'because the link here asked for it' };
    const row = choiceRow();
    const mine = (row.get?.() || {})[CHOOSE_MODE_KEY];
    return chooseModeFrom(mine ?? (row === settings ? null : (settings.get?.() || {})[CHOOSE_MODE_KEY]), { switchSetUp: switchSetUpNow() });
  };
  const chooseModeNow = () => chooseModeOf(chooseModeInForce().mode);
  if (!embedded) sayChooseMode(chooseModeNow);
  // *** A DEVICE'S OWN PAGE (row 2.913 part 4, 2026-12-31; device_page.js argues it). *** The Dial's menu row was here for
  // everybody; it is on the Dial's page now, and that page is listed when the account has a Dial.
  function deviceItems() {
    if (embedded) return [];
    const kinds = kindsToShow(accountDevices, [...devicesUsed]);
    if (!kinds.length) return [];
    return [{ kind: 'heading', id: 'own-devices-head', label: 'Your devices', ...MENU_TAB.devices(3) },
      ...kinds.map((k) => ({ kind: 'item', id: `device-${k}`, label: DEVICE_PAGES[k].label, hint: DEVICE_PAGES[k].hint,
        page: `${DEVICE_PAGE_PREFIX}${k}`, ...MENU_TAB.devices(3) }))];
  }
  function ownDevicePage(kind) {
    const pid = screenPersonNow();
    const targets = () => {
      let row = null;
      try { row = pid ? childCtx({ id: 'device-page' }).makePersonState?.(pid, DEVICE_TARGETS_KEY) || null : null; } catch { row = null; }
      return row ? { state: row, release: () => row.destroy?.(),
        listScreens: async () => {
          const r = await fetch(`/api/drive/screens/${encodeURIComponent(pid)}`, { headers: authHeaders(user), credentials: 'same-origin' });
          return r.ok ? ((await r.json()).screens || []) : [];
        } } : null;
    };
    const rec = kind === 'dial' ? menuPanelRecs().find((r) => r.type === 'dial') : null;
    const owner = menuView();
    // Rows of its own, so "Only the light tiles" picked here does not change which sign the Theme tab is on.
    const signs = kind === 'dial' && personSign && !embedded ? signRows(personSign) : null;
    return devicePage(kind, {
      sign: signs ? { rows: signs, ready: () => personSign.ready(), onSet: (p) => setSignEdit(p, signs) } : null,
      rows: accountDevices?.[kind] || [],
      field: kind === 'dial' && dialPopup ? { label: DIAL_POPUP_FIELD.label, options: DIAL_POPUP_FIELD.options,
        value: String(dialPopupMs((choiceRow().get?.() || {})[DIAL_POPUP_KEY]) / 1000 || 'off'),
        set: (v) => { choiceRow().set?.({ [DIAL_POPUP_KEY]: v }); } } : null,
      targets,
      record: () => runtime?.record?.() || null,
      nameOf: (id) => runtime?.actions?.get?.(id)?.label || id,
      openPanel: rec && owner ? () => { owner.closePage(); owner.setSubject(rec.id); owner.showTab('module'); } : null,
    });
  }
  function chooseModeItems() {
    // (2026-10-02: and how a switch walks the transport bar, which follows it by default -- transport_bar.js.)
    // (row 2.159 step 2) The row shows the mode IN FORCE - the inferred one too, never a "Point and click" the menu is
    // not obeying - and says why when the setup chose it.
    const rows = fieldItems([normalizeField(CHOOSE_MODE_FIELD), normalizeField(BAR_SCAN_FIELD)], {
      values: () => ({ ...(choiceRow().get?.() || {}), [CHOOSE_MODE_KEY]: chooseModeInForce().mode }),
      level: complexity(),
      onStep: (k, v) => {
        if (k === CHOOSE_MODE_KEY) linkScan = false;
        try { choiceRow().set?.({ [k]: v }); }
        catch (err) { console.error('kiosk: choose mode', err); }
      },
    }).map((it) => ({ ...it, ...MENU_TAB.devices(0) }));
    return rows.map((it) => {
      if (it.key !== CHOOSE_MODE_KEY) return it;
      const now = chooseModeInForce();
      if (now.picked) return it;
      // CHOOSING THE MODE ALREADY IN FORCE IS STILL A CHOICE. `commit` skips a value equal to the one in force (no
      // write for a change nobody made) - but here somebody did make one: they took the inferred mode as theirs, and
      // it must now stand when the switch is unbound. So while unchosen, that value is written too.
      const commit = (raw) => {
        if (chooseModeInForce().picked || raw !== chooseModeInForce().mode) return it.commit(raw);
        linkScan = false;
        try { choiceRow().set?.({ [CHOOSE_MODE_KEY]: raw }); return true; }
        catch (err) { console.error('kiosk: choose mode', err); return false; }
      };
      return { ...it, commit, hint: now.why ? `${it.hint} · ${now.why}` : it.hint };
    });
  }
  // LIVE AND BETA (2026-10-14, beta.js BETA_FIELD): "Beta things", on the same row as "How you choose things" (the
  // person's, else the screen's), on the This screen tab. Not in a kiosk embedded in a page: the page keeps it.
  const betaShowNow = () => betaShowOf((choiceRow().get?.() || {})[BETA_KEY]);
  // YOUR LOCATION (row 2.814): one box, and under it what came of what was typed. A name with several towns lists them, each a row to
  // press, so a switch or a voice picks one the way it picks anything else here.
  let placeFind = null;           // { words } or { text, matches }, about the last thing typed
  function placeItems() {
    if (torn || (embedded && !embedPerson)) return [];
    const look = async (text) => {
      if (!text) { placeFind = null; myPlace.set(null); return; }
      const mine = placeFind = { words: `Looking up “${text}”…` };
      const found = await lookUpPlace(text, { lang: (typeof navigator !== 'undefined' && navigator.language) || 'en' });
      if (torn || placeFind !== mine) return;
      placeFind = found.kind === 'pick' ? { text, matches: found.matches } : found.place ? null : { words: lookUpWords(found, text) };
      if (found.place) myPlace.set(found.place);
      menu.refresh();
    };
    const rows = fieldItems([normalizeField(MY_PLACE_FIELD)], {
      values: () => ({ [MY_PLACE_KEY]: myPlace.get()?.name || '' }), level: complexity(), onStep: (k, v) => { look(v); },
    });
    if (rows.length && placeFind?.words) rows.push({ kind: 'item', id: 'place-find', disabled: true, label: placeFind.words });
    if (rows.length && placeFind?.matches) {
      rows.push({ kind: 'item', id: 'place-find', disabled: true, label: `Which “${placeFind.text}”?` });
      placeFind.matches.forEach((m, i) => rows.push({ kind: 'item', id: `place-pick:${i}`, label: m.name, scope: menuPerson() ? 'person' : 'screen',
        run: () => { placeFind = null; myPlace.set(m); menu.refresh(); } }));
    }
    rows.push(...fieldItems(WEATHER_WALK_FIELDS.map(normalizeField), { values: () => choiceRow().get?.() || {}, level: complexity(),
      onStep: (k, v) => { try { choiceRow().set?.({ [k]: v }); } catch (err) { console.error('kiosk: asking for the weather', err); } } }));
    return rows.map((it) => ({ ...it, ...MENU_TAB.people(0) }));
  }
  function betaItems() {
    if (torn || (embedded && !embedPerson)) return [];
    const rows = fieldItems([normalizeField(BETA_FIELD)], {
      values: () => choiceRow().get?.() || {},
      level: complexity(),
      onStep: (k, v) => { try { choiceRow().set?.({ [k]: v }); } catch (err) { console.error('kiosk: beta', err); } },
    });
    const t = MENU_TAB.screen;
    return rows.length ? [{ kind: 'heading', id: 'beta-head', label: 'Beta', ...t(2) }, ...rows.map((it) => ({ ...it, ...t(2) }))] : [];
  }
  // *** ONE MENU, TWO PLACES (2026-10-03). *** These options ARE the screen's settings: the ⚙ menu is
  // `mountSettings` over them, and so is every Settings panel on this screen (`settingsMenuFor`, below). There
  // is no second list anywhere; a row added here is in both.
  const menuOptions = {
    chooseMode: chooseModeNow,
    // (row 2.159 step 3) What the bindings in force do with a key, so the menu's ← → Enter Space in Point and click never
    // take a key somebody bound to something of their own (settings.js "THE KEYBOARD ON A ROW").
    keyActions: (control) => {
      try { return (runtime?.input?.listBindings?.() || []).filter((b) => b.device === KEYBOARD_DEVICE && b.control === control).map((b) => b.actionId); }
      catch { return null; }
    },
    playerHost: () => playerHostNow(),   // players: who the player picker lists
    person: () => whoState,
    // The row under the who heading. It says what is true and, where the account has people
    // to choose between, opens the picker. Then the person's Voice section (voiceItems, above).
    whoItems: () => [...((() => {
      const onPage = pagePeople();
      if (onPage) {
        const now = onPage.list.find((p) => p.id === onPage.personId);
        return [{ kind: 'item', id: 'who-pick', page: 'who', label: 'Someone else is using this page', hint: `now: ${now?.name || '…'}` }];
      }
      if (!canPickPerson()) {
        // Nothing to pick from and nowhere to save it. Say which, rather than showing a
        // control that cannot do what it says — the rule `settings_fields.js` states for
        // fields, applied to a row that is not one.
        return whoState === false && !embedPerson
          ? [{ kind: 'item', id: 'who-none', disabled: true,
               label: 'This screen is not linked to a person',
               hint: 'link it in Dashboards, on the home page' }]
          : [];
      }
      return [{
        kind: 'item', id: 'who-pick', page: 'who',
        label: whoState === false ? 'Choose who this screen is for' : 'Someone else is using this screen',
        hint: whoState === false
          ? 'nobody yet — their bindings and voice come with them'
          : `now: ${whoState?.name || '…'}`,
      }];
    })()), ...placeItems(), ...voiceItems(), ...chooseModeItems(), ...deviceItems(), ...usualStartItems(), ...replyWordsItems(), ...classItems(), ...playersItems(),   // players: its own tab
      ...voiceOpenItems(), ...betaItems()],   // voice open (2026-10-12): the This screen tab; then Beta (2026-10-14)
    // SCREEN-LEVEL SETTINGS. Written to the profile settings blob, which IS the screen level
    // of the inheritance chain — the same place the theme, the layout and the recovery policy
    // already live, so this adds a control over existing storage rather than a new home.
    screenItems: () => [
      ...(arr.profile()?.name ? [{ kind: 'item', id: 'screen-name', disabled: true, ...MENU_TAB.screen(0),
          label: `This screen: ${arr.profile().name}`, hint: 'renamed in Dashboards, on the home page' }] : []),
      // (Tabs: "How it looks" heads the Display tab's first rows; "Switches" the hold row on Devices; "Hidden
      // panels" the hide question's wait on Sound. Each row's tab: SCREEN_FIELD_TABS, else This screen.)
      { kind: 'heading', id: 'look-head', label: 'How it looks', ...MENU_TAB.display(0) },
      // HOLIDAY LOOKS, ONE ROW (row 2.241): while the Colours follow the seasons, one stop on the Theme tab that opens the
      // list of ticks (`holidayLooksPage`), instead of eleven rows on the switch walk.
      ...(followsSeasons(shownTheme()) ? [{ kind: 'item', id: 'holiday-looks', label: 'Holiday looks', page: 'holiday-looks',
        hint: (() => { const n = HOLIDAY_FIELDS.filter((f) => holidayOn(f)).length; return n === HOLIDAY_FIELDS.length ? 'all on' : n ? `${n} of ${HOLIDAY_FIELDS.length} on` : 'all off'; })(),
        ...MENU_TAB.theme(0) }] : []),
      // THE SCENE EDITOR, FINDABLE (2026-10-27, chat's note DB 5: Mike asked where it is). It was the room's ✎ corner,
      // shown only on hover, and "Edit the room" under a piece chosen in "Settings for": both real, neither something
      // a person finds. Here while this dashboard's backdrop is a room; not at "Just the essentials" ("Edit the room"'s
      // own rule, `pieceRows`).
      ...(arr.roomScene?.() && complexity() !== 'essential' ? [{ kind: 'item', id: 'edit-room', label: 'Edit this room…',
        hint: 'press a piece to choose it, then drag, turn or size it', ...MENU_TAB.display(0),
        run: () => {
          try { menu.close(); } catch { /* already closed */ }
          bus.publish('shell/edit-panel', { id: ROOM_PANEL_ID, on: true, from: 'menu' });
        } }] : []),
      ...spotItems(),
      // (B1, 2026-11-26) THE BACKGROUND, EDITED LIKE A MODULE: the way in that is not "press on nothing while editing".
      // At Everything only: edit mode takes pointer presses, so on a switch walk this row would be a stop that opens
      // something the switch cannot use (kiosk_test counts the walk).
      ...(arr.canEditBackground?.() && complexity() === 'advanced' ? [{ kind: 'item', id: 'edit-background', label: 'Edit the background…',
        hint: 'the theme’s scene or plain, and how the scene moves and looks', ...MENU_TAB.theme(0),
        run: () => {
          try { menu.close(); } catch { /* already closed */ }
          bus.publish('shell/edit-panel', { id: BACKGROUND_PANEL_ID, on: true, from: 'menu' });
        } }] : []),
      // MIRROR, IN THE MENU (row 2.191, 2026-11-02): the bar's Mirror, here too, so the bar can lose it without the screen
      // losing it (the transport bar proposal's step 5.2). Only while this dashboard has a camera: with none it can do
      // nothing, and a row that does nothing is D16's dead button again. The menu closes first: it would cover the camera.
      ...(mirrorState().can ? [{ kind: 'item', id: 'mirror', ...MENU_TAB.screen(0),
        label: mirrorState().on ? 'Back from the camera, full screen' : 'Mirror: the camera, full screen',
        hint: 'the bar’s Mirror and the C key do the same',
        run: () => { try { menu.close(); } catch { /* already closed */ } toggleMirrorFull(); } }] : []),
      { kind: 'heading', id: 'switch-hold-head', label: 'Switches', ...MENU_TAB.devices(1) },
      { kind: 'heading', id: 'bar-key-head', label: 'The bar', ...MENU_TAB.devices(2) },   // bar toggle
      { kind: 'heading', id: 'speakers-head', label: 'Speakers', ...MENU_TAB.devices(4) },   // play on (row 2.68)
      ...allSoundRows(),   // row 2.232: the computer's own default, where a helper answers
      // 2026-10-26 (note CX, "Same for speakers"): every speaker with a sound to hear and Calls here / Music here.
      { kind: 'item', id: 'speaker-test', label: 'Test the speakers…', hint: 'hear which one is which, and choose', ...MENU_TAB.devices(4),
        run: () => { openSpeakerChooser(); } },
      // WHICH MICROPHONE (2026-10-26, notes CW/CX; mic_choice.js): the row, and a tester with a level per microphone.
      { kind: 'heading', id: 'mics-head', label: 'Microphone', ...MENU_TAB.devices(5) },
      { kind: 'item', id: 'mic-test', label: 'Test the microphones…', hint: 'see which one hears you, and use it', ...MENU_TAB.devices(5),
        run: () => { openMicChooser(); } },
      ...(cueLights.length ? [{ kind: 'heading', id: 'lights-head', label: 'Lights', ...MENU_TAB.devices(6) }] : []),
      { kind: 'heading', id: 'hide-head', label: 'Hidden panels', ...MENU_TAB.audio(2) },
      ...fieldItems(SCREEN_FIELDS().map(normalizeField).filter(Boolean), {
        // (Stage 4: Colours shows -- and sets -- the theme of the dashboard that is SHOWING, `themeDoc`.
        // Everywhere but a real screen's dashboard path that is this screen's own row, as it always was.)
        // (Row 2.34: "Panel backgrounds" likewise -- the showing dashboard's, `shownPanelSurface`.)
        values: () => ({ ...(settings.get() || {}), theme: shownTheme(), panelSurface: shownPanelSurface(settings.get()),
          panelGap: shownPanelGap(settings.get()), [PANEL_LINES_KEY]: shownPanelLines(settings.get()), [THEME_AUTO_KEY]: themeIsAuto(), [MIC_KEY]: micValue(), [SMALL_CLOCK_KEY]: smallClockNow(), [CLOCK_GAMES_KEY]: clockOverGames(layoutDoc().get?.()), menuSearch: menuQuery,
          ...Object.fromEntries(SCENE_KEYS.map((k) => [k, sceneSetting(k)])) }),
        // NOT filtered by `complexity()`. Both rows are declared `essential`, so passing the
        // active level would change nothing today — but passing `advanced` here would be the
        // quiet way the escape hatch stops being one the first time somebody adds a row.
        level: complexity(),
        onStep: (key, value) => {
          // (row 2.94) the search is this menu's, this visit: never written to the screen's row.
          if (key === 'menuSearch') { menuQuery = String(value == null ? '' : value).trim(); return; }
          // Yes and No are both a theme picked: `device`, or the one it was showing, so nothing on screen changes on No.
          if (key === THEME_AUTO_KEY) { let now = DEFAULT_THEME; try { now = startingTheme().theme; } catch { /* the plain one */ } value = value ? DEVICE_THEME : now; key = 'theme'; }
          if (key === 'theme' || key === 'panelSurface' || key === 'panelGap' || key === PANEL_LINES_KEY) lookWrite(key, value);
          // (2026-11-26) the scene's own settings: the person's, as the theme is (`sceneSetting`).
          else if (SCENE_KEYS.includes(key)) { lookWrite(key, value); try { syncShownTheme(); } catch { /* painted on the next change */ } }
          // (2026-10-03: not a key of its own -- the corner clock's corner, or a clock added; `smallClockHere`.)
          else if (key === SMALL_CLOCK_KEY) smallClockHere(value).catch((err) => console.error('kiosk: small clock', err));
          else if (key === CLOCK_GAMES_KEY) clockGamesHere(value === true);
          else settings.set({ [key]: value });
          // A THEME PICKED HERE, BY SOMEBODY AT THIS SCREEN. Published after the set (which
          // applies the theme synchronously), so a listener sees the new theme already on screen.
          // It is how the AAC board knows it may offer its symbol-set choice card: a theme that
          // arrives from another device by polling never passes through here, so it never asks.
          // Topic: `THEME_PICKED_TOPIC` in modules/board.js (its suite checks this line).
          if (key === 'theme') bus.publish('screen/theme-picked', { theme: value });
        },
      }).map((it) => {
        const fid = String(it.id || '').replace(/^set:/, '');
        const [tab, rank] = SCREEN_FIELD_TABS[fid] || (fid.startsWith(FOLLOW_PREFIX) || fid.startsWith(NOTICE_PREFIX) ? ['devices', 6] : ['screen', 0]);
        return { ...it, tab, rank };
      }).flatMap((it) => (it.id === 'set:theme' ? [it, ...seasonsWhyItems().map((w) => ({ ...w, tab: it.tab, rank: it.rank })), ...themeSignRows(), ...themeWhoRows()] : [it])),   // seasons; then who it is for (row 2.781)
      // MOVEMENT AND FLASHING (argued at MOTION_FIELDS): written to the screen's row, seen at once (the
      // settings subscribe applies zoom; the flash limit is read live by everything that repeats).
      ...(() => {
        const rows = fieldItems(MOTION_FIELDS().map(normalizeField).filter(Boolean), {
          values: () => settings.get() || {},
          level: complexity(),
          onStep: (key, value) => { settings.set({ [key]: value }); },
        });
        return rows.length ? tagged([{ kind: 'heading', id: 'motion-head', label: 'Movement and flashing' }, ...rows], 'access', 1) : [];
      })(),
      // STATUS ICONS (2026-10-14; status_icons.js argues each default): a row for each status-only icon, and one line
      // saying which icons always show - those have no row, because no setting hides them (not hideable now). The
      // SCREEN's row: what this room's screen shows is the place's to choose, like the corner clock.
      ...(() => {
        if (!statusIcons && !(embedded && realRow)) return [];
        const rows = fieldItems(STATUS_ICON_FIELDS.map(normalizeField).filter(Boolean), {
          values: () => settings.get() || {},
          level: complexity(),
          onStep: (key, value) => { settings.set({ [key]: value }); },
        });
        return rows.length ? tagged([{ kind: 'heading', id: 'status-icons-head', label: 'Status icons' },
          { kind: 'item', id: 'status-icons-always', disabled: true, label: 'Always shown', hint: STATUS_ICONS_NOTE },
          ...rows], 'display', 5) : [];
      })(),
      // THE SCREEN'S SOUND: written to the same screen row, heard at once (the settings subscribe above
      // re-syncs the master and the mixer on every change). On the Sound tab, after the panel's own.
      ...tagged([{ kind: 'heading', id: 'sound-head', label: 'Sound' },
        ...fieldItems(SOUND_FIELDS().map(normalizeField).filter(Boolean), {
          values: () => settings.get() || {},
          level: complexity(),
          onStep: (key, value) => { settings.set({ [key]: value }); },
        })], 'audio', 1),
      // Moving materials: once one of them can be on the screen, so only where Do not disturb's own rows are.
      ...tagged(!embedded && !makeState ? [{ kind: 'item', id: 'moving-stuff', label: 'Moving materials… (beta)', hint: 'see how the grass, the stripes, the water, and the embers move, and change them', run: () => openMoving() }] : [], 'display', 1),
      // THE ROOM (Display tab): its reactions, and where the transport bar is.
      ...tagged([
        ...(roomRec() || barCanSitOnCabinet() ? [{ kind: 'heading', id: 'room-head', label: 'The room' }] : []),
        // THE ROOM'S REACTIONS (rows 2.36/2.37): which object lights, rings or pulses for which event. Only
        // while a room is on the screen -- a row that opens nothing is a row that lies.
        ...(roomRec() ? [{ kind: 'item', id: 'room-reactions', label: 'Room reactions…',
            hint: 'what the room’s things do when something happens', run: () => openRoomReactions() }] : []),
        // THE BAR ON THE LOW CABINET (room_bar.js argues it, off by default): only where the showing
        // dashboard's room has an object that holds the bar and there is a placed bar to move.
        ...(barCanSitOnCabinet() ? fieldItems([normalizeField(BAR_PLACE_FIELD)].filter(Boolean), {
          values: () => (themeDoc().get?.() || {}),
          level: complexity(),
          onStep: (key, value) => { themeDoc().set({ [key]: value }); },
        }) : []),
      ], 'display', 3),
      // ROW 2.38, the map editor: the edit view and the map, for a pointer (a switch binds `system/edit` /
      // `system/map`). Every row here is a stop on the one-switch walk ahead of Home, so: ONE row at "The
      // usual" (Edit -- the map is one press inside it, the Opens-and-shows window's Map), the Map's own row
      // only at "Everything", and neither at "Just the essentials" (the way out and legibility, nothing
      // else). The map not on an embed (nowhere to go).
      ...(complexity() !== 'essential' ? [
        { kind: 'item', id: 'edit-view', label: 'Edit this dashboard…', ...MENU_TAB.screen(1),
          hint: 'move things, choose what each one opens or shows, and what else changes its settings', run: () => openEditView() },
      ] : []),
      // ROW 2.145 STEP 1 (2026-10-31): THE ONE EDITOR -- a list of everything on this dashboard, and its options beside it
      // (editor.js). Beside "Edit this dashboard…", not instead of it, while it is new. Argued:
      //   ONLY AT "EVERYTHING": every row here is a stop on the switch walk ahead of Home (above); a second way into editing
      //     is one more stop for everybody at "The usual", and it is new, so it is offered where people go to set things.
      //     AGAINST: somebody at "The usual" who would like it has to know to change the level -- one row, and the
      //     editor's look is still to come from Design (item 49), when it can take the windows' place.
      //   NOT ON A DASHBOARD MODULE'S PATH (its own `edit()` is the windows), and not on an embed (Home has its own edit bar).
      ...(complexity() === 'advanced' && !embedded && !dash?.impl?.edit ? [
        { kind: 'item', id: 'scene-editor', label: 'Editor (new)…', ...MENU_TAB.screen(1),
          hint: 'a list of everything on this dashboard, and the options of what you choose in it', run: () => openEditView(SCENE_EDITOR_KIND) },
      ] : []),
      ...(complexity() === 'advanced' && !embedded ? [{ kind: 'item', id: 'dashboard-map', label: 'Map of your dashboards…',
        ...MENU_TAB.screen(1), hint: 'every dashboard, and what opens or shows which', run: () => openMap() }] : []),
      // *** AN AMBIENT MODULE'S OWN SETTINGS, FOUND MISSING ENTIRELY 2026-09-27. ***
      //
      // `mount:'ambient'` content is never `focusedRec()` — it has no stage slot, so it never
      // becomes "the focused panel" the way `fields()` below reaches a real module's own
      // settings. `ambient_drift.js` never surfaced this gap because it declares no settings at
      // all; `comet_ambient.js` was the first ambient module built WITH real ones (decorative/
      // interactive, how many, how fast, points), and shipped them with no way to actually reach
      // them from the menu at all — Mike asked "how do I add the overlays and ambient balloons"
      // and the honest answer, before this, was "you can add it, but you can never change how it
      // behaves." Screen-level, not focus-dependent, is the right home: an ambient module is a
      // property of the SCREEN'S background, the same category theme/burnIn/panelSurface already
      // live in, not of any one panel. Empty array (today's only OTHER ambient module,
      // `ambient_drift`, declares no settings) is a silent no-op, so this costs nothing when
      // there is nothing to show.
      ...(arr.ambientRec() ? (() => {
        const rows = fieldItems(fieldsFor(arr.ambientRec().instance.manifest, arr.ambientRec().instance), {
          values: () => arr.ambientRec().state.get() || {},
          level: complexity(),
          onStep: (key, value) => { arr.ambientRec().state.set({ [key]: value }); },
        });
        // (Display tab, under its own name: "Behind everything: <the ambient module>".)
        return rows.length ? tagged([{ kind: 'heading', id: 'ambient-head',
          label: `Behind everything: ${arr.ambientRec().title || arr.ambientRec().type}` }, ...rows], 'display', 2) : [];
      })() : []),
    ],
    // In a laid-out screen every panel is visible at once and the kiosk has no focus
    // concept yet, so there is no single subject and the menu says so rather than
    // guessing at one.
    // mountInstance flattens the manifest: the record carries `title`, NOT `manifest`.
    // Reading `manifest.title` silently fell back to the raw type, so the menu said
    // "This panel — photos" instead of "Photos".
    // (2026-10-02: the menu's SUBJECT -- the focused panel unless "Settings for" was stepped -- not
    // always the focused one. `menuSubjectRec` above.)
    subject: () => {
      // (2026-10-02: a LEVEL names itself -- "Every Photos panel", "This screen".)
      const lv = menuLevel();
      if (lv !== 'instance') return { type: 'level', title: levelTitle(lv), heading: levelTitle(lv) };
      // (2026-10-02: a piece of the room names itself -- `menuPiece`.)
      const pc = menuPiece();
      if (pc) return { type: 'room-piece', title: pc.label };
      const r = menuSubjectRec();
      return r ? { type: r.type, title: r.title || r.type } : null;
    },
    // ---- THE TABS (2026-10-02; MENU_TAB_DEFS above argues the set) ----
    tabs: () => MENU_TAB_DEFS(),
    slotTabs: { who: 'people', subject: 'module', extras: 'screen', screen: 'screen' },
    // Where it opens: the panel's tab -- except on a host page with its own rows (Home), where they are what
    // somebody opening the menu came for (the gear there reads "Edit"), so "This page" first.
    startTab: () => {
      if (openedRec()) return 'module';      // a game opened over the page: its Settings button is about it
      try { if (hostPage && typeof hostPage.menuItems === 'function' && (hostPage.menuItems() || []).length) return 'page'; }
      catch { /* a host that throws costs its own tab, never the menu */ }
      return 'module';
    },
    topIds: ['set:complexity', 'set:menuSearch'],
    // (row 2.94) SEARCH: the query from the row above; clearing it; the level the person chose; and keeping a found
    // setting at that level from then on (the screen's row, `menuKept`: settings_fields.js keepFields).
    search: {
      query: () => menuQuery,
      set: (q) => { menuQuery = String(q == null ? '' : q).trim(); },
      clear: () => { menuQuery = ''; },
      level: () => storedComplexity(),
      keep: (key) => {
        const kept = Array.isArray((settings.get() || {}).menuKept) ? settings.get().menuKept : [];
        if (key && !kept.includes(key)) settings.set({ menuKept: [...kept, String(key)] });
        keepFields([...kept, String(key)]);
      },
    },
    // (2026-10-02: the panels AND the levels -- `levelSubjects` argues the order.)
    subjects: () => levelSubjects(),
    path: () => menuPath(),
    scopeNames: () => menuNames(),
    // (2026-10-02: the selected STOP -- a piece of the room included, `focusedTargetNow`.)
    defaultSubject: () => openedRec()?.id || focusedTargetNow()?.id || null,
    // A different subject closes the Layout list.
    onSubject: () => { layoutOpen = false; },
    fullscreenTarget: root,
    // (2026-12-11) The menu's row is the bar's button: one toggle, one reading (fullscreen.js).
    fullscreenToggle: () => toggleFs(),
    fullscreenState: () => fullscreenKind(fsOpts()) !== 'none',
    // The who page's avatar subscription lets go with the menu (see the page). The menu gives the router
    // back as it closes (settings.js); with the Modules library standing in a panel's place, the library
    // still holds the scan, so it is taken again here (this hook runs after that).
    // (2026-10-02: and the device's fonts and looks are read again next time -- a file added meanwhile shows.)
    onClose: () => { offWhoAvatars(); layoutOpen = false; deviceLookRead = null; menuQuery = '';   // row 2.94: the search ends with the menu
      // (row 2.771) This sat at the end of the comment above since 2026-10-17, so the library lost the scan when the menu closed.
      if (libOpen && !torn) holdLibraryScan(true);
      // A call notice or a hosted call keeps the scan it had (the menu's close gives the router back).
      if (callScanHeld && !torn) holdCallScan(true); },
    // The menu's own Home row opens the same picker rather than navigating, so there are not
    // two controls with the same name doing different things. Leaving is the picker's last row.
    onHome: () => { try { menu.close?.(); } catch { /* noop */ } toggleScreens(true); },
    // THE FOCUSED PANEL'S OWN SETTINGS, declared by the module and rendered by the shell.
    //
    // THE HOST DOES THE WRITING, and that is the whole seam. `settings_fields.js` computes
    // the next value and hands back `(key, value)`; where that value LIVES is a question only
    // this file can answer, because a setting has six possible homes (instance, module,
    // screen, device, person, account) that form an inheritance chain. Slice 2 writes to the
    // instance, which is the most specific level and therefore correct under any chain order
    // that ever gets built. The day the chain lands, this callback grows a destination —
    // nothing in the pure layer moves.
    //
    // In a laid-out screen every panel is visible at once and there is no single focused
    // subject, so there are no panel settings to show rather than a guess at whose.
    fields: () => {
      // (2026-10-02: a LEVEL chosen in "Settings for" -- that level's rows, and its Layout list while open.)
      const lv = menuLevel();
      if (lv !== 'instance') return layoutOpen && canChangeLayout() ? layoutRows() : levelRows(lv);
      // (2026-10-02: a piece of the room chosen in "Settings for" -- its own options, `pieceRows`.)
      const pc = menuPiece();
      if (pc) return pieceRows(pc);
      const rec = menuSubjectRec();
      if (!rec) return [];
      // The instance-level override goes FIRST — "which panel is this" before "what does this
      // kind of panel let you change" — and through the same `fieldItems`/`onStep` call as the
      // module's own fields, so cycling, hints and disabling all work identically; it is only a
      // different SOURCE array, not a different mechanism.
      const fieldsOpts = {
        // A FUNCTION, not a snapshot: two presses without a repaint in between would
        // otherwise step from the same stale value twice, and the second press would look
        // dropped — which somebody debugs as a broken switch.
        values: () => ({ ...(rec.state.get() || {}), [QUICK_SWAP_FIELD_KEY]: quickSwapFor(rec.id) }),
        level: complexity(),
        // (row 2.57) A value the panel keeps somewhere else - a YouTube key, sealed on the server - is
        // handed to the panel (`settingsWrite` returns true) and never stored in its settings.
        onStep: (key, value) => {
          // Quick swap's partner is the dashboard's, kept by panel (see QUICK_SWAP_KEY), not the panel's own row.
          if (key === QUICK_SWAP_FIELD_KEY) { setQuickSwap(rec.id, value); return; }
          if (key === BEHIND.kind) { drawingWhy = ''; dropDrawings(); }
          if (key === BEHIND.pick) { const got = pickBehind(value, myDrawings()); drawingWhy = got.why || ''; if (got.set) rec.state.set(got.set); else menuAgain(); return; }      // the drawing goes with it (panel_behind.js)
          let taken = false;
          try { taken = (rec.instance?.impl || rec.instance)?.settingsWrite?.(key, value) === true; } catch (err) { console.error('kiosk: settingsWrite', err); }
          if (!taken) { const r = rec.state.set({ [key]: value }); if (key === SETUP_VERSION_KEY) r?.then?.(menuAgain); }      // how it was is kept first, which takes a moment
          if (key === SCENE_BEHIND_KEY) { try { syncSceneBehind(); } catch { /* no theme yet */ } }
        },
      };
      // (row 2.189, 2026-11-26) Where this panel's settings are kept, said FIRST: shared with every panel of this module
      // on the person's screens (the default, Mike: "it shouldn't be dashboard specific. That could be an option"), or
      // this panel's own. Only where there is a shared set (a person's screen, a module that shares).
      const sharedField = (() => {
        try {
          if (!rec.state?.hasShared?.()) return [];
          const title = rec.instance?.manifest?.title || rec.type;
          // "The usual" (standard), not "Just the essentials": it is chosen once, by whoever sets the screen up, and every
          // row at the essentials level is a stop on a switch user's walk through the panel's tab.
          // (Save as, 2026-11-26) The choice is the main setup, each named setup, or just this panel (setupFields).
          const looking = rec.state.setupVersions?.()?.ready;       // the versions of a named setup, looked up the first time it is opened here
          if (looking && setupsLooked.get(rec.state) !== looking) { setupsLooked.set(rec.state, looking); looking.then(menuAgain); }
          return setupFields(rec.state, title).map(normalizeField);
        } catch { return []; }
      })();
      // (Save as, 2026-11-26; Mike: "there should be a save as option, so people can have different setups") Under the
      // panel's rows: save what it shows now as a new setup it follows from then on, and, on a named setup, take it off
      // the list (its row stays on the server; panels that used it use the main setup again).
      const setupRows = (() => {
        try {
          if (!rec.state?.hasShared?.() || typeof rec.state.saveAs !== 'function') return [];
          const cur = rec.state.currentSetup?.() || null;
          // "Everything" (advanced) here, not "the usual": every row at the usual level is one more stop on a switch user's
          // walk through the panel's tab (kiosk_test counts it), and Save as is an editing act -- Mike: "When editing
          // modules" -- so edit mode's card carries it at every level and this row is the second way in.
          const rows = [{ kind: 'item', id: 'setup-save-as', level: 'advanced', label: 'Save these settings as a new setup',
            hint: 'a new setup with what this panel shows now; this panel uses it from now on, and you can name it',
            run: () => { rec.state.set({ [SAVE_AS_KEY]: '' }); } }];
          if (cur && typeof rec.state.saveSetupVersion === 'function') {
            rows.push({ kind: 'item', id: 'setup-version', level: 'advanced', label: `Keep a version of “${cur.name}”`, hint: 'how it is now, to go back to later',
              run: () => { rec.state.saveSetupVersion().then(menuAgain); } });
          }
          // (plan A5) This panel still has its own values for some shared settings: said, with one press to follow them.
          const differs = (() => { try { return rec.state.ownDiffers?.() || []; } catch { return []; } })();
          if (differs.length) {
            const decl = (() => { try { return fieldsFor(rec.instance.manifest, rec.instance); } catch { return []; } })();
            const names = differs.map((k) => decl.find((f) => f.key === k)?.label || k);
            const title = rec.instance?.manifest?.title || rec.type;
            rows.unshift({ kind: 'item', id: 'setup-follow', level: 'standard', label: cur ? `Use “${cur.name}” for all of them` : `Use the shared ${title} settings`,
              hint: `this panel has its own ${names.join(', ')}; pressed, they follow the shared ones`,
              run: () => { rec.state.followShared?.(); } });
          }
          if (cur) rows.push({ kind: 'item', id: 'setup-forget', level: 'standard', label: `Take “${cur.name}” off the list`,
            hint: 'panels that use it use the main setup again; nothing is deleted',
            run: () => { rec.state.set({ [FORGET_SETUP_KEY]: cur.id }); } });
          return rows.filter((it) => showsAtLevel(it, complexity())).map((it) => ({ ...it, ...MENU_TAB.module(0) }));
        } catch { return []; }
      })();
      const items = fieldItems([
        ...sharedField.filter(Boolean),
        ...PANEL_INSTANCE_FIELDS(rec).map(normalizeField).filter(Boolean),
        ...fieldsFor(rec.instance.manifest, rec.instance),
        // (row 2.781) A look the person's theme stands in for now would be a row that does nothing: left out until the switch is off.
      ].filter((f) => f.themed === undefined || !themeEverywhere()), fieldsOpts).map((it) => ({ ...it, ...MENU_TAB.module(0) }));
      // The setup rows right after the choice they belong to (the choice and its name are the first rows when present).
      if (setupRows.length) items.splice(items.filter((it) => [SETUP_FROM_KEY, SETUP_NAME_KEY, FOR_NEW_KEY, SETUP_VERSION_KEY].includes(it.key)).length, 0, ...setupRows);
      // LIVE AND BETA (2026-10-14): a beta panel says so HERE, in its own settings (and in edit mode), never on the
      // panel while it is used. A row that says, not a control: it costs a switch nothing to pass.
      try {
        const sw = stageWords(rec.type);     // beta's words, or alpha's (alpha.js)
        if (sw) {
          items.unshift({ kind: 'item', id: 'beta-note', disabled: true, ...MENU_TAB.module(0),
            label: sw.panel, hint: sw.panelHint });
        }
      } catch { /* the rows without it */ }
      // *** "FOLLOWING: EVERY <MODULE> PANEL" (2026-10-02; the module level, `withTypeLayer`). *** Only where
      // the kind HAS a value for the key -- every other row is exactly what it was. A row the panel has not
      // set itself says what it follows; one it has set gets a second row that puts it back.
      const kind = typeDefaults(rec.type);
      if (kind) {
        const own = (() => { try { return rec.state.own?.() || null; } catch { return null; } })();
        for (let i = items.length - 1; i >= 0; i -= 1) {
          const it = items[i];
          if (!it.key || !isSetValue(kind[it.key]) || !own) continue;
          if (!isSetValue(own[it.key])) {
            items[i] = { ...it, hint: `Following: ${levelName('module')} — ${it.hint}` };
          } else {
            items.splice(i + 1, 0, { kind: 'item', id: `set:${it.key}:follow`, ...MENU_TAB.module(0),
              label: `${it.label}: follow ${levelName('module')}`, hint: 'put it back to following',
              run: () => { rec.state.set({ [it.key]: null }); } });
          }
        }
      }
      // "See reviews…" under "Include unreviewed questions" (Trivia's), 2026-10-04 (`withReviewsLink`).
      withReviewsLink(items);
      withAskRow(items, rec);
      // hide picture (2026-10-09): A PANEL'S OWN ROWS (`menuItems()` on the panel; photos.js "Hide this picture" and the
      // hidden pictures to bring back). Plain items with `run`, and headings, on this panel's tab; none from a panel
      // without it, and a panel that throws adds nothing rather than taking the menu with it.
      try {
        const own = (rec.instance?.impl || rec.instance)?.menuItems?.();
        // (row 2.95) A panel's own row may carry a `level`, as a settings field does: shown from that level up.
        // `closesMenu`: a row that opens something over the panel (the Board's editor) puts the ⚙ menu away first.
        if (Array.isArray(own)) items.push(...own.filter((it) => it && it.id && it.label && showsAtLevel(it, complexity())).map((it) => ({ ...it, ...MENU_TAB.module(0), ...closingRun(it) })));
      } catch (err) { console.error('kiosk: panel rows', err); }
      // *** A LINEUP'S CURRENT TURN, ITS OWN SETTINGS (row 2.87, 2026-10-14). *** Mike uses YouTube's own settings - its
      // boxes and time pickers - and inside a Lineup they were out of the menu's reach (only YouTube's small gear on the
      // panel). A container that says what it is showing (`childNow()`, modules/director.js) gets that module's rows
      // here, under its name, writing that module's own settings exactly as when it is its own panel (its
      // `settingsWrite` first, as above). `turn:` ids, so they never collide with the Lineup's own rows. Only the turn
      // on screen: the menu follows the Lineup, as the bar does.
      try {
        const kid = (rec.instance?.impl || rec.instance)?.childNow?.();
        if (kid && kid.manifest && kid.state) {
          const kidRows = fieldItems(fieldsFor(kid.manifest, kid.instance), {
            values: () => kid.state.get() || {},
            level: complexity(),
            idPrefix: 'turn:',
            onStep: (key, value) => {
              let taken = false;
              try { taken = (kid.instance?.impl || kid.instance)?.settingsWrite?.(key, value) === true; } catch (err) { console.error('kiosk: settingsWrite', err); }
              if (!taken) kid.state.set({ [key]: value });
            },
          }).map((it) => ({ ...it, ...MENU_TAB.module(0) }));
          // (row 2.95) And its own rows (`menuItems`: YouTube's videos, search results, time-of-day playlists), as a
          // panel's are above: its drawer is gone, so inside a Lineup this is the only way to them.
          try {
            const kidOwn = (kid.instance?.impl || kid.instance)?.menuItems?.();
            if (Array.isArray(kidOwn)) {
              kidRows.push(...kidOwn.filter((it) => it && it.id && it.label && showsAtLevel(it, complexity()))
                .map((it) => ({ ...it, id: `turn:${it.id}`, ...MENU_TAB.module(0), ...closingRun(it) })));
            }
          } catch (err) { console.error('kiosk: lineup turn own rows', err); }
          if (kidRows.length) {
            items.push({ kind: 'heading', id: 'turn-head', label: `${kid.title}: its own settings, while it is showing`, ...MENU_TAB.module(0) },
              ...kidRows);
          }
        }
      } catch (err) { console.error('kiosk: lineup turn rows', err); }
      // players: a game's "Players" row names the people as this login knows them.
      items.splice(0, items.length, ...withPlayerNames(items));
      // PAUSE / PLAY for this panel (2026-10-02; `playPauseSelected` argues it): only on a panel that can.
      if (canPausePanel(rec)) {
        const paused = pausedPanels.has(rec.id);
        items.push({ kind: 'item', id: 'play-pause', ...MENU_TAB.module(0),
          label: paused ? `Play ${panelName(rec)}` : `Pause ${panelName(rec)}`,
          hint: paused ? 'it is paused' : 'the same as the bar’s Pause', run: () => { playPauseSelected(rec.id); } });
      }
      // *** THE PANEL'S OWN SOUND, on the Sound tab (2026-10-02; panel_sound.js). *** Only on a panel that
      // makes sound -- a TV counts when anything on it does (audio_bus.js `within`). "When this panel is
      // hidden" (ad7dc49) moved here from the panel's rows: it is about sound.
      const sounds = makesSound({ instanceId: rec.id, audio, manifest: rec.instance.manifest });
      if (sounds) {
        const soundRows = fieldItems([
          normalizeField(PANEL_VOLUME_FIELD),
          // (2026-10-02: the default is the module's own -- hide_sound.js `whenHiddenDefault`; a call keeps playing.)
          normalizeField({ ...WHEN_HIDDEN_FIELD, default: whenHiddenDefault(rec.instance.manifest) }),
          normalizeField(ROOM_SOUND_FIELD),
          // (row 2.97) which speaker, for a module that plays its own media and says so (speakers.js argues it).
          ...(rec.instance.manifest?.routesSound && panelSpeakerField() ? [normalizeField(panelSpeakerField())] : []),
        ].filter(Boolean), fieldsOpts);
        items.push(...tagged([{ kind: 'heading', id: 'panel-sound-head', label: `${rec.title || rec.type}: its sound` },
          ...soundRows, ...nestedSoundRows(rec)], 'audio', 0));
      }
      // *** THE THEME SCENE BEHIND THIS PANEL (2026-12-10, Mike; scene_behind.js argues it and the defaults). *** On the
      // Display tab, beside the screen's own "Moving theme scene", and only while the theme on screen has a scene to move.
      try {
        if (paintedTheme(shownTheme())?.scene) {
          const behindRows = fieldItems([normalizeField(sceneBehindField(rec.instance?.manifest))].filter(Boolean), fieldsOpts);
          if (behindRows.length) {
            items.push(...tagged([{ kind: 'heading', id: 'panel-scene-head', label: `${rec.title || rec.type}: the theme scene behind it` },
              ...behindRows], 'display', 0));
          }
        }
      } catch (err) { console.error('kiosk: scene behind', err); }
      // *** "MAKE YOUR OWN PACK WITH THE AI OF YOUR CHOICE" NEEDED A WAY BACK IN. ***
      // `games.html`'s course page already has the prompt; without this, the file it produces
      // had nowhere to go. A plain item with `page:` here, a matching entry in `pages` below —
      // same pattern this file already uses for `who`, not a new mechanism. Reachable from
      // whichever module actually reads a pack (Trivia, Word Forge) plus Quests, since a
      // pack's points feed the same economy — not from every module, which would be a row
      // that does nothing on a panel with no concept of a pack.
      if (['trivia', 'wordforge', 'quests'].includes(rec.type)) {
        items.push({
          kind: 'item', id: 'load-pack', page: 'pack-loader', ...MENU_TAB.module(0),
          label: 'Load your own pack',
          hint: 'from a file, or paste JSON (a kind of text file)',
        });
      }
      // "SWITCH MODULE" (2026-10-02): the Modules library in this panel's place (`openLibraryAt` closes the
      // menu first: it would cover the library). Not at "Just the essentials" (that level is legibility and
      // the ways out); the bar's button is there.
      // (2026-10-02: a LOCKED panel's row stays, and says so; pressing it says how to unlock -- `lockedNow`.)
      if (complexity() !== 'essential') items.push({ kind: 'item', id: 'switch-module', ...MENU_TAB.module(0),
        label: `Switch ${rec.title || rec.type} to another module…`,
        hint: lockedNow(rec.id) ? 'locked on this dashboard: Unlock is on Home, under Change'
          : 'opens Modules in its place; its settings are kept for when you change back',
        run: () => openSwitch(rec.id) });
      // EDIT THIS PANEL IN PLACE (2026-10-02; edit_mode.js, the ✎ corner's press for a scan). The menu closes
      // first: it would cover the panel being edited. Not at "Just the essentials", for Switch module's reason.
      if (complexity() !== 'essential') items.push({ kind: 'item', id: 'edit-panel', ...MENU_TAB.module(0),
        label: 'Edit this panel', hint: `${panelName(rec)}, right where it is: press a thing in it to see its options`,
        run: () => {
          try { menu.close(); } catch { /* already closed */ }
          bus.publish('shell/edit-panel', { id: rec.id, on: true, from: 'menu' });
        } });
      // MAKE IT BIGGER / SMALLER (2026-10-02; the corner's press, for a scan). Not at "Just the essentials"
      // (legibility and the ways out). It closes the menu first: the menu covers what it would show.
      if (complexity() !== 'essential') {
        const top = promotedScreen === rec.id;
        const filling = arr.promotedId?.() === rec.id;
        // 2026-10-03 ("no way to demote it"): "smaller" is its own row whenever this panel is bigger, at
        // either level -- before, it was offered only at the screen level. "Bigger" goes while there is no
        // level above.
        if (!top) {
          items.push({ kind: 'item', id: 'promote', ...MENU_TAB.module(0),
            label: `Make ${panelName(rec)} bigger`,
            hint: filling ? 'fills its dashboard now; the next press fills the screen' : 'fills its dashboard, then the screen',
            run: () => { try { menu.close(); } catch { /* already closed */ } promotePanel(rec.id); } });
        }
        if (top || filling) {
          items.push({ kind: 'item', id: 'demote', ...MENU_TAB.module(0),
            label: `Make ${panelName(rec)} smaller`,
            hint: top ? 'back to filling its dashboard' : 'back to its place on the dashboard',
            run: () => { try { menu.close(); } catch { /* already closed */ } demotePanel(); } });
        }
      }
      // IN THE SWITCH SCAN, OR NOT (2026-10-02; `inLapRow` argues it): on a panel placed freely.
      const lap = inLapRow(rec);
      if (lap) items.push(lap);
      return items;
    },
    // THE MENU'S OTHER CONTENT: things the shell should not know about, contributed by the
    // host through `extras` — which is what that hook was for.
    // THE TWO DIAGNOSTIC PAGES. Read lazily through `runtime`, because the menu is built
    // before the input stack is - and because both answer "right now", so a snapshot taken
    // at mount time would be a lie by the time anybody opened it.
    pages: {
      get controls() { return runtime ? controlPages({ runtime, subjectName }).controls : undefined; },
      get activity() { return runtime ? controlPages({ runtime, subjectName }).activity : undefined; },
      // "Your own folders" (15eb6b3): fonts, colour looks, plugins on this device. (2026-10-03, from the
      // Settings panel's copy: its font and colour-look rows follow "How you choose things", like every list.)
      get [USER_FOLDERS_PAGE]() { return userFoldersPage({ chooseMode: chooseModeNow }); },
      // "Where your history is kept" (row 2.58, 2026-10-07; history_page.js), on the People tab.
      get [HISTORY_PAGE]() { return historyPage({ host: historyHost }); },
      // THE NIMROD GAME (unlocks.js, 2026-10-02): its settings page, on this screen's own rows and bus. Its id is
      // unlocks.js's GAME_SETTINGS_PAGE ('sc-game'), the id the guide asks for, since 2026-10-03 ('game' before).
      get [GAME_SETTINGS_PAGE]() {
        return gameSettingsPage({ makeState: (k, o) => stateFor(k, o), makeEvents: (k, o) => eventsFor(k, o), bus,
          makePersonState: childCtx({ id: 'game-settings' }).makePersonState, personId: screenPersonNow() });
      },
      // LESSON TOPICS (moved here from the Settings panel's own list, 2026-10-03; its id 'sc-mode' kept, so the
      // guide's "Show the lesson-topic setting" still finds it). `lessonTopicsPage` argues it.
      get 'sc-mode'() { return lessonTopicsPage(); },
      get [REPLY_WORDS_KEY]() { const owner = menuView(); return replyWordsPage({ ctx: replyWordsCtx(), onClose: () => { try { owner?.closePage?.(); } catch { /* gone */ } } }); },
      get [MIC_PAGE]() { const owner = menuView(), alone = micPageAlone; return (micPageShown = micPage({ read: micPageNow, onClose: alone ? () => menu.close() : () => { try { owner?.closePage?.(); } catch { /* gone */ } } })); },
      get 'device:dial'() { return ownDevicePage('dial'); },   // DEVICE_PAGE_PREFIX (device_page.js)
      get 'device:buttons'() { return ownDevicePage('buttons'); },
      get [CLASS_PAGE]() { const owner = menuView(); return classPage({ ctx: replyWordsCtx(), onClose: () => { try { owner?.closePage?.(); } catch { /* gone */ } } }); },
      get 'holiday-looks'() { return holidayLooksPage(); },   // (row 2.241) `holidayLooksPage` argues it
      // A PAGE SET UP SOMEWHERE ELSE, ON A SCREEN (2026-10-04; page_links.js): the address and a code to scan,
      // instead of opening /claude.html or /reviews.html over the dashboard. Back is the menu's own.
      ...Object.fromEntries(Object.keys(ELSEWHERE_PAGES).map((k) => [`${ELSEWHERE_PAGE_PREFIX}${k}`, elsewhereMenuPage(k)])),
      // WHAT ELSE THIS CAN TALK TO. Always present, at every complexity level, because a page
      // that is itself hidden until you are advanced enough defeats its own purpose - it
      // exists so that everything ELSE can hide without becoming a secret.
      get connections() {
        return connectionsPage({
          states: () => (settings.get() || {}).connections || {},
          level: complexity,
        });
      },
      // WHO THIS SCREEN IS FOR — the picker, as a page rather than a cycling field.
      //
      // A `choice` field would have been less code and the wrong control: handing a screen to
      // a different person changes whose bindings drive it, whose voice it speaks with and
      // whose events it writes, and cycling past three names to reach the fourth would APPLY
      // each one on the way. A page commits on a press and nothing else.
      // "LOAD YOUR OWN PACK" — the page the `load-pack` item above opens. `kind` narrows what
      // the loader accepts to whatever the FOCUSED module actually reads (Trivia wants a
      // trivia pack, Word Forge wants a words pack); Quests has no pack kind of its own, so it
      // gets the unrestricted loader — a teacher managing the whole points economy from one
      // place may be loading either kind for a game they are not currently looking at.
      get 'pack-loader'() {
        const rec = menuSubjectRec();
        const kind = rec?.type === 'trivia' ? 'trivia' : rec?.type === 'wordforge' ? 'words' : null;
        return {
          title: 'Load your own pack',
          render(el) { mountPackLoader(el, { kind }); },
        };
      },
      get who() {
        const onPage = pagePeople();
        return {
          title: onPage ? 'Who this page is for' : 'Who this screen is for',
          // THE FOUR MOVES REACH THE LIST (2026-12-27). This page handed none back, so a switch that opened it could only
          // press Back: the people were for a finger. The one walk (control_walk.js) goes over them and Back, lit the way
          // the menu lights its rows. A press while the list is still loading lights Back and does not press it.
          render(el) {
            const box = el.parentElement || el;
            for (const b of box.querySelectorAll('.st-item.on')) b.classList.remove('on');
            const walk = createControlWalk(box, { lit: 'on' });
            el.innerHTML = '<div class="st-hint">Loading…</div>';
            // The list is fetched here rather than at boot: it is a moderator action nobody
            // takes at the bedside, and a screen must not wait on it to come up.
            Promise.resolve(onPage ? onPage.list : peopleList || profiles.people()).then((list) => {
              peopleList = list || [];
              const current = onPage ? onPage.personId : personId;
              if (!peopleList.length) {
                el.innerHTML = '<div class="st-hint">No people on this account yet. '
                  + 'Add one on the home page.</div>';
                return;
              }
              // EACH PERSON'S AVATAR BESIDE THEIR NAME (row 2.37 item 5; avatar_display.js). One cache
              // for the screen, made the first time this page is drawn (not at boot: nobody may ever
              // open it), one read per person. Somebody with no avatar gets an empty slot and the
              // name exactly as before.
              const kept = onPage ? null : keptNow(storage);
              if (kept) {
                el.innerHTML = `<div class="st-hint">This screen is kept for ${esc(kept.name || 'one person')}.</div>
                  <button class="st-item" type="button" data-person-free><span class="st-label">Let others use it</span></button>`;
                el.querySelector('[data-person-free]').addEventListener('click', () => { keepFor(null, storage); screenPerson?.tick(); menu.openPage('who'); });
                if (el.isConnected) walk.light(el.querySelector('[data-person-free]'));
                return;
              }
              const av = whoAvatars();
              const face = (id) => (av ? avatarHtml(av.get(id), { personId: id }) : '');
              el.innerHTML = peopleList.map((who) => {
                const on = current && who.id === current;
                return `<button class="st-item" type="button" data-person="${esc(who.id)}">
                  <span class="st-label"><span data-avatar-slot>${face(who.id)}</span><span translate="no">${esc(who.name)}</span></span>
                  ${on ? `<span class="st-hint">this ${onPage ? 'page' : 'screen'} is theirs</span>` : ''}
                </button>`;
              }).join('');
              // Two more, for the screen and not for a page (row 2.923): keep it to this person, and give the dashboard itself away.
              const cur = !onPage && current ? peopleList.find((x) => x.id === current) : null;
              let giving = false;
              if (cur && peopleList.length > 1) {
                el.insertAdjacentHTML('beforeend', `<button class="st-item" type="button" data-person-keep><span class="st-label">Keep this screen for ${esc(cur.name)}</span>
                    <span class="st-hint">only their dashboards open here, until you change it back (beta)</span></button>
                  <button class="st-item" type="button" data-person-give aria-pressed="false"><span class="st-label">Give this dashboard to somebody else</span>
                    <span class="st-hint">then pick who. It becomes theirs on every screen</span></button>`);
                el.querySelector('[data-person-keep]').addEventListener('click', () => { keepFor(cur, storage); screenPerson?.tick(); menu.openPage('who'); });
                el.querySelector('[data-person-give]').addEventListener('click', (e) => { giving = !giving; e.currentTarget.setAttribute('aria-pressed', String(giving));
                  e.currentTarget.querySelector('.st-hint').textContent = giving ? 'now pick who, above' : 'then pick who. It becomes theirs on every screen'; });
              }
              if (el.isConnected) walk.light(el.querySelector('[data-person]'));
              // A face that arrives (or changes) later rewrites ONLY that person's slot; a picture that
              // will not decode falls back (bindErrors). Both let go when this page is gone - the next
              // change after the menu closes finds the page detached and unsubscribes, and closing the
              // menu lets go at once (`onClose`).
              if (av) {
                offWhoAvatars();
                const offErr = av.bindErrors(el);
                const offSub = av.subscribe((pid) => {
                  if (!el.isConnected) { offWhoAvatars(); return; }
                  const slot = [...el.querySelectorAll('[data-person]')].find((b) => b.dataset.person === pid)
                    ?.querySelector('[data-avatar-slot]');
                  if (slot) slot.innerHTML = face(pid);
                });
                whoAvatarOffs = [offErr, offSub];
              }
              el.querySelectorAll('[data-person]').forEach((b) => {
                b.addEventListener('click', async () => {
                  const id = b.dataset.person;
                  if (id === current) return;
                  if (onPage) { menu.close(); onPage.pick(id); return; }
                  try {
                    if (!giving && await openAs(peopleList.find((x) => x.id === id) || { id })) return;
                    await profiles.moveToPerson(profileId, id);
                    personId = id;
                    const who = peopleList.find((x) => x.id === id);
                    whoState = who ? { name: who.name } : false;
                    // The BINDINGS are the other half of this and they are NOT re-read here.
                    // Reloading is honest about that: whose switch drives this screen changed,
                    // and the input runtime, the drive socket and the marker stream were all
                    // built around the old person at boot. Pretending a live swap happened
                    // would leave a screen that says one name and answers to another.
                    reloadPage();
                  } catch (err) {
                    b.insertAdjacentHTML('afterend',
                      `<div class="st-hint">could not move it: ${esc(err.message || err)}</div>`);
                  }
                });
              });
            }).catch((err) => {
              el.innerHTML = `<div class="st-hint">could not load the list: ${esc(err.message || err)}</div>`;
            });
            return walk;
          },
        };
      },
    },
    extras: () => [
      // A LIVE CALL'S CONTROLS (2026-10-02; `callRows`): at the top of the first tab while a call is live,
      // whichever panel or level the menu is about -- the scan's way to them.
      ...callRows(),
      // THE HOST PAGE'S SECTION (Home: its Save / Save as / History and its page settings), first in
      // the menu's middle: they are what somebody on that page came to the menu for. A host that throws
      // costs its own rows, never the menu -- the menu is the tool for repairing the broken thing.
      // (Tabs: its own tab, "This page" -- unless a row names another. Only on a page that has rows.)
      // (2026-10-04: asked for in plain words while the menu is plain -- `plainMenu`, below.)
      ...(() => {
        if (!hostPage || typeof hostPage.menuItems !== 'function') return [];
        try { return (hostPage.menuItems(plainMenu() ? { plain: true } : undefined) || []).map((it) => (it && !it.tab ? { ...it, ...MENU_TAB.page(0) } : it)); }
        catch (err) { console.error('kiosk: host menu', err); return []; }
      })(),
      // (Tabs: "what can I press" and "what else this talks to" are Devices.)
      ...tagged(runtime ? CONTROL_ITEMS : [], 'devices', 2),
      // The Nimrod Game's page (unlocks.js), on the This screen tab -- and beside it "Lesson topics" (quest or
      // sandbox; moved here from the Settings panel's own list 2026-10-03), the other thing that decides what
      // the lessons and games let somebody open.
      ...tagged([{ kind: 'item', id: 'game', label: 'Nimrod Game', page: GAME_SETTINGS_PAGE },
        { kind: 'item', id: 'lesson-topics', label: 'Lesson topics', page: 'sc-mode',
          hint: `now: ${modeFrom(settings.get() || {}) === 'quest' ? 'Quest' : 'Sandbox'}` },
        // *** "REVIEW QUESTIONS…" (2026-10-04; page_links.js argues the screen's behaviour). *** /reviews.html had
        // no link at all. Beside the Nimrod Game and Lesson topics, argued: FOR the panel's own tab only (it is a
        // Trivia thing): that row is there too, under "Include unreviewed questions" (`withReviewsLink`), but only
        // while a Trivia panel is the subject, and the review list is the ACCOUNT's, for every pack, wanted from
        // any panel. AGAINST This screen: it is not about this screen. It sits with the two rows that decide what
        // the games ask, which is what a review decides. Not at "Just the essentials" (legibility and the ways out).
        ...(complexity() !== 'essential' ? [pageRow('reviews', { isScreen: !embedded })] : [])], 'screen', 2),
      // *** "WORDS THE GAMES MAY USE" (2026-11-23, word_filter.js argues the row, its kinds and its default). *** Mike:
      // "block any racial slurs and the like. Have age settings for people that want things like swear words blocked."
      // Beside Lesson topics and the Nimrod Game, the rows that decide what the games may use here; on This screen, not
      // a person's own, because a word a game says aloud is heard by whoever is in the room. In the same document.
      ...tagged(fieldItems([normalizeField(ownHere(WORD_LEVEL_FIELD, 'Words the games may use, only on this screen'))].filter(Boolean), {
        values: () => settings.get() || {},
        level: complexity(),
        onStep: (key, value) => { settings.set({ [key]: value }); },
      }), 'screen', 2),
      ...tagged(CONNECTION_ITEMS, 'devices', 3),
      // *** "CLAUDE ON THIS ACCOUNT…" (2026-10-04). *** Mike: "How do I go there?" -- /claude.html had no link.
      // ON DEVICES, beside "What else this can talk to", argued: there is no AI tab, and the voice rows (the
      // closest thing: speech in) are on Devices already. Claude is something this screen TALKS TO, which is
      // exactly what that row lists. AGAINST "This device" (the level in "Settings for"): the key is the
      // ACCOUNT's, kept on the server, not this browser's -- and a level is a press away on every lap. AGAINST
      // People: that tab is who the screen is for, not what it connects to. Not at "Just the essentials".
      ...(complexity() !== 'essential' ? tagged([pageRow('claude', { isScreen: !embedded })], 'devices', 3) : []),
      // (2026-10-04: the song and video search keys, 93074ff, beside Claude for the same reason: something this
      // site talks to, with a key kept on the server. Until now only the recommend window linked to it.)
      ...(complexity() !== 'essential' ? tagged([pageRow('search', { isScreen: !embedded })], 'devices', 3) : []),
      ...tagged(USER_FOLDER_ITEMS, 'screen', 2),
      // *** backup source (2026-10-08; media_sources.js argues the row and its default). *** "Backup folder for this
      // screen": every panel that plays from a source uses it when its own can't be reached, unless the panel chose its
      // own. ON THIS SCREEN, right after "Your own folders", argued: it is about the folders on this computer, which is
      // that row's subject, and the Wallpaper panel already sends people here for folder matters. AGAINST Devices,
      // beside Speakers (the other place considered): Devices is what this computer presses, hears and talks to; a
      // folder is the Media / Sources and Your own folders side. One row (+1 on This screen at "The usual" and up).
      ...tagged(fieldItems([normalizeField(backupScreenField({ sources: listedSources(screenPersonNow()),
        personId: screenPersonNow(), current: (settings.get() || {})[BACKUP_KEY] }))].filter(Boolean), {
        values: () => settings.get() || {},
        level: complexity(),
        onStep: (key, value) => { settings.set({ [key]: value }); },
      }), 'screen', 2),
      // Where this person's history is kept (history_page.js argues the People tab).
      ...tagged(HISTORY_ITEMS, 'people', 3),
      // LETTING THE SCREEN FIX ITSELF, as an ordinary settings row. Turning recovery on used
      // to mean hand-writing state; now it is one press, which is what "turn it on for the
      // bench first" has to mean in practice. Written to the same profile settings blob the
      // engine reads, so there is one source of truth rather than two.
      // *** THE BIG CURSOR (Mike, 2026-11-08: "How do I turn on the setting for the big cursor like we used to have for
      // the comet game?"). *** The screen has drawn it all along (cursor.js, mounted below, reading `cursor`), but its
      // rows were only on the Talk page: nothing on a screen's own menu could turn it on. Here, first on Accessibility (row 2.913), the same
      // four rows cursor.js declares, and whose they are (`cursorRows`). Keys prefixed so they cannot meet
      // another row's `size` or `color`. "always, including with a mouse" is the choice for a mouse on a TV.
      // (row 2.913) On a new account's Home too, before it has a dashboard of its own: it was left out there, with the rest of a
      // real screen's rows, and somebody who cannot find the cursor has to find it before they can set anything up.
      ...tagged([{ kind: 'heading', id: 'cursor-head', label: 'Big cursor' },
        ...fieldItems([...CURSOR_SETTINGS, ...(cursorRows().person ? [WHERE_FIELD] : [])].map((f) => normalizeField({ ...f, key: `cursor_${f.key}` })).filter(Boolean), {
          values: () => Object.fromEntries(Object.entries({ ...cursorNow(), [WHERE_FIELD.key]: cursorIsHere(cursorRows().own) ? 'here' : 'all' }).map(([k, v]) => [`cursor_${k}`, v])),
          level: complexity(),
          onStep: (key, value) => {
            const k = String(key).replace(/^cursor_/, '');
            // (row 2.913) A SIZE, SHAPE OR COLOR PICKED WITH A MOUSE SHOWS. Unset, "Show a big cursor" leaves a mouse alone, so
            // making it bigger with one changed nothing anybody could see. Only while nobody has answered that row: an answer
            // there, "never" included, stands.
            const mouse = SYSTEM_DRAWN.includes(runtime?.aim?.latest?.()?.device);
            if (k === WHERE_FIELD.key) { cursorWrite(cursorWhere(value, cursorRows())); return; }
            cursorWrite(cursorPick({ ...(k !== 'show' && cursorNow().show == null && mouse ? { show: 'always' } : {}), [k]: value }, cursorRows()));
          },
        }).map((it) => ({ ...it, scope: cursorRows().person && !cursorIsHere(cursorRows().own) ? 'person' : 'screen' }))], 'access', 0),
      ...tagged([{ kind: 'heading', id: 'recovery-head', label: 'When something stops working' },
        ...fieldItems(RECOVERY_SETTINGS.map(normalizeField).filter(Boolean), {
          values: () => (settings.get() || {}).recovery || {},
          level: complexity(),
          onStep: (key, value) => {
            const cur = (settings.get() || {}).recovery || {};
            settings.set({ recovery: { ...cur, [key]: value } });
          },
        })], 'screen', 2),
      // after a restart (row 2.70; restart.js argues the one row, its list and the default): Home, where it left off,
      // or any dashboard on the account, by name. Device-local, as it always was.
      // (row 2.83) The dashboards of the person this screen is for, each name once (restart.js restartScreensFor argues
      // the fallback when no person is set).
      ...tagged([RESTART_HEADING, ...fieldItems([normalizeField(restartField({
        // (row 2.89: Home is the dashboard the screen started on, even after a switch that reloaded.)
        cfg: restart, screens: restartScreens, homeId: homeProfileId,
        personId: screenPersonNow() || '',
        homeName: screenNames.get(homeProfileId) || restartScreens.find((d) => d && d.id === homeProfileId)?.name
          || (profileId === homeProfileId ? arr.profile()?.name : '') || '',
        names: screenNames,
      }))].filter(Boolean), {
        values: () => ({ [RESTART_KEY]: restartValue(restart) }),
        level: complexity(),
        idPrefix: '',
        onStep: (_key, value) => {
          restart = writeConfig(user, restartPatch(value), storage);
          menu.refresh();
        },
      })], 'screen', 3)],
    // Still ungated at the bedside, deliberately. The three-way switch in input.js gates
    // which BINDINGS fire; it does not answer "is a moderator standing here", and inventing
    // that mapping would be guessing at semantics nobody has decided. Open, and recorded as
    // open rather than papered over with a plausible-looking default.
    gated: false,
    // A press in the ⚙ menu shows in every Settings panel at once (`refreshViews`).
    onSelect: () => refreshViews(),
  };
  // ---- LOCK THIS SCREEN, IN THE ONE MENU (2026-10-05; screen_lock.js argues which rows stay and why) ------------------
  // Applied to `menuOptions` ITSELF, so the ⚙ menu (and the plain-words layer below, built over it) and every Settings
  // panel (`settingsMenuFor`) are one locked menu - no second list. Unlocked, every slot reads straight through, plus the
  // lock's own rows at the top of This screen. Locked (narrowed 2026-10-05): every tab, every level and every row stays
  // EXCEPT the ways to the computer and the account (`keepWhileLocked`: the keys pages, Your own folders, Who this screen
  // is for, key / pass phrase / sound-address rows), those pages refuse to open whatever asks (`LOCK_PAGE_DROPS`),
  // "Leave full screen" is not offered, and ABOVE THE TABS one row says it is locked and how to unlock (a stop only when
  // a PIN makes it pressable).
  const LOCK_STATE_ROW = 'screen-lock-state';
  const LOCK_RELOCK_KEY = 'screenRelockHours';
  let pinStrip = null;
  function openPinStrip(mode) {
    if (!screenLock || torn || typeof document === 'undefined') return null;
    if (!pinStrip) {
      pinStrip = mountPinStrip(kioskEl, {
        submit: async (m, pin) => {
          if (m === 'set') {
            const r = await screenLock.setPin(pin);
            return r.ok ? { ok: true } : { ok: false, text: 'That PIN could not be kept here.' };
          }
          const r = await screenLock.unlock({ pin, by: 'pin' });
          if (r.ok) return { ok: true };
          if (r.reason === 'wait') {
            return { ok: false, text: `Too many tries: wait ${Math.ceil((r.waitMs || 0) / 1000)} seconds. Forgot it? Clearing this `
              + 'browser’s saved data for this site removes the lock and the PIN.' };
          }
          return { ok: false, text: 'That is not the PIN.' };
        },
      });
    }
    pinStrip.open(mode);
    return pinStrip;
  }
  let desktopExit = null, desktopReady = false;   // "Go to the desktop" (2026-11-10): only where the helper says it can
  // (2026-12-11) The computer's helper for leaving a full screen the launcher started; `fsBrowserFull` = it says one is on.
  let fsHelper = null, fsBrowserFull = false;
  async function goToDesktop() {
    if (!desktopExit || lockRefuses('leaving it')) return;
    try { menu.close(); } catch { /* already closed */ }
    const r = await desktopExit.go();
    if (r.ok || torn) return;   // on success this page is about to close
    try { sayNote(r.reason === 'locked' ? lockedLine('leaving it', lockControlNow())
      : 'This computer did not answer. Ctrl+Alt+Shift+Esc goes to the desktop too.'); } catch { /* a courtesy */ }
  }
  function lockMenuRows() {
    if (!screenLock) return [];
    const words = chordWords(lockControlNow());
    const pin = screenLock.needsPin();
    if (screenLocked()) {
      return [{ kind: 'item', id: LOCK_STATE_ROW, disabled: !pin,
        label: pin ? 'Locked: unlock…' : `Locked: ${words} unlocks it`,
        hint: pin ? `type the PIN (or press ${words})` : 'everything on it still works; leaving it and the account’s keys wait until it is unlocked',
        ...(pin ? { run: () => { try { menu.close(); } catch { /* already closed */ } openPinStrip('unlock'); } } : {}) }];
    }
    // Not at "Just the essentials" (legibility and the ways out); the chord works at every level.
    if (complexity() === 'essential') return [];
    const t = MENU_TAB.screen(-1);
    // "GO TO THE DESKTOP" (Mike, 2026-11-10; screen_lock.js createDesktopExit). Not on a locked screen (above) and not at "Just the
    // essentials" (a brushed press would leave a bare desktop); the chord still works everywhere it did.
    const desk = desktopExit && desktopReady ? [
      { kind: 'heading', id: 'desktop-head', label: 'This computer', ...t },
      { kind: 'item', id: 'go-desktop', label: 'Go to the desktop', ...t,
        hint: 'closes the dashboard so this computer works like any other; “Nimrod full screen” in the computer’s menu brings it back',
        run: () => { goToDesktop(); } },
    ] : [];
    return [
      ...desk,
      { kind: 'heading', id: 'screen-lock-head', label: 'Locking this screen', ...t },
      { kind: 'item', id: 'screen-lock', label: 'Lock this screen', ...t,
        hint: `everything on it keeps working, editing too; leaving it and the account’s keys wait for ${words}${pin ? ' and the PIN' : ''}`,
        run: () => { screenLock.lock({ by: 'menu' }); } },
      { kind: 'item', id: 'screen-lock-pin', label: pin ? 'Unlock PIN: on' : 'Unlock PIN: off', ...t,
        hint: pin ? 'press to remove it' : 'press to choose one: then unlocking asks for it, and works by touch alone',
        run: () => {
          if (pin) { screenLock.clearPin(); return; }
          try { menu.close(); } catch { /* already closed */ }
          openPinStrip('set');
        } },
      ...fieldItems([normalizeField({ key: LOCK_RELOCK_KEY, label: 'Lock again by itself', kind: 'choice', level: 'advanced',
        default: 0, options: RELOCK_CHOICES.map((h) => ({ value: h,
          label: h ? `after ${h} hour${h === 1 ? '' : 's'} of nobody using it` : 'Never' })) })].filter(Boolean), {
        values: () => ({ [LOCK_RELOCK_KEY]: screenLock.get().relockHours }),
        level: complexity(),
        onStep: (k, v) => { screenLock.setRelockHours(Number(v)); },
      }).map((it) => ({ ...it, ...t })),
    ];
  }
  if (screenLock) {
    const own = { fields: menuOptions.fields, whoItems: menuOptions.whoItems,
      screenItems: menuOptions.screenItems, extras: menuOptions.extras, pages: menuOptions.pages };
    const keep = (rows) => (screenLocked() ? keepWhileLocked(rows) : rows);
    Object.assign(menuOptions, {
      fields: () => keep(own.fields()),
      whoItems: () => keep(own.whoItems()),
      screenItems: () => keep(own.screenItems()),
      extras: () => [...lockMenuRows(), ...keep(own.extras())],
      // The pages behind the dropped rows, whatever asks for them (a guide's act, a bound switch): words and Back.
      pages: new Proxy(own.pages, {
        get: (t, k) => (screenLocked() && LOCK_PAGE_DROPS.includes(k) ? LOCKED_PAGE : t[k]),
      }),
      topIds: [...(menuOptions.topIds || []), LOCK_STATE_ROW],
      canLeaveFullscreen: () => !screenLocked(),
    });
  }
  // *** THE ⚙ MENU IN PLAIN WORDS, OVER A PAGE THAT ASKS FOR A PLAIN BAR (2026-10-04, Your people). *** The host page's
  // `plainBar()` (modules.html: Your people, filling the window) already keeps the bar to plain words
  // (modules/transport_bar.js "A PLAIN BAR"); this does the same for the menu its ⚙ opens -- the ⚙ menu only: a
  // Settings panel (`settingsMenuFor`) is the whole menu, put on a dashboard on purpose. While the host asks:
  //   * "Settings for" holds the selected part alone (no "Every <it> panel", no levels, no other panels); the first tab
  //     and its heading are that part's own name ("This part" when it has none), and it loses what only acts on a
  //     panel of a dashboard: Switch, Edit this panel, bigger / smaller, Pause / Play, the switch lap, the panel's box.
  //   * the other tabs lose the rows that only act on the panels (Panel backgrounds, Space between panels, Grow the
  //     panel the cursor is on, Show a small clock -- the page's own "Edit my page" adds a clock --, the hidden-panel
  //     question, Edit this dashboard, the Map); two keep their place in plainer words (Claude, the screen's name);
  //     and the host's own rows are asked for plainly (`menuItems({ plain: true })`).
  // HIDDEN, NOT DIMMED, for the plain bar's reason (transport_bar.js PLAIN_HIDES, argued there against D16's "dimmed,
  // never hidden"): these never act on this page, and a column of grey panel words is the vocabulary it keeps away.
  // NOTHING BECOMES UNREACHABLE: "All settings…", at the end of every tab, is this menu as it is everywhere else, until
  // it closes (the next ⚙ is plain again). Off such a page every slot below reads straight through, unchanged.
  let menuAll = false;                     // "All settings…" pressed: the whole menu, until it closes
  const hostAsksPlain = () => { try { return !!hostPage && typeof hostPage.plainBar === 'function' && !!hostPage.plainBar(); } catch { return false; } };
  function plainMenu() { return !viewNow && !menuAll && hostAsksPlain(); }
  const PLAIN_PART = 'This panel';
  const PLAIN_MENU_DROPS = new Set(['switch-module', 'edit-panel', 'promote', 'demote', 'play-pause', 'scan-lap', 'piece-edit',
    'set:instancePanelSurface', ...Object.values(BEHIND).map((k) => `set:${k}`), 'set:panelSurface', `set:${PANEL_GAP_FIELD.key}`, `set:${PANEL_LINES_KEY}`, `set:${FIT_KEY}`, `set:${ZOOM_FOCUS_FIELD.key}`,
    `set:${SMALL_CLOCK_KEY}`, `set:${CLOCK_GAMES_KEY}`, `set:${HIDE_ASK_TIMEOUT_FIELD.key}`, 'edit-view', 'dashboard-map', 'scene-editor',
    `set:${PANEL_RING_FIELD.key}`]);   // panel ring: acts only on the panels, like Grow the panel the cursor is on
  const PLAIN_MENU_WORDS = {
    // site text second pass 2026-10-13: the hint (page_links.js ELSEWHERE_PAGES) says "the account’s key" again
    // (it said "this login’s key" after the 2026-10-09 rewrite); this replace has to follow whatever it says.
    'claude-page': { label: 'Claude…', hint: (h) => h.replace('the account’s key', 'the key it uses') },
    'screen-name': { hint: () => 'renamed on the home page' },
  };
  function plainRow(it) {
    if (!it || PLAIN_MENU_DROPS.has(it.id) || /:follow$/.test(String(it.id || ''))) return null;
    const w = PLAIN_MENU_WORDS[it.id];
    let out = !w ? it : { ...it, ...(w.label ? { label: w.label } : {}), ...(w.hint && typeof it.hint === 'string' ? { hint: w.hint(it.hint) } : {}) };
    // (A row following "every <it> panel" says only what it is set to: the level is not offered here.)
    const follow = `Following: ${levelName('module')} — `;
    if (typeof out.hint === 'string' && out.hint.startsWith(follow)) out = { ...out, hint: out.hint.slice(follow.length) };
    return out;
  }
  const plainSlot = (f) => (...a) => (plainMenu() ? (f(...a) || []).map(plainRow).filter(Boolean) : f(...a));
  // (row 2.771) Who each row is for and its section, over every slot as it now is - the lock's rows too - so the ⚙ menu and
  // every panel of it agree.
  {
    const own = { fields: menuOptions.fields, whoItems: menuOptions.whoItems, screenItems: menuOptions.screenItems, extras: menuOptions.extras };
    Object.assign(menuOptions, {
      fields: () => placed('fields', own.fields()),
      whoItems: () => placed('who', own.whoItems()),
      screenItems: () => [...SECTION_HEADS, ...placed('screen', own.screenItems())],
      extras: () => placed('extras', own.extras()),
    });
  }
  // THE DASHBOARD'S OWN SETTINGS (row 2.770), at the end of every tab, only on a page and only for somebody signed in who has a dashboard:
  // the one showing, or for a module or a Home that is only being tried, the one the page says is theirs (`personHost.dashboardId`).
  const dashboardId = () => (!embedded ? null : realRow ? profileId : personHost?.dashboardId || null);
  const dashboardLink = () => (dashboardId() ? [{ kind: 'item', id: 'dashboard-settings', tab: '*end', label: 'Open the dashboard’s settings…',
    hint: realRow ? 'to lock it or hand it to someone else. Settings for the whole screen, like calls and quiet hours, work there and not on this page'
      : 'you are only trying this here, so settings for the whole screen are on your dashboard',
    run: () => {
      const q = new URLSearchParams({ profile: dashboardId(), settings: '1' });
      const as = new URLSearchParams(location.search).get('user');   // the test copy's sign-in
      if (as) q.set('user', as);
      location.assign(`/kiosk.html?${q}`);
    } }] : []);
  if (embedded) {
    const own = menuOptions.extras;
    menuOptions.extras = () => [...own(), ...dashboardLink()];
  }
  const allSettingsRow = () => ({ kind: 'item', id: 'all-settings', tab: '*end', label: 'All settings…',
    hint: 'the full menu, as it is everywhere else',
    run: () => { menuAll = true; try { menu.refresh(); menu.focusRow('tabs'); } catch { /* closed meanwhile */ } } });
  const plainMenuOptions = {
    ...menuOptions,
    subject: () => {
      const s = menuOptions.subject();
      return s && plainMenu() ? { ...s, heading: s.title || PLAIN_PART } : s;
    },
    tabs: () => {
      const t = menuOptions.tabs();
      return plainMenu() ? t.map((d) => (d.id === 'module' && d.label === 'This panel' ? { ...d, label: PLAIN_PART } : d)) : t;
    },
    subjects: () => {
      const all = menuOptions.subjects();
      if (!plainMenu()) return all;
      const want = menuOptions.defaultSubject();
      const one = (all || []).find((s) => s && s.id === want)
        || (all || []).find((s) => s && !String(s.id || '').startsWith(LEVEL_PREFIX));
      return one ? [one] : [];
    },
    // (row 2.771) A page shows the path without the steps that are about a panel: whose, and where, are what it can answer.
    path: () => menuOptions.path().filter((s) => !plainMenu() || !['module', 'instance'].includes(s.scope)),
    fields: plainSlot(menuOptions.fields), whoItems: plainSlot(menuOptions.whoItems), screenItems: plainSlot(menuOptions.screenItems),
    extras: () => (plainMenu() ? [...plainSlot(menuOptions.extras)(), allSettingsRow()] : menuOptions.extras()),
    onClose: () => { menuAll = false; menuOptions.onClose(); },
  };
  const menu = mountSettings(kioskEl.querySelector(':scope > [data-settings]'), plainMenuOptions);
  // (row 2.771) THE SETTINGS, READ AS A LIST, by Nimrod's AI (nimrod_ai.js): every row there is at "Everything", as set now.
  // Read at the question, never kept. Not while the screen is locked: the lock keeps the account's and the computer's back.
  offsScreen.push(provideSettings(() => {
    if (torn || screenLocked()) return { entries: [] };
    readingAll = true;
    try { return { entries: entriesFrom(menu.readRows(), { tabs: MENU_TAB_DEFS() }), names: menuNames() }; }
    finally { readingAll = false; }
  }));
  // Every repaint the screen asks of the ⚙ menu (a name arriving, a voice changing...) reaches the panels too.
  {
    const ownRefresh = menu.refresh;
    menu.refresh = (...a) => { const r = ownRefresh(...a); refreshViews(); return r; };
  }
  // ...and a change to the screen's row from anywhere (another device, a page that writes it itself).
  {
    const offViewSync = settings.subscribe?.(() => refreshViews());
    if (typeof offViewSync === 'function') offsScreen.push(offViewSync);
  }
  menuBuilt?.();

  // ---- THE SETTINGS PANEL IS THIS MENU (2026-10-03) ------------------------------------------------------
  //
  // Mike: "The settings module should be the same as the settings menu. There shouldn't be 2 different things."
  // Until now the Settings panel (modules/settings.js) built its own list - other panels' settings, a Theme page,
  // Lesson topics, the Nimrod Game, Your own folders, and a note that the screen's own settings were "not
  // reachable from here yet". That was a second list to keep in step, and it had already fallen behind (no tabs,
  // no levels, no "How much this menu shows", none of the screen's rows).
  //
  // HOW THE PANEL GETS THE MENU, argued. The panel asks `ctx.settingsMenu(host)` and gets THIS menu - the same
  // `menuOptions`, mounted by the same `mountSettings` into its own box with `asPanel` (no open/close chrome).
  //   FOR: one list of rows, one write path per row, by construction. A row added above is in the panel the
  //   same day, with no second place to remember; the panel can never show a setting the menu does not.
  //   AGAINST: the panel needs a host that has a menu. A bare module page has none, and there the panel says so
  //   (modules/settings.js argues that over showing a subset).
  //   AGAINST, the other shape considered: one menu INSTANCE moved between the ⚙ scrim and the panel. Rejected:
  //   both are wanted on screen at once (Mike: both open, in step), and the ⚙ menu resets to the selected panel
  //   at every open, which would yank the panel's place out from under somebody using it.
  // WHAT IS SHARED AND WHAT IS NOT: every VALUE is shared (the rows read and write the same records), so a change
  // in either shows in the other (`refreshViews` on every press, and when the screen's row changes). The VIEW is
  // each one's own - "Settings for", the tab, the cursor, an open page - so somebody at the panel and somebody at
  // ⚙ do not move each other's place. A panel starts on the selected panel, never on itself.
  // SWITCH SCANNING: the panel answers the menu's own four moves (actions.js MODULE_VERBS `settings`); while the
  // ⚙ menu is open it is in front and has the presses, exactly as with any other panel.
  function refreshViews() {
    if (viewSyncQueued || !menuViews.size) return;
    viewSyncQueued = true;
    Promise.resolve().then(() => {
      viewSyncQueued = false;
      if (torn) return;
      for (const e of [...menuViews]) { try { e.view.refresh(); } catch (err) { console.error('kiosk: settings panel', err); } }
    });
  }
  /** (row 2.95) A panel's own row marked `closesMenu`: its press puts the ⚙ menu away, then does its thing. */
  function closingRun(it) {
    if (!it || !it.closesMenu || typeof it.run !== 'function') return {};
    return { run: () => { try { if (menu.isOpen()) menu.close(); } catch { /* already closed */ } it.run(); } };
  }
  /** A press in one panel: the ⚙ menu (if open) and every other panel show it. */
  function syncFrom() {
    // (`menu.refresh` repaints the panels as well; closed, only they need it.)
    try { if (menu.isOpen()) menu.refresh(); else refreshViews(); } catch { refreshViews(); }
  }
  function inView(view, fn) {
    const was = viewNow;
    viewNow = view;
    try { return fn(); } finally { viewNow = was; }
  }
  /** Rows built for `view`: a press on one (its `run` / `commit`) is answered as that view's. */
  function rowsFor(view, rows) {
    return (rows || []).map((it) => {
      if (!it || (typeof it.run !== 'function' && typeof it.commit !== 'function')) return it;
      const out = { ...it };
      if (typeof it.run === 'function') out.run = (...a) => inView(view, () => it.run(...a));
      if (typeof it.commit === 'function') out.commit = (...a) => inView(view, () => it.commit(...a));
      return out;
    });
  }
  /** The ⚙ menu, drawn into `host` as a panel (modules/settings.js). Null once the screen is gone. */
  function settingsMenuFor(host, { instanceId = null, follows = () => true } = {}) {
    if (torn || !host) return null;
    let view = null;
    const o = menuOptions;
    const as = (f) => (typeof f === 'function' ? (...a) => inView(view, () => f(...a)) : f);
    const rows = (f) => (...a) => inView(view, () => rowsFor(view, f(...a)));
    const pages = {};
    for (const k of Object.keys(Object.getOwnPropertyDescriptors(o.pages))) {
      Object.defineProperty(pages, k, {
        enumerable: true,
        get: () => {
          const def = inView(view, () => o.pages[k]);
          if (!def || typeof def.render !== 'function') return def;
          return { ...def, render: (el) => inView(view, () => def.render(el)) };
        },
      });
    }
    view = mountSettings(host, {
      ...o,
      person: as(o.person), subject: as(o.subject), tabs: as(o.tabs), startTab: as(o.startTab),
      subjects: as(o.subjects), onSubject: as(o.onSubject), path: as(o.path), scopeNames: as(o.scopeNames),
      whoItems: rows(o.whoItems), screenItems: rows(o.screenItems), fields: rows(o.fields), extras: rows(o.extras),
      // It starts on the selected panel, as ⚙ does - but never on ITSELF (a Settings panel's own rows are the
      // panel's box and background, not what somebody opened it for): the next subject instead.
      defaultSubject: () => inView(view, () => {
        const want = o.defaultSubject?.() || null;
        if (want && want !== instanceId) return want;
        const list = (o.subjects?.() || []).filter((s) => s && s.id && s.id !== instanceId && !String(s.id).startsWith(LEVEL_PREFIX));
        return list[0]?.id || want;
      }),
      pages,
      asPanel: true, inline: true, includeHome: false, fullscreenTarget: null,
      onHome: null, onClose: null,
      onSelect: () => syncFrom(),
    });
    const entry = { view, instanceId, follows };
    menuViews.add(entry);
    view.open();
    return {
      ...view,
      /** Show what a page id names (modules/settings.js maps its own ids to these): a page of the menu, a row
       *  ('row:<id>' -- its list, never a step), a tab ('tab:<id>'), or a panel's own settings ('type:<module>',
       *  the first panel of that type here). False, and nothing changes, when this screen has no such thing. */
      show(what) {
        const s = String(what || '');
        if (!s || torn) return false;
        if (s.startsWith('type:')) {
          const rec = menuPanelRecs().find((r) => r.type === s.slice(5) && r.id !== instanceId);
          if (!rec) return false;
          if (view.page()) view.closePage();
          view.setSubject(rec.id);
          view.showTab('module');
          return true;
        }
        if (s.startsWith('tab:')) {
          if (view.page()) view.closePage();
          return !!view.showTab(s.slice(4));
        }
        if (s.startsWith('row:')) return !!view.openRow(s.slice(4));
        return !!view.openPage(s);
      },
      destroy() {
        menuViews.delete(entry);
        try { view.destroy(); } catch { /* already gone */ }
      },
    };
  }

  // *** LESSON TOPICS, A PAGE OF THIS MENU (2026-10-03; moved from the Settings panel's own list). ***
  // Quest keeps lesson topics locked until they are watched; Sandbox opens everything (lessons.js MODE_KEY on the
  // screen's row, the record Trivia, Word Forge and the algebra game read). A PAGE, not a two-way row, argued: it
  // carries a paragraph saying what the two mean and that nothing unlocked is lost by switching, which a hint
  // cannot hold, and it is set rarely. AGAINST: two presses (in, choose) where a row would be one. Its list is the
  // choice picker, so a switch walks it by the page's own moves (settings.js openPage). Choosing applies at once.
  // *** HOLIDAY LOOKS, A LIST OF TICKS (row 2.241, Mike 2026-11-07: "One dropdown with a checkbox beside each holiday and a
  // Select all ... Kind of like how you filter in Excel"). *** The choice picker, as Lesson topics uses it, so a switch walks
  // it by the page's own moves: each holiday a tile, ticked or not (☑ / ☐ in its name, aria-pressed for a screen reader),
  // a press turns that one over and the list stays open; "Select all" and "Select none" first; "Done" leaves. Each tick
  // writes the same key its row wrote (sky.js holidayKey), so a screen's saved choices are untouched.
  // FOR one page: eleven stops off the Theme tab's walk, and the whole set in one place. AGAINST: two presses (in, tick)
  // where a row was one. Holidays are set rarely, so the second press is spent rarely.
  function holidayOn(f) {
    const s = settings.get() || {};
    if (typeof s[f.key] === 'boolean') return s[f.key];
    return s[HOLIDAYS_KEY] === false ? false : !!f.default;
  }
  const HOLIDAY_ALL = '__all', HOLIDAY_NONE = '__none';
  function holidayLooksPage() {
    const owner = menuView();
    return {
      title: 'Holiday looks',
      render(el) {
        el.innerHTML = `<p class="st-hint" style="display:block;margin:0 0 10px">With the seasons, each ticked holiday shows on
          its dates. Press one to tick it or take its tick off.</p><div data-holiday-looks></div>`;
        const box = el.querySelector('[data-holiday-looks]');
        const label = (f) => { try { return holidayRowLabel(f.holiday); } catch { return f.label; } };
        const named = (f) => `${holidayOn(f) ? '☑' : '☐'} ${label(f)}`;
        // The ticks change IN PLACE: the list is never drawn again, so a switch's light stays where it was pressed.
        const paintTicks = () => {
          for (const t of box.querySelectorAll('[data-chp-pick]')) {
            const f = HOLIDAY_FIELDS.find((x) => x.holiday === t.dataset.chpPick);
            if (!f) { t.setAttribute('aria-pressed', 'false'); continue; }
            t.setAttribute('aria-pressed', String(holidayOn(f)));
            const n = t.querySelector('.chp-name');
            if (n) n.textContent = named(f);
          }
        };
        const pick = mountChoicePicker(box, {
          title: null, key: 'holidayLooks', value: null, columns: 1,
          options: [{ value: HOLIDAY_ALL, label: 'Select all' }, { value: HOLIDAY_NONE, label: 'Select none' },
            ...HOLIDAY_FIELDS.map((f) => ({ value: f.holiday, label: named(f) }))],
          cancelLabel: 'Done',
          onPick: (v) => {
            if (v === HOLIDAY_ALL || v === HOLIDAY_NONE) {
              settings.set(Object.fromEntries(HOLIDAY_FIELDS.map((f) => [f.key, v === HOLIDAY_ALL])));
            } else {
              const f = HOLIDAY_FIELDS.find((x) => x.holiday === v);
              if (f) settings.set({ [f.key]: !holidayOn(f) });
            }
            paintTicks();
            refreshViews();
          },
          onCancel: () => { try { owner?.closePage?.(); } catch { /* gone */ } },
        });
        paintTicks();
        return {
          next: () => pick.next(), prev: () => pick.prev(), select: () => pick.select(),
          back: () => pick.back(),
          destroy: () => { try { pick.destroy(); } catch { /* gone */ } },
          __pick: pick,
        };
      },
    };
  }
  function lessonTopicsPage() {
    const owner = menuView();
    return {
      title: 'Lesson topics',
      render(el) {
        el.innerHTML = `<p class="st-hint" style="display:block;margin:0 0 10px">Quest keeps lesson topics locked
          until they’re watched. Sandbox opens everything right away. Points are earned either way, and nothing
          already unlocked is ever lost by switching.</p><div data-lesson-topics></div>`;
        const box = el.querySelector('[data-lesson-topics]');
        let pick = null;
        const draw = () => {
          try { pick?.destroy(); } catch { /* already gone */ }
          pick = mountChoicePicker(box, {
            title: null, key: MODE_KEY, value: modeFrom(settings.get() || {}),
            options: [{ value: 'sandbox', label: 'Sandbox — everything open' }, { value: 'quest', label: 'Quest — topics unlock as you go' }],
            cancelLabel: 'Back',
            onPick: (v) => {
              settings.set({ [MODE_KEY]: MODES.includes(v) ? v : 'sandbox' });
              if (box.isConnected) draw();
              refreshViews();
            },
            onCancel: () => { try { owner?.closePage?.(); } catch { /* gone */ } },
          });
        };
        draw();
        return {
          next: () => pick?.next(), prev: () => pick?.prev(), select: () => pick?.select(),
          back: () => (pick ? pick.back() : false),
          destroy: () => { try { pick?.destroy(); } catch { /* gone */ } pick = null; },
        };
      },
    };
  }
  controlsEl.querySelector('[data-act="settings"]').addEventListener('click', () => menu.toggle());
  controlsEl.querySelector('[data-act="switch"]')?.addEventListener('click', () => openSwitch());
  // WHO THIS SCREEN IS FOR, resolved in the background and never blocking the boot. It
  // brings two things: the name the menu shows, and THE PERSON'S OWN BINDINGS. A screen
  // that will not come up because a name lookup failed is strictly worse than one that
  // says "…" and runs on the defaults.
  //
  // `makeState` means a local backend (the dev test): there is no /api/people behind it,
  // so the defaults simply stand rather than the runtime chasing an endpoint that is not
  // there.
  // DO NOT DISTURB (note HI 2, 2026-11-30; dnd.js argues the rules, dnd_host.js the drawing). Every person on this
  // account whose Do not disturb is not off is shown here by name, in the notice column, with a frame round the
  // screen while it is on (Mike: "so nobody forgets it is on"). This screen's own person gets the question. Their
  // rows are their own person state, so every screen of the account sees the same one. Needs no socket.
  // *** EVERY SCREEN OF THE ACCOUNT, A PERSON OR NOT (note IA 1, 2026-12-10). *** Mike: "It only shows up on my desktop.
  // Not on the other screens." It was built only once the screen's person was known, so a screen set to nobody showed
  // nobody's Do not disturb and was never asked. Now a screen with no person still shows everybody's, and says on it
  // why it is not asked (dnd_host.js `noPerson`): whose screen it is decides who answers there.
  let dndStarted = false;
  async function startLights() {
    const base = !torn && !makeState && !embedded ? haBridgeFrom() : null;
    if (!base) return;
    const client = createHaClient({ base });
    const [st, now] = await Promise.all([client.states(), client.status()]);
    if (torn || !st.ok) return;
    cueLights = (st.states || []).filter((t) => t.domain === 'light');
    if (!cueLights.length) return;
    lightCues = createLightCues({ send: client.light, row: () => settings.get() || {}, flashLimit: flashLimitNow,
      sources: { scene: () => sceneLights(shownScene()), daylight: () => DAYLIGHT[nightTimeNow()], indoor: () => INDOOR } });
    lightCues.lights(cueLights.map((t) => ({ id: t.entity_id, on: (now.lit || []).includes(t.entity_id) })));
    offsScreen.push(settings.subscribe(() => lightCues?.refresh()));
    // A module speaks as a game or as the background. Never as a notification: those come from the notices below, which
    // already keep to the person's choices and Do not disturb.
    offsScreen.push(bus.subscribe(LIGHT_CUE_TOPIC, (p) => { if (CUE_SOURCES.includes(p?.source)) lightCues?.cue(p.source, p); }));
    offsScreen.push(bus.subscribe(BEDTIME_TOPIC, (p) => { lightCues?.bedtime(p); }));   // a bedtime song's end: lights set to the music go off
  }
  // ASKING, ON THIS SCREEN (ask_light.js). Less movement only when a person asked for it: `sceneMotion` is also still on a slow device, and
  // this light is cheap there.
  const askCalm = () => {
    try { const a = avatarContextNow(); return !!(a && (a.reduceMotion || a.deviceReduced)) || sceneSetting(SCENE_MOTION_KEY) === 'still'; } catch { return false; }
  };
  const askLight = () => (kioskEl.dataset.askLight = askGlowOf(settings.get() || {}, askCalm()));
  const sayAnswer = (spoken) => { try { output?.say?.(spoken, { source: 'notify', through: 'alarm' }); } catch (err) { console.error('kiosk: saying the answer', err); } };
  function tellAnswer(words, spoken) {
    showMoment({ host: kioskEl, words, glow: askLight(), ms: dndEndingMs(settings.get() || {}) });
    sayAnswer(spoken);
  }
  // Their own picture for the Do not disturb sign: fetched once for each choice, and the sign is drawn again when it is here.
  let ownSign = { key: '', url: '', release: null }, letterPaints = null;
  function ownSignUrl() {
    const row = settings.get() || {}, from = row.dndOwnPictureFrom || '', path = row.dndOwnPicture || '', key = path ? `${from}|${path}` : '';
    if (ownSign.key === key) return ownSign.url;
    try { ownSign.release?.(); } catch { /* gone */ }
    const mine = ownSign = { key, url: '', release: null };
    if (key) (async () => {
      const list = await createMediaSourcesClient({ user, cache: true, personId: screenPersonNow() || null }).list();
      const got = await resolveItemUrl(sourceById(list, from), path);
      if (torn || ownSign !== mine) { got?.release?.(); return; }
      mine.url = got?.url || ''; mine.release = got?.release || null;
      dndHost?.paint();
    })().catch((err) => console.error('kiosk: the picture for do not disturb', err));
    return '';
  }
  function startDnd(viewer) {
    if (dndStarted || torn || makeState || embedded || !profiles.personStateURL) return;
    dndStarted = true;
    startLights().catch((err) => console.error('kiosk: lights', err));
    if (viewer && !statusLight) {
      try {
        const base = haBridgeFrom();
        statusLight = createStatusLight({ client: base ? createHaClient({ base }) : null });
      } catch (err) { console.error('kiosk: status light', err); statusLight = null; }
    }
    try {
      dndViewer = viewer;
      dndHost = createDndHost({
        noPerson: !viewer,
        host: kioskEl,
        people: async () => ((await profiles.people(viewer || undefined)) || []).map((x) => ({ id: x.id, name: x.name })),
        selfId: () => viewer,
        makePersonState: (pid, key) => createState({ url: profiles.personStateURL(pid, key), user,
          cacheKey: `person:${user}:${pid}:${key}`, push }),
        say: (text) => output?.say?.(text, { source: 'dnd' }),
        frame: () => (settings.get() || {})[DND_FRAME_KEY] !== false,
        // (2026-12-02, row 2.388) the theme's picture beside the words: the setting, the painted theme, and still when
        // the screen's movement is turned right down (dnd_art.js argues the rest).
        artKey: () => `${artThemeId || 'default'}|${STILL_ART.includes(sceneMotion()) ? 'still' : 'moving'}`,
        // (Mike, 2027-01-01) the sign goes with the background of the panel it is in, or the screen's in the corner.
        sign: (into) => {
          const look = dndSignOf(settings.get() || {}, into?.querySelector(':scope > .k-mod')?.dataset.panelSurface || kioskEl.dataset.panelSurface || '');
          return look === 'own' && !ownSignUrl() ? 'words' : look;
        },
        ownPicture: ownSignUrl, calm: askCalm,
        // Inside the large letters. Still on a device that has been found slow too: how much it costs on one is not measured yet.
        moving: () => dndMovingOf(settings.get() || {}, artThemeId || 'default'),
        paints: letterPaints = createPaints({ flashLimit: flashLimitNow, still: () => askCalm() || STILL_ART.includes(sceneMotion()) }),
        onAnswer: (words) => tellAnswer(words, words),
        picture: (phase) => dndPicture({ theme: artThemeId || 'default', phase, still: STILL_ART.includes(sceneMotion()) }),
        endingMs: () => dndEndingMs(settings.get() || {}),   // (2026-12-02) "is over" stays this long, the screen's row
        // (2026-12-13, notes JI 3 and JJ 5) somebody else's question to this screen's person: large, where their notifications
        // show (dnd.js askLookOf); in their space on this dashboard when they chose one and it is picked here.
        askLook: () => askLookOf(settings.get() || {}, notifyHost?.how?.() || 'popup'),
        askGlow: askLight,
        chime: () => { if (askChimes(settings.get() || {}) && !quietNow()) playSound('chime-soft', { level: shortSoundLevel(audio) }); },
        askBox: () => {
          let how = 'popup';
          try { how = notifyHost?.how?.() || 'popup'; } catch { how = 'popup'; }
          const id = how === 'space' ? notifySpaceId() : '';
          if (!id) return null;
          try { return arr.recFor(id)?.el?.closest?.('.k-cell, .k-pcell') || null; } catch { return null; }
        },
        label: () => { try { return screenNames.get(bootProfileId) || ''; } catch { return ''; } },
        // The Dial's Quiet entry reads "End do not disturb" while anybody's is on (Mike, 2026-11-30).
        // A notification held while this person's is on shows the moment it ends (notify_host.js).
        onChange: (st) => { try { bus.publish(DND_STATE_TOPIC, st); } catch { /* not load-bearing */ } try { notifyHost?.paint(); } catch { /* not built */ }
          // (status_light.js) amber only while THIS screen's person's own is on (not its warning, not paused).
          try { statusLight?.set('dnd', (st?.people || []).some((p) => p.id === viewer && p.phase === 'on')); } catch { /* not load-bearing */ } },
        // WHOM THE WARNING ASKS (Mike, row 2.386; dnd.js askList): the speaker's own choice on their row (`askTo`),
        // by default the people who sign in themselves (2026-12-13, note JJ 5: never a card this account looks after
        // unless chosen), joined cards included (note JI 3: `reachable` had left a joined card out). Groups are the account's
        // (notify_groups.py), read when a warning starts.
        askFor: async (pid, row) => {
          const list = askablePeople((await profiles.people(viewer || undefined)) || []);
          let groups = {};
          if (row?.askTo && !isAskWord(row.askTo) && profiles.notifyGroupsURL) {
            const g = createState({ url: profiles.notifyGroupsURL(), user });
            try { await g.load(); for (const x of (g.get()?.groups || [])) groups[x.id] = Array.isArray(x.people) ? x.people : []; }
            catch (err) { console.error('kiosk: the groups', err); groups = {}; }
            finally { try { g.destroy?.(); } catch { /* gone */ } }
          }
          return askList(row?.askTo, { owner: pid, people: list, groups });
        },
      });
    } catch (err) { console.error('kiosk: do not disturb', err); }
  }
  let personOff = null;
  let inputsIn = null;
  const inputsReady = new Promise((res) => { inputsIn = res; });   // row 2.836: an early board waits for it before it goes
  // `drive` and `callTransport` are declared UP TOP with the rest of the early state, and
  // the reason is a bug this file has now had twice — see there.
  (async () => {
    try {
      const p = await profiles.get(profileId);
      // Kept for one person (row 2.923), and this dashboard is not theirs: theirs opens in its place, when they have one.
      const kept = embedded || !profiles.moveToPerson ? null : keptNow(storage);
      if (kept && p && kept.id !== p.person_id && await openAs(kept).catch(() => false) === 'moving') return;
      // *** A SCREEN WITH NO PERSON IS AN ANSWER, NOT A MISSING ONE. ***
      // This used to `return` here, which left `whoState` at null forever — and null renders
      // as "…", i.e. as "still loading". A screen that has never been handed to anybody then
      // looked like a screen whose lookup had hung. `false` is the finished answer, and the
      // who row offers to fix it.
      if (!p?.person_id) {
        themeLayerIn('person');   // (row 2.164) nobody's screen: no person row will decide its theme
        startDnd('');   // (IA 1) nobody's screen still shows everybody's Do not disturb, and says why it is not asked
        inputsKnown = true;   // the shipped keys are this screen's (row 2.836)
        whoState = false; menu.refresh(); paintWhoBar(); if (!torn) personKnown.settle(null, 'none'); return;
      }
      if (!embedded) rememberDashboard(p.person_id, profileId, storage);
      personId = p.person_id;
      // The live answer (usually the same one the screen's row gave at boot, which changes nothing).
      if (!torn) personKnown.settle(p.person_id, 'found');
      // Whose voice recordings these are (they are kept per person, on this device).
      try { voiceRec?.setPersonId(p.person_id); } catch (err) { console.error('kiosk: voice recording', err); }
      if (profiles.people) {
        const who = (await profiles.people()).find((x) => x.id === p.person_id);
        // A person_id pointing at somebody who is gone is ALSO a finished answer. Named by the name on their card
        // (`profile_name`), not an "I call them" the login gave them: this screen is theirs (claims.seen_name).
        whoState = who ? { name: who.profile_name || who.name } : false;
        menu.refresh();
        paintWhoBar();
      }
      // REMOTE DRIVE. A verb arriving on the wire is published onto this screen's own
      // bus, so the router, the settings menu and every module answer it exactly as they
      // answer a switch in the room. Remote drive is not a second control path - it is the
      // same one with a longer wire, which is only possible because the input bus got here.
      //
      // AND THE SCREEN SAYS SO. Someone driving this screen from elsewhere is visible to
      // whoever is sitting in front of it: a person who cannot tell whether the thing in
      // front of them is being operated by somebody else has been made a passenger in their
      // own room. CONFIRMED BY MIKE 2026-08-26 as a SAFETY/CONSENT INVARIANT, which is the
      // only category of rule allowed to be absolute here. It is not a setting, it is not
      // hideable at any complexity level, and it does not bend for a nicer-looking screen.
      // `!torn` (2026-12-11): this runs after an await (the people list), so a screen taken down meanwhile must not open a
      // socket nothing will ever close. Found by the soak once the drive link grew window listeners; before, it was a
      // silent stray WebSocket per such teardown.
      if (!torn && !makeState && !embedded && profiles.personStateURL) {
        // WHICH DEVICE (2026-10-25, device_id.js): so a caller can ring this screen alone (drive.py ScreenTargets).
        const thisDevice = deviceId({ storage });
        drive = attachDriveToBus(bus, {
          personId: p.person_id,
          user,
          device: thisDevice,
          deviceName: deviceName({ storage, id: thisDevice }),
          // THE PERSON'S OWN GATE, READ LIVE. This is the whole of Mike's ruling in one
          // argument: the restrictions a driver is subject to are the ones set in the
          // person's section, the same ones the switch in the room is subject to. Read
          // through a function rather than captured, because the gate is flipped mid-session
          // - that IS the "work while she is fidgeting" gesture - and a captured value would
          // be whatever it happened to be when the socket opened.
          gate: () => runtime?.gate() || 'both',
          driverId: p.person_id,
          driverLabel: 'someone helping from another screen',
          // WATCHING ALONG (row 2.79): the server now counts which drivers only FOLLOW what this screen plays. The
          // notice says "watching along" for them and "helping" for the rest (play_sync.js noticeWords) - the same
          // notice, the same rule: shown for as long as anybody is connected, never hidden by any setting. A
          // following socket cannot press anything (the server drops it), so "watching" never hides "helping".
          // 2026-10-12 (Mike): the words are "Sharing your screen with <name>" - `watchers` are the names the server
          // knows for who is seeing (play_sync.js sharingWords). Shown for a guardian too; never hidden by a setting.
          onPresence: ({ drivers, followers, watchers }) => {
            const words = noticeWords({ drivers, followers, watchers });
            if (words) remoteEl.textContent = words;
            remoteEl.hidden = !words;
            playSender?.refresh();
            // the hear half (call_sound.js): somebody started or stopped watching along, so a call on now
            // pauses or ducks the other sound accordingly - at once, mid-call too.
            try { callSound?.sync(); } catch (err) { console.error('kiosk: call sound', err); }
            try { statusIcons?.poke(); } catch { /* not built yet */ }   // helping / sharing glyphs
          },
        });
        // THIS SCREEN'S BAR ON A PHONE (row 2.795): what it shows is read from the bar itself, and a press is looked up there.
        try {
          if (!torn && remoteGuard) screenBar = attachScreenBar({
            link: drive, bus, guard: remoteGuard,
            barEl: () => theBar(),
            gameBar: () => gameBarState(), pickedBar: () => pickedBarState(),
            boards: async () => ((await listDashboards()) || []).filter((d) => !d.person_id || !personId || d.person_id === personId),
            board: () => profileId,
            openBoard: (id) => { if (!lockRefuses('changing dashboards')) { toggleScreens(false); switchScreen(id).catch(() => {}); } },
            pad: (m) => cursorDrive?.pad(m),
            shows: () => import('./talk_note.js').then((m) => m.showsWords(m.whatShows())),
          });
        } catch (err) { console.error('kiosk: the bar on a phone', err); }
        // WATCHING ALONG (row 2.79, play_sync.js): the panels say what they are playing on this screen's bus; this
        // sends it to the people following - only while "Let people follow what this screen is playing" is on AND
        // somebody is following. Since 2026-10-12 the server lets only "Who may see this screen" follow, and asks the
        // screen first by default (screen_access.py), so that switch is ON by default and is this screen's "never"
        // (play_sync.js FOLLOW_FIELD). Off means nothing at all leaves the screen.
        if (!torn) {
          try {
            const link = drive;
            playSender = createPlaySender({
              send: (m) => link.sendPlay(m),
              enabled: () => followOf(settings.get() || {}),
              watchers: () => (link.presence().followers | 0),
              beatS: () => beatOf(settings.get() || {}),
              main: () => mainOf(settings.get() || {}),   // photos in step: a video or the pictures, when both play
              screenName: () => { try { return screenNames.get(bootProfileId) || ''; } catch { return ''; } },
              ping: () => link.ping(),
            });
            const offPlayNow = bus.subscribe(PLAY_NOW_TOPIC, (r) => playSender?.report(r));
            const offPlaySettings = settings.subscribe(() => playSender?.refresh());
            const sender = playSender;
            const destroySender = sender.destroy;
            sender.destroy = () => {
              try { offPlayNow?.(); } catch { /* already gone */ }
              try { offPlaySettings?.(); } catch { /* already gone */ }
              destroySender();
            };
          } catch (err) { console.error('kiosk: watching along', err); }
        }
        // A call transport can exist from now on (`childCtx`'s getter builds it from `drive`). The
        // panels mounted before this moment -- usually all of them -- are told, so a call panel that
        // found no transport at mount binds to it now instead of never ringing. 2026-09-30.
        // FIRST the screen's own incoming-call notice (2026-10-02, call_notice.js): it builds the transport
        // and watches its rings, so a call to a screen with NO Call panel on it is no longer silent. Before
        // the "ready", so a panel that binds on it is already the one a ring finds (no double ring).
        if (!torn) attachCallNotice();
        if (!torn) bus.publish(CALL_TRANSPORT_READY);
        // A PHONE AS A MICROPHONE (row 2.42): the screen's half rides the same socket, so only people
        // the server already lets drive this screen can join one. Joining plays nothing by itself --
        // amplify (source "a phone") is what plays it -- and the screen SAYS a phone microphone is on
        // for as long as one is joined or joining. *** NO SETTING HIDES THAT NOTICE. *** It is a
        // listening device in somebody's room, the same kind of promise as "someone is helping from
        // another screen" (Mike's consent invariant, 2026-08-26). Code's recommendation; on Mike's list
        // to confirm as an invariant.
        if (!torn) {
          try {
            phoneRx = createPhoneMicReceiver({ link: drive, bus, config: (settings.get() || {}).call || {} });
            micPill = mountMicLiveIndicator(kioskEl, { receiver: phoneRx, bus });
          } catch (err) { console.error('kiosk: phone microphone', err); }
          // THE INTERCOM (row 2.44): same socket, so only somebody the server lets drive this screen
          // reaches it at all, and then only if the SERVER-STAMPED sender is on the person's approved
          // list (read at every offer, so a removal bites at once). It warns the room first, shows
          // "Intercom open: <name>" with End the whole time (NO SETTING HIDES IT), and:
          //   * a LIVE CALL makes it busy - an intercom never talks over a call (call_transport.js
          //     `isLive`; a call only ringing does not count, see there);
          //   * while one is opening or open, VOICE RECORDING IS HELD: the recogniser would hear the
          //     caller through the speaker, and a training pair of somebody else is not kept.
          try {
            intercomRx = createIntercomReceiver({
              link: drive, bus,
              config: (settings.get() || {}).call || {},
              options: () => intercomOptionsFrom(personRow || {}),
              micOwner, audio, output,
              // 'Video both ways' (intercomVideo, 2026-10-13): a clone of the room camera's track, released at the end.
              getCamera: cameraOwner ? () => cameraOwner.acquireTrack('intercom') : null,
              releaseCamera: cameraOwner ? () => cameraOwner.release('intercom') : null,
              blurSeconds: () => blurSecondsOf(personRow || {}),
              busy: () => { try { return !!callTransport?.isLive?.(); } catch { return false; } },
              // One that rings is as quiet as a call from the same person would be (quiet hours, Do not disturb).
              hush: (from) => !quietRingAllows(quiet?.state?.(), mayDropInNow(from)) || dndCallNow().quiet,
              onChange: (sessions) => {
                try { intercomNote?.refresh?.(); } catch { /* not mounted yet */ }
                try { voiceRec?.hold('intercom', (sessions || []).length > 0); } catch (err) { console.error('kiosk: voice recording hold', err); }
                // An intercom opening ends a quiet check-in (checkin.js: the room is awake and talking).
                // One only ringing has not opened: it ends nothing.
                if ((sessions || []).some((x) => x.phase !== 'asking')) { try { checkInRx?.endAll('intercom'); } catch (err) { console.error('kiosk: check-in', err); } }
                try { statusIcons?.poke(); } catch { /* not built yet */ }
              },
            });
            // 2026-11-01: the caller's picture beside their name, from the card the server named (as the call notice).
            intercomNote = mountIntercomNotice(kioskEl, { receiver: intercomRx, bus, avatars: () => whoAvatars(),
              // Let go AFTER the press that ended it: the panels' router hears the same press later, and would act on it too.
              holdScan: (on) => {
                if (on) { holdCallScan(true); return; }
                queueMicrotask(() => { if (!torn && !callView && !callNotice?.showing?.() && !intercomNote?.holding?.()) holdCallScan(false); });
              } });
          } catch (err) { console.error('kiosk: intercom', err); }
          // THE SILENT CHECK-IN (2026-10-14, checkin.js): same socket, so only somebody the server lets reach this
          // screen gets here at all, and then only with "May check in quietly" (the server checks it, and the room checks
          // the server's stamp). NOTHING from the checker is played here - no audio element, no output, no audio bus -
          // and nothing sounds when it starts. "<name> is checking in" shows in the notice column, BEFORE the microphone
          // or camera opens, for the whole time, with End. NO SETTING HIDES IT. It ends by itself (time limit, the
          // checker leaving, the connection), with End, on a press in the room (a setting, on by default: a physical
          // press only, input.js EDGE_TOPIC - a remote driver's press is not somebody in the room), and when a call is
          // answered or the intercom opens. It is refused while a call is live or the intercom is open.
          try {
            checkInRx = createCheckInReceiver({
              link: drive, bus,
              config: (settings.get() || {}).call || {},
              options: () => checkInOptionsFrom(personRow || {}),
              micOwner,
              getCamera: cameraOwner ? () => cameraOwner.acquireTrack('checkin') : null,
              releaseCamera: cameraOwner ? () => cameraOwner.release('checkin') : null,
              busy: () => {
                try { if (callTransport?.isLive?.()) return true; } catch { /* no transport */ }
                try { return (intercomRx?.sessions?.() || []).length > 0; } catch { return false; }
              },
              onPress: (fn) => bus.subscribe(EDGE_TOPIC, (e) => { if (e && e.phase === 'down') fn(); }),
              onChange: () => {
                try { checkInNote?.refresh?.(); } catch { /* not mounted yet */ }
                try { statusIcons?.poke(); } catch { /* not built yet */ }
              },
            });
            checkInNote = mountCheckInNotice(kioskEl, { receiver: checkInRx, bus, avatars: () => whoAvatars() });
          } catch (err) { console.error('kiosk: check-in', err); }
          // "CHECK IT WORKS" (row 2.167, 2026-11-02; call_check.js argues it): a test connection from the private-network
          // and call pages. A data channel only - this half refuses anything with audio or video - answered by itself and
          // shown nowhere, for nobody but somebody the server says may drive this screen. Closes by itself.
          try { connCheck = createCheckAnswerer({ link: drive, config: (settings.get() || {}).call || {} }); }
          catch (err) { console.error('kiosk: connection check', err); }
          startDnd(p.person_id || '');
          // THE ANSWER TO WHAT WAS ASKED FROM THIS BROWSER (ask_light.js argues it): whoever this screen's person is, and after a reload.
          if (profiles.personEventsURL) {
            answerWatch = createAnswerWatch({
              makePersonEvents: (pid, stream) => createEvents({ url: profiles.personEventsURL(pid, stream), user, push }),
              show: (words) => showMoment({ host: kioskEl, words, glow: askLight(), ms: dndEndingMs(settings.get() || {}) }),
              unanswered: (words) => leaveNote(kioskEl, words),
              say: sayAnswer,
            });
          }
          // NOTIFICATIONS, STEP 1 (note HI 3): what waits in this screen's person's own mailbox ("come here when you have a
          // minute", sent from another screen's Ask someone to come), in the notice column with OK, said once, held while
          // their Do not disturb is on. Never a modal; nobody pressing OK, it goes when it is too old (notify.js).
          try {
            const viewer = p.person_id || '';
            if (viewer && profiles.personEventsURL) {
              notifyHost = createNotifyHost({
                host: kioskEl,
                selfId: () => viewer,
                // Signed on an answer ("Robin: On my way"): the name the bar shows for this screen's person.
                selfName: () => { try { return (whoState && whoState.name) || ''; } catch { return ''; } },
                makePersonEvents: (pid, stream) => createEvents({ url: profiles.personEventsURL(pid, stream), user, push }),
                makePersonState: (pid, key) => createState({ url: profiles.personStateURL(pid, key), user,
                  cacheKey: `person:${user}:${pid}:${key}`, push }),
                // `through`: a notice said aloud is a person asking for this one ("come here when you have a minute"), so Mute leaves it.
                say: (text) => output?.say?.(text, { source: 'notify', through: 'alarm' }),
                // (step 5) an urgent kind (emergency): the person's own "Urgent" route, not the ordinary one
                alert: (text) => output?.alert?.(text, { source: 'notify' }),
                // (row 2.831) one from another login: the person's own "Worth knowing" choice (a sound, unless they changed
                // it). Not its "On screen" part: the notice is already there.
                quiet: (text) => output?.notify?.(text, { source: 'notify', exclude: ['screen'], through: 'alarm' }),
                // (note KE 3 b) an emergency's repeat: the soft chime, at the screen's master volume (the room panel's way).
                // Heard while the screen is muted, like an alarm, unless the setting says otherwise (audio_bus.js THROUGH).
                chime: () => { playSound('chime-soft', { level: shortSoundLevel(audio, { through: 'alarm' }) }); },
                // (light_cues.js) a light the person picked shows a new notice; in quiet hours only an urgent one.
                onShown: ({ urgent }) => { if (urgent || !quietNow()) lightCues?.notice({ urgent }); },
                // (status_light.js) the status light shows the emergency while it waits for an answer.
                onUrgent: (up) => { try { statusLight?.set('emergency', up); } catch { /* not load-bearing */ } },
                dndPhase: () => { try { return (dndHost?.status() || []).find((s) => s.id === viewer)?.phase || 'off'; } catch { return 'off'; } },
                // (step 4) when it began, from the row, so a summary covers the whole time even on a screen opened during it
                dndSince: () => { try { return Number((dndHost?.status() || []).find((s) => s.id === viewer)?.since); } catch { return NaN; } },
                // (HK 2 b) the person's "how it shows": a pop-up over the dashboard (the default) or the corner.
                popup: true,
                askGlow: askLight,
                saidElsewhere: (n) => n.kind === 'reply' && !!answerWatch?.expects(viewer, n.id),
                // (HK 2 c) "in a space": the dashboard's picked panel, swapped in while something waits.
                space: () => !!notifySpaceId(),
                // (2026-12-14, notify.js showHere) a panel picked here by hand: where they go for a person who never chose.
                spacePicked: () => !!notifySpaceChosen(),
                onSpace: (n) => { notifySpaceShow(n).catch?.((err) => console.error('kiosk: notifications space', err)); },
                // (2026-12-02) the switch lap's notices stop follows what is up (notify_stop.js).
                onPainted: () => { try { notifyStop?.sync(); } catch (err) { console.error('kiosk: notices stop', err); } },
                // (2026-12-02, Design 89.2) the painted theme's messenger, and no movement when the screen's is "still".
                look: () => ({ theme: artThemeId || 'default', still: STILL_ART.includes(sceneMotion()) }),
                // (note IB 2) a fresh Yes to this person's intercom ask opens the intercom to whoever said it (intercom_ask.js).
                onNew: (n) => {
                  if (!intercomCaller || !isIntercomYes(n, Date.now()) || intercomCaller.busy()) return false;
                  return intercomCaller.start(n.from, n.fromName) === true;
                },
              });
            }
          } catch (err) { console.error('kiosk: notifications', err); }
          // ASKING FOR THE INTERCOM (note IB 2, intercom_ask.js argues it): this screen's half, as its person. Its own
          // link to the other person, its microphone through the screen's arbiter (a clone handed to the sender, the
          // arbiter released when it closes), the other room's sound on the call tier. "Intercom with <name>: open" with
          // End shows the whole time; no setting hides it.
          try {
            const viewer = p.person_id || '';
            if (viewer && user && !intercomCaller) {
              const IC_MIC = 'intercom-caller', IC_AUDIO = 'intercom-caller';
              intercomCaller = createIntercomCaller({
                host: kioskEl, connect: connectDrive, makeSender: createIntercomSender, user,
                selfId: () => viewer,
                selfName: () => { try { return (whoState && whoState.name) || ''; } catch { return ''; } },
                config: (settings.get() || {}).call || {},
                getUserMedia: micOwner && typeof micOwner.acquire === 'function'
                  ? async () => { const s = await micOwner.acquire(IC_MIC, MIC_PROFILES_IC.call);
                    return new MediaStream((s?.getAudioTracks?.() || []).map((t) => t.clone())); }
                  : null,
                releaseMic: () => { try { micOwner?.release?.(IC_MIC); } catch { /* not held */ } },
                hold: (on) => {
                  try {
                    if (on) { audio?.register?.(IC_AUDIO, { tier: 'call' }); audio?.setActive?.(IC_AUDIO, true); }
                    else audio?.setActive?.(IC_AUDIO, false);
                  } catch (err) { console.error('kiosk: intercom sound', err); }
                  try { voiceRec?.hold('intercom-caller', !!on); } catch { /* none */ }
                },
                onEnd: (text) => { try { output?.say?.(text, { source: 'intercom' }); } catch { /* none */ } },
              });
            }
          } catch (err) { console.error('kiosk: asking for the intercom', err); }
          // WHO MAY SEE (Mike, 2026-10-12): the server's "may <name> see this screen?" - a corner card, never a dialog,
          // gone by itself; nobody answering means nothing is shared (see_ask.js).
          try { seeAskNote = mountSeeAsk(kioskEl, { link: drive, zIndex: LAYERS.menus + 40 }); }
          catch (err) { console.error('kiosk: see ask', err); }
          // STATUS ICONS: what this screen lent on a call ("see" or "drive"), from the server's own `lend-state` - the
          // answer to a lend and any later change. Gone when it says off, when its time is up, or when the call ends.
          try {
            drive.onAccess?.((m) => {
              if (!m || m.type !== 'lend-state' || typeof m.session !== 'string') return;
              const key = `${m.session}|${m.what || 'see'}`;
              if (m.on) lentNow.set(key, { what: m.what || 'see', until: m.length === 'always' ? null : (m.until || null) });
              else lentNow.delete(key);
              try { statusIcons?.poke(); } catch { /* not built yet */ }
            });
          } catch (err) { console.error('kiosk: status icons (lends)', err); }
          // "PLAY THIS GAME TOGETHER", asked from a call (2026-10-12): past the person's input gate already
          // (attachDriveToBus), handed to the call view's game or to the first game panel that takes it.
          try { drive.onGameAsk?.((ask) => routeGameAsk(ask)); }
          catch (err) { console.error('kiosk: game asks', err); }
        }
      }
      // *** VOICE ON HOME AND THE MODULES PAGE (note HZ 1, row 2.476; Mike: "I'd like to be able to use them anywhere"). ***
      // A screen shown inside a page (embedded) never read the person's row, so it never listened. It now reads that row
      // for VOICE ONLY (speech and subtitles, syncSpeech): not the person's bindings, subtitles' look, amplify or the rest,
      // which stay the page's (the reason an embedded screen skips the row). The commands are the shipped spoken ones.
      // Signed in only (a person's row); one page listens per computer (voice_lock.js).
      if (embedded && user && profiles.personStateURL && p.person_id && !torn && !offEmbedVoice) {
        try {
          const voiceRow = createState({ url: profiles.personStateURL(p.person_id, INPUTS_KEY), user,
            cacheKey: `person:${user}:${p.person_id}:${INPUTS_KEY}`, push });
          const offSub = voiceRow.subscribe?.((s) => { if (!torn) { syncSpeech(s || {}); gameVoice.sync(); embedRowSeen(); } }) || null;
          offEmbedVoice = () => { try { offSub?.(); } catch { /* gone */ } try { voiceRow.destroy?.(); } catch { /* gone */ } };
          await voiceRow.load?.().catch?.(() => {});
          if (!torn) { voiceRow.startPolling?.(); if (!offSub) syncSpeech(voiceRow.get?.() || {}); embedPerson = voiceRow; embedPid = p.person_id; gameVoice.sync(); embedRowSeen(); openSpeechChecker(); }
        } catch (err) { console.error('kiosk: voice on an embedded screen', err); }
      }
      if (!makeState && p.person_id && !torn) { signPid = p.person_id; startSign(); }
      if (makeState || embedded || !profiles.personStateURL || torn) { themeLayerIn('person'); return; }   // (row 2.164)
      personInputs = createState({
        url: profiles.personStateURL(p.person_id, INPUTS_KEY),
        user,
        cacheKey: `person:${user}:${p.person_id}:${INPUTS_KEY}`,
        // A binding edited on home.html — "an edit made ELSEWHERE lands here with nobody
        // reloading anything" is the input runtime's own stated contract — now lands here
        // near-instantly when push is up, instead of waiting out a poll interval.
        push,
      });
      personOff = await runtime.useState(withSpeechBindings(personInputs));
      inputsKnown = true; inputsIn();
      // `useState` guards itself too (see `input_runtime.js`), so this is belt and braces on
      // purpose: the unsubscribe it hands back is the thing `destroy()` would have called, and
      // `destroy()` is already past that line.
      if (torn) { try { personOff?.(); } catch { /* already gone */ } personOff = null; return; }
      // THE LISTENING CUE FOLLOWS THE PERSON (2026-09-30): its settings (LISTENING_FIELDS) are about how
      // this person wants to be answered, so they are read off the person's own row -- the one their
      // bindings already live in, beside the bindings record -- and re-attached when they change.
      // 2026-09-30, second pass: the same row now drives the voice as well (applyPerson) -- speech,
      // subtitles and amplify, each re-attached only when one of its own settings changed.
      offListenPerson = personInputs.subscribe?.((s) => applyPerson(s || {})) || null;
      if (!offListenPerson) applyPerson(personInputs.get?.() || {});
      openSpeechChecker();   // (2026-12-10) the account's speech checker, applied to this person's row
      // (row 2.164) The theme gate's second answer: the person's row as the server has it (it too loads from this
      // device's last copy first). `applyPerson` has run with it by the time this resolves (state.js notifies first).
      try {
        const a = personInputs.answered?.();
        if (a) a.then(() => themeLayerIn('person'), () => themeLayerIn('person')); else themeLayerIn('person');
      } catch { themeLayerIn('person'); }
      // The person's music favourites become spoken "play <name>" routes (music_favourites.js).
      watchMusic(p.person_id);
      // The person's own themes (row 2.431): a screen set to one paints it.
      watchOwnThemes(p.person_id);
      watchOutputChoices(p.person_id);
      await startMarkerTracking(p.person_id);
      await startDevicePreference(p.person_id);
    } catch {
      themeLayerIn('person');   // (row 2.164) no person row is coming: the theme gate stops waiting for one
      /* offline or signed out: the shipped defaults still drive the screen */
      // ...but the who heading must stop saying "…". A lookup that FAILED is not a lookup
      // still running, and leaving it mid-sentence is the exact defect this section was
      // opened for. `false` reads as "not set up for anybody yet", which is what somebody
      // standing at an offline screen can act on.
      if (whoState === null) { whoState = false; menu.refresh(); paintWhoBar(); }
    }
  })().finally(() => inputsIn());

  // ---- THE INPUT BUS, at the bedside ---------------------------------------
  //
  // This is the half that was missing. Modules were never the problem: a module subscribes
  // to `photos/next` on its scoped bus and has no idea a switch exists, which is exactly
  // why the same module runs here, on the home page, or anywhere else. What did not exist
  // was anybody CONSTRUCTING the device half on this surface — so a person's switch drove
  // the binder on a clinician's laptop and nothing at all on the screen they actually use.
  //
  // IT STARTS ON THE SHIPPED DEFAULTS, BEFORE ANY NETWORK. A screen that is undriveable
  // until a fetch returns is undriveable exactly when the network is the thing that broke.
  // The person's own bindings replace them when they arrive, and again whenever they
  // change — which is what makes a clinician editing on a laptop land here within a poll.

  // *** A REAL BOUND SWITCH/MOUSE HIJACKED THE KIOSK'S OWN CHROME, NOT JUST A MODULE'S. ***
  // Found 2026-09-21: Mike, on the real kiosk (not a preview page this time) — "Clicking on
  // anything in the settings menu just jumps you to selecting a different item... I'll click
  // on Colours and it will jump to someone else using this screen." Reproduced directly: with
  // a real `pointer:mouse -> verb/select` binding (the same class of thing already fixed on
  // the Devices page and the modules.html preview), even the GEAR ITSELF stopped opening the
  // menu — `attachPointer`'s `preventDefault()` on a bound pointerdown suppresses the
  // compatibility click entirely, so the gear's own click handler never ran at all. That is
  // not specific to the settings menu's own next/prev/select scanning (`settings.js`) — it is
  // ANY of the kiosk's own chrome (the transport bar, the screen picker, the menu), because
  // ALL of it sits inside this same `attachPointer(target: window)`.
  //
  // The fix is the opposite shape from the Devices page's (which denylisted a few known
  // controls): here the SAFE default is "let a click through unmolested", and the exception is
  // "unless it lands inside a mounted module's own content" — `.mod-host` is the one marker
  // `mountModule` already puts on every module's root, everywhere, for free (module.js). A
  // switch driving actual content (Trivia, the AAC board, Wait and Go) is correct and
  // intended; a switch double-firing UNDER a click on the kiosk's own chrome is not, and this
  // is the boundary between those two without hand-listing every chrome element that exists
  // today or gets added later.
  const isKioskChrome = (e) => !e.target.closest?.('.mod-host');

  // (2026-12-02) The pop-up and corner notices as the lap's last stop while one is up (notify_stop.js argues it). When
  // the last goes while the switch is on it, the focus goes back to where it was before.
  try {
    notifyStop = createNotifyStop({
      bus, host: kioskEl,
      onGone: () => {
        try {
          const back = notifyCameFrom && runtime?.router?.setFocus?.(notifyCameFrom);
          if (!back) runtime?.router?.focusNext?.();
        } catch (err) { console.error('kiosk: notices stop, focus back', err); }
      },
    });
  } catch (err) { console.error('kiosk: notices stop', err); notifyStop = null; }
  runtime = mountInputRuntime({
    onBindings: () => { barNumbers?.sync(); firstBoard?.soon(); },       // a number bound or let go: drawn on the bar, or taken off it
    bus,
    // quiet hours: a switch (or any device the input bus hears) is a press too, and lifts the night for a while.
    onActivation: () => pokeQuiet(),
    // (voice open, 2026-10-12: while a module opened by voice shows, it is the switch lap's only stop -- voice_open.js
    // `ring` argues it. A panel beside it is still a pointer's; the lap comes back with the dashboard.)
    // (2026-12-02: and the notices, last, while one is up -- notify_stop.js.)
    modules: () => { const lap = voiceOpen.ring(focusRing()); return notifyStop ? notifyStop.ring(lap) : lap; },
    // On the dashboard path (Stage 3b) ESCAPE IS THE PLAIN BAR (Design: "Escape, from anywhere"), so
    // its menu binding is left out there; M still opens the menu, and the menu's own panel still closes
    // on Escape. Every other screen keeps Escape as the menu, exactly as it was.
    // The spoken phrases ride with the keyboard's defaults (a phrase is a press on the `speech` device,
    // so the gate, the log and rebinding all apply). They fire nothing until a recogniser is running,
    // which only a person's own setting starts. A person with a saved record: see withSpeechBindings.
    fallback: [
      ...(useDashboard ? DEFAULT_BINDINGS.filter((b) => b.control !== 'key:escape') : DEFAULT_BINDINGS),
      ...SPEECH_BINDINGS,
      // W / O: "this question is wrong / fine" while reviewing (pack_reviews.js). Inert everywhere else.
      ...REVIEW_KEY_BINDINGS,
      // Ctrl+Shift+L: lock / unlock this screen (2026-10-05, screen_lock.js). Not on an embed (nothing to lock).
      ...(screenLock ? LOCK_KEY_BINDINGS.map((b) => ({ ...b })) : []),
      // bar toggle (2026-10-06): T shows or hides the bar (row 2.72; H before, bar_toggle.js). Every screen, an embed's too.
      ...BAR_TOGGLE_KEY_BINDINGS.map((b) => ({ ...b })),
    ],
    ignore: isKioskChrome,
    // (row 2.443) The module in front, for a binding set to act only in one module (input.js activeFor).
    moduleNow: () => { try { return panelSubject()?.type || ''; } catch { return ''; } },
    // Row 2.38: an unanswered `back` goes back a dashboard when there is one to go back to (`backUnhandled`).
    onUnhandled: (info) => backUnhandled(info),
    own: (m, verb) => pressOwnVerb(m.id, verb),       // (row 2.894) a name in something somebody built
    stepping: () => chooseModeNow() === 'step',   // row 2.843: Space is Next while they step through choices
    onFocus: (m) => {
      // (2026-12-02) The notices stop wears its own ring; any other stop takes it off, and is where focus goes back to.
      try { notifyStop?.focus(m?.id); } catch (err) { console.error('kiosk: notices stop', err); }
      if (m?.id && m.id !== NOTIFY_STOP_ID) notifyCameFrom = m.id;
      if (m?.id) notePicked(m.id);
      // *** ON A GRID, SHOW WHICH PANEL THE NEXT PRESS WILL ACT ON. ***
      //
      // This used to `return` here, on the reasoning that every panel is already on screen so
      // there is nothing to switch to. True, and it left focus INVISIBLE: the router happily
      // moves focus across the slots (see `focusRing`), so a switch drives a different panel
      // each time it is cycled — and nothing on screen says which. You press, and something
      // happens somewhere.
      //
      // For somebody using a switch that is not a polish issue, it is the difference between a
      // multi-panel screen being usable and not: you cannot choose a target you cannot see.
      //
      // This is NOT the transport bar (F19/G4/D9) and does not build toward it here. No module
      // list, no buttons, no switching controls — it marks the panel the EXISTING focus concept
      // already points at. Nothing new was invented to draw it.
      if (arr.layout()) {
        // `paintFocus` and `renderMods` together, because the ring and the bar are two views of
        // one fact. Moving focus with a switch has to light the same button a press on the bar
        // would have lit, or the two controls are describing different screens.
        paintFocus(m.id);
        renderMods();
        return;
      }
      const i = arr.stageDefs().findIndex((d) => d.id === m.id);
      if (i >= 0 && i !== arr.primary()) showPrimary(i);
    },
  });
  syncHoldButton();
  // Somebody is saying a comment on this page (talk_note.js, row 2.856): quiet, and this screen's own listening rests, as for hold-to-talk.
  const onNoteListening = (e) => {
    const on = e?.detail?.on === true;
    if (on) { try { output?.silence?.(); } catch { /* quiet already */ } }
    speech?.rest(on);
  };
  window.addEventListener(NOTE_LISTENING, onNoteListening);
  offsScreen.push(() => window.removeEventListener(NOTE_LISTENING, onNoteListening));
  // An answer to a question asked there (row 2.910): read aloud the way this person has things read aloud, so not at all if they do not.
  const onNoteAnswer = (e) => {
    const text = String(e?.detail?.text || '').trim();
    try { if (text) output?.say?.(text, { source: 'nimrod-note' }); else output?.silence?.(); } catch (err) { console.error('kiosk: an answer', err); }
  };
  window.addEventListener(NOTE_ANSWER, onNoteAnswer);
  offsScreen.push(() => window.removeEventListener(NOTE_ANSWER, onNoteAnswer));
  // ...and hears with the microphone chosen for this screen, or chooses it (row 2.856).
  const onNoteMic = (e) => { if (e?.detail) Object.assign(e.detail, { value: micValue(), pick: pickMic }); };
  window.addEventListener(NOTE_MIC, onNoteMic);
  offsScreen.push(() => window.removeEventListener(NOTE_MIC, onNoteMic));
  // THE SPEECH LAYER'S ACTIONS: the spoken routes ("play opposites" -> word_games/play) and the
  // switch answers to "Did you mean that?". An input bus refuses an unregistered action, so without
  // these a route phrase or a Yes switch would be logged as unknown and do nothing.
  // (And "Intercom: end it": a switch or a phrase bound to it ends an open intercom, one press.)
  // (2026-11-30: and Do not disturb's, dnd.js DND_ACTIONS.)
  try { runtime.actions.registerAll([...SPEECH_ACTIONS, ...NEAR_MISS_ACTIONS, ...SUBTITLE_ACTIONS, ...INTERCOM_ACTIONS, ...CHECKIN_ACTIONS,
    ...DND_ACTIONS.map(({ id, label, topic, group }) => ({ id, label, topic, group }))]); }
  catch (err) { console.error('kiosk: speech actions', err); }
  // subtitle learning: "Subtitles: fix a line", for a switch or a key (subtitle_learning.js answers its topic).
  try { runtime.actions.registerAll(SUBTITLE_LEARNING_ACTIONS); } catch (err) { console.error('kiosk: subtitle learning actions', err); }
  await runtime.load();
  // The menu takes the verbs while it is open and hands them back when it closes.
  menu.attachBus(bus, runtime.router);
  // ROW 2.34: the dashboards as spoken routes from the start ("go to my room" works before anybody has
  // opened the picker). Fire and forget: a list that will not come is no reason to hold the screen up.
  if (!embedded) {
    listDashboards().then((l) => { if (!torn) applyDashboards(l || []); })
      .catch((err) => console.error('kiosk: dashboard routes', err));
  }
  // The Voice section's status row follows the recogniser (listening / none on this screen).
  onVoiceChange = () => {
    try { if (!torn) menu.refresh(); } catch { /* a menu that cannot repaint is not a reason to stop */ }
    try { paintVoiceMark(); } catch (err) { console.error('kiosk: the microphone in the corner', err); }
  };
  onVoiceChange();

  // ...and "Start / Stop conversation mode" its state: at a change only, not at each thing heard during one.
  let convoShown = false;
  offsScreen.push(bus.subscribe(CONVERSATION_TOPIC, (p) => { if ((p?.on === true) !== convoShown) { convoShown = p?.on === true; onVoiceChange?.(); } }));

  // ---- THE CURSOR -------------------------------------------------------------------
  // Shell-level rather than a module, because it draws on top of whichever module is under
  // it and a module that could draw outside its own mount would break the one rule that lets
  // two copies of anything share a screen. See cursor.js.
  //
  // DEFAULTS TO 'tracking': with a mouse the operating system already draws a pointer, and a
  // second one on top would look like a bug to every desktop visitor. A hand tracker moves
  // nothing the OS knows about, so on that screen this is the only pointer there is.
  const cursorRoot = document.createElement('div');
  kioskEl.append(cursorRoot);
  cursor = mountCursor(cursorRoot, {
    bus,
    aim: runtime.aim,
    settings: cursorNow,
  });
  // THE CURSOR BY COMMAND (87bcd41, wired 2026-10-02): a bound switch or "cursor left" / "click" / "scroll
  // down" moves the aim, so the cursor above draws it.
  try { cursorDrive = attachCursorDrive({ bus, aim: runtime.aim, settings: cursorNow }); }
  catch (err) { console.error('kiosk: cursor drive', err); }
  // A settings edit should move the cursor now, not the next time somebody points.
  settings.subscribe?.(() => { try { cursor?.refresh(); } catch { /* never fatal */ } });

  // ---- RECOVERY: watch the panels, and act only if somebody asked --------
  //
  // *** OFF BY DEFAULT, AND THAT IS THE WHOLE DEPLOYMENT PLAN. ***
  //
  // The kiosk is served from the platform, so this file reaches EVERY screen the moment it
  // deploys - including hers, with no bench step in between. That is not a reason to keep the
  // code out; it is a reason for it to do nothing until somebody turns it on. Off by default
  // means the deploy is inert, the bench Pi can be switched on first, and the blast radius of
  // a bug here is exactly the screens that opted in.
  //
  // THE DECISION LAYER IS ELSEWHERE AND PURE. `health.js` decides whether a panel is broken;
  // `recovery.js` decides what to do about it. This function is only the hands - it performs
  // what it is told and reports what it did. Everything frightening about it has already been
  // walked at a fake clock in two test suites that mount nothing and reboot nothing.
  const health = createHealthWatch({ bus, now: recoveryNow });
  let recoveryHistory = {};
  let recoveryTimer = null;
  let currentFault = null;

  // (quiet hours, 2026-11-07; the gate's "one quiet-hours clock per screen") With the screen's Quiet hours on, recovery
  // holds its non-urgent notices for THOSE hours, not its own 22-7: one night per screen, not two.
  const recoveryCfg = () => {
    const s = settings.get() || {};
    const q = quietSettings(s);
    return { on: false, ...DEFAULT_POLICY, ...(s.recovery || {}),
      ...(q.on ? { quietHours: { fromHour: q.from, toHour: q.to } } : {}) };
  };

  // A panel is watched from the moment it mounts. Cheap: a heartbeat is any publish on a
  // topic the module already owns, so nothing was added to any module for this.
  function watchRec(rec) {
    if (!rec) return rec;
    try { health.watch(rec.id, rec.type); } catch { /* a watch must never break a mount */ }
    return rec;
  }

  // Is anybody actually here? The reboot rung asks, and getting this wrong means rebooting a
  // screen somebody is using - the one way this feature could actively hurt.
  function screenInUse() {
    if (menu.isOpen()) return true;                       // somebody is standing here, editing
    if (drive?.presence?.().drivers > 0) return true;     // somebody is driving it from elsewhere
    const last = runtime?.recentActivity?.().slice(-1)[0];
    if (last?.at && recoveryNow() - last.at < 10 * 60 * 1000) return true;
    return false;
  }

  // What could replace a broken panel.
  //
  // SOMEBODY'S OWN ORDER FIRST (`recovery.fallbacks`), then the automatic ranking. The
  // ranking sorts by how exposed a module is, which has no idea that this particular person
  // loves her photos and is bored by the clock - only somebody who knows her does.
  //
  // Anything already on this screen is excluded, so a preference list does not have to
  // enumerate every combination: name two things, and whichever is usable gets used.
  // Swapping YouTube for the photos she is already looking at would change nothing and look
  // like the recovery did nothing.
  function fallbackFor(faultType) {
    const onScreen = new Set([arr.stageRec()?.type, ...arr.slotRecs.map((r) => r.type),
      ...(arr.placedRecs || []).map((r) => r.type)].filter(Boolean));
    return chooseFallback(recoveryCfg().fallbacks, offeredManifests(),
                          { exclude: [faultType, ...onScreen] });
  }

  async function recoveryStep() {
    const cfg = recoveryCfg();
    if (!cfg.on) return null;                    // the whole feature, in one line

    const faults = health.faults();
    if (!faults.length) {
      // Recovered. Forget the per-fault history so the cheap rungs are available again if it
      // comes back - the windows survive, which is what stops a returning fault rebooting
      // the screen every twenty minutes.
      if (currentFault) { recoveryHistory = cleared(recoveryHistory); currentFault = null; }
      return null;
    }
    const f = faults[0];
    if (currentFault !== f.module) { currentFault = f.module; }

    const decision = nextAction(
      { module: f.module, since: f.since, kind: f.kind },
      recoveryHistory,
      {
        now: recoveryNow(),
        // In hours with the minutes (22.5 is 22:30), so a half-hour quiet-hours edge holds what it says.
        hour: (() => { const d = new Date(recoveryNow()); return d.getHours() + d.getMinutes() / 60; })(),
        inUse: screenInUse(),
        // A fallback is only offered for a panel that is genuinely broken. "Nothing to show"
        // is a setup state with a human repair, and swapping her photos away because nobody
        // has connected a source yet would hide the very thing somebody needs to see.
        fallback: f.kind === 'empty' ? null : fallbackFor(f.type),
        canReboot: !!rebootDevice,
        urgency: f.kind === 'errored' ? 'normal' : 'quiet',
      },
      cfg,
    );

    const done = (extra = {}) => {
      onRecovery?.({ ...decision, fault: f, ...extra });
      return { ...decision, fault: f, ...extra };
    };
    // (2026-10-05, screen_lock.js) UNLOCKED BY SOMEBODY: the two rungs that take the screen away from whoever is
    // using it -- the page reload and the machine's reboot -- wait until it is locked again. Remount and swap
    // stay: they mend one panel in place. Not counted as applied, so the ladder is where it was when locked.
    if (screenLock?.staysOut() && (decision.action === 'reload' || decision.action === 'reboot')) {
      return done({ performed: false, held: 'unlocked' });
    }

    if (decision.action === 'remount') {
      const ok = await remountPanel(f.module);
      recoveryHistory = applied(recoveryHistory, 'remount', recoveryNow());
      return done({ performed: ok });
    }
    if (decision.action === 'reload') {
      recoveryHistory = applied(recoveryHistory, 'reload', recoveryNow());
      const out = done({ performed: true });
      reloadPage();
      return out;
    }
    if (decision.action === 'swap') {
      const ok = await swapPanel(f.module, decision.to);
      recoveryHistory = applied(recoveryHistory, 'swap', recoveryNow());
      return done({ performed: ok });
    }
    if (decision.action === 'reboot') {
      recoveryHistory = applied(recoveryHistory, 'reboot', recoveryNow());
      const out = done({ performed: true });
      try { rebootDevice?.(decision); } catch { /* a helper that is not there is not a crash */ }
      return out;
    }
    if (decision.action === 'notify') {
      recoveryHistory = applied(recoveryHistory, 'notify', recoveryNow());
      return done({ performed: true });
    }
    return done({ performed: false });     // wait / hold / done - nothing to do yet
  }

  if (recoveryTick > 0) {
    recoveryTimer = setInterval(() => { recoveryStep().catch(() => {}); }, recoveryTick);
  }

  // ---- STALLED PLAYBACK: show something else in a stuck panel's place, and put it back (2026-10-13) --------------
  // Mike: "a setting to switch to something else after a set time (YouTube to pictures on a drive when the internet
  // is out)". playback_stall.js decides and argues every number; these are its hands, the same two recovery's swap
  // already uses (arrangement.js `swapPanel`, then `remountPanel` to put the panel back from its own saved place).
  // UNLIKE RECOVERY IT IS ON BY DEFAULT, because it is each PANEL's own setting ("If it stays stuck, show something
  // else after", 5 minutes) and nothing it does is saved: the stand-in is never written into the dashboard.
  let stallSwitch = null;
  if (stallSwitchOpts !== false) {
    const so = stallSwitchOpts || {};
    // The stand-in's own row (`<id>--stall`), so its settings never land in the stuck panel's row, and whatever
    // somebody sets on it (an album) is there next time.
    const standInKey = (id) => `${id}--stall`.slice(0, 64);
    stallSwitch = createStallSwitch({
      bus,
      ...(so.now ? { now: so.now } : {}),
      ...(so.setTimer ? { setTimer: so.setTimer } : {}),
      ...(so.clearTimer ? { clearTimer: so.clearTimer } : {}),
      probe: typeof so.probe === 'function' ? so.probe : probeFor,
      currentType: (id) => arr.recFor(id)?.type || null,
      swap: async (id, target) => {
        const type = SWITCH_TARGETS[target]?.type;
        if (torn || !type || !getManifest(type) || !arr.recFor(id)) return false;
        const ok = await swapPanel(id, type, { stateKey: standInKey(id) });
        if (ok && type === 'photos') {
          // WHICH PICTURES: the screen's backup folder, else a folder on this computer (playback_stall.js
          // `standInSource`). Only when the stand-in has none of its own yet, so a choice made on it stands.
          try {
            const rec = arr.recFor(id);
            const row = rec?.state?.get?.() || {};
            const pid = screenPersonNow();
            const sid = row.sourceId ? '' : standInSource({ screenBackup: (settings.get() || {})[BACKUP_KEY],
              sources: listedSources(pid), personId: pid });
            if (sid) rec.state.set({ sourceId: sid });
          } catch (err) { console.error('kiosk: the stand-in pictures', err); }
        }
        return ok;
      },
      restore: async (id) => (torn ? false : remountPanel(id)),
      notify: (text) => { try { output?.notify?.(text, { source: 'playback' }); } catch { /* the line still said it */ } },
      line: (text) => sayNote(text),
    });
  }

  // ---- STATUS ICONS (2026-10-14; status_icons.js has Mike's ask and every default) -----------------------------------
  // One small strip, the first row of the notice column, for as long as anything sees, hears, sends or controls. Each
  // state is read from what already knows it - nothing here decides whether a camera or a microphone is on - and the
  // registry is poked at each event the screen already has, with a one-second read as the backstop for the rest.
  // The privacy states cannot be hidden by any setting (Mike: "Let's not make it hideable now"); the status-only ones
  // are the screen's rows under Display, "Status icons".
  if (!embedded) {
    try {
      statusIcons = createStatusIcons({ prefs: () => settings.get() || {} });
      const si = statusIcons;
      si.watch('camera', () => { const s = cameraOwner.state(); return s.live || s.opening; });
      si.watch('checkin', () => {
        const ss = checkInRx?.sessions?.() || [];
        return { on: ss.length > 0, who: ss.map((x) => x.name) };
      });
      si.watch('intercom', () => {
        const ss = (intercomRx?.sessions?.() || []).filter((x) => x.phase !== 'asking');      // ringing: nothing goes out yet
        const open = ss.some((x) => x.phase === 'open');
        return { on: ss.length > 0, label: open ? 'Intercom open' : 'Intercom opening', who: ss.map((x) => x.name) };
      });
      si.watch('call', () => !!(callTransport?.isLive?.() || callView));
      si.watch('watching', () => {
        const p = drive?.presence?.() || {};
        return { on: (p.followers | 0) > 0 || (p.watchers || []).length > 0, label: 'Sharing your screen with', who: p.watchers || [] };
      });
      si.watch('driving', () => {
        const p = drive?.presence?.() || {};
        return (p.drivers | 0) - (p.followers | 0) > 0;
      });
      si.watch('lent', () => {
        const t = Date.now();
        const live = [...lentNow.values()].filter((l) => !l.until || !(Date.parse(l.until) <= t));
        const see = live.some((l) => l.what === 'see'), drv = live.some((l) => l.what === 'drive');
        return { on: see || drv, label: see && drv ? 'The caller can see and control this screen'
          : drv ? 'The caller can control this screen' : 'The caller can see this screen' };
      });
      si.watch('recording', () => voiceRec?.state?.()?.recording === true);
      si.watch('phone-mic', () => {
        const ph = phoneRx?.phones?.() || [];
        return { on: ph.length > 0, label: 'A phone is a microphone here', who: ph.map((x) => x.name) };
      });
      // LISTENING: the recogniser is running and hearing (commands, or words for subtitles). WHERE IT GOES: the
      // browser's own speech (its maker), another computer's speech program, or subtitles' online route - the same
      // reading the Voice menu's status row makes (`voiceStatusItem`).
      const hearing = () => speechStatus === 'listening' || speechStatus === 'subtitles-only';
      si.watch('listening', () => ({ on: hearing(),
        label: speechStatus === 'subtitles-only' ? 'Listening to write subtitles' : 'Listening for spoken commands' }));
      si.watch('sound-away', () => {
        if (!hearing() && !onlineCap) return false;
        let st = null;
        try { st = speechRec?.status?.() || null; } catch { st = null; }
        const browser = speechSwitchFrom(personRow || {}).engine === 'browser';
        const away = (st?.engines || []).filter((e) => e.state === 'ready' && e.slot !== 'local').map((e) => e.name);
        const who = [...(browser || onlineCap ? ['the browser’s maker'] : []), ...away];
        return { on: who.length > 0, label: 'The room’s sound goes to', who };
      });
      si.watch('ai-away', () => aiActivity().away > 0);
      si.watch('ai-local', () => aiActivity().local > 0);
      si.watch('offline', () => {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return { on: true, label: 'No internet' };
        return false;
      });
      si.watch('locked', () => screenLocked());
      si.watch('stand-in', () => (stallSwitch?.status?.() || []).some((r) => r.phase === 'switched'));
      let musicAway = false;
      si.watch('music-away', () => musicAway);
      offsScreen.push(bus.subscribe(MUSIC_NOW_TOPIC, (n) => { musicAway = !!(n && n.playing && n.kind === 'spotify'); si.poke(); }));
      offsScreen.push(bus.subscribe(VOICE_RECORDING_TOPIC, () => si.poke()));
      offsScreen.push(bus.subscribe(PHONE_MIC_TOPIC, () => si.poke()));
      offsScreen.push(bus.subscribe(CALL_ENDED, () => si.poke()));
      offsScreen.push(onAIActivity(() => si.poke()));
      offsScreen.push(settings.subscribe(() => si.refresh()));   // a status row switched on or off
      if (typeof window !== 'undefined') {
        const pokeNet = () => si.poke();
        window.addEventListener('online', pokeNet);
        window.addEventListener('offline', pokeNet);
        offsScreen.push(() => { window.removeEventListener('online', pokeNet); window.removeEventListener('offline', pokeNet); });
      }
      statusStrip = mountStatusStrip(kioskEl, si);
      // The strip's microphone is the one that also says why it cannot hear (voice_mark.js); one put in the corner before this is taken away.
      try { voiceMark?.destroy(); } catch { /* gone */ } voiceMark = null;
      statusStrip.slot('listening');
      si.onChange(() => paintVoiceMark());
      paintVoiceMark();
      callSign = mountCallSign(kioskEl, { bus });
    } catch (err) { console.error('kiosk: status icons', err); }
  }

  // auto-hide the control bar
  let hideT = null;
  // HELD: something above the modules is pointing at the bar and needs it on screen while it does
  // — Nimrod the cat saying "This is the bar" (Mike, 2026-09-29, live: he rang empty space, because
  // the bar starts hidden and hides itself after 3 s). One explicit seam, `holdBar(on)` on the
  // handle, rather than the cat reaching in and editing this bar's classes: the kiosk stays the only
  // thing that decides whether its bar shows. Held, the bar is shown and the timer is not armed;
  // let go, it gets an ordinary poke — shown, then the ordinary 3 s — rather than vanishing from
  // under the eyes of somebody who was just looking at it. Whoever holds it lets it go: the cat does
  // on every way it leaves (close, Escape, resting, Next to the end, the page tearing it down), and
  // `destroy()` below drops any hold, so nothing keeps this bar up forever.
  let barHeld = false;
  function holdBar(on) {
    const want = !!on && !torn;       // a torn-down kiosk has no bar to hold
    if (want === barHeld) return barHeld;
    barHeld = want;
    poke();
    // A PLACED bar is held the same way (Home, 2026-09-30): in full screen it tucks itself away, and the
    // cat saying "this is the bar" must not ring empty space there either. It hears it as state.
    if (useDashboard) bus.publish(SHELL_STATE, { barHeld });
    return barHeld;
  }
  // *** PINNED (bar_toggle.js argues it). *** Up until it is let go, and the panels end above it.
  function barPinned() { return !torn && barPinnedFrom(settings.get()); }      // a function: a bar asks while the screen is still being built
  let pinnedWas = false, pinWatch = null, pinReady = false;
  function pinRoom() {
    // A menu open on the bar lies over the panels (bar_menu.js), so it is not room they make.
    const menus = [...controlsEl.querySelectorAll('[data-bar-menu],[data-bar-grown]')].reduce((n, m) => n + m.getBoundingClientRect().height, 0);
    const r = controlsEl.getBoundingClientRect(), k = kioskEl.getBoundingClientRect();
    kioskEl.style.setProperty('--bar-pin-room', r.height && !placedBarEl() ? `${Math.max(0, Math.round(k.bottom - r.top - menus))}px` : '0px');
  }
  function syncPin() {
    const on = barPinned();
    if (!pinReady || on === pinnedWas) return;
    pinnedWas = on;
    kioskEl.toggleAttribute('data-bar-pinned', on);
    pinWatch?.disconnect(); pinWatch = null;
    if (on) { pinRoom(); if (typeof ResizeObserver === 'function') { pinWatch = new ResizeObserver(pinRoom); pinWatch.observe(controlsEl); pinWatch.observe(kioskEl); } } else kioskEl.style.removeProperty('--bar-pin-room');
    bus.publish(SHELL_STATE, { barPinned: on });
    plainTabs?.sync();
    if (on) poke(); else armBarHide();
  }
  function poke() {
    controlsEl.classList.remove('hidden');
    // bar toggle: anything that pokes is somebody asking for the bar (the automatic reveals ask `autoPoke` first),
    // so the key's quiet period is over. (`barQuiet` is declared below; a poke during boot, before it is, has none.)
    controlsEl.classList.remove('k-bar-hidden');
    try { barQuiet.show(); } catch { /* not declared yet: nothing to end */ }
    syncCarried();
    try { plainTabs?.back(); } catch { /* not built yet */ }
    try { syncHelp(); } catch { /* declared above; never a reason for the bar not to come up */ }
    try { liftCorners(); } catch { /* a panel's corner above the bar; not load-bearing */ }
    armBarHide();
  }
  // *** ROW 2.38: WHILE THE DASHBOARDS TRAY IS OPEN, THE BAR AND THE TRAY WAIT THE TRAY'S OWN TIME. ***
  // The screen's setting (`dashboardTrayMs`, dashboard_nest.js argues 15 s from the scan's response time);
  // every press on the tray pokes, so it is the gap between presses a person is given. 0 = until it is
  // closed: nothing is armed while it is open (the tray is a strip, not a scrim -- the panels keep playing).
  // Closed, the bar is back on its own 3 s.
  function armBarHide() {
    clearTimeout(hideT);
    hideT = null;
    if (barHeld || barPinned()) return;
    let wait = BAR_HIDE_MS;
    if (screensOpen) {
      try { wait = trayOpenMsFrom(settings.get() || {}); } catch { wait = BAR_HIDE_MS; }
      if (wait === 0) return;
    }
    hideT = setTimeout(() => {
      hideT = null;
      if (!embedded) controlsEl.classList.add('hidden');    // an embed's bar stays: see kiosk.css
      try { liftCorners(); } catch { /* the corners come back down with it; not load-bearing */ }
      if (!embedded) foldArrange();                          // (row 2.191) nobody is looking at the bar now
      // The picker goes with the bar it hangs off. This is the "what if nobody answers"
      // answer for it: left alone, it puts itself away and the screen is back to what it was
      // doing, with nothing having been decided on anybody's behalf.
      toggleScreens(false);
    }, wait);
  }

  // *** BAR TOGGLE (2026-10-06; bar_toggle.js argues the key, the two settings and why nobody is stranded). ***
  // The key shows or hides THE bar: a placed bar while it carries the bar (told as SHELL_STATE `barKeyHidden`, and it
  // tucks itself away), else this file's own. Hidden by the key, nothing brings it back BY ITSELF for the screen's
  // quiet period -- the automatic reveals (a touch, a key, the pointer near it, a switch press) ask `autoPoke` /
  // `barMayPopUp` first. Anything that asks for the bar (`poke`, the plain bar's summons, the cat) still shows it.
  // bar while playing (row 2.65; bar_toggle.js): a game is being played while a panel STILL ON THE SCREEN says it is
  // playing (PLAY_STATE_TOPIC with no slideshow / video kind -- version_watch.js reads it the same way), and no call is
  // live. Kept here, not with the version watch's copy: that one exists only off an embed, and Home is an embed.
  const barGames = new Map();          // panel id -> true while it says a game is playing
  offsScreen.push(bus.subscribe(PLAY_STATE_TOPIC, (p) => {
    if (!p || !p.id) return;
    if (p.playing && playKindOf(p) === 'game') barGames.set(p.id, true); else barGames.delete(p.id);
    syncCarried();
    try { syncSceneBehind(); } catch { /* before the theme exists */ }
  }));
  function gamePlaying() {
    if (callState || barGames.size === 0) return false;
    let ids;
    try { ids = new Set(menuPanelRecs().map((r) => r.id)); } catch { return false; }
    for (const id of barGames.keys()) if (ids.has(id)) return true;
    return false;
  }
  // (row 2.65) Does a game being played FILL THE SCREEN (bar_toggle.js argues the reading): the panel on a one-at-a-time
  // stage, the only panel in the arrangement's slots (an overlay over it covers a corner, not the game), or a panel made
  // bigger to fill its dashboard or the screen. In a room's scene, or beside other panels, it shares the screen.
  function gameFillsScreen() {
    if (!gamePlaying()) return false;
    let ids;
    try { ids = new Set(menuPanelRecs().map((r) => r.id)); } catch { return false; }
    for (const id of barGames.keys()) if (ids.has(id) && panelFillsScreen(id)) return true;
    return false;
  }
  /** Is this panel all there is to see (the reading above, for one panel; `gameBarState` asks it too, row 2.718)? */
  function panelFillsScreen(id) {
    let lay = null;
    try { lay = arr.layout(); } catch { return false; }
    if (promotedScreen === id) return true;
    try { if (arr.promotedId?.() === id) return true; } catch { /* no arrangement */ }
    if (!lay) { try { return arr.stageRec()?.id === id; } catch { return false; } }
    const slots = (Array.isArray(lay.slots) ? lay.slots : []).filter(Boolean);
    return slots.length === 1 && slots[0] === id;
  }
  const barQuiet = createBarQuiet({ settings: () => settings.get() || {}, playing: gamePlaying, fills: gameFillsScreen });
  const placedBarEl = () => (useDashboard && plainBarState === 'off' ? kioskEl.querySelector('.tb-bar') : null);
  function barShowing() {
    const placed = placedBarEl();
    if (placed) return placed.dataset.tucked !== '1';
    if (controlsEl.classList.contains('k-bar-hidden')) return false;
    // The plain bar on the dashboard path ignores `.hidden` (kiosk.css `.k-plain`: drawn while it is the bar).
    return useDashboard ? plainBarState !== 'off' : !controlsEl.classList.contains('hidden');
  }
  const barMayPopUp = () => { try { return barQuiet.mayPopUp(); } catch { return true; } };
  /** An automatic reveal: allowed while the bar is up (keeping it up) or when it may come up by itself. */
  function autoPoke() {
    if (!barShowing() && !barMayPopUp()) return false;
    poke();
    return true;
  }
  // The press that toggles must not also wake the bar first (it would then hide what it was asked to show).
  const toggleBindings = () => { try { return runtime?.input?.listBindings?.() || []; } catch { return []; } };
  const isBarToggleKey = (e) => { try { return isBarToggleControl(toggleBindings(), 'keyboard', keyControl(e)); } catch { return false; } };
  const isBarToggleEdge = (device, control) => isBarToggleControl(toggleBindings(), device, control);
  function hideBarByKey() {
    if (barPinned()) settings.set({ [BAR_PIN_KEY]: false });
    barQuiet.hide();
    clearTimeout(hideT); hideT = null;
    try { toggleScreens(false); } catch { /* the picker hangs off the bar and goes with it, as on the auto-hide */ }
    if (useDashboard) {
      plainSummoned = false; clearTimeout(plainSummonT); plainSummonT = null;
      syncPlainBar();
      bus.publish(SHELL_STATE, { [BAR_KEY_HIDDEN]: true });
    }
    // This file's own bar, unless a placed bar carries the bar -- then the plain bar is left alone, so it still comes
    // up by itself if that bar fails (the plain bar's own rule, `syncPlainBar`). Read AFTER a summoned one is let go.
    if (!placedBarEl()) { controlsEl.classList.add('hidden', 'k-bar-hidden'); foldArrange(); }     // as when it goes away by itself
    syncCarried();
    try { liftCorners(); } catch { /* the corners come back down with it; not load-bearing */ }
  }
  function showBarByKey() {
    barQuiet.show();
    controlsEl.classList.remove('k-bar-hidden');
    if (useDashboard) bus.publish(SHELL_STATE, { [BAR_KEY_HIDDEN]: false });
    if (!placedBarEl()) poke();
    syncCarried();     // a placed bar is not poked, and it can carry the panels' buttons again
  }
  function toggleBarByKey() {
    if (torn) return;
    if (barShowing()) hideBarByKey(); else showBarByKey();
  }
  offsScreen.push(bus.subscribe(BAR_TOGGLE_TOPIC, (p) => { try { p?.claim?.(); } catch { /* never stops the press */ } toggleBarByKey(); }));

  // NOBODY STRANDED (bar_toggle.js): while the bar is hidden and may not come up by itself, HOLDING STILL on the
  // screen for the plain bar's hold time brings it -- the touch-only person's way back. A tap is still a tap; a press
  // that moves is a drag and is let go. The ring says what is happening, as for the switch hold.
  let barHoldT = null, barRingT = null, barHoldAt = null;
  function endBarHold() {
    clearTimeout(barHoldT); clearTimeout(barRingT); barHoldT = null; barRingT = null;
    if (barHoldAt) { barHoldAt = null; try { hideRing(); } catch { /* none drawn */ } }
  }
  // bar while playing: `onControl` -- the press is on a module's own button, which does not bring the bar however it
  // may come up, so the hold is the way to it there too (a panel that is all buttons has nowhere else to tap).
  function startBarHold(e, onControl = false) {
    endBarHold();
    if (torn || barShowing() || (!onControl && barMayPopUp())) return;
    if (e && e.isPrimary === false) return;
    const ms = clampHoldMs((settings.get() || {}).plainBarHoldMs);
    barHoldAt = { x: e?.clientX ?? 0, y: e?.clientY ?? 0 };
    const ringAfter = Math.min(250, ms);
    barRingT = setTimeout(() => {
      barRingT = null;
      if (barHoldAt) showRing({ holdMs: ms, ringAfterMs: ringAfter, text: 'Keep holding for the bar' });
    }, ringAfter);
    barHoldT = setTimeout(() => {
      barHoldT = null;
      if (!barHoldAt) return;
      endBarHold();
      showBarByKey();
    }, ms);
  }
  function moveBarHold(e) {
    if (!barHoldAt) return;
    if (Math.hypot((e.clientX ?? 0) - barHoldAt.x, (e.clientY ?? 0) - barHoldAt.y) > BAR_HOLD_SLOP_PX) endBarHold();
  }
  root.addEventListener('pointermove', moveBarHold, { passive: true });
  for (const ev of ['pointerup', 'pointercancel']) root.addEventListener(ev, endBarHold, { passive: true });
  offsScreen.push(() => {
    endBarHold();
    root.removeEventListener('pointermove', moveBarHold);
    for (const ev of ['pointerup', 'pointercancel']) root.removeEventListener(ev, endBarHold);
  });

  // A SWIPE UP FROM THE BOTTOM BRINGS THE BAR, ALWAYS (Mike, 2026-10-31; bar_toggle.js `isBarSwipe` has the numbers).
  // TOUCH events, not pointer events: on a page that scrolls the browser takes a moving finger for the scroll and
  // cancels its pointer events, but the touch still ends with where it ended. "The bottom" is the bottom of what is
  // seen of this screen (the window's, or the kiosk's own when it sits higher up a page). One finger only.
  let swipeFrom = null;
  const swipeBottom = () => Math.min(root.getBoundingClientRect().bottom, window.innerHeight || Infinity);
  // (row 2.718) Two fingers down puts the bar away (bar_toggle.js `isBarSwipeAway`): the fingers' starts, then their ends.
  let twoFrom = null;
  const twoTo = new Map();
  const onSwipeStart = (e) => {
    if (e.touches?.length === 2) {
      twoFrom = { at: Date.now(), f: [...e.touches].map((t) => ({ id: t.identifier, x: t.clientX, y: t.clientY })) };
      twoTo.clear();
    } else if (e.touches?.length > 2) twoFrom = null;
    const t = e.touches?.length === 1 ? e.touches[0] : null;
    swipeFrom = t ? { x: t.clientX, y: t.clientY, t: Date.now() } : null;
  };
  const onSwipeEnd = (e) => {
    if (twoFrom) {
      for (const t of e.changedTouches || []) twoTo.set(t.identifier, { x: t.clientX, y: t.clientY });
      if (!e.touches?.length) {
        const { at, f } = twoFrom; twoFrom = null;
        const [a, b] = f.map((p) => ({ from: p, to: twoTo.get(p.id) }));
        if (!torn && barShowing() && isBarSwipeAway(a, b, Date.now() - at)) { swipeFrom = null; endBarHold(); hideBarByKey(); return; }
        if (!torn && !barShowing() && isBarSwipeBack(a, b, Date.now() - at)) { swipeFrom = null; endBarHold(); showBarByKey(); return; }
      }
    }
    const from = swipeFrom; swipeFrom = null;
    const t = e.changedTouches?.[0];
    if (torn || !from || !t || e.touches?.length) return;
    if (!isBarSwipe(from, { x: t.clientX, y: t.clientY, t: Date.now() }, swipeBottom())) return;
    endBarHold();
    showBarByKey();
  };
  root.addEventListener('touchstart', onSwipeStart, { passive: true });
  root.addEventListener('touchend', onSwipeEnd, { passive: true });
  root.addEventListener('touchcancel', onSwipeEnd, { passive: true });
  offsScreen.push(() => {
    root.removeEventListener('touchstart', onSwipeStart);
    root.removeEventListener('touchend', onSwipeEnd);
    root.removeEventListener('touchcancel', onSwipeEnd);
  });

  // *** MOUSEMOVE ONLY REVEALS THE BAR NEAR WHERE IT ACTUALLY LIVES. *** Mike, 2026-09-20:
  // "The transport bar seems to be always on in the kiosk. It should just pop up when you put
  // your cursor near the bottom center." Before this, ANY `mousemove` anywhere on the whole
  // screen called `poke()` unconditionally — a mouse naturally drifting during ordinary use
  // keeps re-arming the 3-second timer from across the whole screen, so the bar in practice
  // almost never actually goes away. `.k-controls.hidden` is `opacity:0` (never `display:none`
  // — see kiosk.css), so its own `getBoundingClientRect()` stays valid and correctly positioned
  // even while hidden; expanding that real rect by a margin gives the reveal zone for free,
  // rather than a second, hand-guessed copy of the bar's own position that could drift out of
  // sync with it.
  //
  // POINTERDOWN AND KEYDOWN STILL POKE UNCONDITIONALLY, DELIBERATELY UNCHANGED. Position has no
  // meaning for a touch or a keypress the way it does for a hovering mouse, and narrowing THOSE
  // the same way would reintroduce the exact regression fixed 2026-09-07 (a touch screen or a
  // keyboard-only session that could never bring the bar back at all). This only narrows the
  // mousemove case, which is the only one a "cursor near the bar" even describes.
  const BAR_REVEAL_MARGIN_PX = 140;
  function pokeIfNearBar(e) {
    if (onModuleControl(e.target)) return;   // bar while playing: resting on a module's button near it is aiming at the button
    const r = controlsEl.getBoundingClientRect();
    if (e.clientX >= r.left - BAR_REVEAL_MARGIN_PX && e.clientX <= r.right + BAR_REVEAL_MARGIN_PX
        && e.clientY >= r.top - BAR_REVEAL_MARGIN_PX) autoPoke();   // bar toggle: unless the bar is to stay away
  }
  // *** `mousemove` ALONE MEANT NO TOUCH SCREEN COULD EVER SEE THIS BAR AGAIN. ***
  //
  // Mike, 2026-09-07: *"There is still no way to choose a theme anywhere in the product."* He is
  // right, and the cause is this line rather than anything about themes. The universal settings
  // menu is built, mounted and wired to the gear on this bar; the gear is what opens it; and the
  // bar hides itself after three seconds and was only ever brought back by a MOUSE MOVE.
  //
  // A Pi kiosk with a touch screen has no mousemove. Neither does a tablet. So three seconds
  // after boot the bar left the screen for good, taking with it the theme picker, the complexity
  // switch, every module's declared settings and the way back Home. Measured on the running
  // kiosk before the fix: the gear's own bounding box sat at x = -12px, off the left edge,
  // inside a `.k-controls.hidden` that nothing on a touch device could clear.
  //
  // `pointerdown` covers mouse, touch and pen in one event, and `keydown` covers somebody at a
  // keyboard who never moves the mouse. Passive and non-capturing: this only removes a CSS
  // class, and it must not interfere with a press the board or a game is about to receive.
  //
  // The auto-hide itself stays exactly as it was. A bar that puts itself away is the right
  // behaviour and it is the safe direction -- left alone, the screen goes back to what it was
  // doing. What was wrong was that on the most likely device there was no way to bring it back.
  // BURN-IN PROTECTION (2.18) — its own idle timer, deliberately separate from the bar's
  // 3-second one above. The bar hiding is about giving the screen back to what it was
  // showing; this is about the screen having been showing the SAME PIXELS too long. Ten
  // minutes by real default, not three seconds — dimming or drifting the picture every time
  // somebody's finger left the screen would be its own kind of distracting.
  // (`burnInT` itself is declared earlier, beside `settings.subscribe` — see the comment there.)
  function clearBurnIn() {
    clearTimeout(burnInT);
    kioskEl.classList.remove('burn-dim', 'burn-drift');
  }
  function armBurnIn() {
    const mode = (settings.get() || {}).burnIn || 'off';
    if (mode === 'off') return;
    burnInT = setTimeout(() => {
      kioskEl.classList.add(mode === 'dim' ? 'burn-dim' : 'burn-drift');
    }, burnInIdleMs);
  }
  // Any activity clears it immediately and restarts the wait — same events as the bar's own
  // poke, for the same reason: pointerdown covers touch, keydown covers a keyboard with no
  // mouse ever moving.
  function pokeBurnIn() { clearBurnIn(); armBurnIn(); }
  const BURN_IN_EVENTS = ['mousemove', 'pointerdown', 'keydown'];
  for (const ev of BURN_IN_EVENTS) {
    root.addEventListener(ev, pokeBurnIn, { passive: true });
  }
  pokeBurnIn();

  // *** QUIET HOURS (2026-11-07; readiness plan problem 6; proposal_quiet_hours_20261107.md, gated; quiet_hours.js argues
  // every row). *** Off unless this screen turns it on. The screen dims (the LOWER of this and burn-in's dim, kiosk.css),
  // videos, music, game sounds and spoken prompts are capped (never calls or the AAC voice, never the master), and calls
  // ring as the night's rows say. Lifted by itself for the whole of a ring, a call, the intercom or a check-in, and for
  // a while after a press (a pointerdown, a key or a switch: not a mouse moved). Read every 5 seconds, not every minute:
  // cheap (one comparison), and it is how a call that ends gives the night back within seconds.
  /** May this caller drop in on this screen (by day)? A call placed from a screen never does (row 2.167). */
  function mayDropInNow(from) {
    return !(from && from.byScreen === true)
      && dropInFor(personRow || {}, from && from.by, from && from.byOwner === true ? from.by : null);
  }
  /** (row 2.456) What this screen's person's Do not disturb does to a call now: { soundOnly, quiet } (dnd.js dndCallPlan). */
  function dndCallNow() {
    let phase = 'off';
    try { phase = (dndHost?.status() || []).find((s) => s.id === dndViewer)?.phase || 'off'; } catch { phase = 'off'; }
    try { return dndCallPlan(settings.get() || {}, phase); } catch { return { soundOnly: false, quiet: false }; }
  }
  const quietHeld = () => {
    try { if (callTransport?.isLive?.() || callView || callNotice?.showing?.()) return true; } catch { return true; }
    try { if ((intercomRx?.sessions?.() || []).length > 0) return true; } catch { /* none */ }
    try { if ((checkInRx?.sessions?.() || []).length > 0) return true; } catch { /* none */ }
    return false;
  };
  function quietNow() { try { const q = quiet?.state(); return !!q?.quiet && !q.lifted; } catch { return false; } }
  function pokeQuiet() { try { quiet?.poke(); } catch { /* none */ } }   // a declaration: the input runtime, above, calls it
  const QUIET_PRESS_EVENTS = ['pointerdown', 'keydown'];
  if (!embedded) {
    try {
      quiet = createQuietHours({
        row: () => settings.get() || {}, audio, held: quietHeld, tickMs: 5000,
        onChange: (st) => {
          try {
            kioskEl.style.setProperty('--quiet-dim', String(st.dim));
            kioskEl.classList.toggle('quiet-dim', st.dim < 1);
          } catch (err) { console.error('kiosk: quiet hours dim', err); }
        },
      });
      for (const ev of QUIET_PRESS_EVENTS) root.addEventListener(ev, pokeQuiet, { passive: true, capture: true });
    } catch (err) { console.error('kiosk: quiet hours', err); quiet = null; }
  }

  root.addEventListener('mousemove', pokeIfNearBar, { passive: true });
  // A PRESS THAT WOKE THE BAR IS NOT ALSO A PRESS ON IT (2026-10-02, late; transport_bar.js `sitOutWakePress`
  // argues it): a tap on the calculator's "=" where the hidden bar sat was sent to the bar. The bar that was
  // hidden when this press began sits the rest of it out, so the press stays with what was under it.
  let endWakePress = () => {};
  const pokeOnPress = (e) => {
    const wasHidden = controlsEl.classList.contains('hidden');
    // bar while playing (row 2.65, measured: a touch on a Quiz mix answer tile brought the bar): a press on a module's
    // own control is aimed at it -- no bar, and its 3 s is not stretched. Held still, it brings the bar (`startBarHold`).
    if (onModuleControl(e.target)) { startBarHold(e, true); return; }
    // bar toggle: held back while the key's quiet period runs (or "only when I ask"); then a hold brings it.
    if (!autoPoke()) { startBarHold(e); return; }
    if (wasHidden && !controlsEl.classList.contains('hidden')) endWakePress = sitOutWakePress(controlsEl, e);
  };
  // bar toggle: the toggle's own key does not wake the bar on its way to toggling it.
  const pokeOnKey = (e) => { if (!isBarToggleKey(e)) autoPoke(); };
  // The bar those presses bring up is not over the lit button (bar_room.js createLightRoom). A switch's press is told by EDGE_TOPIC, which has no keydown.
  const lightRoom = createLightRoom(kioskEl, { comes: () => barShowing() || barMayPopUp(), restMs: BAR_HIDE_MS });
  root.addEventListener('keydown', lightRoom.press, { passive: true });
  root.addEventListener('pointerdown', lightRoom.touch, { passive: true, capture: true });
  offsScreen.push(bus.subscribe(EDGE_TOPIC, (e) => { if (e?.phase === 'down') lightRoom.press(); }), () => {
    root.removeEventListener('keydown', lightRoom.press); root.removeEventListener('pointerdown', lightRoom.touch, { capture: true }); lightRoom.destroy();
  });
  root.addEventListener('pointerdown', pokeOnPress, { passive: true });
  root.addEventListener('keydown', pokeOnKey, { passive: true });
  // Starts hidden, deliberately — it pops up on the first real interaction (a touch, a key)
  // or a mouse coming near it, rather than showing once at boot and then, per the note above,
  // effectively never actually leaving during ordinary use. The raw template has no `hidden`
  // class on `.k-controls` (opacity defaults to visible), and `poke()`'s own hide path only
  // ever runs once ITS timeout fires — so simply not calling `poke()` at boot would have left
  // the bar showing forever, never actually arming the auto-hide. Setting the class directly
  // is what genuinely starts it hidden.
  if (!embedded) controlsEl.classList.add('hidden');

  // WHAT LEFT THIS HANDLER, and what stayed.
  //
  // Arrows, Enter, Space and the menu key are now ORDINARY BINDINGS on the input bus: they
  // are rebindable, they work from a switch, and they behave identically here and on the
  // home page. Handling them here as well would fire everything twice.
  //
  // What stays is the CAREGIVER's chrome — number keys, mirror, fullscreen, home. Those
  // are for whoever is standing at the screen with a keyboard, not for the person using
  // it, and none of them belong in anybody's binding list.
  //
  // MIRROR MOVED FROM M TO C, because M is the menu now and C was the better mnemonic
  // anyway: it is the CAMERA mirror.
  const onKey = (e) => {
    // A KEY BEING BOUND IS NOT A HOTKEY (2026-12-03): while the Devices page in a panel captures a press (input.js
    // `pressesClaimed`), a "1" bound as a switch must not also switch the panel away, nor an "f" go full screen.
    if (pressesClaimed()) return;
    // ESCAPE, ON THE DASHBOARD PATH, IS THE PLAIN BAR (Stage 3b; Design: "Escape, from anywhere").
    // From anywhere means with the menu open too: it closes the menu on the way (the menu's own panel
    // closes itself on Escape when it has the keyboard, and never lets the key reach here). Not while
    // typing, and on an embed not for a key that landed outside the box -- the same two rules below.
    // (A real screen -- Stage 4 -- owns the whole page, so a key with nothing focused, landing on the
    // body, is ours too; only an embed needs the key to have landed inside its box.)
    if (useDashboard && e.key === 'Escape'
        && (!embedded || (e.target instanceof Node && root.contains(e.target)))
        && !isTyping(e.target)) {
      if (menu.isOpen()) menu.close();
      summonPlainBar();
      return;
    }
    if (menu.isOpen()) return;               // the menu is driven by the bus, not from here
    // (`window` and `document` can be an event's target and are not Nodes: `contains` throws on them.)
    if (embedded && !(e.target instanceof Node && root.contains(e.target))) return;   // a host page's keystrokes are not ours
    // TYPING IS NOT INPUT (input_keyboard.js says so for the bus; this handler never did). A
    // "c" typed into a text box toggled the camera mirror, an "h" opened the screen picker, and
    // a digit switched panels -- out from under the very field somebody was typing in.
    if (isTyping(e.target)) return;
    // (2026-12-04, Mike: "We should have some sort of undo") Ctrl+Z undoes the last change to the person's own themes, so
    // one saved with "I know what I'm doing" that turns out too hard to read is undone from this keyboard; Ctrl+Shift+Z
    // (or Ctrl+Y) puts it back. The same keys as the room editor (edit_model.js). Only when nothing else took the key
    // (a module's own undo - the brick builder, a board being drafted, the theme editor - claims it first) and only
    // when there is a change to undo, so a stray Ctrl+Z on a screen with nothing to undo does nothing.
    if ((e.ctrlKey || e.metaKey) && !e.altKey && /^[zy]$/i.test(e.key)) {
      if (e.defaultPrevented || !myThemes) return;
      const again = (e.key.toLowerCase() === 'z' && e.shiftKey) || (e.key.toLowerCase() === 'y' && !e.shiftKey);
      let done = false;
      try { done = again ? myThemes.redo() : myThemes.undo(); } catch (err) { console.error('kiosk: undo own themes', err); }
      if (done) e.preventDefault();
      return;
    }
    if (e.key >= '1' && e.key <= '9') { const i = Number(e.key) - 1; if (i < arr.stageDefs().length) showPrimary(i); else return; }
    // bar toggle (2026-10-06): the screen picker moved from H to S ("your Screens"); the bar's key is an ordinary
    // binding (T since row 2.72; bar_toggle.js argues both moves). It brings the bar it hangs off with it, as H's keydown did.
    // Not with Ctrl / Alt / Meta: Ctrl+S is the browser's save, pressed by habit.
    else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.altKey && !e.metaKey) { poke(); toggleScreens(); return; }
    else if (e.key.toLowerCase() === 'c') toggleMirrorFull();
    else if (e.key.toLowerCase() === 'f') toggleFs();
    else if (e.key === '[') cycleMirrorSize(-1);
    else if (e.key === ']') cycleMirrorSize(1);
    else if (e.key === '\\') cycleMirrorCorner();
    else return;
    autoPoke();   // bar toggle: a hotkey shows the bar as any key does, unless the bar is to stay away
  };
  window.addEventListener('keydown', onKey);

  // *** THE UNSTUCK KEY (row 2.301; Mike, 2026-08-26: the unstuck button "must be reserved at the bus level so no module
  // can capture it. It's a hardware reset, not a feature a module opts into."). *** A switch held for `plainBarHoldMs`
  // already brings the plain bar, and no module can stop it: the hold is read from the raw input (input_longpress.js),
  // before anything is routed to a panel. ESCAPE COULD BE STOPPED: the plain bar hears it in `onKey` above, on the way
  // back up, so a panel that stops the key on its own element kept it. So ESCAPE HELD for the same time as a switch
  // brings the plain bar from the CAPTURE phase, before any panel hears the key. It prevents nothing and stops nothing,
  // so a short Escape reaches every module and the bar exactly as before; only holding it is reserved. Not while a
  // host page's own field has the key (an embed: only a key inside its box, or with nothing focused, as `onEscDemote`).
  let escHoldT = null;
  const endEscHold = () => { if (escHoldT != null) { clearTimeout(escHoldT); escHoldT = null; } };
  const onEscHoldDown = (e) => {
    if (e.key !== 'Escape' || e.repeat || !useDashboard || torn) return;
    const t = e.target;
    const nothingFocused = typeof document !== 'undefined' && (t === document || t === document.body || t === document.documentElement || t === window);
    if (embedded && !nothingFocused && !(t instanceof Node && root.contains(t))) return;
    endEscHold();
    escHoldT = setTimeout(() => {
      escHoldT = null;
      try { if (menu.isOpen()) menu.close(); } catch { /* the bar comes up all the same */ }
      summonPlainBar();
    }, clampHoldMs((settings.get() || {}).plainBarHoldMs));
  };
  const onEscHoldUp = (e) => { if (e.key === 'Escape') endEscHold(); };
  window.addEventListener('keydown', onEscHoldDown, true);
  window.addEventListener('keyup', onEscHoldUp, true);
  window.addEventListener('blur', endEscHold);

  // ---- WHERE A COLD BOOT LANDS -------------------------------------------
  // `stageDefs.length` clamps a remembered position: a screen can lose modules between
  // boots, and restoring slot 4 of a two-module screen is a blank stage.
  // AFTER A RESTART (row 2.70; restart.js argues it): a chosen dashboard is opened only on a COLD start -- the launcher's
  // `?boot=1`, or the first load in this tab. The flag is taken out of the address at once, so this page's own reloads
  // (a refresh, the recovery ladder, a new version) are reloads. A new version's reload also brings back where the
  // person was (`keepPlace`, below the first mount). Never on an embed: a page holding a preview is not restarting.
  const launchSearch = launch?.search ?? (typeof location !== 'undefined' ? location.search : '');
  let launchNav = launch?.navType ?? '';
  if (launch?.navType === undefined) {
    try { launchNav = performance.getEntriesByType('navigation')[0]?.type || ''; } catch { launchNav = ''; }
  }
  // (row 2.770) `settings=1`: opened from another page's menu, for this dashboard's Settings. Not a restart, so "After a restart, open" waits.
  const askedSettings = !embedded && new URLSearchParams(launchSearch || '').get('settings') === '1';
  const coldStart = !embedded && !askedSettings && isColdStart({ search: launchSearch, session, navType: launchNav });
  const keepPlace = embedded || coldStart ? null : takeKeepPlace(session);
  if (!embedded) {
    markTab(session);
    if (!launch && hasBootParam(launchSearch)) {
      try { history.replaceState(history.state, '', withoutBootParam(location.href)); } catch { /* the next reload is still told apart by the tab mark */ }
    }
  }
  const plan = bootPlan({
    config: restart,
    currentProfileId: profileId,
    stageCount: arr.stageDefs().length,
    hopped: hasHopped(session),
    cold: coldStart,
    keep: !!keepPlace && keepPlace.boot === profileId,
  });
  if (plan.redirectTo) {
    markHopped(session);
    navigate(`kiosk.html?profile=${encodeURIComponent(plan.redirectTo)}`);
  }

  // *** THE PLAIN BAR (step 6 Stage 3b; the dashboard path only). ***
  //
  // Mike, 2026-09-30: the transport bar and the settings menu are modules PLACED in the dashboard, and
  // the 2026-09-11 reason for keeping them in the core -- a broken module must never take the
  // controls away -- is kept by a different route: *"the plain bar is always one hotkey, or one long
  // switch press, away"* ("That sounds good"). Design's spec (room-is-the-screen, "The plain bar (the
  // invariant)"): it is the system's own layer -- solid, flat, not restylable, not removable -- and it
  // opens by Escape, by a long switch press (1.5 s default, 1-3 s, a ring after 250 ms), and BY ITSELF
  // "when no object carries the transport bar: it was removed, or its module failed to mount within
  // 2 s. It stays until an object carries the bar again." Q7 (Mike's list, the guess in force): yes
  // on failure, never otherwise -- a dashboard carrying its bar does not also get this one.
  //
  // This file's own bar (`.k-controls`) IS the plain bar: the same buttons and the same chips
  // (transport_bar.js) it has always had, so nothing about it had to be rebuilt to be trustworthy.
  // *** WHAT IF NOBODY ANSWERS *** (CLAUDE.md's gate test): a summoned plain bar puts itself away after
  // `plainBarSummonMs` untouched, while a placed bar carries the bar; an automatic one never does. It is
  // never a gate -- nothing behind it stops, and it covers only the strip it sits in.
  const DEFAULT_DASHBOARD_CHROME = [
    { id: 'chrome-bar', type: 'transport_bar', dock: 'bottom' },
    { id: 'chrome-menu', type: 'settings_menu', dock: 'left' },
  ];
  let plainSummoned = false;
  let plainSummonT = null;
  let barGraceT = null;
  let barGraceOver = false;
  let plainBarState = null;                // 'off' | 'auto' | 'summoned', or null off this path
  function syncPlainBar() {
    if (!useDashboard) return;
    const s = dash?.impl?.chrome?.()?.bar;  // 'carried' | 'pending' | 'failed' | 'none' | undefined
    if (s === 'pending' && !barGraceOver && !barGraceT) {
      barGraceT = setTimeout(() => { barGraceT = null; barGraceOver = true; syncPlainBar(); }, PLAIN_BAR_MOUNT_GRACE_MS);
    }
    const auto = !dash || !(s === 'carried' || (s === 'pending' && !barGraceOver));
    plainBarState = auto ? 'auto' : plainSummoned ? 'summoned' : 'off';
    controlsEl.classList.toggle('k-plain-off', plainBarState === 'off');
    kioskEl.dataset.plainBar = plainBarState;
    if (!torn) barNumbers?.sync();           // the numbers go with whichever bar is up
  }
  function summonPlainBar() {
    if (!useDashboard || torn) return;
    try { syncHelp(); } catch { /* never a reason for the plain bar not to come up */ }
    // bar toggle: summoning is asking for it -- whatever the key hid, the plain bar comes up, and the quiet period ends.
    controlsEl.classList.remove('k-bar-hidden');
    try { barQuiet.show(); } catch { /* not declared yet: nothing to end */ }
    plainSummoned = true;
    syncPlainBar();
    clearTimeout(plainSummonT);
    plainSummonT = setTimeout(() => { plainSummoned = false; syncPlainBar(); }, plainBarSummonMs);
  }
  // THE RING while a switch is held (input_longpress.js). Words and a fill, never colour alone, and it
  // moves only if motion is allowed (kiosk.css). `aria-live` so a screen reader hears the instruction.
  let ringEl = null;
  function showRing(p) {
    if (!ringEl) {
      ringEl = document.createElement('div');
      ringEl.className = 'k-ring';
      ringEl.setAttribute('role', 'status');
      ringEl.setAttribute('aria-live', 'polite');
      ringEl.innerHTML = '<span class="k-ring-fill" aria-hidden="true"></span>'
        + '<span class="k-ring-text">Keep holding for the plain bar</span>';
      kioskEl.append(ringEl);
    }
    // bar toggle: the screen hold says "for the bar"; the switch hold keeps its own words.
    const ringText = ringEl.querySelector('.k-ring-text');
    if (ringText) ringText.textContent = p?.text || 'Keep holding for the plain bar';
    ringEl.style.setProperty('--k-ring-ms', `${Math.max(0, (p?.holdMs || 1500) - (p?.ringAfterMs || 250))}ms`);
    ringEl.hidden = false;
    ringEl.classList.remove('k-ring-go');
    void ringEl.offsetWidth;                // restart the fill for this hold
    ringEl.classList.add('k-ring-go');
  }
  function hideRing() { if (ringEl) { ringEl.hidden = true; ringEl.classList.remove('k-ring-go'); } }
  // THE ONE MENU, docked where the dashboard's menu module sits (modules/settings_menu.js): moved into
  // its box and scoped to it (settings.js inline mode), and handed back to the shell when the module
  // goes. One menu -- one cursor, one bus attachment -- wherever it is drawn.
  const menuHostEl = kioskEl.querySelector(':scope > [data-settings]');
  // STAGE 4: A STACK OF DOCKS, not one. A screen swap mounts the new dashboard (and its menu module)
  // BEFORE the old one goes, so for a moment two menu modules each hold a dock. The menu lives in the
  // newest; when one lets go it returns to the one before (a swap that failed: back into the old
  // dashboard, still on screen) or, with none left, to the shell.
  const menuDocks = [];
  function placeMenu() {
    const el = menuDocks[menuDocks.length - 1];
    const scrim = menuHostEl.querySelector('[data-scrim]');
    if (el) {
      if (menuHostEl.parentNode !== el) el.append(menuHostEl);
      scrim?.classList.add('st-inline');
    } else {
      scrim?.classList.remove('st-inline');
      if (!torn && menuHostEl.parentNode !== kioskEl) kioskEl.append(menuHostEl);
    }
  }
  function dockMenu(el) {
    if (!el || torn) return () => {};
    menuDocks.push(el);
    placeMenu();
    return () => {
      const i = menuDocks.lastIndexOf(el);
      if (i < 0) return;
      menuDocks.splice(i, 1);
      placeMenu();
    };
  }
  // WHAT A PLACED BAR'S BUTTONS SAY (shell_verbs.js), done with the plain bar's own functions.
  const offsShell = [];
  // OPEN LISTENING (row 2.228, `openListenNow` above): a press of a switch or a key, or a tap on the screen, keeps it open.
  try {
    const offPress = bus.subscribe(EDGE_TOPIC, (e) => { if (e && e.phase === 'down') touchOpen(); });
    if (typeof offPress === 'function') offsShell.push(offPress);
    const onTap = () => touchOpen();
    kioskEl.addEventListener('pointerdown', onTap, true);
    offsShell.push(() => kioskEl.removeEventListener('pointerdown', onTap, true));
  } catch (err) { console.error('kiosk: open listening', err); }
  // DO NOT DISTURB (note HI 2): the sentence speech heard ("give two minute warning for do not disturb"), and the actions a
  // switch, a key or the Dial can be bound to. Nothing happens on a screen with no person yet (`dndHost` is null).
  try {
    // WHO IS SPEAKING: this dashboard's person. In a page (Home, Modules) `personId` is never set, and every ask said "this screen is
    // nobody's" to somebody signed in (found 2026-12-31): there it is the person the page reads for (`menuPid`).
    const speaker = () => menuPid() || '';
    // ...and Do not disturb there is the page's own (page_notices.js), which takes a command and answers with a promise of whether it was saved.
    const dndCommand = (act, extra = {}) => {
      if (dndHost) return dndHost.command(act, extra);
      const e = new CustomEvent('nimrod-dnd-command', { detail: { act, extra: { ...extra, ...(['yes', 'no', 'done', 'off'].includes(act) ? {} : { personId: speaker() }) }, taken: null } });
      document.dispatchEvent(e);
      return e.detail.taken;
    };
    // An answer shown by the page this dashboard is drawn in (page_notices.js, which has no voice) is said here.
    if (embedded) {
      const onAnswered = (e) => { if (!e.detail?.taken && output) { e.detail.taken = true; sayAnswer(e.detail.spoken); } };
      document.addEventListener('nimrod-answer', onAnswered);
      offsShell.push(() => document.removeEventListener('nimrod-answer', onAnswered));
    }
    const dndAct = (act, extra = {}) => { dndCommand(act, extra)?.catch?.((err) => console.error('kiosk: do not disturb', err)); };
    offsShell.push(bus.subscribe(DND_COMMAND_TOPIC, (m) => {
      if (m && m.act && m.to) dndAskOne(m.act, m.to).catch((err) => console.error('kiosk: do not disturb', err));
      else if (m && m.act) dndAct(m.act, { minutes: m.minutes });
    }));
    // "Ask <name> about do not disturb": that person only. Who is being asked is said by dnd_host; nobody asked is said here.
    const dndAskOne = async (act, name) => {
      const no = (t) => { try { output?.say?.(t, { source: 'dnd' }); } catch { /* none */ } };
      const me = speaker();
      if (!me || (!dndHost && !embedded)) { no('This screen is nobody’s, so it cannot ask about do not disturb.'); return; }
      let who;
      try { who = whomToAsk(name, { owner: me, people: (await profiles.people(me)) || [] }); }
      catch (err) { console.error('kiosk: do not disturb, the people', err); no('I could not read who is on this account just now, so nobody was asked.'); return; }
      if (who.why) { no(who.why); return; }
      if (!(await dndCommand(act, { ask: [who.id] }))) no('That could not be saved, so nobody was asked. Check the connection.');
    };
    // "Make the sign say welcome home" (sign_words.js), and the screen says what it did: the sign may be out of sight.
    offsShell.push(bus.subscribe(SIGN_SAY_TOPIC, (m) => {
      if (!personSign || !m?.words) return;
      personSign.set(signChange(personSign.get(), '', { said: m.words })).then((ok) => { output?.say?.(ok ? `The sign says: ${m.words}` : 'The sign could not be changed just now', { source: 'sign' }); })
        .catch((err) => console.error('kiosk: the sign', err));
    }));
    for (const a of DND_ACTIONS) offsShell.push(bus.subscribe(a.topic, () => dndAct(a.act)));
    offsShell.push(bus.subscribe(DND_ASK_TOPIC, () => { try { dndHost?.tell(); } catch { /* not load-bearing */ } }));
    // (note IB 2) "request intercom with <name>": the ask goes to that person's own mailbox (notify.js kind 'intercom'),
    // where every screen of theirs shows it with Yes / Not now. Said back here: who was asked, or why nobody was.
    // "end intercom": this screen's own intercom ends, whichever half it is (the caller's here, the room's via its topic).
    const icSay = (t) => { try { output?.say?.(t, { source: 'intercom' }); } catch { /* none */ } };
    offsShell.push(bus.subscribe(INTERCOM_ASK_TOPIC, async (m) => {
      if (remotePressNow()) return;      // their Yes opens THIS room's microphone, so somebody here asks (sender.js)
      const me = speaker();
      if (!me || !user || !profiles.personEventsURL) { icSay('This screen is nobody’s, so it cannot ask for the intercom.'); return; }
      let ppl = [], all = [];
      try { all = (await profiles.people(me)) || []; ppl = reachable(all).filter((x) => x.id !== me); } catch { ppl = []; }
      const who = whoIsMeant(m?.name || '', ppl, all, all.filter((x) => x.id !== me));
      if (who.why === 'which') { icSay(who.say); return; }
      const to = who.people?.length === 1 ? who.people[0] : null;      // an intercom is with one person
      if (!to && isAnyone(m?.name || '')) { icSay('There is nobody else on this account to ask.'); return; }
      if (!to) { icSay(`I did not find ${m?.name || 'that person'} to ask.`); return; }
      if (intercomCaller?.busy()) { icSay('The intercom is already open from here.'); return; }
      const myName = (whoState && whoState.name) || all.find((x) => x.id === me)?.name || '';
      const letter = notifyLetter(INTERCOM_ASK_KIND, { fromId: me, fromName: myName, toId: to.id, toName: to.name });
      const box = letter ? createEvents({ url: profiles.personEventsURL(to.id, NOTIFY_STREAM_IC), user, push }) : null;
      try {
        if (!box) throw new Error('no mailbox');
        await box.append(letter.kind, letter.data);
        icSay(`Asking ${to.name || 'them'} for the intercom.`);
      } catch (err) {
        console.error('kiosk: asking for the intercom', err);
        icSay(`That did not reach ${to.name || 'them'}. Check the connection.`);
      } finally { try { box?.destroy?.(); } catch { /* gone */ } }
    }));
    // "ask Robin to come" (come_ask.js), whatever is showing: into their mailbox, and what happened said back here.
    const comeSay = (t) => { try { output?.say?.(t, { source: 'come-ask' }); } catch { /* none */ } };
    let pageName = '';      // the speaker's name in a page, which has no `whoState`: read with the people, just before it is needed
    // With no connection it is kept trying, as a board's card is.
    const comeAsk = spokenComeAsk({
      get signedIn() { return !!user && !!profiles.personEventsURL; },
      personId: speaker,
      personName: () => (whoState && whoState.name) || pageName,
      profiles,
      people: async () => { const rows = await profiles.people(speaker() || undefined); pageName = (rows || []).find((x) => x.id === speaker())?.name || ''; return rows; },
      makePersonEvents: (pid, stream) => createEvents({ url: profiles.personEventsURL(pid, stream), user, push }),
    }, { say: comeSay });
    offsShell.push(() => comeAsk.stop());
    offsShell.push(bus.subscribe(COME_ASK_TOPIC, (m) => {
      comeAsk({ name: m?.name || '' }).catch((err) => console.error('kiosk: asking somebody to come', err));
    }));
    // "How far south is San Francisco of Cleveland?" (geo_answer.js): answered aloud, with the map over most of the screen, so what was showing
    // is still there round it and is not stopped. It goes by itself, and every other way anything opened by voice does.
    offsShell.push(bus.subscribe(PICTURE_ASK_TOPIC, async (m) => {
      const text = String(m?.text || '').trim();
      if (!text) return;
      try {
        // Looked up before the map opens over an AI that will be the one to answer. The towns found are kept, so nothing is asked for twice.
        if (typeof m.toAI === 'function' && await noSuchTown(pictureAskFor(text)) && m.toAI()) return;
        const up = voiceOpen.current()?.type === 'ask_picture' ? voiceOpen.rec() : null;
        if (up) voiceOpen.poke();
        const rec = up || await voiceOpen.open('ask_picture', { place: { left: 8, top: 6, width: 84, height: 82 }, quiet: true }).ready;
        await rec?.instance?.impl?.ask?.(text);
      } catch (err) { console.error('kiosk: a question with a picture', err); }
    }));
    offsShell.push(bus.subscribe(INTERCOM_CALLER_END_TOPIC, () => {
      try { intercomCaller?.end('stopped'); } catch (err) { console.error('kiosk: ending the intercom', err); }
      try { bus.publish(INTERCOM_END_TOPIC, { source: 'spoken' }); } catch { /* none */ }
    }));
  } catch (err) { console.error('kiosk: do not disturb', err); }
  // "TELL ME THE WEATHER" (row 2.950, weather_walk.js): its people walk on over whatever is showing, only when asked for.
  try {
    const weatherWalk = createWeatherWalk({ host: kioskEl, bus, output: () => output, row: () => choiceRow().get?.() || {}, place: () => myPlace.get(), calm: askCalm,
      slow: () => { try { return !!readDeviceSignals().cpu?.slow; } catch { return false; } },
      tell: (words) => showMoment({ host: kioskEl, words, glow: 'off', ms: dndEndingMs(settings.get() || {}) }) });
    offsShell.push(bus.subscribe(WEATHER_WALK_TOPIC, (m) => { weatherWalk.ask(m?.show).catch((err) => console.error('kiosk: the weather', err)); }));
    offsShell.push(() => weatherWalk.destroy());
  } catch (err) { console.error('kiosk: the weather', err); }
  if (useDashboard) {
    controlsEl.classList.add('k-plain');
    const on = (topic, fn) => offsShell.push(bus.subscribe(topic, fn));
    on(SHELL_NEXT, () => { nextInPrimary(); });
    on(SHELL_PREV, () => { prevInPrimary(); });
    on(SHELL_PANEL, () => { panelNext(); });
    on(SHELL_MENU, () => { menu.toggle(); });
    on(SHELL_FULLSCREEN, () => { toggleFs(); });
    // (On a real screen the picker gets the plain bar's own "what if nobody answers": it puts itself
    // away with the bar's auto-hide unless somebody keeps touching the screen. An embed's bar stays.)
    on(SHELL_HOME, () => { toggleScreens(); if (!embedded && screensOpen) poke(); });
  on(SHELL_GO_HOME, () => goHomePage());   // row 2.172: a placed bar's ⌂ Home
    on(SHELL_WHO, () => { pressWho(); });    // ruling 34: a placed bar's person button
    on(SHELL_MIRROR, () => { toggleMirrorFull(); });
    on(SHELL_HELP, () => { explainHelp(); });
    on(PLAIN_BAR_SHOW, () => { summonPlainBar(); });
    on(PLAIN_BAR_RING, (p) => { showRing(p); });
    on(PLAIN_BAR_RING_END, () => { hideRing(); });
    // Touching the plain bar keeps it up; letting it be puts a summoned one away again.
    controlsEl.addEventListener('pointerdown', () => { if (plainSummoned) summonPlainBar(); }, { passive: true });
    // THE HOST PAGE'S ACTIONS (Home): whatever said SHELL_HOST, the host's one `press` does it.
    on(SHELL_HOST, (p) => {
      if (!hostPage || typeof hostPage.press !== 'function' || !p?.act) return;
      try { hostPage.press(p.act, p); } catch (err) { console.error('kiosk: host press', err); }
    });
    // The host's state changed (a save finished, a setting cycled): the menu shows its rows' new values.
    if (hostPage && typeof hostPage.subscribe === 'function') {
      try {
        // ...and whether its own controls hold the scan now (Home's edit bar, `host.scan`: syncHostScan).
        const offHost = hostPage.subscribe(() => {
          if (torn) return;
          try { menu.refresh(); } catch { /* not up */ }
          syncHostScan();
        });
        if (typeof offHost === 'function') offsShell.push(offHost);
      } catch (err) { console.error('kiosk: host subscribe', err); }
    }
    // WHETHER THE ONE MENU IS OPEN, told to placed chrome (the gear reads "Close settings" on Home). The
    // menu opens by the gear, by M, by a switch's Menu verb, by a room's door and by the host; watching
    // its one `hidden` attribute catches every one of them without a hook in each.
    const scrimEl = menuHostEl?.querySelector('[data-scrim]');
    const MO = typeof MutationObserver !== 'undefined' ? MutationObserver : null;
    if (scrimEl && MO) {
      let was = !scrimEl.hidden;
      const mo = new MO(() => {
        const now = !scrimEl.hidden;
        if (now === was) return;
        was = now;
        bus.publish(SHELL_STATE, { menuOpen: now });
      });
      mo.observe(scrimEl, { attributes: true, attributeFilter: ['hidden'] });
      offsShell.push(() => mo.disconnect());
    }
  }
  // *** THE SCREEN'S OWN CONTROLS, ANSWERED FOR WHATEVER PRESSES THEM (2026-09-30). *** A room's flower
  // pot, door, bookshelf and dashboard picker publish `system/*` (room_scene.js ROOM_ACTIONS) and wait to
  // hear whether anybody claimed the press -- unclaimed, the room does the nearest honest thing itself
  // (full screen for just that panel, a note saying where settings open). So the kiosk claims what it
  // does, with its own bar's functions, and a switch bound to one of these actions (actions.js
  // SYSTEM_ACTIONS) arrives here the same way. Every path, not only the dashboard's: a room can be a
  // panel on any screen.
  //   fullscreen   the screen, as the bar's ⛶ does
  //   settings     THE menu (opened, never toggled shut: a door that closes the menu is not "open")
  //   modules      the bar, whose panel buttons ARE this screen's modules -- the nearest thing a kiosk
  //                has to "open Modules"; on the dashboard path, the plain bar
  //   dashboards   the screen picker (Home). Not on an embed: it has no other screens, and its last row
  //                navigates the host page away -- left unclaimed there, so the room says so instead.
  const claimed = (p) => { try { p?.claim?.(); } catch { /* a publisher's claim must not stop the press */ } };
  const revealBar = () => { if (useDashboard) summonPlainBar(); else poke(); };
  offsScreen.push(bus.subscribe(SYSTEM_TOPICS.fullscreen, (p) => { claimed(p); toggleFs(); }));
  // "Enter full screen" / "exit full screen" (row 2.806). Said again it does nothing: on and off, not the bar's one key. Leaving
  // with a panel made bigger, and no full screen, takes the panel back down, as the same words always did.
  offsScreen.push(bus.subscribe(FULL_SCREEN_TOPIC, (p) => {
    claimed(p);
    const kind = fullscreenKind(fsOpts());
    if (p?.on === true) {
      if (kind === 'none') enterFullscreen(root, { whole: true }).then((r) => { if (!torn && !r.ok) sayNote(r.reason === 'unsupported' ? 'This browser has no full screen.' : 'This browser needs a press for full screen. Use the full-screen button.'); });
    } else if (kind === 'none' || (promotedScreen && fsByPromote)) demotePanel(); else toggleFs();
  }));
  // "Switch this panel to weather" (row 2.806): the panel picked now, or the module opened over the dashboard, in its own place.
  offsScreen.push(bus.subscribe(SPEECH_SWITCH_TOPIC, (p) => {
    if (torn || !p?.module) return;
    const over = voiceOpen.current();
    if (over) { voiceOpen.open(p.module, { place: over.place }); return; }
    const rec = panelSubject() || menuPanelRecs()[0];
    if (rec) bus.publish(PLACE_MODULE_TOPIC, { id: rec.id, type: p.module, from: 'voice' });
  }));
  // (row 2.913) "Make the cursor bigger", said or on a switch: it shows, whatever moves it, and is half as big again. FOR a step in
  // steps of 2 px, as the row has: nobody can say a sentence thirty times. AGAINST doubling: 88 to 176 passes the sizes between
  // "easy to find" and "covers what I am pointing at".
  const CURSOR_SAY_STEP = 1.5;
  offsScreen.push(bus.subscribe(CURSOR_TOPICS.look, (p) => {
    const now = Number(cursorNow().size) || CURSOR_DEFAULTS.size;
    const by = p?.size === 'bigger' ? CURSOR_SAY_STEP : p?.size === 'smaller' ? 1 / CURSOR_SAY_STEP : 1;
    const size = Math.max(CURSOR_MIN, Math.min(CURSOR_MAX, Math.round((now * by) / 2) * 2));
    cursorWrite(cursorPick(p?.show ? { show: p.show } : { show: 'always', size }, cursorRows()));
    try { menu.refresh(); } catch { /* no menu yet */ }
    try {
      sayNote(p?.show === 'tracking' ? 'The big cursor is off for a mouse.'
        : by === 1 ? 'The big cursor is on.' : size === now ? 'The cursor is as ' + (by > 1 ? 'big' : 'small') + ' as it goes.' : `The cursor is ${by > 1 ? 'bigger' : 'smaller'}.`);
    } catch { /* a courtesy */ }
  }));
  offsScreen.push(bus.subscribe(SYSTEM_TOPICS.settings, (p) => { claimed(p); if (!menu.isOpen()) menu.open(); if (typeof p?.row === 'string') { try { micPageAlone = !!p.open; if (!p.open || !menu.openRow(p.row)) menu.focusRow(p.row); } catch (err) { console.error('kiosk: settings at a row', err); } finally { micPageAlone = false; } } }));       // `row`: the one to open at; `open`: and its page
  offsScreen.push(bus.subscribe(SYSTEM_TOPICS.modules, (p) => { claimed(p); revealBar(); }));
  // *** THE BAR BY SWITCH (2026-10-02; transport_bar.js `createBarScan` argues the groups and the default). ***
  // `shell/bar-scan` hands THE bar (the placed one when it carries the bar, else this plain one) the switch.
  // It is one more holder of the scan, and it lets go by itself the moment any of the others takes it.
  // Mute, and the sound of each panel, from a placed bar, a switch, the Dial, or said aloud. On every path: a switch bound to Mute did
  // nothing on a screen without a dashboard when these were only listened for on one.
  const theBar = () => (useDashboard && plainBarState === 'off' ? kioskEl.querySelector('.tb-bar') : null) || controlsEl;
  offsScreen.push(bus.subscribe(SHELL_HUSH, (p) => { claimed(p); setMute(!audio?.isMuted?.()); }));
  offsScreen.push(bus.subscribe(SHELL_MUTE_ON, (p) => { claimed(p); setMute(true); }));
  offsScreen.push(bus.subscribe(SHELL_MUTE_OFF, (p) => { claimed(p); setMute(false); }));
  offsScreen.push(bus.subscribe(SHELL_SOUND, (p) => { claimed(p); if (theBar()?.dataset.tabs) { showBarTab('sound'); return; } revealBar(); theBar().querySelector('[data-act="sound"]')?.click(); }));
  offsScreen.push(() => { pinWatch?.disconnect(); plainTabs?.destroy(); soundSection?.destroy(); musicSection?.destroy(); pdfSection?.destroy(); barRow?.destroy(); });
  const barScan = createBarScan({
    bus,
    barRoot: theBar,
    mode: () => barScanModeOf((choiceRow().get?.() || {})[BAR_SCAN_KEY], chooseModeNow()),
    othersHold: () => torn || screensOpen || !!menu?.isOpen?.() || editScanHeld || hostScanHeld || libScanHeld || callScanHeld,
    pause: (on) => { try { runtime?.router?.setPaused?.(!!on); } catch { /* no router yet */ } },
    isPaused: () => { try { return runtime?.router ? !!runtime.router.isPaused() : true; } catch { return true; } },
    show: (on) => { holdBar(!!on); if (!on) foldArrange(true); },   // (row 2.191) the scan let go: arrange folds
    idleMs: () => { try { return editIdleMsFrom(settings.get() || {}); } catch { return 0; } },
  });
  offsScreen.push(() => barScan.destroy());
  pinReady = true; syncPin();             // everything that shows or hides a bar is built: a screen that was pinned comes up with its bar
  barNumbers = createBarNumbers({ barRoot: theBar, showing: barShowing, bindings: toggleBindings, game: gameBarState,
    reveal: () => { if (plainBarState === 'summoned') summonPlainBar(); else showBarByKey(); },       // the bar that is there: a summoned one stays up a while longer
    press: (id, key) => bus.publish(SHELL_GAME_BAR_PRESS, { id, key, from: 'bar-number' }) });
  offsScreen.push(bus.subscribe(BAR_BUTTON_TOPIC, (p) => { claimed(p); barNumbers.pressNumber(p?.n); }));
  offsScreen.push(bus.subscribe(BAR_TURN_TOPIC, (p) => { claimed(p); barNumbers.turn(); }));
  offsScreen.push(() => barNumbers.destroy());
  // "Switch module" (2026-10-02): the bar's button (both bars), a bound switch and "switch module" said
  // aloud all arrive here (shell_verbs.js SHELL_SWITCH_MODULE is the same topic). Every path.
  offsScreen.push(bus.subscribe(SWITCH_MODULE_TOPIC, (p) => { claimed(p); openSwitch(null, p); }));
  offsScreen.push(bus.subscribe(NOTIFY_SPACE_TOPIC, (p) => { claimed(p); setNotifySpace(p && p.id ? p.id : null).catch?.((err) => console.error('kiosk: notifications space', err)); }));
  offsScreen.push(bus.subscribe(QUICK_SWAP_TOPIC, (p) => { claimed(p); quickSwap(p && p.id ? p.id : null).catch?.((err) => console.error('kiosk: quick swap', err)); }));
  // Save (row 2.109): a placed bar's button says this; the plain bar's calls saveDashboard itself.
  offsScreen.push(bus.subscribe(SHELL_SAVE, (p) => { claimed(p); saveDashboard(); }));
  // THE AI'S place / swap (library.js LIBRARY_AI_ACTIONS): which panels are here, answered at once, and "that
  // panel becomes that module" -- through the library in its place, so the game's lock is asked as for a
  // press. A host page with its own switch (Home) is handed the request as `place`.
  offsScreen.push(bus.subscribe(PANEL_LIST_TOPIC, (p) => {
    try { p?.reply?.(menuPanelRecs().map((r) => ({ id: r.id, type: r.type, title: r.title || r.type }))); }
    catch (err) { console.error('kiosk: panel list', err); }
  }));
  offsScreen.push(bus.subscribe(PLACE_MODULE_TOPIC, (p) => {
    if (!p || typeof p.id !== 'string' || typeof p.type !== 'string' || torn) return;
    claimed(p);
    if (hostSwitch()) {
      try { hostPage.press('place', { id: p.id, type: p.type, from: p.from || 'place' }); } catch (err) { console.error('kiosk: host place', err); }
      return;
    }
    openLibraryAt(p.id, { focus: p.type, autoPlace: true }).catch((err) => console.error('kiosk: place', err));
  }));
  // 2026-10-02: Pause / Play (both bars, a bound switch), and making a panel bigger / smaller (the corner,
  // the menu's row, a bound switch, "make it bigger" / "make it smaller"). Every path.
  offsScreen.push(bus.subscribe(SHELL_PLAY_PAUSE, (p) => { claimed(p); playPauseSelected(p && p.id ? p.id : null); }));
  offsScreen.push(bus.subscribe(SHELL_PROMOTE, (p) => { claimed(p); promotePanel(p && p.id ? p.id : null); }));
  offsScreen.push(bus.subscribe(SHELL_DEMOTE, (p) => { claimed(p); demotePanel(); }));
  // Previous page / Next page from a placed bar (row 2.190).
  offsScreen.push(bus.subscribe(SHELL_PAGE_NEXT, (p) => { claimed(p); turnPagePanel(1); }));
  offsScreen.push(bus.subscribe(SHELL_PAGE_PREV, (p) => { claimed(p); turnPagePanel(-1); }));
  // Shuffle, and what it keeps the same, from a placed bar, a switch, or the voice (row 2.714).
  offsScreen.push(bus.subscribe(SHELL_SHUFFLE, (p) => { claimed(p); shufflePress(Number.isInteger(p?.n) ? p.n : null); }));
  offsScreen.push(bus.subscribe(SHELL_SHUFFLE_CHANGED, () => { try { syncPlayPause(); } catch { /* not drawn yet */ } }));
  // Stop, Rewind and Fast forward from a placed bar (2026-11-08); and the bars follow what Music says about itself, whichever
  // way it changed (the panel's own buttons, voice, a song ending).
  offsScreen.push(bus.subscribe(SHELL_MEDIA_STOP, (p) => { claimed(p); mediaPress('stop'); }));
  offsScreen.push(bus.subscribe(SHELL_MEDIA_REWIND, (p) => { claimed(p); mediaPress('rewind'); }));
  offsScreen.push(bus.subscribe(SHELL_MEDIA_FORWARD, (p) => { claimed(p); mediaPress('forward'); }));
  offsScreen.push(bus.subscribe(SHELL_MEDIA_TRACK_PREV, (p) => { claimed(p); mediaPress('track-prev'); }));
  offsScreen.push(bus.subscribe(SHELL_MEDIA_TRACK_NEXT, (p) => { claimed(p); mediaPress('track-next'); }));
  // A game's own buttons on the placed bar (row 2.718): they changed, one was pressed, the bar shows them or stopped.
  offsScreen.push(bus.subscribe(SHELL_GAME_BAR_CHANGED, () => { tellGameBar(); syncOwnVerbs(); }));
  offsScreen.push(bus.subscribe(SHELL_GAME_BAR_PRESS, (p) => {
    claimed(p);
    // `near`: only somebody at the screen may press it (it opens a microphone or a camera, or answers a call). What brings a press here from
    // another screen says `far`, and is refused.
    if (p?.far && [gameBarState(), pickedBarState()].some((s) => s?.id === p.id && s.items.some((it) => it.key === p.key && it.near))) return;
    if (p?.key === BAR_BACK_KEY) { if (voiceOpen.current()?.id === p.id) voiceOpen.close('page'); return; }
    if (p?.key === BAR_SETTINGS_KEY) { menu.toggle(); return; }
    if (p?.key === BAR_FULL_KEY) { toggleFs(); return; }
    // One that opens the bar's row: on the bar it was pressed on, or the one that is up. Not from another screen, which could not see it.
    const own = p?.id ? pickedBarState() : null, opens = own?.id === p?.id ? own?.items.find((it) => it.key === p.key && it.row) : null;
    if (opens && barPanelImpl(p.id)?.barRow) {
      if (p.far) return;
      if (p.from === 'kiosk' || (p.from !== 'transport_bar' && !placedBarEl())) barRow?.toggle(p.id, opens);
      else bus.publish(SHELL_STATE, { barRow: { id: p.id, item: opens } });
      return;
    }
    if (p?.id && p.key) { try { barPanelImpl(p.id)?.barPress?.(p.key); } catch (err) { console.error('kiosk: game bar press', err); } }
  }));
  offsScreen.push(bus.subscribe(SHELL_GAME_BAR_SHOWN, (p) => gameBarShown(p?.id || null)));
  for (const t of ['music/now', 'music/controls-changed']) {
    offsScreen.push(bus.subscribe(t, () => { try { syncPlayPause(); } catch { /* not drawn yet */ } }));
  }
  // A spoken or switched pause / play reached the selected panel through the router: the button follows.
  const notePause = (verb) => () => {
    // Only when the verb went to the PANEL: with the menu open when it arrived, the router held it.
    if (menuOpenAtVerb) return;
    const rec = panelSubject();
    if (!canPausePanel(rec)) return;
    if (verb === 'pause') pausedPanels.add(rec.id); else pausedPanels.delete(rec.id);
    syncPlayPause();
  };
  offsScreen.push(bus.subscribe(verbTopic('pause'), notePause('pause')));
  offsScreen.push(bus.subscribe(verbTopic('play'), notePause('play')));
  // A game says whether it is playing (game_start.js: it waits for Start, the demo, its own pause): the
  // button follows the game, not the last press.
  offsScreen.push(bus.subscribe(PLAY_STATE_TOPIC, (p) => {
    if (!p || !p.id) return;
    // `rest` (game_start.js createPlayWatch): nobody has pressed it for a while, or the sitting ended. Not paused:
    // the button stays as it was (a "Play" on a game that is not paused would do nothing).
    if (!p.playing && p.rest) return;
    if (p.playing) pausedPanels.delete(p.id); else pausedPanels.add(p.id);
    syncPlayPause();
  }));
  // A live call's controls, as the call panel reports them: the plain bar draws them, the menu offers them.
  offsScreen.push(bus.subscribe(CALL_CONTROLS_TOPIC, (s) => {
    callState = s && s.live ? { ...s } : null;
    try { syncSceneBehind(); } catch { /* before the theme exists */ }
    drawPlainCallControls();
    if (callState) poke();
    try { if (menu.isOpen()) menu.refresh(); } catch { /* not up */ }
    refreshViews();
  }));
  if (!embedded) {
    offsScreen.push(bus.subscribe(SYSTEM_TOPICS.dashboards, (p) => { claimed(p); poke(); toggleScreens(true); }));
  }
  // Row 2.38: the edit view (open / close) and the map (open / close) -- see openEditView above. The map
  // is not offered on an embed: it has no other dashboards to show or go to.
  offsScreen.push(bus.subscribe(SYSTEM_TOPICS.edit, (p) => { claimed(p); toggleEditView(); }));
  // *** THE ✎ CORNER OPENS THE ONE EDITOR ON ITS PANEL (row 2.145; Mike, 2026-11-02: "The put back button worked. It seems
  // like this is what the edit button next to the promote button is for. I should be able to get to this editor by
  // pressing that button."). *** The corner says "edit this panel" on the bus (arrangement.js, `from: 'corner'`), and
  // edit mode starts on it as before; where the one editor exists (this screen's own dashboards: not a dashboard
  // module's own path, which has its windows, and not an embed, which has Home's edit bar) the editor opens too, and
  // since its chosen row follows edit mode, it opens on that panel. A press that turns editing OFF only does that.
  // At every menu level: the corner is a deliberate press on one panel, not a stop on the menu's switch walk.
  offsScreen.push(bus.subscribe(EDIT_PANEL_TOPIC, (p) => {
    // (row 2.184) 'board': an AAC board's "Edit this board" / "Make a new board", which open the one editor the same way.
    if (!p || (p.from !== 'corner' && p.from !== 'board') || !p.id || p.on === false || embedded || dash?.impl?.edit) return;
    const ed = editorNow();
    if (ed && ed.kind === SCENE_EDITOR_KIND) return;     // already open: edit mode's own change moves its choice
    setTimeout(() => {
      if (torn) return;
      // The corner's press toggled edit mode ON (arrangement.js); if it toggled it off, it was a "stop" press.
      let on = false;
      try { on = arr?.editing?.()?.id === p.id; } catch { on = false; }
      if (!on) return;
      try { openEditView(SCENE_EDITOR_KIND); } catch (err) { console.error('kiosk: the corner and the editor', err); }
      try { arr?.editPanel?.(p.id, true); } catch { /* the editor shows the dashboard */ }
    }, 0);
  }));
  if (!embedded) {
    offsScreen.push(bus.subscribe(SYSTEM_TOPICS.map, (p) => { claimed(p); if (mapWin) closeMap(); else openMap(); }));
  }
  // Row 2.37: a room's book or window opens ONE module by type (room_scene.js MODULE_TOPIC) -- claimed only
  // when this screen has it, so an unclaimed press lets the room say so instead of doing nothing.
  offsScreen.push(bus.subscribe('system/module', (p) => {
    const type = p?.module;
    if (!type) return;
    if (!(arr.profile()?.modules || []).some((m) => m.type === type)) {
      // *** A BOOK WHOSE MODULE IS NOT ON THIS DASHBOARD OPENS IT OVER THE ROOM (row 2.187; Mike, 2026-11-02: "It lets me
      // put modules in the bookcase in that room and then says those modules aren't part of the dashboard when I click on
      // it." He likes the bookshelf; a book opens its module "over the module"). *** Weighed, as chat asked, against adding
      // the module to the dashboard when the book is placed: FOR adding, the book then always "works" the old way. AGAINST,
      // and it decides it: a shelf of twenty books would add twenty panels, and taking a book off would have to remove one
      // somebody may have arranged since. So the book is a shortcut: its module opens in the box the room is in, through
      // the same opener a module asked for by voice uses (voice_open.js) -- nothing added, nothing saved, every way back
      // that one has (Back, Smaller, Escape, "go back", and by itself once quiet). Promote (the bar's Bigger) is the way to
      // the whole screen, as it is for anything. A room NOT on a screen (the Modules page) still says what to add.
      if (p.source !== 'room' || embedded) return;
      // (row 2.187) "In the room's place", when the room is a panel that can be switched (BOOKS_OPEN_FIELD argues it).
      let how = 'over';
      try { how = (settings.get() || {}).booksOpen === 'here' ? 'here' : 'over'; } catch { how = 'over'; }
      if (how === 'here') {
        const rec = roomPanelOf(type);
        if (rec && !lockedNow(rec.id)) {
          claimed(p);
          Promise.resolve(doSwitch(rec.id, type)).catch((err) => console.error('kiosk: a book, in its place', err));
          return;
        }
      }
      const place = roomBoxOf(type);
      try {
        const r = voiceOpen.open(type, { place: place || 'full' });
        if (r && r.ok !== false) claimed(p);
      } catch (err) { console.error('kiosk: a book', err); }
      return;
    }
    claimed(p);
    Promise.resolve(showModule(type)).catch((err) => console.error('kiosk: open module', err));
  }));
  /** The dashboard panel holding the room whose book for `type` was pressed, or null (a room that is the backdrop). */
  function roomPanelOf(type) {
    try {
      const book = [...kioskEl.querySelectorAll('[data-book]')].find((b) => b.dataset.book === type && b.isConnected);
      const box = book?.closest('.k-cell, .k-pcell') || null;
      if (!box) return null;
      return menuPanelRecs().find((r) => r.el && box.contains(r.el) && r.id !== ROOM_PANEL_ID) || null;
    } catch { return null; }
  }
  /** The box (percent of the screen) of the room whose book for `type` was pressed: its panel's box, else the room's own. */
  function roomBoxOf(type) {
    try {
      const book = [...kioskEl.querySelectorAll('[data-book]')].find((b) => b.dataset.book === type && b.isConnected);
      const box = book?.closest('.k-cell, .k-pcell, .k-stage, .k-room') || null;
      if (!box) return null;
      const r = box.getBoundingClientRect(), k = kioskEl.getBoundingClientRect();
      if (!(k.width > 0 && k.height > 0 && r.width > 0 && r.height > 0)) return null;
      // A room that fills the screen opens the module full screen (the dashboard's own room is the whole screen).
      if (r.width / k.width > 0.95 && r.height / k.height > 0.95) return 'full';
      return { left: ((r.left - k.left) / k.width) * 100, top: ((r.top - k.top) / k.height) * 100,
        width: (r.width / k.width) * 100, height: (r.height / k.height) * 100 };
    } catch { return null; }
  }
  // ...and which modules this screen has, for a library's books (room_scene.js MODULE_LIST_TOPIC).
  offsScreen.push(bus.subscribe('system/module-list', (p) => {
    claimed(p);
    try { p?.reply?.((arr.profile()?.modules || []).map((m) => m.type)); } catch { /* a room's reply must not stop the screen */ }
  }));
  // A phone joined or left (phone_mic.js): an amplifier set to play "a phone" follows it.
  offsScreen.push(bus.subscribe(PHONE_MIC_TOPIC, () => {
    try { amplifier?.sourceChanged?.()?.catch?.((err) => console.error('kiosk: amplify', err)); }
    catch (err) { console.error('kiosk: amplify', err); }
    // ...and a ranked recogniser listening to "a phone when one is joined" (row 2.46, two ears).
    try { speechRec?.sourcesChanged?.(); } catch (err) { console.error('kiosk: speech ears', err); }
  }));
  // Subtitles' scroll back, from a switch bound to either action (row 2.47).
  offsScreen.push(bus.subscribe(SUBTITLES_EARLIER_TOPIC, (p) => { claimed(p); try { subtitles?.earlier(); } catch { /* none */ } }));
  offsScreen.push(bus.subscribe(SUBTITLES_LATEST_TOPIC, (p) => { claimed(p); try { subtitles?.latest(); } catch { /* none */ } }));

  // ---- LOCK THIS SCREEN (2026-10-05; screen_lock.js has Mike's ask and every argument) ---------------------------
  // The chord (or a switch bound to `system/screen-lock`) toggles it; with a PIN set, unlocking opens the PIN strip.
  // Locking puts nothing away (narrowed 2026-10-05: editing, the map and Switch module stay usable while locked) except
  // a password box somebody was typing in. The guards refuse what leaves the page; the chip says "Unlocked" while somebody
  // has unlocked it; the bus hears every change (LOCK_STATE_TOPIC), and so does a helper on this computer when the
  // launcher named one (`?lockHelper=`, loopback only: the Pi's half, in the report's plan).
  // ONE SENTENCE EVERY 10 SECONDS AT MOST (hard-coded): a refused key pressed twice, or held, says so once.
  const LOCK_SAY_EVERY_MS = 10 * 1000;
  let lockGuards = null, lockChip = null, lockReporter = null, lockSaidAt = 0;
  // "Test the microphones" (2026-10-26, notes CW/CX): every microphone with a live level; "Use this one" sets the row.
  let micTester = null;
  let speakerTester = null;
  async function openSpeakerChooser() {
    try { speakerTester?.close(); } catch { /* gone */ }
    try { await refreshOutputs(); } catch { /* the last list */ }
    try { menuView()?.close?.(); } catch { /* no menu */ }
    speakerTester = openSpeakerTester(document.body, { list: knownOutputs(), current: { ...(settings.get() || {}) },
      onPick: (key, value) => { try { settings.set({ [key]: value }); } catch (err) { console.error('kiosk: speaker', err); } } });
    return speakerTester;
  }
  const wakeSpeech = () => { if (speechStatus === 'no-mic') { try { speechRec?.reopenMic?.(); } catch (err) { console.error('kiosk: speech microphone', err); } } };
  function pickMic(value) {
    rememberMic(value);
    try { if (!embedded) settings.set({ [MIC_KEY]: value }); } catch (err) { console.error('kiosk: microphone', err); }
    micOwner.choose().catch((err) => console.error('kiosk: choose a microphone', err)).then(wakeSpeech);
  }
  async function openMicChooser() {
    try { micTester?.close(); } catch { /* gone */ }
    // Voice settings can name a microphone for spoken commands alone: said here, so "all use it" is not a wrong promise.
    const vr = menuPersonRow() || {};
    const own = ['chosen', 'both'].includes(vr.speechMic) && vr.speechMicName && speechSwitchFrom(vr).engine !== 'browser';
    try { menuView()?.close?.(); } catch { /* no menu */ }
    micTester = openMicTester(document.body, {
      ask: async () => { const got = await askForMics({ list: () => micOwner.list() }); if (!got.error) wakeSpeech(); return got; },
      current: micValue(),
      also: own ? `Spoken commands also have a microphone of their own in Settings, Voice: “${vr.speechMicName}”.` : '',
      voice: embedded && !realRow ? null : {
        line: () => { const l = speechStatus === 'off' ? '' : voiceStatusItem()?.label; return l ? `${l[0].toLowerCase()}${l.slice(1)}` : 'off (turn them on in Settings, Voice)'; },
        onHeard: (f) => { heardFns.add(f); return () => heardFns.delete(f); } },
      open: (id) => micOwner.acquire(`mic-test-${id}`, null, id),
      close: (id) => { try { micOwner.release(`mic-test-${id}`); } catch { /* gone */ } },
      onPick: pickMic,
    });
    return micTester;
  }
  function toggleScreenLock() {
    if (!screenLock || torn) return;
    screenLock.toggle({ by: 'chord' })
      .then((r) => { if (r && r.reason === 'pin' && !torn) openPinStrip('unlock'); })
      .catch((err) => console.error('kiosk: lock', err));
  }
  if (screenLock) {
    ensureLockCss(document);
    const BLOCKED_WORDS = { link: 'opening another page', window: 'opening another page', file: 'opening the computer’s files',
      menu: 'the browser’s own menu', drag: 'dragging things off the screen', key: 'leaving it',
      secret: 'typing a key or password' };
    lockGuards = attachLockGuards({
      scope: root, isLocked: screenLocked,
      isFullscreen: () => { try { return !!fullscreenElement(); } catch { return false; } },
      onBlocked: (what) => {
        const t = Date.now();
        if (t - lockSaidAt < LOCK_SAY_EVERY_MS) return;
        lockSaidAt = t;
        lockRefuses(BLOCKED_WORDS[what] || 'leaving it');
      },
    });
    lockChip = mountLockChip(kioskEl);
    const helperUrl = lockHelperFrom({ storage });
    lockReporter = helperUrl ? createLockReporter({ url: helperUrl }) : null;
    // "All sound plays on": the same helper, the same rule (loopback, named by the launcher).
    if (helperUrl && !embedded) {
      const audioUrl = audioHelperUrl(helperUrl);
      if (audioUrl) {
        systemAudio = createSystemAudio({ url: audioUrl });
        readSystemAudio();
        offsScreen.push(watchOutputs(() => { readSystemAudio(); }));
      }
      const deskUrl = desktopHelperUrl(helperUrl);
      if (deskUrl) {
        desktopExit = createDesktopExit({ url: deskUrl });
        desktopExit.can().then((ok) => { if (torn) return; desktopReady = ok; try { menu.refresh(); } catch { /* not up yet */ } });
      }
      const fsUrl = fullscreenHelperUrl(helperUrl);
      if (fsUrl) {
        fsHelper = createFullscreenHelper({ url: fsUrl });
        // An older helper says 404: `way` is null, and the browser's own full screen is left by F11, as before.
        fsHelper.way().then((w) => { if (torn) return; fsBrowserFull = !!w; tellGameBar(); try { menu.refresh(); } catch { /* not up yet */ } });
      }
    }
    // A password box somebody is in when it locks is put down (the guards refuse it from then on).
    const closeForLock = () => {
      try {
        const a = document.activeElement;
        if (a && a.matches?.('input[type="password"]') && !a.closest?.('[data-pin-strip]')) a.blur();
      } catch { /* nothing focused */ }
    };
    const syncLock = (s, boot = false) => {
      const locked = screenLocked();
      if (locked) kioskEl.dataset.screenLocked = ''; else delete kioskEl.dataset.screenLocked;
      try { lockGuards.sync(); } catch (err) { console.error('kiosk: lock guards', err); }
      paintWhoBar();   // the person button is not on a locked screen (LOCK_PAGE_DROPS)
      if (screenLock.staysOut()) lockChip.show(`Unlocked — ${chordWords(lockControlNow())} to lock`); else lockChip.hide();
      if (!boot) {
        if (locked) closeForLock();
        try { if (menu.isOpen()) menu.refresh(); else refreshViews(); } catch { /* not up */ }
        try { if (screensOpen) drawScreens(); } catch { /* not up */ }
      }
      try { bus.publish(LOCK_STATE_TOPIC, { ...screenLock.get(), by: s?.by || 'boot' }); } catch (err) { console.error('kiosk: lock state', err); }
      lockReporter?.report(screenLock.get());
    };
    offsScreen.push(screenLock.subscribe((s) => { if (!torn) syncLock(s); }));
    offsScreen.push(bus.subscribe(SCREEN_LOCK_TOPIC, (p) => { claimed(p); toggleScreenLock(); }));
    offsScreen.push(() => {
      for (const x of [lockGuards, lockChip, lockReporter, pinStrip]) { try { x?.destroy(); } catch { /* gone */ } }
      try { screenLock.destroy(); } catch { /* gone */ }
    });
    syncLock(null, true);
  }

  // ---- PICKING UP A NEW VERSION (2026-10-04; version_watch.js has the finding and every argument) ---------
  // The bench soak found a screen one deploy behind after 41 hours: nothing reloads it. The watch polls the
  // server's version and, when it changes, reloads through the SAME seam the 09-12 watch uses (`reloadPage`:
  // `location.reload()`, which keeps this URL -- the same screen, the same dashboard, the device key in it), once
  // per version, only when `versionHold()` says nothing would be lost, preferably between two photos or videos.
  // Not on an embed: a preview on somebody else's page must never reload that page.
  // What the bus tells this screen, kept for the hold list. Each is the panel's own report, not a guess:
  const vPlaying = new Map();      // panel id -> 'game' | 'slideshow' | 'video', while it says it is playing
  const vGrammars = new Map();     // key -> { instanceId, dictation }: a question waiting, a dictation window
  let vRecording = false;          // an utterance heard and not yet saved, or a reading phrase armed
  let vRingingAt = null;           // a Call panel ringing (its CALL_INCOMING), until its CALL_ENDED
  let versionWatch = null;
  // THE APP ON A PHONE, COME BACK TO (2026-12-25: a fix was live and the app still showed the page from before it). An installed
  // app is not closed, only put away, so its page can be days old, with no reload button in sight. Coming back to it is the
  // moment a browser tab would be opened afresh: it asks then, and picks a new version up under the same hold list as any
  // screen. Not a screen in a browser (a bedside kiosk never leaves its page), and not where somebody chose No.
  let appBack = false;
  const appAtBoot = typeof window !== 'undefined' && isStandalone(window);   // full screen since then reads as another display mode
  if (!embedded && versionWatchOpts !== false) {
    const vo = versionWatchOpts || {};
    const inputQuietMs = Number.isFinite(vo.inputQuietMs) ? vo.inputQuietMs : INPUT_QUIET_MS;
    offsScreen.push(bus.subscribe(PLAY_STATE_TOPIC, (p) => {
      if (!p || !p.id) return;
      if (p.playing) vPlaying.set(p.id, playKindOf(p)); else vPlaying.delete(p.id);
    }));
    offsScreen.push(bus.subscribe(CALL_INCOMING, () => { vRingingAt = Date.now(); }));
    offsScreen.push(bus.subscribe(CALL_ENDED, () => { vRingingAt = null; }));
    offsScreen.push(bus.subscribe(VOICE_RECORDING_TOPIC, (s) => {
      vRecording = !!(s && ((Number(s.pending) || 0) > 0 || s.prompt));
    }));
    offsScreen.push(bus.subscribe(SPEECH_GRAMMAR_TOPIC, (p) => {
      if (!p || typeof p !== 'object') return;
      const key = p.instanceId ? `#${p.instanceId}` : `@${p.source || ''}`;
      const words = Array.isArray(p.words) ? p.words.filter(Boolean) : [];
      if (p.open !== false && (words.length > 0 || p.dictation === true)) {
        vGrammars.set(key, { instanceId: p.instanceId || null, dictation: p.dictation === true });
      } else vGrammars.delete(key);
    }));
    // ONLY WHAT IS STILL ON THE SCREEN COUNTS. A game switched away while it was playing never says it stopped;
    // left in, it would hold every reload forever. A report with no panel id (a source-wide grammar) counts.
    const onScreenIds = () => { try { return new Set(menuPanelRecs().map((r) => r.id)); } catch { return new Set(); } };
    const playingKinds = () => {
      const ids = onScreenIds();
      return [...vPlaying].filter(([id]) => ids.has(id)).map(([, kind]) => kind);
    };
    // A ring that never said it ended (a Call panel taken off mid-ring) stops counting after the caller's own
    // give-up time (call_notice.js NOTICE_RING_MS) and a margin, not never.
    const ringing = () => vRingingAt !== null && Date.now() - vRingingAt < NOTICE_RING_MS + 30 * 1000;
    const versionHold = () => {
      if (torn) return 'gone';
      // (2026-10-05, screen_lock.js: somebody unlocked this screen to use it for something else -- stay out of it.)
      if (screenLock?.staysOut()) return 'unlocked';
      try { if (callTransport?.isLive?.() || callView || callNotice?.showing?.() || ringing()) return 'call'; } catch { return 'call'; }
      try { if ((intercomRx?.sessions?.() || []).length > 0) return 'intercom'; } catch { /* none */ }
      try { if ((checkInRx?.sessions?.() || []).length > 0) return 'checkin'; } catch { /* none */ }   // a quiet check-in
      if (playingKinds().includes('game')) return 'game';
      try { if (menu?.isOpen?.() || screensOpen) return 'menu'; } catch { /* not built */ }
      try { if (editorNow() || mapWin || arr.editing?.()) return 'edit'; } catch { /* not built */ }
      if (libOpen) return 'library';
      if (vRecording) return 'recording';
      {
        const ids = onScreenIds();
        // (2026-10-07, game_start.js createPlayWatch) A GAME'S question waiting for a spoken answer is the game's own
        // hold: 'game' above, while somebody is playing it. Counted here as well, an answer game left open (its grammar
        // stays open while a question waits) held every reload for ever. A dictation window still holds by itself.
        const open = [...vGrammars.values()].filter((g) => (!g.instanceId || ids.has(g.instanceId))
          && (g.dictation || !g.instanceId));
        if (open.length) return 'dictation';
      }
      try { if (drive?.presence?.().drivers > 0) return 'helping'; } catch { /* no socket */ }
      if (inputQuietMs > 0) {
        try {
          const last = runtime?.recentActivity?.().slice(-1)[0];
          if (last?.at && Date.now() - last.at < inputQuietMs) return 'input';
        } catch { /* no runtime */ }
      }
      return null;
    };
    // (seasons) The same hold list decides when the date may change the look (see `seasonCalm` at the sky).
    seasonCalm = versionHold;
    const quietKindNow = () => {
      const kinds = playingKinds();
      return kinds.includes('video') ? 'video' : (kinds.includes('slideshow') ? 'slideshow' : null);
    };
    // THE RELOAD BUTTON (Mike, 2026-12-31): a Pi has no keyboard, so a new version is a press away on every dashboard, whether or not it
    // picks versions up by itself. Pressed, it goes now: the person at the screen decided, so none of the holds above apply.
    // It comes back to the same dashboard, with the module opened over it, the panel made bigger, and full screen (below the first mount).
    const reloadNow = (more = null) => {
      if (torn) return;
      let over = null, bigger = null;
      try { const c = voiceOpen.current(); if (c) over = { type: c.type, place: c.place }; } catch { /* nothing open */ }
      try { bigger = promotedScreen || arr.promotedId?.() || null; } catch { /* none */ }
      markKeepPlace(session, { boot: bootProfileId, id: profileId, over, bigger, screen: !!promotedScreen, full: fullscreenKind(fsOpts()) === 'page', shuffle: more?.shuffle === true });
      reloadPage();
    };
    // RELOAD ALL WHEN IDLE (screen_idle.js argues it). Music is asked of the panel that plays it: a song on another device is not on `audio`.
    let musicNow = null, soundFree = false;
    soundNeedsNoPress().then((ok) => { soundFree = ok; });
    const musicOn = () => !!(musicNow?.playing && !musicNow.paused) || (audio.sounding().size > 0 && quietKindNow() !== 'video');
    const screenIdle = createScreenIdle({ hold: versionHold, music: musicOn });
    // What the account chose about screens updating by themselves, as last heard ({} until then: nothing by itself).
    let account = {};
    const askReload = vo.siteReload || (async (method, path = '', body = null) => {
      const r = await fetch(`${RELOAD_ALL_URL}${path}`, { method, cache: 'no-store', headers: { ...authHeaders(user), ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}) });
      if (!r.ok) throw new Error(`reload all: ${r.status}`);
      return r.json();
    });
    const heardAccount = (a) => { if (a && typeof a === 'object') account = { ...account, ...a }; return a; };
    const myId = browserId(typeof localStorage !== 'undefined' ? localStorage : null);
    // "Here, on this version", once this page knows it; and "heard the press, somebody is using me". Nobody waits for either.
    const sayHere = (waiting, wait = '') => {
      const version = versionWatch?.state().known;
      if (torn || !version || vo.askReload) return;
      askReload('POST', '/here', { id: myId, name: browserName(navigator.userAgent), version, waiting, wait }).then(heardAccount).catch(() => {});
    };
    const myTurn = async (night) => (vo.askReload ? true : (await askReload('POST', '/turn', { id: myId, night })).go === true);
    const nightly = () => nightNow({ ...account, choice: pickUpChoiceOf(settings.get() || {}) }, vo.clock ? vo.clock() : new Date());
    // A QUESTION WAITING FOR SOMEBODY is not reloaded away, by a press on another screen either.
    // Not the list of what was missed, which can sit there for days.
    const asking = () => {
      try {
        return (dndHost?.status() || []).some((x) => x.phase === 'warning' || x.phase === 'asking')
          || [...kioskEl.querySelectorAll('.notify-live:not(.notify-missed) button')].some((b) => b.getClientRects().length > 0);
      } catch { return true; }
    };
    // AT NIGHT, WITH NOBODY THERE TO SEE IT GO WRONG, also never: a screen that shows a talking board (in use or not: it may be somebody's
    // voice), or while do not disturb is on or being asked about.
    const nightHold = () => {
      if (musicOn()) return 'music';
      if (asking()) return 'question';
      try { if ((dndHost?.status() || []).some((x) => x.phase && x.phase !== 'off')) return 'do not disturb'; } catch { return 'do not disturb'; }
      try { if (menuPanelRecs().some((r) => r.type === 'board') || voiceOpen.current()?.type === 'board' || kioskEl.querySelector('.ab-surface')) return 'talking board'; } catch { return 'talking board'; }
      return null;
    };
    // What it waits for, for the list on the Devices page: said when it changes, not at every look.
    let saidWait = null;
    const waitingFor = () => (!screenIdle.now().idle || asking() ? 'use' : musicOn() || quietKindNow() === 'video' ? 'playing' : 'turn');
    const sayWait = ({ again = false } = {}) => { const w = waitingFor(); if (again || w !== saidWait) { saidWait = w; sayHere(true, w); } };
    // It says which screen it is as it asks, so that the site can tell one that stopped asking (crashed, off) from one that waits.
    const reloadAll = createReloadAll({ ask: vo.askReload || (() => askReload('GET', `?id=${encodeURIComponent(myId || 'none')}`).then(heardAccount)), turn: () => myTurn(false),
      onPending: (is) => { saidWait = null; if (is) sayWait(); }, onWait: sayWait, sign: screenIdle, between: ({ force = false } = {}) => (force || quietKindNow() !== 'video') && !asking(),
      skipOk: () => soundFree && !!musicNow?.shuffle, act: ({ skip }) => reloadNow({ shuffle: skip }),
      ...(vo.pollMs != null ? { pollMs: vo.pollMs } : {}), ...(vo.checkMs != null ? { checkMs: vo.checkMs } : {}) });
    const everyScreen = async () => {
      await (vo.pressReload ? vo.pressReload() : askReload('POST'));
      reloadAll.look();
      return 'Each screen reloads once nobody is using it and its music stops';
    };
    offsScreen.push(bus.subscribe(MUSIC_NOW_TOPIC, (n) => { const was = musicNow; musicNow = n || null; if (was?.playing && (!n?.playing || n.paused)) reloadAll.check(); }));
    offsScreen.push(bus.subscribe('music/track-next', () => { reloadAll.skipped(); }));
    offsScreen.push(bus.subscribe(RELOAD_ALL_TOPIC, (p) => { try { p?.claim?.(); } catch { /* its own */ } everyScreen().then(sayNote, () => sayNote('That did not reach the site. Try again.')); }));
    if (push) offsScreen.push(push.subscribe(RELOAD_ALL_URL, () => { reloadAll.look(); }));
    offsScreen.push(() => reloadAll.destroy());
    reloadAll.start();
    const reloadChip = mountReloadChip({ host: kioskEl, big: true, reload: () => reloadNow(), all: everyScreen, above: () => barOver(kioskEl, kioskEl.getBoundingClientRect()) });
    let newer = null, saidHere = false;
    const paintChip = () => { if (newer && (settings.get() || {})[RELOAD_CHIP_FIELD.key] !== false) reloadChip.show(newer); else reloadChip.hide(); };
    offsScreen.push(() => reloadChip.destroy());
    offsScreen.push(bus.subscribe(SCREEN_RELOAD_TOPIC, () => reloadNow()));
    try { const off = settings.subscribe?.(paintChip); if (typeof off === 'function') offsScreen.push(off); } catch { /* read at the next version */ }
    try {
      versionWatch = createVersionWatch({
        tell: (v) => { newer = v; paintChip(); },
        fetchVersion: vo.fetchVersion || (() => fetchSiteVersion()),
        enabled: () => !torn && (appBack || pickUpVersionsOf(settings.get() || {}) || nightly()),
        // By itself at night, it waits for more (`nightHold`), and for its turn.
        hold: () => versionHold() || (!appBack && !pickUpVersionsOf(settings.get() || {}) ? nightHold() : null),
        turn: async () => (appBack || pickUpVersionsOf(settings.get() || {}) ? true : myTurn(true)),
        onState: (st) => { if (st.known && !saidHere) { saidHere = true; sayHere(false); } },
        quietKind: quietKindNow,
        // after a restart (row 2.70): a new version is not a restart -- the person comes back where they were.
        act: () => reloadNow(),
        storage: vo.storage !== undefined ? vo.storage
          : (session || (() => { try { return typeof sessionStorage !== 'undefined' ? sessionStorage : null; } catch { return null; } })()),
        ...(vo.pollMs != null ? { pollMs: vo.pollMs } : {}),
        ...(vo.checkMs != null ? { checkMs: vo.checkMs } : {}),
        ...(vo.quietWaitMs != null ? { quietWaitMs: vo.quietWaitMs } : {}),
      });
      // THE QUIET MOMENTS: the next photo is asked for (photos.js publishes `photos/next` as it advances), a
      // video ends (the content director's `segment/done`).
      offsScreen.push(bus.subscribe('photos/next', () => { versionWatch?.quiet('slideshow').catch(() => {}); }));
      offsScreen.push(bus.subscribe('segment/done', () => { versionWatch?.quiet('video').catch(() => {}); }));
      offsScreen.push(() => { try { versionWatch?.destroy(); } catch { /* gone */ } });
      versionWatch.start();
      const onAppBack = () => {
        const installed = vo.installed !== undefined ? vo.installed : (appAtBoot || isStandalone(window));
        if (torn || document.visibilityState !== 'visible' || !installed || (settings.get() || {})[PICK_UP_FIELD.key] === false) return;
        appBack = true;
        versionWatch?.poll().then((r) => { if (r !== 'changed') appBack = false; }).catch(() => { appBack = false; });
      };
      document.addEventListener('visibilitychange', onAppBack);
      offsScreen.push(() => document.removeEventListener('visibilitychange', onAppBack));
    } catch (err) { console.error('kiosk: version watch', err); versionWatch = null; }
  }

  // The long press itself, on the input bus's physical edges. Its length is a screen setting.
  const longPress = useDashboard ? createLongPress({
    bus, holdMs: () => (settings.get() || {}).plainBarHoldMs,
  }) : null;

  // *** THE DASHBOARD AS A MODULE (step 6 Stage 3; `dashboardModule`, embedded only). ***
  // One `view` module, mounted like any other module (`mountModule`, `childCtx`), into a host that
  // takes the stage's place. It is handed what the kiosk's own arrangement would have used: the same
  // screen record, the arrangement this embed wants (never the saved grid -- see `savedLayout`), the
  // input router (so a switch and the dashboard mean the same panel), the health watch, and THIS
  // kiosk's storage seam (the preview's in-memory one -- never the device's restart record).
  // *** A DASHBOARD THAT WILL NOT START MUST STILL LEAVE SOMETHING ON SCREEN. *** If it throws, it is
  // taken down and this file's own arrangement mounts the panels exactly as it would have without it.
  //
  // *** STAGE 4 (2026-10-01): THE REAL SCREEN, WHEN ITS ROW SAYS SO (`dashboardPathFor`). *** The same
  // module, and three differences from an embed, each because a real screen IS a screen:
  //   * its panels' state is the screen's own (`stateForProfile`, scoped to the dashboard's id -- a
  //     swapped-in dashboard's panels must find THEIR rows, not the boot screen's), layered by the
  //     automation exactly as `mountInstance`'s are; and it runs its links (`embedded: false`);
  //   * the boot screen's settings doc is LENT to it (`settingsHandle`), not opened twice, and the
  //     arrangement it boots with is the one this file read (`savedLayout`, a preview included), so the
  //     09-12 watch above stays the one thing that corrects it;
  //   * its transport bar docks OVER the stage's bottom edge (`over`), and the kiosk counts as full
  //     screen for it (the kiosk IS the whole screen), so it tucks itself away after its delay and
  //     comes back on a touch, a key, a switch or the pointer near it -- the bar a bedside screen has
  //     always had, rather than a permanent row taken off the panels.
  const REAL_DASHBOARD_CHROME = [
    { id: 'chrome-bar', type: 'transport_bar', dock: 'bottom', over: true },
    { id: 'chrome-menu', type: 'settings_menu', dock: 'left' },
  ];
  const chromeFor = () => (Array.isArray(dashboardChrome) ? dashboardChrome
    : embedded ? DEFAULT_DASHBOARD_CHROME : REAL_DASHBOARD_CHROME);
  // State scoped to ANY dashboard id (`stateFor` reads the current `profileId`, and a dashboard being
  // mounted for a swap is not current yet). The same handles `stateFor`/`eventsFor` make, for `pid`.
  const stateForProfile = (key, opts = {}, pid = profileId) => (makeState
    ? makeState(key, opts, pid)
    : createState({ url: profiles.stateURL(pid, key), user, cacheKey: `${user}:${pid}:${key}`, push, ...opts }));
  const eventsForProfile = (key, opts = {}, pid = profileId) => (makeEvents
    ? makeEvents(key, opts, pid)
    : createEvents({ url: profiles.eventsURL(pid, key), user, push, ...opts }));

  /** Mount ONE dashboard module for screen `id` into a fresh host beside the current one. Resolves
   *  `{ d, host }` once it is up; throws (with nothing left behind) if it would not start. `hidden`:
   *  mounted invisible, so the one on screen stays what is seen until this one has succeeded. */
  async function buildDashboard(id, record, { layout = undefined, hidden = false, startIndex = 0 } = {}) {
    const host = document.createElement('div');
    host.className = 'k-dash';
    if (hidden) { host.style.visibility = 'hidden'; host.setAttribute('aria-hidden', 'true'); }
    (dashHost || stageEl).after(host);
    let d = null;
    try {
      // (Registered as `dashboard` since row 2.34; `view` stays an alias -- modules/view.js.)
      d = mountModule('dashboard', extendCtx(childCtx({ id: `dashboard:${id}`, type: 'dashboard' }), {
        mount: host, state: null, events: null,
        // Row 2.38: the screen's OWN dashboard is the top of any nesting (depth 0), never a nested one.
        nestDepth: 0,
        viewId: id, profileId: id, arrangement: record,
        ...(layout !== undefined ? { layoutOverride: layout } : {}),
        // Row 2.38: the edit view on a real screen saves what it changes to this dashboard's row (never a
        // preview's one-shot layout, never an embed's).
        saveLayout: !embedded && !previewLayout,
        router: runtime.router, health, storage, embedded: !!embedded,
        // (row 2.781) On Home and the Modules page too: "every <module>" was set there and reached no panel there.
        ...(embedded ? { wrapState: (_mid, st, type) => withMyTheme(withTypeLayer(st, type), type) } : {
          makeState: stateForProfile, makeEvents: eventsForProfile,
          // 2026-10-04: a dashboard's own settings doc merges a refused write (view.js), with the same policy,
          // and a change that gave way is said on this screen's quiet line.
          conflictPrefer: CONFLICT_PREFER,
          note: (text) => sayNote(text),
          // (2026-10-02: layered by "every <module> panel" on this screen first -- `withTypeLayer`; then the person's own.)
          wrapState: (mid, st, type) => automation.wrapState(mid, withMyTheme(withMyShared(withTypeLayer(st, type), type), type), { manifest: getManifest(type) }),
          // Row 2.62 step 4: the dashboard's room objects, registered with the same engine (room_drive.js).
          wrapTarget: (id, st, fields) => automation.wrapState(id, st, { fields }),
          ...(id === bootProfileId ? {
            settingsHandle: settings,
            // A layout the dashboard writes to this doc AND applies itself (edit mode redrawing its room):
            // the 09-12 watch notes it rather than reloading under the person editing.
            expectLayout: (l) => { expectLayoutSig = JSON.stringify(l ?? null); },
          } : {}),
          startIndex,
        }),
        // Stage 3b: what it places besides its panels, and the shell's one menu to dock.
        chrome: chromeFor(),
        shell: {
          dockMenu, helpOn: () => helpOn(storage),
          // Home (2026-09-30): the host page's actions for the placed bar, and what its words need.
          host: hostPage, menuOpen: () => !!menu.isOpen(), barHeld: () => barHeld, barPinned: () => barPinned(),
          // bar toggle (2026-10-06): may the placed bar come up by itself, did the key hide it, and is this
          // press the toggle's own (so it does not wake the bar it is about to toggle).
          barMayPopUp: () => barMayPopUp(), barKeyHidden: () => { try { return barQuiet.hiddenByKey(); } catch { return false; } },
          isBarToggleKey: (e) => isBarToggleKey(e), isBarToggleEdge: (device, control) => isBarToggleEdge(device, control),
          // 2026-10-02: what the placed bar's Pause / Play and a live call's controls show at mount.
          playPause: () => playPauseState(), callControls: () => callState,
          shuffle: () => shuffleState(),   // row 2.714: Shuffle and what it keeps, at mount (then SHELL_STATE `shuffle`)
          pages: () => pagesState(),   // row 2.190: Previous page / Next page at mount (then SHELL_STATE `pages`)
          media: () => mediaState(),   // 2026-11-08: Stop, Rewind and Fast forward at mount (then SHELL_STATE `media`)
          playlists: () => playlistsNow(),     // the bar's Music (then SHELL_STATE `playlists`: they changed)
          pickedBar: () => pickedBarState(),   // the picked panel's own few buttons (then SHELL_STATE `pickedBar`)
          gameBar: () => gameBarState(),   // row 2.718: the buttons of a game that fills the screen (then SHELL_STATE `gameBar`)
          who: () => whoBarState(),    // ruling 34: the person button at mount (then SHELL_STATE `who`)
    mirror: () => mirrorState(), // row 2.191: Mirror dimmed with no camera, at mount (then SHELL_STATE `mirror`)
          bigger: () => biggerState(),
          editPanel: () => editPanelState(), // row 2.191: ✎ Edit panel at mount (then SHELL_STATE `editPanel`)
          barTabs: () => barTabsNow(), tabs: barTabShell,      // the bar's buttons in tabs (then SHELL_STATE `barTabs`, and `barTab` to open one)
          arrangeAlways: () => { try { return arrangeOpenFrom(settings.get() || {}, arrangeOpenDefault); } catch { return false; } },   // row 2.191
          // row 2.109: what its Save and ⇄ Swap show at mount (then SHELL_STATE `save` / `swap`).
          drawBarRow,                // bar_row.js: the picked panel draws in the bar's row
          pdf: () => pdfNow(),       // row 2.936: what can be saved as a PDF now, or null where that is not offered
          save: () => saveState(), swap: () => swapState(), notifySpace: () => notifySpaceState(),
          fullscreenElement: () => {
            let f = null;
            try { f = fullscreenElement(); } catch { f = null; }
            return f || (embedded ? null : kioskEl);
          },
        },
      }));
      await d.init();
      if (!d.impl.arrangement?.()) throw new Error('the dashboard module did not build an arrangement');
      return { d, host };
    } catch (err) {
      try { d?.destroy(); } catch { /* already gone */ }
      host.remove();
      throw err;
    }
  }
  // What the shell hears from the dashboard that is showing (and only while it is).
  function wireDashboard(d) {
    // (Row 2.38: the dashboard's edit windows opening or closing -- by their own Close, too -- moves the scan.)
    d.impl.onChange?.(() => { if (dash === d) { renderMods(); syncPlainBar(); syncEditScan(); } });
    d.impl.onSettings?.(() => { if (dash === d) syncShownTheme(); });
  }
  // Every mounted record a dashboard holds, by id (the health watch is keyed by them).
  function dashRecIds(d) {
    const a = d?.impl?.arrangement?.();
    if (!a) return [];
    return [a.stageRec?.(), ...(a.slotRecs || []), ...(a.placedRecs || []),
      a.cameraRec?.(), a.clockRec?.(), a.ambientRec?.()].filter(Boolean).map((r) => r.id);
  }

  async function mountDashboard() {
    stageEl.style.display = 'none';
    try {
      // An embed: the arrangement it was handed (Stage 3). A real screen: the one this file read --
      // a preview's, else the doc's as it is NOW (a placement saved in the boot gap included).
      const layout = embedded ? (savedLayout || null)
        : (previewLayout || (settings.get().kiosk || {}).layout || null);
      const built = await buildDashboard(profileId, ownArr.profile(), {
        layout, startIndex: embedded ? 0 : plan.stageIndex,
      });
      dash = built.d; dashHost = built.host;
      wireDashboard(dash);
      applyLayout(settings.get());          // `.kiosk` stops carrying corners (see `applyCorners`)
      syncShownTheme();
      renderMods();
      syncPlainBar();
    } catch (err) {
      console.error('kiosk: the dashboard module failed; showing the panels directly', err);
      dash = null; dashHost = null;
      stageEl.style.display = '';
      // The HUD too (the mirror, the corner clock, the ambient layer): this file's own, as it would
      // have mounted them with no dashboard at all.
      try { await ownArr.mountOverlays(); } catch (e2) { console.error('kiosk: overlays', e2); }
      if (arr.layout()) await mountLayout(); else await showPrimary(embedded ? 0 : plan.stageIndex);
      syncPlainBar();                       // no dashboard, so the plain bar is THE bar
    }
  }

  /** STAGE 4: a screen swap on the dashboard path. LOAD AND MOUNT THE NEW DASHBOARD FIRST, invisibly,
   *  and destroy the old one ONLY once the new one is up (the plan's showScreen rule, kiosk.js's own
   *  "A FAILED SWAP MUST LEAVE HER LOOKING AT SOMETHING", now by construction): a screen record that
   *  will not load, or a dashboard that throws, leaves the old one exactly where it was -- same panels,
   *  same instances, same focus, same theme -- and returns null. The incoming dashboard reads its OWN
   *  settings doc (its arrangement, its corners, its theme), which also retires the
   *  §showscreen-inherits-layout class: there is no boot handle for it to read by mistake. */
  async function swapDashboard(nextId, { remember = true } = {}) {
    swapping = true;
    const from = profileId;
    const old = dash, oldHost = dashHost;
    const oldIds = dashRecIds(old);
    try {
      const next = makeState
        ? await profiles.get(nextId)
        : await cachedFetch(`profile:${user}:${nextId}`, () => profiles.get(nextId));
      if (!next || !Array.isArray(next.modules)) throw new Error('that screen has no modules');
      // Back to the screen this kiosk booted on: its doc is the one held open (lent again), and its
      // arrangement is the doc's as it is NOW (the 09-12 watch only noted changes while it was away).
      const built = await buildDashboard(nextId, next, {
        hidden: true,
        ...(nextId === bootProfileId ? { layout: (settings.get().kiosk || {}).layout || null } : {}),
      });
      if (torn) { try { built.d.destroy(); } catch { /* gone */ } built.host.remove(); return null; }
      // ---- it is up. Only now does anything about the screen change. ----
      if (remember) rememberSwap(from, nextId);
      nameScreen(nextId, next.name);
      profileId = nextId;
      dash = built.d; dashHost = built.host;
      wireDashboard(dash);
      built.host.style.visibility = ''; built.host.removeAttribute('aria-hidden');
      try { old?.destroy(); } catch (err) { console.error('kiosk: the old dashboard did not go quietly', err); }
      oldHost?.remove();
      // The old panels stop being watched (a destroyed panel publishes nothing, and a watch on it would
      // call it stalled); any id the new dashboard also has was just watched again by its own mount.
      const keep = new Set(dashRecIds(dash));
      for (const id of oldIds) if (!keep.has(id)) { try { health.forget(id); } catch { /* not load-bearing */ } }
      // A new dashboard's bar gets its own 2 s to mount before the plain bar steps in for it.
      clearTimeout(barGraceT); barGraceT = null; barGraceOver = false;
      applyLayout(settings.get());
      syncShownTheme();
      const f = focusedTargetNow();
      if (f) paintFocus(f.id);
      renderMods();
      syncPlainBar();
      bus.publish(SCREEN_SHOWN, { profileId: nextId, from });
      drawCrumbs();
      return nextId;
    } catch (err) {
      // *** THE OLD DASHBOARD NEVER LEFT. *** Nothing above the "it is up" line touched it.
      console.error('kiosk: could not show screen', nextId, err);
      return null;
    } finally {
      swapping = false;
    }
  }
  if (useDashboard) await mountDashboard();
  else if (arr.layout()) await mountLayout(); else await showPrimary(plan.stageIndex);
  // after a restart (row 2.70): a new version picked up while a dashboard opened from Home was showing -- back to it, in
  // place, with Home behind it on the trail. One that has gone since (or will not load) leaves Home showing.
  if (keepPlace && keepPlace.boot === bootProfileId && keepPlace.id && keepPlace.id !== profileId && !plan.redirectTo) {
    try { await showScreen(keepPlace.id); } catch (err) { console.error('kiosk: back to where it was', err); }
  }
  if (keepPlace && keepPlace.boot === bootProfileId && !plan.redirectTo) {
    try {
      if (typeof keepPlace.over?.type === 'string') voiceOpen.open(keepPlace.over.type, { place: keepPlace.over.place });
      else if (typeof keepPlace.bigger === 'string') { promotePanel(keepPlace.bigger); if (keepPlace.screen && promotedScreen !== keepPlace.bigger) promotePanel(keepPlace.bigger); }
    } catch (err) { console.error('kiosk: what was over it', err); }
    if (keepPlace.full && fullscreenKind(fsOpts()) === 'none') {
      enterFullscreen(root, { whole: true }).then((r) => {
        if (torn || r.ok) return;
        const again = mountFullAgain({ host: kioskEl, enter: () => enterFullscreen(root, { whole: true }), isFull: () => fullscreenKind(fsOpts()) !== 'none' });
        offsScreen.push(() => again.destroy());
      });
    }
    // A shuffle that a reload went into the gap of goes on. The Music panel is up by now or a moment later: 2 s is a guess at the slowest Pi.
    if (keepPlace.shuffle) { const t = setTimeout(() => { if (!torn) bus.publish('music/shuffle', {}); }, 2000); offsScreen.push(() => clearTimeout(t)); }
  }
  // *** `?wording=1` ON A DASHBOARD: THE ONE EDITOR, ITS WORDS SHOWN (row 2.145 step 3, 2026-10-31). *** The proposal's
  // step 3 ("`?wording=1` becomes 'the editor, Words shown'"). kiosk.html tells theme.js not to open its page editor here
  // (its `nimrod-wording` meta; step 4); this opens the editor over the dashboard instead, once the dashboard is up.
  //   * ONLY WHEN THE ADDRESS ASKS. A wording "on" kept in this browser is NEVER honoured here: a bedside screen reloads
  //     itself (a new version, the recovery ladder), and the kept "on" used to bring the wording bar back over it after
  //     every reload, taking presses on words for up to twenty minutes with nobody there who asked. Nothing opens unless
  //     a person opens it.
  //   * THE PARAMETER IS TAKEN OUT OF THE ADDRESS AT ONCE (as `boot=1` is, above), so this page's own reloads do not
  //     open the editor again. `?wording=0` is taken out too, and forgets a kept "on" (for the other pages).
  //   * Not on an embed (a page holding a preview has its own address, and its own page editor, theme.js). And on a
  //     dashboard whose own module edits it (`dash.impl.edit`: the edit windows, not the one editor -- step 1), the page
  //     editor is opened over the screen instead (row 2.145 step 4: page_editor.js, the same editor over the whole page,
  //     words only), as the address asked. It used to be the wording bar there; the bar is gone (one way, not two).
  //     Loaded only then, so a screen nobody asks it of never fetches it.
  if (askedSettings && !torn) {
    if (!launch) {      // out of the address at once, as `boot=1` is: a reload is a reload
      try { const u = new URL(location.href); u.searchParams.delete('settings'); history.replaceState(history.state, '', u.href); } catch { /* a reload opens it once more */ }
    }
    try { menu.open(); } catch (err) { console.error('kiosk: settings asked for in the address', err); }
  }
  if (!embedded && !torn) {
    const asked = wordingParam(launchSearch);
    if (asked !== null) {
      if (!launch) {
        try { const next = withoutWordingParam(location.href); if (next !== location.href) history.replaceState(history.state, '', next); } catch { /* the reload opens it once more; Done closes it */ }
      }
      if (asked === false) forgetWordingOn();
      else if (dash?.impl?.edit) {
        import('./page_editor.js').then((m) => { if (!torn) m.openPageEditor({ win: window }); }).catch((err) => console.error('kiosk: the page editor', err));
      } else openEditView(SCENE_EDITOR_KIND, { words: true });
    }
  }
  // The row's list of dashboards, read once now (the tray keeps it current after). Not on an embed (no other screens).
  if (!embedded && !torn && typeof profiles?.list === 'function') {
    listDashboards().then((l) => { if (l && !torn) restartScreens = l; }).catch(() => {});
  }

  // Links, once the modules exist: sync now, and again whenever the settings doc changes (links
  // written after boot are picked up without a reload, since they are not part of the layout). The
  // subscribe replays at once if settings are loaded, so the explicit sync only matters when they
  // are not; it is idempotent either way.
  // (Stage 4: a real screen's dashboard runs its OWN links, from its own doc; this file's runner is
  // only for when this file's arrangement is the one showing the panels.)
  let offLinks = null;
  if (screenLinks && !dash) {
    screenLinks.sync();
    offLinks = settings.subscribe(() => { if (!torn) screenLinks.sync(); });
  }

  firstBoard?.settled();
  inputsReady.then(() => { if (!torn) firstBoard?.soon(); });
  return {
    /** (row 2.836) Resolves once the person's own switches are in force here, or it is known that none are coming. */
    inputsReady,
    // The speaker arbiter, so a test (and a future call handler) can reach hush and the
    // call mode without going through a module.
    audio: () => audio,
    // The output bus, for something ABOVE the modules that talks on this screen — Nimrod the cat
    // (`cat_guide.js`, mounted by kiosk.html). Same bus, same one pair of ears: his words queue and
    // yield like any module's instead of talking over them. Null if the bus failed to build.
    output: () => output,
    // Keep the transport bar on screen while something points at it (the cat), and let it go.
    // See `holdBar` beside `poke()`.
    holdBar,
    barHeld: () => barHeld,
    // bar toggle (2026-10-06): for a suite and a diagnostic page -- is the bar up, and the key's quiet period.
    barToggle: () => ({ showing: barShowing(), mayPopUp: barMayPopUp(), holding: !!barHoldAt, ...barQuiet.probe() }),   // (+ playing, whilePlaying: bar while playing)
    cameraOwner: () => cameraOwner,
    micOwner: () => micOwner,
    // WHAT THE MIC ARBITER WOULD ACTUALLY FALL BACK TO RIGHT NOW — exposed so a test can prove
    // the per-person preference set on home.js's Devices tab actually reaches this screen,
    // rather than trusting that wiring it through `createMicOwner`'s `preferred` callback was
    // enough. Found missing entirely until 2026-09-17: this construction called
    // `createMicOwner()` with no `preferred` at all.
    micPreferred: () => (deviceState?.get() || {}).microphonePreferred || [],
    // The screen currently showing here, and the swap itself - for a test, and for anything
    // that wants to drive it without going through the bus.
    screenId: () => profileId,
    showScreen,
    showPreviousScreen,
    screenStack: () => [...screenStack],
    // Row 2.38: home (the dashboard this screen started on), the trail with names (what the breadcrumb
    // says), and the tray's state -- for the suites and a diagnostic page.
    goHomeScreen,
    trail: () => trailNow(),
    crumbsEl: () => crumbsEl,
    trayOpen: () => screensOpen,
    picker: () => picker,
    // Row 2.38, the map editor: the edit view (whichever editor is open: the dashboard's or this file's
    // own), the map window, and whether either holds the scan -- for the suites and a diagnostic page.
    editView: () => editorNow(),
    openEditView,
    // Row 2.145 step 1: the one editor, when it is the edit view that is open (else null) -- for the suites.
    sceneEditor: () => { const e = editorNow(); return e && e.kind === SCENE_EDITOR_KIND ? e : null; },
    closeEditView,
    mapWindow: () => mapWin,
    openMap,
    closeMap,
    editScanHeld: () => editScanHeld,
    // 2026-10-02: whether the host page's own controls (Home's edit bar) hold the scan -- for the suites.
    hostScanHeld: () => hostScanHeld,
    // 2026-10-02: the bar's own switch scan (transport_bar.js createBarScan) -- `.probe()` says where it is.
    barScan: () => barScan,
    barNumbers: () => barNumbers,
    // "How you choose things" as this screen has it now, and WHOSE row it came from: 'person' once the person's own row
    // has arrived (it loads after the screen's, so until then the screen's row answers) - for the suites, which must
    // wait for the row they mean to test rather than read whichever has arrived (2026-11-28, transport_test).
    chooseModeInForce: () => ({ ...chooseModeInForce(), row: choiceRow() === settings ? 'screen' : 'person' }),
    stageCount: () => arr.stageDefs().length,
    // NOTE: `layout()` was already taken by the mirror/clock HUD positions below. A second
    // `layout:` key in this same object literal is silently shadowed by it — which is
    // exactly what happened first time. This one is the composed SLOT layout.
    slotLayout: () => (arr.layout() ? { ...arr.layout() } : null),
    // (B1, 2026-11-26) The arrangement the shell reads, for the suites: what edit mode is editing and its card. (The one
    // editor's ✎ check reached for it before it existed, and fell back.)
    arrangement: () => arr,
    // The switch lap as the arrangement has it now (`focusRing`: a panel left out of it is not here) -- for
    // the suites (2026-10-02, "In the switch scan").
    focusRing: () => { try { return focusRing().map((s) => ({ ...s })); } catch { return []; } },
    slotCount: () => arr.slotRecs.length,
    slotTypes: () => arr.slotRecs.map((r) => r.type),
    // One row per link on this screen, carrying or not, each with `ok` and (if not) a `reason`.
    // NULL means no runner exists: the screen has no links, or this is an embed. See screen_links.js.
    // (Stage 4: on a real screen's dashboard path, the SHOWING dashboard's runner.)
    linkStatus: () => { const sl = dash ? arr.screenLinks : screenLinks; return sl ? sl.status() : null; },
    hasCamera: () => !!arr.cameraRec(),
    hasClock: () => !!arr.clockRec(),
    hasAmbient: () => !!arr.ambientRec(),
    // The raw element, for a test that needs to dispatch a real event at it (a press in the
    // gap between panels) rather than only asking whether something is mounted there.
    ambientEl: () => ambientEl,
    // WHAT IS ACTUALLY MOUNTED, not what was intended. Those were the same thing until the
    // recovery swap arrived; reporting the DEF after a panel had been replaced meant this
    // said "photos" while the screen showed a clock, which is precisely the class of quiet
    // lie the rest of this project keeps rooting out. `stageDefs` is the plan, `stageRec` is
    // the truth, and a caller asking what is on the stage wants the truth.
    primaryType: () => arr.stageRec()?.type ?? arr.stageDefs()[arr.primary()]?.type ?? null,
    // The focused panel's own saved settings. Exposed so a test can assert WHAT LANDED in
    // storage rather than what the menu says it stored - a row can read "8 seconds" while
    // holding the string "8", and the difference only shows up much later, when somebody
    // tries to compare or group settings across panels.
    stageState: () => ({ ...(arr.stageRec()?.state.get() || {}) }),
    mirrorFull: () => mirrorFull,
    // (Stage 4: where the corners ARE -- the showing dashboard's root on a real screen's dashboard path.)
    layout: () => {
      const d = (cornersFollowDash() && dash?.impl?.rootEl?.()) || kioskEl;
      return { mirrorSize: d.dataset.mirrorSize, mirrorCorner: d.dataset.mirrorCorner, clockCorner: d.dataset.clockCorner };
    },
    // Stage 4: which path this screen booted on (true = one dashboard module) -- for a suite, a
    // diagnostic page and the bench soak. (`dashboard()` below says whether the module is mounted.)
    dashboardPath: () => !!useDashboard,
    showPrimary,
    showModule,
    menu,
    runtime,
    // 2026-10-04: the version watch, so a suite can drive it a step at a time and a diagnostic page can say
    // which version this screen runs and what it is waiting for. Null on an embed (it has none).
    versionWatch: versionWatch ? {
      poll: () => versionWatch.poll(), check: () => versionWatch.check(),
      quiet: (kind) => versionWatch.quiet(kind), state: () => versionWatch.state(),
    } : null,
    // 2026-10-05 (screen_lock.js): the lock, its PIN strip and its guards -- for the suites and a diagnostic page.
    // Null on an embed (nothing to lock).
    screenLock: () => screenLock,
    pinStrip: () => pinStrip,
    lockGuards: () => lockGuards,
    // The recovery machinery, exposed so a test can drive it a step at a time rather than
    // waiting on a timer, and so a diagnostic page can show what it currently thinks.
    health,
    // STALLED PLAYBACK (playback_stall.js): what is stuck or showing a stand-in now, for a suite and a diagnostic page.
    stalls: {
      status: () => stallSwitch?.status() || [],
      switched: (id) => !!stallSwitch?.switched(id),
      restoreNow: (id) => stallSwitch?.restoreNow(id) ?? Promise.resolve(false),
    },
    recovery: {
      step: recoveryStep,
      faults: () => health.faults(),
      history: () => ({ ...recoveryHistory }),
      enabled: () => recoveryCfg().on,
      inUse: screenInUse,
      fallbackFor,
      // Whether the reboot rung exists on THIS device. No browser on any platform can restart
      // the host OS, so it is false unless a Nimrod appliance supplied a local helper - and
      // the ladder skips the rung rather than waiting on something that can never happen.
      canReboot: () => !!rebootDevice,
    },
    restart: () => ({ ...restart }),
    drive: () => drive,
    next: nextInPrimary,
    prev: prevInPrimary,
    toggleMirrorFull,
    setMirror: patchMirror,
    // Step 6 Stage 3b, the dashboard path only (null elsewhere): whether the plain bar is 'off',
    // up by itself ('auto') or summoned, and the dashboard module's contract (its chrome, its panels).
    plainBar: () => plainBarState,
    dashboard: () => dash?.impl || null,
    // The screen's sound (2026-09-30), for a test and a diagnostic page: the master's handle, the
    // mixer's, the effects chain (null until something asked for one) and the scene the mix follows.
    master: () => master,
    mixer: () => mixer,
    // 2026-10-02: the cursor by command, the effects chain (null until something asked for it), the
    // menu's Switch list (which panel it is open for, or null) and the switch itself.
    cursorDrive: () => cursorDrive,
    screenBar: () => screenBar,
    // (The Switch list is the Modules library in the panel's place now: `switchOpen` says which panel it
    // stands in for; `library()` is its state, for a suite; `openLibrary` is the way a host page -- Home --
    // opens it with its own pick: `kiosk.openLibrary(id, { onPick(item), onCancel(why), focus, autoPlace })`.)
    switchOpen: () => (libOpen ? { id: libOpen.id, library: true } : null),
    // 2026-10-02, for the suites: what is selected (a panel, or a piece of the room: arrangement.js
    // `focusedTarget`), the lock list being honoured now and the lock notice while it shows (else null).
    focusedTarget: () => focusedTargetNow(),
    lockedIds: () => [...lockedIdsNow()],
    lockNote: () => (lockNoteEl && !lockNoteEl.hidden ? lockNoteEl.textContent : null),
    // 2026-10-04, for the suites: the same quiet line by its general name (`sayNote`), and the swapped-in
    // screen's doc while it shows (null on the boot screen).
    note: () => (lockNoteEl && !lockNoteEl.hidden ? lockNoteEl.textContent : null),
    // ...and the way a host page says something on it (2026-10-04, later: Home's edit bar, when a change made there
    // gave way to another device's -- modules.html `tellLost`). Same line, same timing rule.
    say: (text) => (typeof text === 'string' && text ? sayNote(text) : null),
    swapDoc: () => swapDocNow(),
    // ...and the store the showing arrangement saves its room to (`ownLayoutStore`, or the dashboard's own,
    // view.js), so a suite can save with a base the doc has moved on from, in a fixed order.
    layoutStore: () => (dash?.impl?.layoutStore?.() || ownLayoutStore),
    openSwitch: (id) => openSwitch(id),
    switchPanel: (id, type) => doSwitch(id, type),
    // row 2.109: switches kept until the dashboard is saved (arrangement.js), for the suites: which panels, save (the
    // arrangement's own, whatever the Save button would say), put back, and the bar's Save press.
    unsavedSwitches: () => { try { return arr.unsavedSwitches?.() || []; } catch { return []; } },
    saveSwitches: () => { try { return !!arr.saveSwitches?.(); } catch { return false; } },
    revertSwitches: () => arr.revertSwitches?.(),
    saveDashboard: () => saveDashboard(),
    saveAsDashboard: () => saveAsDashboard(),
    quickSwap: (id) => quickSwap(id || null),
    // (HK 2 c) the notifications space: set (or clear) it on a panel; which one it is; which one is swapped now.
    setNotifySpace: (id) => setNotifySpace(id || null),
    notifySpace: () => ({ id: notifySpaceChosen(), usual: notifySpaceUsual(), used: notifySpaceId(), swapped: notifySwapped }),
    // (2026-12-13) for the suites: a panel's box on screen, to check which one is nearest the top-left.
    panelBox: (id) => { try { const b = arr.recFor(id)?.el?.getBoundingClientRect?.(); return b ? { top: b.top, left: b.left, w: b.width, h: b.height } : null; } catch { return null; } },
    setQuickSwap: (id, type) => setQuickSwap(id, type),
    quickSwapFor: (id) => quickSwapFor(id),
    openLibrary: (id, opts = {}) => openLibraryAt(id, opts || {}),
    closeLibrary: () => closeLibrary('keep'),
    library: () => (libOpen ? { id: libOpen.id, slot: libOpen.slot, probe: libOpen.inst?.impl?.__probe?.() || null } : null),
    libraryUsage: () => libraryUsage(),
    // 2026-10-02, for the suites and a diagnostic page: Pause / Play (the selected panel's state, and the
    // press), making a panel bigger / smaller (and where it is: 'screen', the id filling its dashboard, or
    // null), a live call's controls as the bar draws them, the levels this screen has, their rows, the
    // device level's row and the Layout list's pick.
    playPause: () => playPauseState(),
    pressPlayPause: (id) => playPauseSelected(id || null),
    promote: (id) => promotePanel(id || null),
    demote: () => demotePanel(),
    promoted: () => ({ screen: promotedScreen, dashboard: arr.promotedId?.() || null }),
    // panel ring (2026-10-09), for the suites: "Show which panel is selected" as in force ({ value, mode, ms, idle, shown }).
    panelRing: () => panelRing?.state() || null,
    callControls: () => (callState ? { ...callState } : null),
    levels: () => levelsHere(),
    levelLayers: () => levelLayers(),
    deviceRow: () => deviceRow,
    typeDefaults: (type) => ({ ...(typeDefaults(type) || {}) }),
    shownTheme: () => shownTheme(),
    // (row 2.164) for a suite: what the theme gate still waits for (['screen', 'person']), [] never, null once open.
    themeGate: () => (themeGate ? [...themeGate.waits] : null),
    pickLayout: (id) => applyLayoutPreset(id),
    // Every panel on the screen as { id, type, title, stateKey } (what the menu's "Settings for" steps through).
    panels: () => menuPanelRecs().map((r) => ({ id: r.id, type: r.type, title: r.title, stateKey: r.stateKey || null })),
    // 2026-10-03, for the suites: each Settings panel's view of this menu ({ instanceId, view }: the view is the
    // same `mountSettings` handle as `menu`, drawn as a panel).
    settingsViews: () => [...menuViews].map((e) => ({ instanceId: e.instanceId, view: e.view })),
    // 2026-10-07 (the Modules page, library.html): the same menu-as-a-panel a Settings panel on this screen gets
    // (`ctx.settingsMenu`), for a Settings panel the hosting PAGE draws beside the kiosk. Same views, same sync.
    settingsMenu: (host, opts = {}) => menuReady.then(() => settingsMenuFor(host, opts || {})),
    pickedPanel: pickedPanels, panelThemes,
    effects: () => fxReal,
    soundScene: () => soundScene,
    listening: () => listening,
    // The voice (2026-09-30, second pass), for a test and a diagnostic page: the speech handle (null
    // unless a recogniser is running), why it is or is not listening, the miss store (null unless on),
    // subtitles, amplify, and the phone-microphone receiver and its notice (null until the drive).
    speech: () => speech,
    speechRecognizer: () => speechRec,
    // The person's music favourites watch (null with no person), and the spoken routes made from it.
    musicFavourites: () => musicFavs,
    musicRoutes: () => ({ ...musicRoutes }),
    // Row 2.34, for a suite and a diagnostic page: the dashboards' spoken routes, the picker (open?, its
    // stops, where its cursor is), and the ready-made maker (null where screens cannot be made).
    dashboardRoutes: () => ({ ...dashRoutes }),
    dashboardPicker: () => ({ open: screensOpen, items: picker.items(), cursor: picker.cursor(),
      making: pickerMaking, note: pickerNote }),
    dashboardMaker: () => dashboardMaker(),
    goToPrebuilt: (key) => goToPrebuilt(key),
    onlineCaptioner: () => onlineCap,
    speechStatus: () => speechStatus,
    misses: () => missStore,
    subtitles: () => subtitles,
    subtitleLearning: () => subLearn,   // subtitle learning
    amplifier: () => amplifier,
    automation: () => automation,
    phoneMic: () => phoneRx,
    micPill: () => micPill,
    // Row 2.44 (wired 2026-09-30): the voice recorder (always built, off unless the person's row says),
    // its store and notice, and the intercom's room half and notice (null until the drive socket).
    voiceRecording: () => voiceRec,
    voiceStore: () => voiceStore,
    recordingPill: () => recPill,
    intercom: () => intercomRx,
    intercomNotice: () => intercomNote,
    // The silent check-in's room half and its notice (null until the drive socket), for the suites.
    checkIn: () => checkInRx,
    checkInNotice: () => checkInNote,
    statusIcons: () => statusIcons,   // status icons (2026-10-14)
    statusStrip: () => statusStrip,
    callSign: () => callSign,
    // The call transport (built when the drive socket attaches; the intercom's busy check reads it).
    callTransport: () => callTransport,
    // 2026-10-02 (call_notice.js), for the suites: the incoming-call notice (null until the drive socket),
    // the call it answered while that is hosted over the panels (else null), and whether either has the scan.
    callNotice: () => callNotice,
    // (`lit`: 0 while Hang up is lit, else -1, as before; `stop`: the lit stop of its switch lap, and `lap` the stops -
    // the game and Hang up while a game is open in it, else Hang up alone. `asking`: a request for subtitles is up and has
    // the walk; `askLit`: its lit button, or null.)
    callView: () => (callView ? { el: callView.box, lit: callView.at === 'hangup' && !callAsking(callView) ? 0 : -1, stop: callView.at,
      lap: callLap(callView), controls: callView.inst?.impl?.controls?.() || null,
      asking: callAsking(callView), askLit: callView.subtitles?.probe?.()?.askLit || null } : null),
    // "play this game together" (2026-10-12): the game opened in the call view for an ask, if any (the suites).
    callGame: () => (callView?.game ? { el: callView.game.slot, inst: callView.game.inst } : null),
    callScanHeld: () => callScanHeld,
    // The screen's flash limit as everything on it reads it, and the who page's avatar cache (null
    // until that page is first drawn).
    flashLimit: () => flashLimitNow(),
    avatars: () => avatars,
    // Nimrod on the bar: explain what is picked, as the bar's button does.
    help: () => explainHelp(),
    // This screen's bus, for something ABOVE the modules that answers verbs on it -- Home's walkthrough
    // (Nimrod the cat hears `nimrod-cat/next|prev|skip` here, so a switch bound to them drives him).
    bus: () => bus,
    // Whose screen this is, and whether that is settled yet (person_known.js) -- for a suite, and for
    // anything above the panels that needs the same answer they get.
    personKnown: () => personKnown,
    // play as (row 2.80), for a suite: the host (its vocabulary, the seats a voice start chose, what it last did).
    playAs: () => playAs,
    // voice open (2026-10-12), for a suite: the host (what is open, the last request, `close`), and where the switch's
    // focus is (the router's; a module opened by voice is the only stop while it shows).
    voiceOpen: () => voiceOpen,
    // The small clock's corner kept clear (2026-10-14), for a suite: measure now (its watchers never fire in a hidden page).
    dodgeClock: () => dodgeClock(),
    routerFocus: () => { try { return runtime?.router?.focused?.()?.id || null; } catch { return null; } },
    destroy() {
      moodMusic.destroy();
      torn = true;                 // before anything else — see the flag's declaration
      firstBoard?.destroy();
      try { pressFeel.destroy(); } catch { /* already gone */ }
      try { voiceOpen.destroy(); } catch { /* already gone */ }   // voice open: its box, its module, its listeners
      try { voicePresets?.destroy(); } catch { /* already gone */ } voicePresets = null;   // row 2.90
      try { voiceGate?.destroy?.(); pieceGate?.destroy?.(); } catch { /* already gone */ }
      try { playAs.destroy(); } catch { /* already gone */ }   // play as: its bus listeners
      try { lightWatch?.stop(); } catch { /* already stopped */ }
      try { deviceSettle?.cancel(); } catch { /* already done */ }   // "Best for this device": its one measurement
      try { personKnown.destroy(); } catch { /* already gone */ }   // its timer, and its listeners
      // (row 2.164) the theme gate's wait and a change waiting out the flash limit
      clearTimeout(themeGate?.timer); themeGate = null; clearTimeout(spacedThemeT); spacedThemeT = null;
      // The Settings panels' views of the menu go with the panels (their `destroy`); any left are let go here.
      for (const e of [...menuViews]) { try { e.view.destroy(); } catch { /* already gone */ } }
      menuViews.clear();
      // The Modules library, if it stands in a panel's place: its row and its game handle let go.
      try { closeLibrary('gone'); } catch { /* already gone */ }
      // A swapped-in screen's settings doc (kept open while it showed), and the lock notice's timer.
      closeSwapDoc(swapDoc);
      swapDoc = null;
      clearTimeout(lockNoteT);
      clearTimeout(plainSummonT); clearTimeout(barGraceT);
      try { longPress?.destroy(); } catch { /* already gone */ }
      offsShell.forEach((off) => { try { off(); } catch { /* already gone */ } });
      ringEl?.remove();
      window.removeEventListener('keydown', onKey);
      // 2026-10-02: Escape-to-smaller, full screen left, and the device level's listener.
      window.removeEventListener('keydown', onEscDemote, true);
    // (row 2.301) the unstuck key
    endEscHold();
    window.removeEventListener('keydown', onEscHoldDown, true);
    window.removeEventListener('keyup', onEscHoldUp, true);
    window.removeEventListener('blur', endEscHold);
      try { cornerWatch.stop(); } catch { /* already gone */ }   // corner on hover (2026-10-09)
    try { dodgeWatch?.disconnect(); dodgeCorner?.disconnect(); } catch { /* already gone */ }   // the clock's corner (2026-10-14)
    try { offPanelTitle?.(); } catch { /* already gone */ }   // a Lineup's live name (row 2.87)
      root.removeEventListener('pointerdown', onPressKind, true);
      root.removeEventListener('pointerdown', onPressPick, true);
      root.removeEventListener('pointerover', onPointerOverForCorners, true);
      controlsEl.removeEventListener('transitionend', onBarFaded);
      try { document.removeEventListener('fullscreenchange', onFsChange); } catch { /* no document */ }
      try { offDeviceRow?.(); } catch { /* already gone */ }
      screenPerson?.stop();
      try { clearTimeout(sentFirst); sent?.stop(); } catch { /* already gone */ }   // sent from another device (screen_sent.js)
      try { skyFollow?.stop(); } catch { /* already gone */ }   // seasons and the sky (sky.js): its minute timer
      try { panelRing?.destroy(); } catch { /* already gone */ }   // panel ring: its wait and its listeners
      for (const off of offVerbSnap) { try { off?.(); } catch { /* already gone */ } }
      root.removeEventListener('mousemove', pokeIfNearBar);
      // The pointerdown/keydown pair were never detached here even before today - a real,
      // separate leak, fixed alongside this one since it is the exact same class of bug.
      root.removeEventListener('pointerdown', pokeOnPress);
      root.removeEventListener('keydown', pokeOnKey);   // bar toggle: was `poke`
      try { endWakePress(); } catch { /* none under way */ }
      clearTimeout(hideT);
      barHeld = false;
      // The burn-in trio was never detached, and its timer never cleared. Invisible on a page that
      // mounts one kiosk for its whole life; an embed mounts and destroys into the SAME root every
      // time somebody picks another module, so each cycle stacked three more listeners on it.
      for (const ev of BURN_IN_EVENTS) root.removeEventListener(ev, pokeBurnIn);
      clearBurnIn();
      if (quiet) {   // quiet hours: only what was added (never on an embed)
        for (const ev of QUIET_PRESS_EVENTS) root.removeEventListener(ev, pokeQuiet, { capture: true });
        try { quiet.destroy(); } catch { /* gone */ }
        quiet = null;
      }
      clearInterval(recoveryTimer);
      try { stallSwitch?.destroy(); } catch { /* stalled playback: its timers only */ }
      health.destroy();
      try { automation.destroy(); } catch { /* already gone */ }
      try { offLinks?.(); } catch { /* already gone */ }
      // The dashboard module first: it tears down its own panels and its own arrangement. After it is
      // gone `arr` forwards to this file's own, which has nothing mounted on that path.
      try { dash?.destroy(); } catch { /* already gone */ }
      dash = null; dashHost?.remove(); dashHost = null;
      arr.destroy();
      settings.destroy();
      menu.destroy();
      try { personOff?.(); } catch { /* already gone */ }
      offsScreen.forEach((off) => { try { off(); } catch { /* already gone */ } });
      try { crumbs?.destroy(); crumbsEl?.remove(); } catch { /* already gone */ }   // row 2.38
      // The recogniser first: no microphone left open, no miss-log schedule left pruning.
      onVoiceChange = null;
      try { voiceMark?.destroy(); } catch { /* gone */ } voiceMark = null;
      stopSpeech();
      try { holdBtn?.destroy(); } catch { /* gone */ } holdBtn = null;
      dropHeld();
      for (const off of offsAnnounced) { try { off(); } catch { /* gone */ } }
      // (note HZ 1) ...and the computer's voice goes to the next page in line.
      try { voiceLock?.destroy(); } catch { /* already gone */ } voiceLock = null; speechWantRow = null;
      try { offPersonLook?.(); } catch { /* already gone */ } offPersonLook = null;
      dropDrawings();
      try { offAccountLook?.(); if (!embedded) accountLook?.destroy?.(); } catch { /* already gone */ } accountLook = null;
      try { offEmbedVoice?.(); } catch { /* already gone */ } offEmbedVoice = null;
      try { enrolPanel?.close(); } catch { /* already gone */ } enrolPanel = null; enrolment = null;
      // A call hosted over the panels hangs up (its module tells the far end), and the notice goes.
      try { closeCallView('gone'); } catch { /* already gone */ }
      try { callNotice?.destroy(); } catch { /* already gone */ } callNotice = null;
      // Before the socket, so the far end is told rather than left watching a frozen frame.
      try { callTransport?.destroy(); } catch { /* already gone */ } callTransport = null;
      try { callGroup?.destroy(); } catch { /* already gone */ } callGroup = null;     // group calls
      // A phone joined as a microphone is told the screen has gone (before the socket closes).
      try { phoneRx?.destroy(); } catch { /* already gone */ } phoneRx = null;
      try { micPill?.destroy(); } catch { /* already gone */ } micPill = null;
      // An open intercom is ended and its phone told (before the socket closes), and its notice goes.
      try { intercomRx?.destroy(); } catch { /* already gone */ } intercomRx = null;
      try { intercomCaller?.destroy(); } catch { /* already gone */ } intercomCaller = null;
      try { intercomNote?.destroy(); } catch { /* already gone */ } intercomNote = null;
      // A quiet check-in: the room's microphone and camera let go and the checker told (before the socket closes).
      try { checkInRx?.destroy(); } catch { /* already gone */ } checkInRx = null;
    try { connCheck?.destroy(); } catch { /* already gone */ } connCheck = null;
      try { dndHost?.destroy(); } catch { /* already gone */ } dndHost = null; letterPaints?.destroy();
      try { answerWatch?.destroy(); ownSign.release?.(); } catch { /* already gone */ } answerWatch = null;
      try { notifyHost?.destroy(); } catch { /* already gone */ } notifyHost = null;
    try { lightCues?.destroy(); } catch { /* already gone */ } lightCues = null;
    try { statusLight?.destroy(); } catch { /* already gone */ } statusLight = null;
      try { notifyStop?.destroy(); } catch { /* already gone */ } notifyStop = null;
      try { checkInNote?.destroy(); } catch { /* already gone */ } checkInNote = null;
      try { statusStrip?.destroy(); } catch { /* already gone */ } statusStrip = null;
      try { callSign?.destroy(); } catch { /* already gone */ } callSign = null;
      try { statusIcons?.destroy(); } catch { /* already gone */ } statusIcons = null;
      try { seeAskNote?.destroy(); } catch { /* already gone */ } seeAskNote = null;     // who may see (2026-10-12)
      // Voice recording: detached already (stopSpeech, above); its notice goes and its store closes.
      try { voiceRec?.destroy(); } catch { /* already gone */ } voiceRec = null;
      try { recPill?.destroy(); } catch { /* already gone */ } recPill = null;
      try { voiceStore?.close?.(); } catch { /* already gone */ } voiceStore = null;
      // The who page's avatars: its subscription, and one state handle per person it read.
      offWhoAvatars();
      try { avatars?.destroy(); } catch { /* already gone */ } avatars = null;
      try { playSender?.destroy(); } catch { /* already gone */ } playSender = null;   // watching along
      try { drive?.close(); } catch { /* already gone */ }
      // Amplify lets go of its microphone and its audio context, before the audio bus it is on.
      try { amplifier?.destroy(); } catch { /* already gone */ } amplifier = null;
      // The screen's sound: the cue and its audio sources, the master's two verbs, the mixer, and the
      // effects chain (which closes the audio context it made). Before the audio bus they register on.
      try { offListenPerson?.(); } catch { /* already gone */ } offListenPerson = null;
      try { offChecker?.(); } catch { /* already gone */ } offChecker = null;
      try { speechChecker?.destroy?.(); } catch { /* already gone */ } speechChecker = null;
      try { listening?.destroy(); } catch { /* already gone */ } listening = null;
      try { wantsToSay?.destroy(); } catch { /* already gone */ } wantsToSay = null;
      try { master?.destroy(); } catch { /* already gone */ } master = null;
      try { mixer?.destroy(); } catch { /* already gone */ } mixer = null;
      try { callSound?.destroy(); } catch { /* already gone */ } callSound = null;
      try { fxReal?.destroy(); } catch { /* already gone */ } fxReal = null;
      // Hide = mute: its open question card, and the choices row it remembers answers in.
      try { hideSound?.destroy(); } catch { /* already gone */ }
      try { choicesState?.destroy?.(); } catch { /* already gone */ }
      try { barHelp.destroy(); } catch { /* already gone */ }
      // Silences anything mid-sentence as well as clearing the queue. A screen that is being
      // torn down must not keep talking.
      try { output?.destroy(); } catch { /* already gone */ }
      // After the output bus (whose speech channel it taps): clears its lines and any room it reserved.
      try { subLearn?.destroy(); } catch { /* already gone */ } subLearn = null;   // subtitle learning
      try { subtitles?.destroy(); } catch { /* already gone */ } subtitles = null;
      // The music favourites' watch (its poll) and the actions it registered.
      try { offMusicActions?.(); } catch { /* already gone */ } offMusicActions = null;
      try { outputRow?.destroy?.(); } catch { /* already gone */ } outputRow = null;
      try { myThemes?.destroy(); } catch { /* already gone */ } myThemes = null;   // the person's own themes' poll
      // ...and the dashboards' spoken actions, and the picker's own listener (row 2.34).
      try { offDashActions?.(); } catch { /* already gone */ } offDashActions = null;
      try { picker.destroy(); } catch { /* already gone */ }
      try { musicFavs?.destroy(); } catch { /* already gone */ } musicFavs = null;
      try { usualStart?.destroy(); } catch { /* already gone */ } usualStart = null;   // the usual starting level's row
      try { audio?.destroy(); } catch { /* already gone */ }
      try { cameraOwner?.destroy(); } catch { /* already gone */ }
      try { cursor?.destroy(); } catch { /* already gone */ }
      try { screenBar?.destroy(); } catch { /* already gone */ } screenBar = null;
      try { remoteGuard?.destroy(); } catch { /* already gone */ }
      try { cursorDrive?.destroy?.(); } catch { /* already gone */ } cursorDrive = null;
      try { markerTracker?.destroy(); } catch { /* already gone */ }
      try { micOwner.destroy(); } catch { /* already gone */ }
      try { markerState?.destroy?.(); } catch { /* already gone */ }
      try { deviceState?.destroy?.(); } catch { /* already gone */ }
      try { signRow?.destroy?.(); } catch { /* already gone */ } signRow = null;
      driveNotesGone = true; try { driveNotes?.stop(); } catch { /* already gone */ } driveNotes = null;   // drive status
      try { historyHost.destroy(); } catch { /* already gone */ }
      try { dashScopeK?.destroy?.(); } catch { /* already gone */ }
  try { dialPopup?.destroy(); } catch { /* already gone */ }
  try { dialHost.destroy(); } catch { /* already gone */ }   // (row 2.422) the Dial's brain
  try { buttonsHost.destroy(); } catch { /* already gone */ }   // (row 2.424) the Yes / No / Other buttons
  try { unitHost.destroy(); } catch { /* already gone */ }   // (2026-12-21) the units on a Dial
  for (const st of dialScenesRows.values()) { try { st.destroy?.(); } catch { /* gone */ } }
      try { push?.destroy(); } catch { /* already gone */ }
      runtime.destroy();
      stageEl.innerHTML = ''; mirrorEl.innerHTML = ''; clockEl.innerHTML = '';
      ambientEl.innerHTML = '';
    },
  };
}

function showPreviewBadge() {
  const b = document.createElement('div');
  b.textContent = 'Preview — not saved';
  b.setAttribute('data-preview-badge', '');
  b.style.cssText = 'position:fixed;top:10px;left:50%;transform:translateX(-50%);'
    + `z-index:${LAYERS.menus};`
    + 'padding:6px 14px;border-radius:999px;font:600 13px/1.2 system-ui,sans-serif;'
    + 'background:rgba(10,51,35,.88);color:#F7F4D5;border:1px solid rgba(247,244,213,.35)';
  document.body.appendChild(b);
  setTimeout(() => b.remove(), 6000);
}
