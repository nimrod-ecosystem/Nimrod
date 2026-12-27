// modules/settings_pages.js -- A SETTINGS PAGE'S TAB, AS A MODULE (2026-11-30, the pages plan step 2).
//
// Mike, 2026-11-29: "That's what I meant a long time ago when I said all the pages should be modules. There shouldn't
// really be any difference between the pages and modules in dashboards. The pages are supposed to be modules." The
// settings page (home.html) has seven tabs, and until now none was a module: none could sit in a dashboard, and none
// answered the keys or the Dial. This draws a tab IN A PANEL with the page's own code (home.js `mountHomeTab`, moved out
// of the page for this) and its own look (home_tabs.css), so the page and the panel cannot disagree, and the panel
// answers a turn and a press through the one shared walk (control_walk.js).
//
// DEVICES FIRST (Mike's list 2026-11-30: it is where the Dial is set up). THEN THE OTHER SIX (Mike, 2026-11-30: "do the
// other six tabs"): Dashboards, Media, Notifications, Remote, Records, Rules, one row of PAGES each on the same factory.
//
// WHAT EACH NEEDS (`needs`), and what it does without: 'person' (Devices, Notifications, Remote: their choices are a
// person's, so with nobody it says so); 'account' (Dashboards, Rules, Records: the account's dashboards, with no person
// needed; with no account, as on the library's preview, it says so); 'none' (Media: drawn as the page draws it signed
// out, its folders this browser's own).
// THE DIFFERENCES FROM THE PAGE, each argued:
//   * Dashboards' Open goes through the screen's own switch (`dashboard/go`), not a page load of its own: the same way
//     the bar's list and "go to <name>" change dashboard, so the trail, Back and a live call are minded the same way.
//   * Remote's keys: on the page, the keyboard drives the other screen; in a panel the screen's keys walk the panel
//     (the panel's own bus, which nothing else publishes on). Its buttons still drive the other screen.
//
// WHAT IT NEEDS FROM THE SCREEN, AND WHAT IT DOES WITHOUT: the account (ctx.user, ctx.profiles) and the person the screen
// is for (ctx.personId, ctx.makePersonState): the bindings, the microphones and the tracker are the PERSON's, as on the
// page. With no person yet it waits for the screen to know (ctx.personKnown); with none at all the tab draws as the page
// does signed out. Its own small bus, as the page has: the tracker's aim drives nothing on this screen from inside a
// settings panel (home.js mountMarkerTab: "THE AIM ON THIS PAGE DRIVES NOTHING").
//
// THE KEYS: a turn (next / prev) walks the tab's buttons, fields and links in reading order; a press presses the lit one
// (a field takes the keyboard, a drop-down lists its choices as buttons). A long form is slow to walk with a knob; that is the cost Mike's list argues, and the
// keyboard, the mouse and the walk all reach everything.

import { registerModule } from '../module.js';
import { createControlWalk, WALK_SECTIONS, bindWalk, walkVerbs } from '../control_walk.js';
import { createBus } from '../bus.js';
import { listManifests } from '../module.js';
import { DASHBOARD_GO_TOPIC } from '../dashboard_nest.js';

