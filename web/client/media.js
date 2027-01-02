// media.js — the MEDIA panel: connect the folders your photos live in.
//
// WHY THIS EXISTS: photos.js fails with "No photo source connected. Add one in
// Media / Sources." — and until this panel there WAS no Media / Sources. The
// registry API (/api/media-sources) and its client have existed since the start;
// the only missing piece was somewhere for a person to say where their photos are.
//
// *** THE EVERYDAY WAYS FIRST; THE HELPER UNDER "ADVANCED" (photo sources first, 2026-10-09). *** Mike: *"So
// everyone needs to download software to look at photos? ... the download is just to avoid the permissions popup,
// so it's something we can just leave a connection to and a link for the download as an advanced option."* This
// panel used to open on a question ("is this the screen you're using right now?") with the media agent's pairing
// card as one of two equal answers. Now a new person sees ONE card, "Add photos", with the two ways that need
// nothing installed: a folder on this computer (Chrome/Edge) and pictures from this device (any browser, phones
// too). Pairing, typing an address and the helper's page sit in one closed "Use the Nimrod helper instead",
// which names who it is for. AGAINST, argued: somebody setting up a screen nobody can press Allow on now has to
// open a closed section to find the only path that survives a restart unattended. The section's first line names
// exactly that case, and that person is setting up a screen deliberately; a newcomer reading "install a program"
// first is the commoner and costlier mistake. The 2026-09-10 finding below still stands; it is now the helper's
// first bullet rather than the panel's opening question.
//
// *** "TYPE ITS ADDRESS" IS ONE LINE AT THE FOOT OF "ADD PHOTOS" (note BO, 2026-10-10). *** Mike looked for "Type an
// address instead" in Add photos and couldn't find it: it was two closed sections deep. The line names who it is for
// ("Photos from another computer on your network, or a Nimrod helper?") and opens the form where it already lives.
// FOR this placement: it is where a person adding photos looks; it comes AFTER the two everyday ways, so a newcomer
// still reads those first; and the form stays beside the words that say what an address means (localhost = whichever
// screen shows it). AGAINST: it brings the words "address" and "helper" back into the card that 2026-10-09 cleared of
// them, and somebody may follow it when a folder would have done. Rejected alternatives: lifting the address form
// itself into Add photos (a technical form among the everyday ways, and pairing - the better path for a helper -
// left behind in the closed section); a separate third card (one more card to read past for everybody).
// What happens after it is typed, from a computer that isn't the screen: media_sources.js checkFromHere.
//
// (Before 2026-10-09:) TWO WAYS IN, and which one is RIGHT depends on a question, not on which is easier to
// set up — so the panel led with that question, the same pattern modules.html uses
// ("Start here: can they press anything?"): is this the screen you're on right now, or a
// screen somewhere else nobody sits at to answer a permission prompt?
//
// WHY THE QUESTION MATTERS AND ISN'T JUST FRAMING: tested directly (2026-09-10, see
// MIKE_CHANGE_LIST.md §3b-update) that a folder-picker grant does NOT survive a Chromium
// restart on a bare `--kiosk` launch — queryPermission() came back "prompt", not "granted",
// after a real kill-and-relaunch. So "this screen, right now" genuinely means someone is
// there to re-grant it when that lapses, and "somewhere else" genuinely means the agent is
// the only one of the two that survives unattended. The real test underneath the copy is
// "will a person be there to tap Allow again", not "which device" — but "which screen" is
// the readable proxy a caregiver can actually answer, so that's what the copy asks.
//
// The folder picker still needs nothing installed, so it still gets top billing in ITS
// OWN card — the fork doesn't invert that. It just stops implying the agent path is a
// worse, more advanced fallback, when for an unattended screen it's the only one that works.
//
// THE FOLDER PICKER IS ALSO THE SHARING STORY, and the panel never said so. Google Drive
// for Desktop, OneDrive and Dropbox all mount as an ORDINARY FOLDER, so pointing the
// picker at a synced folder means everyone with access to that folder can put photos in
// it and they appear on the screen — with nothing installed beyond the sync client the
// family already has, and nothing typed. That is the answer to "how do I get pictures to
// Grandma's screen", and it was invisible because the panel only said "on this computer".
//
// THE AGENT NO LONGER NEEDS ANYONE TO TRANSCRIBE A URL. Run it with --pair, it prints six
// characters, you type them here. That is the whole flow, and it is the same one Plex,
// Chromecast and Tailscale use — none of which ask you for an IP address.
//
// The address the source ends up with is worked out HERE and not on the server, because
// the agent genuinely cannot know which of its addresses this browser can reach:
// `localhost` only when they are the same machine, a LAN address only from the same
// network. So claiming a code hands back CANDIDATES, `findReachable` asks each one who it
// is, and the first that answers with the right agent id becomes the source. The question
// "which address do I type" no longer exists.
//
// Installing the agent is still an IT job — Python, a terminal, something left running —
// so that section stays labeled `advanced` and says so plainly. Pairing removes the part
// that was needlessly hard, not the part that is inherently a setup task.
//
// THE MODEL, unchanged by either: the platform NEVER stores media, only a reference to
// where it lives. Agent sources are per-USER (a base_url, shared across devices); folder
// sources are per-DEVICE (a handle in IndexedDB that cannot leave the machine — see
// folder_source.js). The panel labels which is which, because "why don't my photos show
// up on the other screen?" is otherwise a genuinely confusing afternoon.

