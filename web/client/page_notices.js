// page_notices.js -- DO NOT DISTURB AND NOTIFICATIONS ON THE SITE'S OWN PAGES (note IB 1, row 2.481, 2026-12-10).
//
// Mike, after refreshing a screen: Do not disturb "works only in a dashboard. Notifications aren't any good if they
// don't work on every screen." A real screen (kiosk.html) draws both itself (kiosk.js: dnd_host.js, notify_host.js). The
// site's other pages did not: the settings pages (home.html) have no screen in them, and the screen inside Home and the
// Modules page is a preview (`embedded`), which skips both on purpose (a preview box is not the place for a question).
// This draws the SAME two hosts, with the same rules, over the page itself: the notice column in the corner, the pop-up,
// the frame while it is on, Yes / No / Done / End / OK. Nothing new is decided here; it is the kiosk's wiring, page-sized.
//
// WHOSE: the signed-in login's own person ("you": the first of the account's people, db.py `_PEOPLE_ORDER`), NOT whoever
// the sidebar's "For" names. Argued: "For" says whose SETTINGS the page edits; somebody editing another person's settings
// is still themselves, and must not be asked that person's questions or have that person's messages marked seen. AGAINST:
// a login several people share (a family tablet) shows the first person's; the screen's own person is the way to give
// that tablet to somebody else, as it is today. Signed out, or nobody on the account: nothing is drawn.
//
// NOT SAID OUT LOUD: a page has no output bus (the screen's voice, its speakers, quiet hours). The notices show and are
// answerable; speaking them on a page is a later step if it is wanted. An ANSWER to something asked here is the exception (Mike,
// 2027-01-01): a dashboard drawn in the page has a voice, and it says it (`nimrod-answer`, kiosk.js).
import { createDndHost } from './dnd_host.js';
import { createNotifyHost } from './notify_host.js';
import { askList, isAskWord, askablePeople, dndEndingMs } from './dnd.js';
import { createAnswerWatch, leaveNote, showMoment } from './ask_light.js';

/**
 * user        the signed-in login (no user: nothing is mounted, null is returned)
 * profiles    createProfilesClient's handle: people(), personStateURL(pid, key), personEventsURL(pid, stream), notifyGroupsURL()
 * createState, createEvents   the site's state.js / events.js makers (passed in, so a suite can hand fakes)
 * push        optional: the page's push socket, for rows that change elsewhere
 * doc         the page's document
 * Returns { ready, personId, dnd, notify, destroy } or null.
 */