/** The settings page's tabs as modules: type, the tab's id in home.js, title, description, what it needs, a note. */
export const PAGES = Object.freeze([
  Object.freeze({ type: 'page_devices', tab: 'inputs', title: 'Devices page', needs: 'person',
    description: 'the whole Devices settings page in a panel: switches, keys and the Dial, microphones, tracking, the screens and drives on this account',
    // Said at the top, because in a panel the screen's own keys move through the page (settings_pages.js header).
    // Binding by pressing works here too since 2026-12-03: the binder hears a press only while it waits for one, and
    // claims that press from the screen (input.js `pressesClaimed`), so the press binds and does nothing else.
    note: 'Here, this screen’s keys and the Dial move through the page. After “Press a control…”, or a control’s name in the list, the next press is the one bound, and does nothing else (15 seconds at most).' }),
  Object.freeze({ type: 'page_dashboards', tab: 'screens', title: 'Dashboards page', needs: 'account',
    description: 'the Dashboards settings page in a panel: make dashboards, fill them, open one' }),
  // (row 2.421) The person's scenes. Show goes to this screen (scenes.js `itemAction`, the messages the Dial sends).
  Object.freeze({ type: 'page_scenes', tab: 'scenes', title: 'Scenes page', needs: 'person',
    description: 'the Scenes settings page in a panel: sets of dashboards and modules, each with the name it is called aloud; show one here' }),
  Object.freeze({ type: 'page_media', tab: 'media', title: 'Media page', needs: 'none',
    description: 'the Media settings page in a panel: the folders pictures and music come from, presets, content packs' }),
  Object.freeze({ type: 'page_notifications', tab: 'output', title: 'Notifications page', needs: 'person',
    description: 'the Notifications settings page in a panel: where words, sounds and messages go' }),
  Object.freeze({ type: 'page_remote', tab: 'remote', title: 'Remote page', needs: 'person',
    description: 'the Remote settings page in a panel: drive another screen from this one',
    note: 'Here, this screen’s keys and the Dial move through the page; its buttons drive the other screen.' }),
  Object.freeze({ type: 'page_records', tab: 'records', title: 'Records page', needs: 'account',
    description: 'the Records settings page in a panel: what each module wrote down' }),
  Object.freeze({ type: 'page_rules', tab: 'rules', title: 'Rules page', needs: 'account',
    description: 'the Rules settings page in a panel: what each screen does on its own, and when' }),
]);
export const pageVerbs = (type) => walkVerbs(type);

function ensureStyles(doc) {
  if (!doc || doc.querySelector('link[data-home-tabs-css]')) return;
  try {
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('../home_tabs.css', import.meta.url).href;
    link.setAttribute('data-home-tabs-css', '');
    doc.head.append(link);
  } catch { /* unstyled, still works */ }
}

const STYLE = `
.spg-root{box-sizing:border-box;height:100%;overflow:auto;padding:14px 18px;color:var(--text);font:inherit}
.spg-root .is-scan{outline:4px solid var(--scan-ring, var(--highlight));outline-offset:2px}
.spg-root .spg-note{color:var(--text-muted)}
`;

