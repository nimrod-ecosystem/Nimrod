// modules/settings_pages.js -- A SETTINGS PAGE'S TAB, AS A MODULE (2026-11-30, the pages plan step 2).
//
// Mike, 2026-11-29: "That's what I meant a long time ago when I said all the pages should be modules. There shouldn't
// really be any difference between the pages and modules in dashboards. The pages are supposed to be modules." The
// settings page (home.html) has seven tabs, and until now none was a module: none could sit in a dashboard, and none
// answered the keys or the Dial. This draws a tab IN A PANEL with the page's own code (home.js `mountHomeTab`, moved out
// of the page for this) and its own look (home_tabs.css), so the page and the panel cannot disagree, and the panel
// answers a turn and a press through the one shared walk (control_walk.js).
//
// DEVICES FIRST (Mike's list 2026-11-30: it is where the Dial is set up). The other six follow on the same factory, one
// row of PAGES each, once this one has been used.
//
// WHAT IT NEEDS FROM THE SCREEN, AND WHAT IT DOES WITHOUT: the account (ctx.user, ctx.profiles) and the person the screen
// is for (ctx.personId, ctx.makePersonState): the bindings, the microphones and the tracker are the PERSON's, as on the
// page. With no person yet it waits for the screen to know (ctx.personKnown); with none at all the tab draws as the page
// does signed out. Its own small bus, as the page has: the tracker's aim drives nothing on this screen from inside a
// settings panel (home.js mountMarkerTab: "THE AIM ON THIS PAGE DRIVES NOTHING").
//
// THE KEYS: a turn (next / prev) walks the tab's buttons, fields and links in reading order; a press presses the lit one
// (a field takes the keyboard). A long form is slow to walk with a knob; that is the cost Mike's list argues, and the
// keyboard, the mouse and the walk all reach everything.

import { registerModule } from '../module.js';
import { createControlWalk, bindWalk, walkVerbs } from '../control_walk.js';
import { createBus } from '../bus.js';

/** The tabs that are modules so far: [type, the tab's id in home.js, title, description]. */
export const PAGES = Object.freeze([
  Object.freeze({ type: 'page_devices', tab: 'inputs', title: 'Devices page',
    description: 'the whole Devices settings page in a panel: switches, keys and the Dial, microphones, tracking, the screens and drives on this account',
    // Said at the top, because in a panel the screen's own keys move through the page (settings_pages.js header) and
    // the binder hears none of them: "Press a different control" here waits, then gives up by itself.
    note: 'Here, this screen’s keys and the Dial move through the page. To bind a control by pressing it, use the settings page.' }),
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
    { type: page.type, title: page.title, core: 'new', dependsOn: 'none', importance: 'optional',
      description: page.description, settings: [] },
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
          walk = createControlWalk(root);
          offWalk = bindWalk(ctx.bus, page.type, walk);
          try { await ctx.personKnown?.whenSettled?.(); } catch { /* drawn without */ }
          if (torn) return;
          let pid = '';
          try { pid = ctx.personId || ''; } catch { pid = ''; }
          const makePersonState = typeof ctx.makePersonState === 'function' ? ctx.makePersonState : null;
          // WITH NOBODY TO SET IT UP FOR (the library's preview has no person, on purpose; a screen not yet told whose
          // it is): the tab's choices are a person's, so there is nothing to save them to. Said, with the way to the
          // page, rather than drawn with every press failing (found 2026-11-30: the Devices tab threw on the preview).
          if (!pid || !makePersonState) {
            const href = `/home.html?tab=${encodeURIComponent(page.tab)}`;
            root.innerHTML = `<p class="spg-note">${page.title}: this needs a person to set it up for. On a screen or a dashboard that is somebody’s, it shows here.</p>`
              + `<p><a class="h-btn" href="${href}" target="_blank" rel="noopener">Open the settings page ↗</a></p>`;
            return;
          }
          // The page's shape (home.js `forPerson`): a maker curried onto the person, saying so loudly if asked with none.
          const makeUserState = (key, opts) => makePersonState(pid, key, opts);
          let personName = '';
          try { personName = ctx.noteContext?.()?.person || ''; } catch { personName = ''; }
          const { mountHomeTab } = await import('../home.js');
          if (torn) return;
          root.innerHTML = '';
          try {
            tab = await mountHomeTab(page.tab, root, {
              profiles: ctx.profiles || null, user: ctx.user || null, bus: ownBus,
              makePersonState, makeUserState, makeUserEvents: null, personId: pid, personName,
              isSignedIn: !!ctx.user && !!ctx.profiles?.personStateURL,
              screenOwnsInput: true,   // the screen's keys drive this panel; the binder listens to none of its own
              makeSettings: typeof ctx.nestMakeState === 'function' ? (id) => ctx.nestMakeState('settings', {}, id) : null,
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