import {
  createMediaSourcesClient, resolveListing, findReachable, normalizeCode, PAIR_CODE_LEN, checkFromHere, addressScope,
  rememberReached,   // desktop prompt (2026-10-10)
  // remove this picture (2026-10-10): "When a picture is removed: keep it here / remove it here too", on each source
  onRemoveOf, ON_REMOVE_LABEL, ON_REMOVE_CHOICES, ON_REMOVE_WORDS, ON_REMOVE_MOVE,
} from './media_sources.js';
import { createProfilesClient } from './profile.js';
import {
  isFolderPickerSupported, pickFolder, folderPermission, requestFolderAccess,
  folderWritePermission, requestFolderWrite,   // remove this picture: only looked at, and asked only on a press
} from './folder_source.js';
import { createPresetLibrary } from './presets.js';
import { mountMusicCard } from './music_card.js';   // (row 2.246) the person's music favourites
// photo sources first (2026-10-09): the second everyday way in, and the helper's page for the advanced one.
import { addDevicePictures, setDevicePhotosOn } from './device_pictures.js';
import { HELPER_PAGE, HELPER_DOWNLOADS } from './nimrod_helper.js';
// Reused rather than re-implemented (§0g/register #255 point 4: "one code path, not two") —
// the exact parsing `youtube.js`'s own Add-video/Use-playlist controls already do. Importing
// this file is safe here: ES modules are evaluated once per resolved URL, so on every page
// that already loads the 'youtube' module (every real page this panel is mounted on) this is
// the SAME module instance, not a second `registerModule('youtube', …)` call.
// Row 2.22 (2026-10-14): a preset is edited with the module's own settings form, not typed lines.
import { mountPresetEditor } from './preset_editor.js';
import { entryWords } from './lineup.js';
import { VOICE_OPEN_QUIET_MS } from './voice_open.js';   // row 2.90: the same choices as the screen's own row

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const DEFAULT_URL = 'http://localhost:8770';

// a typed address (2026-10-10, note BO): the words when an address can't be checked from this computer without the
// browser asking. The same sentence on the card and after saving, so a person reads one thing, not two.
// A "localhost" helper checked from a computer it isn't meant for (chat note BR 1, Mike 2026-10-12: "Photos on the
// drive" said not reachable on his desktop, where no photo program runs). Not a problem, so not in red.
export const LOCALHOST_ELSEWHERE = 'This is the photo program on a screen’s own computer. It works on that screen; none is running on this one.';
export const CANT_CHECK_HERE = 'This address is on the screen that uses it — it can’t be checked from here.';
// A folder the whole account has, on a screen in a room: the server lets a screen add one, and not change or remove one
// (app.py move_source, remove_source), so the card says where that is done instead of offering what would be refused.
export const CHANGE_SIGNED_IN = 'To disconnect this folder, or to choose what happens when a picture is removed, open Media on your own phone or computer, signed in.';
export const ADD_SIGNED_IN = 'That folder is already here for one person. To share it with everyone, add it from your own phone or computer, signed in.';
function cantCheckWords(reach) {
  return reach && reach.why === 'denied'
    ? 'This address is on the screen that uses it — this browser is set not to reach your network, so it can’t be checked from here.'
    : CANT_CHECK_HERE;
}

// photo sources first (2026-10-09): where somebody setting the media agent up by hand reads how. The public repo's own
// copy of web/media_agent/deploy/README.md, because nothing else public explains it yet; the helper's page
// (HELPER_PAGE) is the plain one, and says when its download is not ready. A constant, not a setting: it is where the
// project keeps its notes, not a choice anybody using the site makes. Change it here if the notes move.
export const AGENT_SETUP_NOTES = 'https://github.com/nimrod-ecosystem/Nimrod/blob/main/web/media_agent/deploy/README.md';