export function mountPageNotices({ user, profiles, createState, createEvents = null, push = undefined, doc = typeof document !== 'undefined' ? document : null } = {}) {
  if (!user || !doc || !profiles || typeof profiles.people !== 'function' || typeof profiles.personStateURL !== 'function'
    || typeof createState !== 'function') return null;
  // WHERE ON A PAGE: the bottom right, not a screen's top left. Seen 2026-12-10 on Home: in the top left the large "Do not
  // disturb" covered the sidebar's name and first links, for as long as it is on (hours). The bottom right of the site's
  // pages is empty. A screen keeps its own corner (live_notices.css); only this layer moves.
  if (!doc.querySelector('style[data-page-notices-css]')) {
    const st = doc.createElement('style');
    st.setAttribute('data-page-notices-css', '');
    st.textContent = '[data-page-notices] > .live-notices{top:auto;left:auto;right:calc(env(safe-area-inset-right,0px) + 12px);'
      + 'bottom:calc(env(safe-area-inset-bottom,0px) + 12px);align-items:flex-end;max-width:calc(100% - 24px)}';
    doc.head.append(st);
  }
  const host = doc.createElement('div');
  host.className = 'page-notices';
  host.dataset.pageNotices = '';
  doc.body.append(host);
  let dnd = null, notify = null, answers = null, torn = false, personId = '';
  const makeState = (pid, key) => createState({ url: profiles.personStateURL(pid, key), user, cacheKey: `person:${user}:${pid}:${key}`, ...(push ? { push } : {}) });
  const show = (words) => showMoment({ host, words, ms: dndEndingMs(null) });
  const tell = (spoken) => { doc.dispatchEvent(new CustomEvent('nimrod-answer', { detail: { spoken, taken: false } })); };
  const onCommand = (e) => { if (dnd && e.detail && !e.detail.taken) e.detail.taken = dnd.command(e.detail.act, e.detail.extra || {}); };
  const ready = (async () => {
    let people = [];
    try { people = (await profiles.people()) || []; } catch (err) { console.error('page notices: the people', err); people = []; }
    if (torn || !people.length || !people[0]?.id) return;
    personId = people[0].id;
    try {
      dnd = createDndHost({
        host,
        people: async () => ((await profiles.people()) || []).map((x) => ({ id: x.id, name: x.name })),
        selfId: () => personId,
        makePersonState: makeState,
        askGlow: () => 'move', sign: () => 'words',   // (ask_light.js, dnd_sign.js) still where the device asks for less movement
        onAnswer: (words) => { show(words); tell(words); },
        onChange: () => { try { notify?.paint?.(); } catch { /* not built */ } },
        askFor: async (pid, row) => {
          // (2026-12-14) The same people the screens ask (dnd.js askablePeople), not notify.js's letter list.
          const list = askablePeople((await profiles.people()) || []);
          let groups = {};
          if (row?.askTo && !isAskWord(row.askTo) && typeof profiles.notifyGroupsURL === 'function') {
            const g = createState({ url: profiles.notifyGroupsURL(), user });
            try { await g.load(); for (const x of (g.get()?.groups || [])) groups[x.id] = Array.isArray(x.people) ? x.people : []; }
            catch (err) { console.error('page notices: the groups', err); groups = {}; }
            finally { try { g.destroy?.(); } catch { /* gone */ } }
          }
          return askList(row?.askTo, { owner: pid, people: list, groups });
        },
      });
    } catch (err) { console.error('page notices: do not disturb', err); dnd = null; }
    // Spoken to the dashboard drawn in this page (kiosk.js `dndCommand`): this is the page's one Do not disturb, so it takes the command.
    if (!torn && dnd) doc.addEventListener('nimrod-dnd-command', onCommand);
    if (torn) return;
    if (typeof createEvents === 'function' && typeof profiles.personEventsURL === 'function') {
      try {
        answers = createAnswerWatch({ doc, show, say: tell, unanswered: (words) => leaveNote(host, words),
          makePersonEvents: (pid, stream) => createEvents({ url: profiles.personEventsURL(pid, stream), user, ...(push ? { push } : {}) }) });
      } catch (err) { console.error('page notices: the answers', err); answers = null; }
      try {
        notify = createNotifyHost({
          host,
          selfId: () => personId,
          selfName: () => people[0]?.name || '',
          makePersonEvents: (pid, stream) => createEvents({ url: profiles.personEventsURL(pid, stream), user, ...(push ? { push } : {}) }),
          makePersonState: makeState,
          dndPhase: () => { try { return (dnd?.status() || []).find((s) => s.id === personId)?.phase || 'off'; } catch { return 'off'; } },
          dndSince: () => { try { return Number((dnd?.status() || []).find((s) => s.id === personId)?.since); } catch { return NaN; } },
          popup: true,
          askGlow: () => 'move', saidElsewhere: (n) => n.kind === 'reply' && !!answers?.expects(personId, n.id),
        });
      } catch (err) { console.error('page notices: notifications', err); notify = null; }
    }
    try { await dnd?.ready; } catch { /* shown when it loads */ }
  })();
  return {
    ready,
    get personId() { return personId; },
    get dnd() { return dnd; },
    get notify() { return notify; },
    destroy() {
      torn = true;
      doc.removeEventListener('nimrod-dnd-command', onCommand);
      try { dnd?.destroy(); } catch { /* gone */ }
      try { notify?.destroy?.(); } catch { /* gone */ }
      try { answers?.destroy(); } catch { /* gone */ }
      dnd = null; notify = null; answers = null;
      host.remove();
    },
  };
}
