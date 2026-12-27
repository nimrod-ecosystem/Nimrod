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
//
// BY SWITCH (row 2.851, 2026-12-27; it had no moves at all): the shared walk, section by section (control_walk.js). An item's
// Edit opens its form, and the light goes to the form's first box; Save or Cancel, and it is back on that item.
//   THE LIGHT GOES PAST what opens a window of the browser's or the computer's own, which a switch cannot answer or close:
//   choosing a folder, printing, and the credit's link (`data-walk-skip`). So choosing the folder the first time needs somebody
//   with a pointer. AGAINST: a person whose switch types keys might manage the print window; everybody else would be stuck in it.

import { registerModule } from '../module.js';
import { BRIEF_CSS } from '../brief_page.js';
import { mountBriefWithFolder } from '../brief_open.js';
import { createControlWalk, bindWalk, WALK_SECTIONS } from '../control_walk.js';

export const BRIEF_TYPE = 'brief';

// The page's look, inside a panel: it scrolls in its own box and the page's wide margins come in.
const PANEL_CSS = `.bf-mod{height:100%;overflow:auto;box-sizing:border-box;color:var(--text)}
.bf-mod .bf-screen{padding:12px 12px 24px}
.bf-mod .bf-where{margin:8px 12px 0}
.bf-mod .is-scan{outline:4px solid var(--scan-ring,var(--focus,var(--link)));outline-offset:2px}
.bf-mod .is-scan.is-walk-in{outline-style:dashed}`;

registerModule(
  { type: BRIEF_TYPE, title: 'Patient brief', core: 'new', dependsOn: 'local', importance: 'optional',
    alsoKnownAs: ['health', 'medical', 'records', 'patient', 'doctor', 'results', 'test results', 'health folder', 'go doc'],
    description: 'Your health brief and test results, kept as files in a health folder on this computer: the Health folder '
      + 'in your Nimrod folder, or one you already keep somewhere else. Never sent to the site.',
    settings: [] },
  (ctx) => {
    const { mount } = ctx;
    let shown = null, walk = null, offWalk = null;
    return {
      async init() {
        const style = mount.ownerDocument.createElement('style');
        style.textContent = BRIEF_CSS + PANEL_CSS;
        const box = mount.ownerDocument.createElement('div');
        box.className = 'bf-mod';
        mount.append(style, box);
        shown = mountBriefWithFolder(box, { store: ctx.folderStore || undefined, view: ctx.folderView || undefined });
        walk = createControlWalk(box, { sections: WALK_SECTIONS, keep: true });
        offWalk = bindWalk(ctx.bus, BRIEF_TYPE, walk);
        await shown.ready;
      },
      onResize() {},
      onHide() {},
      destroy() { offWalk?.(); walk?.destroy(); walk = null; try { shown?.destroy(); } catch { /* gone */ } shown = null; mount.innerHTML = ''; },
      __probe: () => ({ state: shown?.state?.() || null, lit: walk?.current() || null }),
    };
  },
);