for (const page of PAGES) {
  registerModule(
    // `livePreview` (2026-12-02, the pages plan step 3): opened on Home without being on the person's screen, it is drawn
    // on that screen for real and not added (module_try.js `addIfMissing`). A sandbox has no person, so it could only
    // say "this needs a person"; the sidebar opens these pages there.
    { type: page.type, title: page.title, core: 'new', dependsOn: 'none', importance: 'optional',
      description: page.description, settings: [], livePreview: true },
    (ctx) => {
      const { mount } = ctx;
      let root = null, tab = null, walk = null, offWalk = null, torn = false;
      const ownBus = createBus();
      return {
        async init() {
          const doc = mount.ownerDocument;
          ensureStyles(doc);
          const style = doc.createElement('style');
          style.textContent = STYLE;
          root = doc.createElement('div');
          root.className = 'spg-root';
          root.dataset.settingsPage = page.tab;
          root.innerHTML = '<p class="spg-note">Loading…</p>';
          mount.append(style, root);
          walk = createControlWalk(root, { sections: WALK_SECTIONS });   // the page's own way round (row 2.854)
          offWalk = bindWalk(ctx.bus, page.type, walk);
          try { await ctx.personKnown?.whenSettled?.(); } catch { /* drawn without */ }
          if (torn) return;
          let pid = '';
          try { pid = ctx.personId || ''; } catch { pid = ''; }
          const makePersonState = typeof ctx.makePersonState === 'function' ? ctx.makePersonState : null;
          // WITH NOBODY TO SET IT UP FOR (the library's preview has no person, on purpose; a screen not yet told whose
          // it is): the tab's choices are a person's, so there is nothing to save them to. Said, with the way to the
          // page, rather than drawn with every press failing (found 2026-11-30: the Devices tab threw on the preview).
          const href = `/home.html?tab=${encodeURIComponent(page.tab)}`;
          const without = (why) => {
            root.innerHTML = `<p class="spg-note">${page.title}: ${why}</p>`
              + `<p><a class="h-btn" href="${href}" target="_blank" rel="noopener">Open the settings page ↗</a></p>`;
          };
          if (page.needs === 'person' && (!pid || !makePersonState)) {
            without('this needs a person to set it up for. On a screen or a dashboard that is somebody’s, it shows here.');
            return;
          }
          if (page.needs === 'account' && !ctx.profiles) {
            without('this needs an account’s dashboards. On a screen that is signed in, it shows here.');
            return;
          }
          // The page's shape (home.js `forPerson`): a maker curried onto the person; null with none (as the page has
          // before a person is chosen, which every tab already handles).
          const makeUserState = pid && makePersonState ? (key, opts) => makePersonState(pid, key, opts) : null;
          const makeUserEvents = pid && typeof ctx.makePersonEvents === 'function' ? (stream, opts) => ctx.makePersonEvents(pid, stream, opts) : null;
          let personName = '';
          try { personName = ctx.noteContext?.()?.person || ''; } catch { personName = ''; }
          // *** THE ACCOUNT'S OWN LIST, NOT THE SCREEN'S (row 2.470, 2026-12-09). *** A screen shown on Home (home_embed.js)
          // or tried on Modules (module_try.js) is handed a profiles client whose list() is empty on purpose, so that
          // screen cannot hop to another. The Dashboards, Rules and Records pages ARE the list, so with that client the
          // Dashboards page said "Created “Main”" and then "No screens yet" (Mike's screenshot). Scenes (its dashboards to
          // pick from) and Devices (the screens on this login) read the same list. Signed in, every page reads the account
          // the way the page does (its own client, as home.js makes it); otherwise the screen's.
          let profiles = ctx.profiles || null;
          if (ctx.user) {
            try { profiles = (await import('../profile.js')).createProfilesClient({ user: ctx.user }); } catch { /* the screen's */ }
          }
          const { mountHomeTab } = await import('../home.js');
          if (torn) return;
          root.innerHTML = '';
          try {
            tab = await mountHomeTab(page.tab, root, {
              profiles, user: ctx.user || null, bus: ownBus,
              makePersonState, makeUserState, makeUserEvents, personId: pid, personName,
              isSignedIn: !!ctx.user && !!ctx.profiles?.personStateURL,
              screenOwnsInput: true,   // the screen's keys drive this panel; the binder hears a press only while capturing
              makeSettings: typeof ctx.nestMakeState === 'function' ? (id) => ctx.nestMakeState('settings', {}, id) : null,
              // Rules and Records read each dashboard's rows: the screen's unscoped makers, (key, opts, pid).
              makeState: typeof ctx.nestMakeState === 'function' ? ctx.nestMakeState : null,
              makeEvents: typeof ctx.nestMakeEvents === 'function' ? ctx.nestMakeEvents : null,
              manifests: listManifests(),
              // The account's notification groups (the Notifications tab's Groups card), pushed like the screen's own rows.
              makeNotifyGroups: typeof ctx.makeNotifyGroups === 'function' ? ctx.makeNotifyGroups : null,
              // Dashboards' Open: the screen's own switch (the header argues it).
              onOpen: (id) => { try { ctx.bus.publish(DASHBOARD_GO_TOPIC, { id, source: page.type }); } catch (err) { console.error(`${page.type}: open`, err); } },
              // Scenes' Show (row 2.421): the item's own message (a dashboard or a module) on this screen's bus.
              onShowItem: (item, action) => { ctx.bus.publish(action.topic, { ...action.payload, source: page.type }); },
            });
          } catch (err) {
            console.error(`${page.type}: drawing the tab`, err);
            root.innerHTML = '<p class="spg-note">This page could not be drawn here just now. It is still on the settings page.</p>';
          }
          if (torn) { try { tab?.destroy?.(); } catch { /* gone */ } return; }
          if (tab && page.note) {
            const p = doc.createElement('p');
            p.className = 'spg-note';
            p.dataset.spgNote = '';
            p.innerHTML = `${page.note} <a href="/home.html?tab=${encodeURIComponent(page.tab)}" target="_blank" rel="noopener">Open it ↗</a>`;
            root.prepend(p);
          }
        },
        async refresh() { try { await tab?.refresh?.(); } catch (err) { console.error(`${page.type}: refresh`, err); } },
        onResize() {},
        onHide() {},
        destroy() {
          torn = true;
          try { offWalk?.(); } catch { /* gone */ }
          walk?.destroy(); walk = null;
          try { tab?.destroy?.(); } catch (err) { console.error(`${page.type}: destroy`, err); }
          tab = null;
          mount.innerHTML = '';
          root = null;
        },
        __probe: () => ({ tab: page.tab, drawn: !!tab, stops: walk ? walk.stops().length : 0,
          lit: walk?.current()?.textContent?.trim().slice(0, 60) || '' }),
      };
    },
  );
}
