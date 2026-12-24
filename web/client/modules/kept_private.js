// modules/kept_private.js — A PANEL THAT STAYS WITH THE PERSON IT IS ABOUT (row 2.747, beta).
//
// A dashboard shared from somebody's own login (web/server/seats.py) sends its health, records, camera and home panels as this
// type: their place on the dashboard, and nothing of them, so the arrangement still fits and nobody wonders what is missing.
// The server decides which; this page is never told what the panel really is.

import { registerModule } from '../module.js';

export const KEPT_PRIVATE_TEXT = 'This panel is private. It shows on their own login only.';

registerModule(
  { type: 'kept_private', title: 'Private panel', core: 'new', dependsOn: 'local', importance: 'optional',
    description: 'The place of a panel that stays with the person it is about.', settings: [] },
  ({ mount }) => ({
    init() {
      const p = document.createElement('p');
      p.dataset.keptPrivate = '';
      p.textContent = KEPT_PRIVATE_TEXT;
      p.style.cssText = 'margin:auto;padding:16px;text-align:center;color:var(--text);font-size:clamp(16px,5cqmin,24px)';
      mount.replaceChildren(p);
    },
    destroy() { mount.replaceChildren(); },
  }),
);
