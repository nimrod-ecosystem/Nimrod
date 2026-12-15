// modules/brief.js - PATIENT BRIEF, a module (type 'brief'): the health brief and its folder, in a panel (2026-12-14).
//
// Mike, 2026-12-14: "I have no idea where to get to the brief page or the folder picker without typing in the address
// directly. I set it up, but it doesn't seem like something other people could do. These need to be in modules if they
// aren't already." So the brief (brief_page.js) and the choice of health folder (health_folder.js) are a panel placed
// from the library like any other; brief_open.js draws it, the same function brief.html uses.
//
// THE PERSON'S HEALTH FILES NEVER LEAVE THEIR COMPUTER: the panel reads and writes a folder this browser was given
// (health_brief_file.js reaches only the folder). On a screen that cannot open folders (a phone, Firefox) the panel says
// so. Nothing here waits on anybody: no folder is a line and a button; the rest of the screen carries on.

import { registerModule } from '../module.js';
import { BRIEF_CSS } from '../brief_page.js';
import { mountBriefWithFolder } from '../brief_open.js';

export const BRIEF_TYPE = 'brief';

// The page's look, inside a panel: it scrolls in its own box and the page's wide margins come in.
const PANEL_CSS = `.bf-mod{height:100%;overflow:auto;box-sizing:border-box;color:var(--text)}
.bf-mod .bf-screen{padding:12px 12px 24px}
.bf-mod .bf-where{margin:8px 12px 0}`;

registerModule(
  { type: BRIEF_TYPE, title: 'Patient brief', core: 'new', dependsOn: 'local', importance: 'optional',
    alsoKnownAs: ['health', 'medical', 'records', 'patient', 'doctor', 'results', 'test results', 'health folder', 'go doc'],
    description: 'Your health brief and test results, kept as files in a health folder on this computer: the Health folder '
      + 'in your Nimrod folder, or one you already keep somewhere else. Never sent to the site.',
    settings: [] },
  (ctx) => {
    const { mount } = ctx;
    let shown = null;
    return {
      async init() {
        const style = mount.ownerDocument.createElement('style');
        style.textContent = BRIEF_CSS + PANEL_CSS;
        const box = mount.ownerDocument.createElement('div');
        box.className = 'bf-mod';
        mount.append(style, box);
        shown = mountBriefWithFolder(box, { store: ctx.folderStore || undefined, view: ctx.folderView || undefined });
        await shown.ready;
      },
      onResize() {},
      onHide() {},
      destroy() { try { shown?.destroy(); } catch { /* gone */ } shown = null; mount.innerHTML = ''; },
      __probe: () => ({ state: shown?.state?.() || null }),
    };
  },
);