// `client`, `resolve` and `folders` are injectable so the test can drive every state
// without a server, a media agent, or a real folder-permission prompt.
export function mountMedia(root, {
  user = null,
  client = null,
  resolve = resolveListing,
  folders = null,
  // `pairs` and `fetchAgent` are injectable for the same reason everything else here is:
  // the test drives a full pairing — claim, probe, save — with no server and no agent.
  pairs = null,
  fetchAgent = (...a) => fetch(...a),
  // Presets (register #255) — `presets` is an already-built `createPresetLibrary()` handle,
  // injectable exactly like `client` is, so the test drives create/list/edit/delete with no
  // server. Without one, `personId` + `makeUserState` build a real one (per-person — see
  // presets.js's header for the full scope argument). `makeUserState` is `home.js`'s OWN
  // per-person state factory, ALREADY curried onto the current person — the exact `(key, opts)
  // => handle` shape `inputs.js`/`output_panel.js` already receive under this same name, and
  // exactly what `createPresetLibrary({ makeState })` wants — `personId` is passed alongside it
  // only as the "has a person resolved at all" guard, never re-applied to the call.
  presets = null,
  personId = null,
  makeUserState = null,
  personName = '',   // (row 2.246) whose music favourites the card shows, by name; '' says nothing
  // photo sources first: `devicePics` keeps pictures from this device and turns them on as a photo source; `helper`
  // is whether the helper's download is published (HELPER_DOWNLOADS). Both injectable for the suite.
  devicePics = { add: addDevicePictures, setOn: setDevicePhotosOn },
  helperReady = !!(HELPER_DOWNLOADS && HELPER_DOWNLOADS.windows && HELPER_DOWNLOADS.windows.url),
  // a typed address (2026-10-10): may this page check a helper's address without the browser asking first?
  // (media_sources.js checkFromHere). Injectable so the suite can be "another computer" while it runs on 127.0.0.1.
  checkHere = (src) => checkFromHere(src && src.base_url),
} = {}) {
  const sources = client || createMediaSourcesClient({ user });
  const pairClient = pairs || createProfilesClient({ user });
  // Only torn down here if THIS call built it — an injected `presets` handle is the caller's
  // to manage, the same way an injected `client` is never destroyed by this file either.
  const ownsPresetLib = !presets;
  const presetLib = presets || ((personId && makeUserState)
    ? createPresetLibrary({ makeState: makeUserState })
    : null);
  const fs = folders || {
    isSupported: isFolderPickerSupported,
    pick: pickFolder,
    permission: folderPermission,
    request: requestFolderAccess,
    writePermission: folderWritePermission,   // remove this picture
    requestWrite: requestFolderWrite,
  };
  let list = [];
  let busy = false;

  const supported = fs.isSupported();

  root.innerHTML = `
    <div class="home">
      <div class="h-intro">
        <h1>Media</h1>
        <p>Your photos and videos stay on your own computer, phone or tablet. Nimrod only remembers
          <b>where</b> they are. Nothing is sent to the site.</p>
        <p><a href="#" role="button" data-to-music>Music favorites and playlists</a> are on this page too.</p>
      </div>

      <div class="h-card" data-add-photos>
        <div class="h-card-head"><b>Add photos</b> <span class="h-tag">nothing to install</span></div>

        <div data-way="folder">
          <p><b>A folder on this computer</b></p>
          ${supported
            ? `<p class="h-quiet">The browser opens the folder and asks you to press <b>Allow</b>.
                 Your photos stay where they are, and the folder is remembered on this device. After
                 the browser restarts it may ask again: one press of Allow on this screen.</p>
               <p class="h-quiet"><b>Photos in Google Drive, OneDrive or Dropbox?</b> If their app is
                 on this computer, your photos are already a folder here (Google Drive’s is usually
                 <b>G:\\My Drive</b>). Choose a folder inside it. Anyone you share that folder with can
                 add photos from their phone, and they turn up here.</p>
               <button class="h-btn h-primary" data-pick>Choose a folder…</button>`
            : `<p class="h-quiet">This browser can’t open a folder (that needs Chrome or Edge).
                 Add pictures from this device instead, just below.</p>`}
        </div>

        <div data-way="device">
          <p><b>Pictures from this device</b></p>
          <p class="h-quiet">Choose pictures and a copy is kept in this browser, on this device only.
            Works in any browser, phones and tablets too. Nothing is sent to Nimrod. Clearing this
            site’s data in the browser removes them.</p>
          <button class="h-btn" data-add-pictures>Add pictures…</button>
          <input type="file" data-picture-file accept="image/*" multiple hidden>
        </div>

        <p class="h-quiet" data-way="address">Photos from another computer on your network, or a Nimrod helper?
          <a href="#" role="button" data-open-address>Type its address</a></p>
      </div>

      <div class="h-msg" data-msg></div>
      <div class="h-list" data-list><p class="h-loading">Loading…</p></div>

      <!-- Above the helper (row 2.944): the lists are looked for on this page, and under the advanced part they were far down. -->
      <div data-music-card-host></div>

      <details class="h-card" data-helper>
        <summary><b>Use the Nimrod helper instead</b> <span class="h-tag">advanced</span></summary>
        <p class="h-quiet">A small program you install on a computer. Most people don’t need it.
          It is for:</p>
        <ul class="h-quiet">
          <li><b>A screen nobody can press Allow on after a restart</b>, like a screen on a wall
            that turns itself on. With the helper, a restart leaves no Allow to press.</li>
          <li><b>Other devices showing this computer’s folders</b>: a tablet or another screen in
            the house. The helper doesn’t do this by itself yet. Its media agent can, if someone
            sets it up by hand. (The media agent is the part of the helper that reads a folder of
            photos and videos.) See its setup notes below.</li>
        </ul>
        <p class="h-quiet"><a href="${esc(HELPER_PAGE)}" data-helper-link>About the Nimrod helper</a>
          ${helperReady ? '' : '(the download isn’t ready yet)'} ·
          <a href="${esc(AGENT_SETUP_NOTES)}" target="_blank" rel="noopener" data-agent-notes>Media agent setup notes</a>
          (for someone comfortable typing commands into a computer)</p>

        <p class="h-quiet">Once it is running, it shows a <b>six-character code</b>. Type it here
          and the two find each other. You never need to know its address.</p>
        <form class="h-new" data-pair>
          <input type="text" data-code placeholder="Pairing code (for example 7KJ4QW)"
                 aria-label="pairing code" maxlength="12" autocomplete="off"
                 spellcheck="false" class="m-code" required>
          <button type="submit" class="h-btn h-primary">Connect</button>
        </form>
        <div class="h-msg" data-pairmsg></div>

        <details data-advanced>
          <summary><b>Type an address instead</b></summary>
          <p class="h-quiet"><b>Only if the pairing code will not do</b>. That is a media agent that
            cannot reach the internet to get a code, or one at a fixed address you already know.</p>
          <p class="h-quiet">Unlike a folder, this is remembered for <b>your whole account</b>.
            <b>${DEFAULT_URL}</b> is a special case. It means “ask the media agent on whichever
            computer is showing the screen”. So one entry covers every screen that runs its own
            media agent. For one particular computer, give its address on the network instead.</p>
          <p class="h-quiet">You can type it from any computer. The screen that uses it checks it.
            An address on this computer or your home network isn’t checked from here unless the
            browser already allows it, so the browser doesn’t stop to ask you; it is saved either way.</p>
          <form class="h-new" data-new>
            <input type="text" data-label placeholder="Name it (for example the living room screen)"
                   aria-label="source name" required>
            <input type="text" data-url placeholder="${DEFAULT_URL}" value="${DEFAULT_URL}"
                   aria-label="agent address" required>
            <button type="submit" class="h-btn">Connect</button>
          </form>
        </details>
      </details>

      <div class="h-card h-presets">
        <div class="h-card-head"><h2>Presets</h2></div>
        <p class="h-quiet">Save a module’s settings under a name. Then more than one dashboard can
          use them. For example, set up a YouTube playlist and schedule once and use it everywhere.
          You do not have to enter it again on every screen. A dashboard that never picks a preset
          keeps its own settings, unchanged.</p>
        <div class="h-msg" data-preset-msg></div>
        <div class="h-list" data-preset-list><p class="h-loading">Loading…</p></div>
        <form class="h-new h-preset-form" data-preset-form>
          <input type="text" data-preset-name placeholder="Name this preset (for example Saturday cartoons)"
                 aria-label="preset name" required>
          <!-- Its own line (Mike, 2026-10-14: "Move that down to it's own line"): which module the preset is for. -->
          <label class="h-preset-type" style="flex:1 1 100%;display:flex;align-items:center;gap:.5em">For
            <select data-preset-type style="min-width:0" aria-label="which module this preset is for">
              <option value="youtube">YouTube</option>
              <option value="lineup">Lineup (turns between modules, by day and time)</option>
              <option value="archive">Internet Archive (old films, radio, music and books)</option>
            </select>
          </label>
          <!-- Row 2.22 (Mike, 2026-10-14): "replace the one on the media page with the one from the Youtube settings".
               The real YouTube settings form, editing this preset (preset_editor.js). -->
          <div data-preset-editor style="width:100%;flex:1 1 100%"></div>
          <!-- Row 2.93 (Mike, 2026-10-15): "an option to make any preset for any module the default for that module,
               otherwise it's plain". A panel of that module that has chosen nothing of its own uses it. -->
          <label class="chk" style="flex:1 1 100%"><input type="checkbox" data-preset-default> Use this for any panel of this
            module that has nothing of its own (one default per module)</label>
          <!-- Row 2.90 (Mike, 2026-10-15: "pick a duration when setting up the module in the preset"): how long this module,
               opened by voice ("computer please open youtube"), stays before going back by itself. Used from the
               module's default preset; "the screen's own setting" leaves it to each screen. -->
          <label style="flex:1 1 100%;display:flex;align-items:center;gap:.5em;flex-wrap:wrap">Opened by voice, it goes back
            by itself after nothing is pressed for
            <select data-preset-voice-ms>
              <option value="0">the screen's own setting</option>
              ${VOICE_OPEN_QUIET_MS.map((ms) => `<option value="${ms}">${ms < 60000 ? `${ms / 1000} seconds` : `${ms / 60000} minute${ms === 60000 ? '' : 's'}`}</option>`).join('')}
            </select></label>
          <button type="submit" class="h-btn h-primary" data-preset-save>Save preset</button>
          <button type="button" class="h-btn" data-preset-cancel hidden>Cancel edit</button>
        </form>
      </div>
    </div>`;

  const el = (sel) => root.querySelector(sel);
  const listEl = el('[data-list]');
  const msgEl = el('[data-msg]');

  const say = (text, bad = false) => {
    msgEl.textContent = text || '';
    msgEl.classList.toggle('bad', !!bad);
  };

  // Probe a source the way a module will, so "saved" and "actually works" are not confused.
  // A stopped agent or a lapsed folder permission otherwise shows up much later as a blank
  // screen at a bedside, which is the worst possible place to discover it.
  async function probe(src, { here = false } = {}) {
    const cell = root.querySelector(`[data-probe="${CSS.escape(src.id)}"]`);
    if (!cell) return;
    cell.textContent = 'checking…';
    cell.classList.remove('bad');

    // a typed address (2026-10-10, note BO): an address on this computer or the home network is checked from here
    // only when that can't make the browser ask (media_sources.js checkFromHere argues it). Otherwise it says so -
    // not in red: nothing is known to be wrong - and offers the check as a press, which is somebody asking for it.
    const isAgent = src.kind !== 'folder' && src.kind !== 'device';
    const scope = isAgent ? addressScope(src.base_url) : null;
    if (isAgent && !here) {
      let reach;
      try { reach = await checkHere(src); } catch { reach = { check: false, why: 'would-ask' }; }
      if (!reach || reach.check === false) {
        cell.innerHTML = `${esc(cantCheckWords(reach))} `
          + `<button class="h-btn" data-check-here="${esc(src.id)}">Check on this computer</button>`;
        cell.querySelector('[data-check-here]').addEventListener('click', () => probe(src, { here: true }));
        return;
      }
    }

    if (src.kind === 'folder') {
      const perm = await fs.permission(src.id);
      if (perm === 'missing') {
        cell.textContent = 'this device no longer has this folder — connect it again';
        cell.classList.add('bad');
        return;
      }
      if (perm !== 'granted') {
        // Not an error state to hide: the browser drops folder permission on restart unless
        // it was granted persistently, and someone has to click to restore it.
        cell.innerHTML = 'needs permission again — '
          + `<button class="h-btn" data-allow="${esc(src.id)}">Allow access</button>`;
        cell.classList.add('bad');
        cell.querySelector('[data-allow]').addEventListener('click', () => allow(src));
        return;
      }
    }

    try {
      // every folder inside (2026-10-10, row 2.78): counted with the folders inside, which is what a panel shows by
      // default - a Pictures folder of dated folders reads "ready — 2850 items in 57 folders", not "no photos".
      const listing = await resolve(src, '', { deep: true });
      // desktop prompt (2026-10-10): an address that answered "Check on this computer" is remembered, so the panels
      // here (Photos, Personal videos, Music, Wallpaper) use it from then on without asking again (quietReach).
      if (here && isAgent) rememberReached(src.base_url);
      const albums = listing.albums || [];
      const n = listing.count;
      const nf = listing.deep && Array.isArray(listing.folders) ? listing.folders.length : 0;
      cell.textContent = n
        ? `ready — ${n} item${n === 1 ? '' : 's'}${nf ? ` in ${nf} folder${nf === 1 ? '' : 's'}` : ''}`
          + `${scope === 'loopback' ? ', on this computer' : ''}`
        : (albums.length
            ? `no photos in this folder itself — folders inside it: ${albums.join(', ')}`
            : 'this folder is empty');
      cell.classList.toggle('bad', !n);
    } catch {
      const localElsewhere = src.kind !== 'folder' && src.kind !== 'device' && scope === 'loopback';
      cell.textContent = src.kind === 'folder'
        ? 'could not read this folder'
        : src.kind === 'device' ? 'could not read the pictures kept on this device'   // photo sources first
          // a typed address: "localhost" checked from here is THIS computer, which may not be the screen that uses it.
          : scope === 'loopback'
            ? LOCALHOST_ELSEWHERE
            : 'can’t be reached — is the helper (media agent) running on that computer?';
      cell.classList.toggle('bad', !localElsewhere);
    }
  }

  async function allow(src) {
    const res = await fs.request(src.id);
    if (res === 'granted') { say(''); probe(src); }
    else say('Access was not granted, so those photos can’t be shown.', true);
  }

  function card(s) {
    const where = s.kind === 'folder'
      ? 'a folder on this device'
      : s.kind === 'device' ? 'pictures added on this device'   // photo sources first
        : esc(s.base_url || '');
    const scope = (s.kind === 'folder' || s.kind === 'device') ? 'this device only' : 'all your devices';
    // remove this picture (2026-10-10): the source's own choice, set here where it was added. Not offered for the
    // pictures added on this device (they live in this browser; nothing is moved).
    const fixed = s.kind !== 'folder' && s.kind !== 'device' && typeof sources.canChange === 'function' && !sources.canChange();
    const choice = fixed ? `
        <p class="h-quiet" data-signed-in-only="${esc(s.id)}">${esc(CHANGE_SIGNED_IN)}</p>` : s.kind === 'device' ? '' : `
        <label class="h-quiet" data-on-remove-row="${esc(s.id)}">${esc(ON_REMOVE_LABEL)}:
          <select data-on-remove="${esc(s.id)}" aria-label="${esc(ON_REMOVE_LABEL)}">
            ${ON_REMOVE_CHOICES.map((o) => `<option value="${esc(o.value)}"${onRemoveOf(s) === o.value ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}
          </select>
        </label>
        <div class="h-quiet" data-on-remove-note="${esc(s.id)}"></div>`;
    return `
      <div class="h-card">
        <div class="h-card-head">
          <b>${esc(s.label)}</b>
          ${fixed ? '' : `<button class="h-btn" data-remove="${esc(s.id)}">Disconnect</button>`}
        </div>
        <div class="h-quiet">${where} · ${scope}</div>
        <div class="h-quiet" data-probe="${esc(s.id)}">checking…</div>${choice}
      </div>`;
  }

  // remove this picture: the words under the choice. For a browser folder set to "remove it here too", whether this
  // browser may change it - LOOKED AT, never asked - and a press that asks ("Allow removing here").
  async function onRemoveNote(s) {
    const cell = root.querySelector(`[data-on-remove-note="${CSS.escape(s.id)}"]`);
    if (!cell) return;
    if (onRemoveOf(s) !== ON_REMOVE_MOVE) { cell.textContent = ON_REMOVE_WORDS.keep; return; }
    const parts = [ON_REMOVE_WORDS.remove];
    if (s.kind === 'folder') {
      let perm = 'prompt';
      try { perm = typeof fs.writePermission === 'function' ? await fs.writePermission(s.id) : 'prompt'; } catch { perm = 'prompt'; }
      parts.push(perm === 'granted' ? ON_REMOVE_WORDS.folderOk : ON_REMOVE_WORDS.folderAsks);
      parts.push(ON_REMOVE_WORDS.drive);
      cell.innerHTML = esc(parts.join(' '))
        + (perm === 'granted' || typeof fs.requestWrite !== 'function' ? ''
          : ` <button class="h-btn" data-allow-remove="${esc(s.id)}">${esc(ON_REMOVE_WORDS.allow)}</button>`);
      cell.querySelector('[data-allow-remove]')?.addEventListener('click', async () => {
        let got = 'denied';
        try { got = await fs.requestWrite(s.id); } catch { got = 'denied'; }
        if (got !== 'granted') say('Permission to change that folder was not given, so removed pictures stay in it.', true);
        else say('');
        onRemoveNote(s);
      });
      return;
    }
    parts.push(ON_REMOVE_WORDS.agent, ON_REMOVE_WORDS.drive);
    cell.textContent = parts.join(' ');
  }
  async function setOnRemove(s, value) {
    if (typeof sources.setOnRemove !== 'function') { say('This can’t be changed here.', true); return; }
    try {
      const saved = await sources.setOnRemove(s.id, value);
      s.on_remove = (saved && saved.on_remove) || value;
      say(value === ON_REMOVE_MOVE ? `“${s.label}”: removed pictures are moved to its Removed folder.`
        : `“${s.label}”: removed pictures stay in it.`);
    } catch (err) {
      console.error(err);
      say('That couldn’t be saved — try again.', true);
      const sel = root.querySelector(`[data-on-remove="${CSS.escape(s.id)}"]`);
      if (sel) sel.value = onRemoveOf(s);
    }
    onRemoveNote(s);
  }

  function render() {
    listEl.innerHTML = list.length
      ? list.map(card).join('')
      : `<p class="h-loading">No photos connected yet. ${supported
            ? 'Choose a folder or add pictures above to get started.'
            : 'Add pictures above to get started.'}</p>`;

    for (const b of root.querySelectorAll('[data-remove]')) {
      b.addEventListener('click', () => remove(b.dataset.remove));
    }
    for (const s of list) {
      probe(s);
      // remove this picture
      root.querySelector(`[data-on-remove="${CSS.escape(s.id)}"]`)?.addEventListener('change', (e) => setOnRemove(s, e.target.value));
      onRemoveNote(s);
    }
  }

  // ------------------------------------------------------------- Presets (register #255)
  //
  const presetSay = (text, bad = false) => {
    const m = el('[data-preset-msg]');
    if (!m) return;
    m.textContent = text || '';
    m.classList.toggle('bad', !!bad);
  };

  function summarizePreset(p) {
    const s = p.settings || {};
    // (row 2.87) A Lineup: its turns, as the sentences they are.
    if (p.type === 'lineup') {
      const list = Array.isArray(s.entries) ? s.entries : [];
      const name = (id) => presetLib?.getPreset(id)?.name || '';
      // A dashboard entry's name, once the account's dashboards are known ("a dashboard" until then, never "gone").
      if (list.some((e) => e && e.module === 'dashboard')) askDashboards();
      const board = (id) => (knownDashboards ? (knownDashboards.find((d) => d && d.id === id)?.name || '') : 'a dashboard');
      return list.length ? list.map((e) => entryWords(e, { presetName: name, showName: board })).join(' · ') : 'no turns yet';
    }
    // (note FT 2) The Internet Archive: how many items.
    if (p.type === 'archive') {
      const n = String(s.items || '').split(/[\s,;]+/).filter(Boolean).length;
      return n ? `${n} item${n === 1 ? '' : 's'}` : 'no items yet';
    }
    const n = Array.isArray(s.playlist) ? s.playlist.length : 0;
    const sched = Array.isArray(s.schedule) ? s.schedule.length : 0;
    const bits = [`${n} video${n === 1 ? '' : 's'}`];
    if (s.playlistId) bits.push('a playlist link');
    if (sched) bits.push(`${sched} schedule ${sched === 1 ? 'entry' : 'entries'}`);
    bits.push(s.shuffle === false ? 'shuffle off' : 'shuffle on');
    return bits.join(' · ');
  }

  function presetCard(p) {
    return `
      <div class="h-card">
        <div class="h-card-head">
          <b>${esc(p.name)}</b>${p.isDefault ? ' <span class="h-quiet" data-default-badge>(the default)</span>' : ''}
          <span>
            <button class="h-btn" data-edit-preset="${esc(p.id)}">Edit</button>
            <button class="h-btn" data-remove-preset="${esc(p.id)}">Delete</button>
          </span>
        </div>
        <div class="h-quiet">${esc(p.type)} · ${esc(summarizePreset(p))}</div>
      </div>`;
  }

  function renderPresets() {
    const box = el('[data-preset-list]');
    if (!box) return;
    if (!presetLib) {
      box.innerHTML = '<p class="h-loading">To use presets, sign in and set up a dashboard.</p>';
      return;
    }
    const rows = presetLib.listPresets();
    box.innerHTML = rows.length ? rows.map(presetCard).join('')
      : '<p class="h-loading">No presets saved yet.</p>';
    for (const b of root.querySelectorAll('[data-edit-preset]')) {
      b.addEventListener('click', () => startEditPreset(b.dataset.editPreset));
    }
    for (const b of root.querySelectorAll('[data-remove-preset]')) {
      b.addEventListener('click', () => removePreset(b.dataset.removePreset));
    }
  }

  let editingPresetId = null;
  // Row 2.22 (2026-10-14): the preset's form is the module's own (preset_editor.js), remade for each preset edited.
  let presetEditor = null;
  // (row 2.87) A Lineup's dashboard entries pick from the account's dashboards: asked for once, when first needed;
  // the form and the cards are drawn again when they arrive.
  let knownDashboards = null;
  let dashboardsAsked = false;
  function askDashboards() {
    if (dashboardsAsked) return;
    dashboardsAsked = true;
    Promise.resolve(pairClient.list?.()).then((list) => {
      knownDashboards = (Array.isArray(list) ? list : []).map((d) => ({ id: d.id, name: d.name }));
      try { presetEditor?.setDashboards?.(knownDashboards); } catch (err) { console.error('media: dashboards', err); }
      try { renderPresets(); } catch { /* not drawn yet */ }
    }).catch(() => { knownDashboards = []; });
  }
  function openPresetEditor(type, settings = {}) {
    try { presetEditor?.destroy(); } catch { /* gone */ }
    presetEditor = null;
    const host = el('[data-preset-editor]');
    if (!host) return;
    // (row 2.87) A Lineup's rows offer each module's own presets: the person's saved ones, read now.
    let presets = [];
    try { presets = presetLib ? presetLib.listPresets() : []; } catch { presets = []; }
    if (type === 'lineup') askDashboards();
    try { presetEditor = mountPresetEditor(host, { type, settings, presets, dashboards: knownDashboards || [] }); }
    catch (err) { console.error('media: preset editor', err); host.textContent = 'The settings form could not be shown.'; }
  }

  function resetPresetForm() {
    editingPresetId = null;
    el('[data-preset-form]')?.reset();
    openPresetEditor(el('[data-preset-type]')?.value || 'youtube', {});
    const cancel = el('[data-preset-cancel]');
    if (cancel) cancel.hidden = true;
    const save = el('[data-preset-save]');
    if (save) save.textContent = 'Save preset';
  }

  function startEditPreset(id) {
    const p = presetLib?.getPreset(id);
    if (!p) return;
    editingPresetId = id;
    el('[data-preset-name]').value = p.name;
    el('[data-preset-type]').value = p.type;
    el('[data-preset-default]').checked = p.isDefault === true;
    el('[data-preset-voice-ms]').value = String(Number(p.settings?.voiceOpenMs) || 0);
    // The preset's own settings in the module's own form: nothing on a screen changes until Save.
    openPresetEditor(p.type, p.settings || {});
    el('[data-preset-cancel]').hidden = false;
    el('[data-preset-save]').textContent = 'Save changes';
    presetSay('');
  }

  async function savePresetFromForm() {
    if (!presetLib) {
      presetSay('To use presets, sign in and set up a dashboard.', true);
      return;
    }
    const name = el('[data-preset-name]').value.trim();
    if (!name) { presetSay('Give the preset a name.', true); return; }
    const type = el('[data-preset-type]').value;
    const settings = presetEditor ? presetEditor.values() : {};
    // Row 2.90: how long it stays when opened by voice (0 = the screen's own setting, so nothing is kept).
    const voiceMs = Number(el('[data-preset-voice-ms]')?.value) || 0;
    if (voiceMs > 0) settings.voiceOpenMs = voiceMs;
    try {
      await presetLib.savePreset({ id: editingPresetId, type, name, settings, isDefault: !!el('[data-preset-default]')?.checked });
      const wasEdit = !!editingPresetId;
      resetPresetForm();
      renderPresets();
      presetSay(wasEdit ? 'Preset updated.' : 'Preset saved.');
    } catch (err) {
      console.error(err);
      presetSay(err.message || 'That preset could not be saved.', true);
    }
  }

  async function removePreset(id) {
    if (!presetLib) return;
    try {
      await presetLib.deletePreset(id);
      if (editingPresetId === id) resetPresetForm();
      renderPresets();
      presetSay('Preset deleted.');
    } catch (err) {
      console.error(err);
      presetSay('That preset could not be deleted.', true);
    }
  }

  async function refreshPresets() {
    if (!presetLib) { renderPresets(); return; }
    try {
      await presetLib.load();
      renderPresets();
      presetLib.startPolling?.();
    } catch (err) {
      console.error(err);
      const box = el('[data-preset-list]');
      if (box) box.innerHTML = '<p class="h-loading">Could not load your presets.</p>';
    }
  }

  el('[data-preset-form]').addEventListener('submit', (e) => {
    e.preventDefault();
    // The module's own form sits inside this one, and its Add / Use playlist buttons (and Enter in its boxes) submit
    // too: only the page's own Save saves the preset.
    if (!(e.submitter && e.submitter.matches('[data-preset-save]'))) return;
    savePresetFromForm();
  });
  openPresetEditor('youtube', {});
  // Another module picked: its own form (only YouTube's today; a Lineup preset is next, row 2.87).
  el('[data-preset-type]').addEventListener('change', (e) => { if (!editingPresetId) openPresetEditor(e.target.value, {}); });
  el('[data-preset-cancel]').addEventListener('click', () => resetPresetForm());
  // Kept live: a preset saved or deleted from a DIFFERENT screen (or this same section on
  // another tab) should not need a manual reload to show up here — the same expectation
  // `state.subscribe` already sets for every other saved setting in this codebase.
  presetLib?.subscribe?.(() => renderPresets());

  async function refresh() {
    try {
      list = await sources.list();
      render();
    } catch (err) {
      console.error(err);
      listEl.innerHTML = '<p class="h-loading">Could not load your connected photos.</p>';
    }
    await refreshPresets();
  }

  async function choose() {
    if (busy) return;
    busy = true;
    say('');
    try {
      await fs.pick('');
      await refresh();
      say('Folder connected.');
    } catch (err) {
      // An AbortError just means they closed the picker — that is not a failure to report.
      if (err && err.name === 'AbortError') say('');
      else { console.error(err); say('That folder could not be opened.', true); }
    } finally { busy = false; }
  }

  // photo sources first (2026-10-09): pictures from this device. The files are copied into this browser
  // (device_pictures.js), then the device's pictures are turned on as a photo source here, so a photos panel lists them.
  async function addPictures(files) {
    if (busy) return;
    const list0 = Array.from(files || []);
    if (!list0.length) return;
    busy = true;
    say('Adding…');
    try {
      const { added, skipped } = await devicePics.add(list0);
      if (!added.length) { say('Those weren’t pictures, so nothing was added.', true); return; }
      devicePics.setOn(true);
      await refresh();
      say(`Added ${added.length} picture${added.length === 1 ? '' : 's'}`
        + `${skipped ? ` (${skipped} file${skipped === 1 ? ' wasn’t a picture' : 's weren’t pictures'})` : ''}. `
        + 'A Photos panel on this device can show them: “Added on this device”.');
    } catch (err) {
      console.error(err);
      say('Those pictures couldn’t be kept in this browser.', true);
    } finally { busy = false; }
  }

  async function add(label, base_url) {
    if (busy) return;
    busy = true;
    say('');
    try {
      await sources.add({ label, base_url, kind: 'agent' });
      el('[data-label]').value = '';
      // a typed address (2026-10-10, note BO): saved for the account whether or not it can be checked here; it used
      // to say "Connected." either way, and then "not reachable" in red from a computer it was never meant for.
      let reach;
      try { reach = await checkHere({ base_url, kind: 'agent' }); } catch { reach = { check: false, why: 'would-ask' }; }
      await refresh();
      say(!reach || reach.check === false ? `${cantCheckWords(reach)} Saved.` : 'Saved. Whether it answers is shown below.');
    } catch (err) {
      console.error(err);
      // The server validates base_url, so a failure here is almost always a typo'd address.
      say(err?.status === 403 ? ADD_SIGNED_IN : 'That didn’t connect — check the address (it must start with http:// or https://).', true);
    } finally { busy = false; }
  }

  // Type a code -> claim it -> find the address that answers -> save the source.
  //
  // The two failures are told apart on purpose. A code that will not claim is a problem
  // with the CODE (mistyped, used, expired) and the server's sentence says which. A code
  // that claims but whose agent cannot be reached is a problem with the NETWORK, and
  // sending someone back to retype six characters they got right would waste their
  // evening — so it says that instead, and names what to check.
  async function claim(rawCode) {
    if (busy) return;
    busy = true;
    const pm = el('[data-pairmsg]');
    const tell = (t, bad = false) => { pm.textContent = t; pm.classList.toggle('bad', !!bad); };
    tell('Connecting…');
    try {
      const pairing = await pairClient.claimPairing(normalizeCode(rawCode));
      tell('Found it. Checking how to reach it…');
      const hit = await findReachable(pairing.base_urls, pairing.agent_id, { fetchImpl: fetchAgent });
      if (!hit) {
        // The code was spent by the claim, so say so — otherwise they retype it and get
        // "already used", which reads as a bug on top of a failure.
        tell(`Paired with “${pairing.label}”, but this browser cannot reach it. `
          + 'Both computers need to be on the same network, and the media agent has to be running. '
          + 'Restart the media agent for a new code and try again.', true);
        return;
      }
      await sources.add({ label: pairing.label, base_url: hit.base_url, kind: 'agent' });
      el('[data-code]').value = '';
      await refresh();
      tell(`Connected “${pairing.label}”.`);
    } catch (err) {
      console.error(err);
      tell(err?.status === 403 ? ADD_SIGNED_IN : err.message || 'That code did not work.', true);
    } finally { busy = false; }
  }

  async function remove(id) {
    if (busy) return;
    busy = true;
    try {
      await sources.remove(id);
      await refresh();
      say('Disconnected. Your files were not touched.');
    } catch (err) {
      console.error(err);
      say('That didn’t disconnect — try again.', true);
    } finally { busy = false; }
  }

  el('[data-pair]').addEventListener('submit', (e) => {
    e.preventDefault();
    const code = normalizeCode(el('[data-code]').value);
    const pm = el('[data-pairmsg]');
    if (code.length !== PAIR_CODE_LEN) {
      pm.textContent = `A pairing code is ${PAIR_CODE_LEN} characters.`;
      pm.classList.add('bad');
      return;
    }
    claim(code);
  });

  if (supported) el('[data-pick]').addEventListener('click', choose);
  // photo sources first: the button opens the file input (the click is the gesture the browser wants).
  const fileIn = el('[data-picture-file]');
  el('[data-add-pictures]').addEventListener('click', () => fileIn.click());
  fileIn.addEventListener('change', () => { const f = fileIn.files; addPictures(f).finally(() => { fileIn.value = ''; }); });

  // a typed address (2026-10-10, note BO): "Type its address" in the Add photos card opens the form where it lives -
  // inside the helper section, with the words that say what an address means - and puts the cursor in it.
  el('[data-open-address]').addEventListener('click', (e) => {
    e.preventDefault();
    const helper = el('[data-helper]');
    const adv = el('[data-advanced]');
    if (helper) helper.open = true;
    if (adv) adv.open = true;
    try { adv?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }); } catch { /* not scrollable here */ }
    try { el('[data-label]')?.focus?.({ preventScroll: true }); } catch { /* fine */ }
  });

  el('[data-new]').addEventListener('submit', (e) => {
    e.preventDefault();
    const label = el('[data-label]').value.trim();
    const url = el('[data-url]').value.trim();
    if (label && url) add(label, url);
  });

  el('[data-to-music]').addEventListener('click', (e) => {
    e.preventDefault();
    try { el('[data-music-card-host]')?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }); } catch { /* not scrollable here */ }
  });

  // (row 2.246, note FT 2) The person's music favourites, the same list every Music panel of theirs plays from.
  let musicCard = null;
  try {
    const mh = el('[data-music-card-host]');
    if (mh) musicCard = mountMusicCard(mh, { personId, whose: personName,
      makePersonState: makeUserState ? (_pid, key) => makeUserState(key) : null });
  } catch (err) { console.error('media: music favourites', err); }

  return {
    refresh,
    destroy() {
      try { musicCard?.destroy(); } catch { /* gone */ }
      // Only torn down when this call built the library itself — an injected `presets`
      // handle is the caller's own to manage (see `ownsPresetLib` above).
      if (ownsPresetLib) { try { presetLib?.destroy(); } catch { /* already gone */ } }
    },
  };
}
