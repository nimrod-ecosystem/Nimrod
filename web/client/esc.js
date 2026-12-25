// esc.js — text made safe to put in a page's HTML. In a file of its own (2026-12-25, row 2.785) so a page that has to be small, like
// a phone's controller, need not load the question engine for it. quiz_flow.js passes it on, so nothing that imports it there changed.
export const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
