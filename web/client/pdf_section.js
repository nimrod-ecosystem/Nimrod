// pdf_section.js: "SAVE AS PDF ▸" ON THE BAR, beside Save: the whole dashboard, the picked panel, or one graph. Row 2.936, 2026-12-31, beta.
//
// The buttons only. save_pdf.js says what can be saved and does it. Laid out as "Music ▸" and "Sound ▸" are (music_section.js, sound_section.js),
// over the panels (bar_menu.js). Not on the panels themselves: the bar is the home of a button like this.
//
// A POINTER OR A KEYBOARD ONLY (`data-pointer-only`): the switch walk and the numbered buttons step past it. save_pdf.js says why.
import { createBarMenu } from './bar_menu.js';
import { newWords } from './browser_translate.js';

export const PDF_ACT = 'pdf';
const CSS_ID = 'nimrod-pdf-section';
function ensureCss(doc) {
  if (doc.getElementById(CSS_ID)) return;
  const st = doc.createElement('style');
  st.id = CSS_ID;
  st.textContent = '.pdf-mix{order:-1;flex:1 1 100%;min-width:0;max-height:32vh;overflow:auto;display:flex;flex-wrap:wrap;align-items:center;gap:6px;color:var(--bar-soft,#cfe0d6);font:.82rem system-ui,sans-serif}'
    + '.pdf-mix[hidden]{display:none!important}.pdf-say{flex:1 1 100%;margin:0;overflow-wrap:anywhere}'
    + '.pdf-mix button{font:inherit;color:var(--bar-soft,#cfe0d6);background:transparent;border:1px solid var(--bar-edge,rgba(255,255,255,.22));border-radius:9px;padding:6px 10px;min-height:36px;min-width:44px;max-width:100%;cursor:pointer;overflow-wrap:anywhere}'
    + '.pdf-mix button:hover{background:var(--bar-hover,rgba(255,255,255,.10))}';
  (doc.head || doc.documentElement).append(st);
}

/**
 * The section, for one bar.
 *   root, actions  the bar, and its buttons: "Save as PDF ▸" goes after Save
 *   choices()      what can be saved now (save_pdf.js pdfChoices), asked at the press
 *   onOpen(open)   after it opens or folds
 */
export function createPdfSection({ root, actions, choices = () => [], onOpen = null } = {}) {
  const doc = root?.ownerDocument;
  if (!doc || !actions) return { toggle() {}, isOpen: () => false, fold() {}, destroy() {} };
  ensureCss(doc);
  let open = false;
  const opener = doc.createElement('button');
  opener.type = 'button'; opener.dataset.act = PDF_ACT; opener.dataset.pointerOnly = '';
  opener.title = 'save the dashboard, a panel, or a graph as a PDF, as it looks now';
  opener.addEventListener('click', () => api.toggle());
  const save = actions.querySelector(':scope > [data-act="save"]');
  if (save) save.after(opener); else actions.insertBefore(opener, actions.querySelector(':scope > [data-act="settings"]'));
  const mix = doc.createElement('div'), say = doc.createElement('p');
  mix.className = 'pdf-mix'; mix.dataset.pdfMix = ''; mix.dataset.pointerOnly = ''; mix.hidden = true;
  mix.setAttribute('role', 'group'); mix.setAttribute('aria-label', 'save as a PDF');
  say.className = 'pdf-say'; say.setAttribute('role', 'status');
  root.append(mix);
  const room = createBarMenu(root, mix);
  const HOW = 'Pick what to save. In the print window that opens, choose “Save as PDF”.';
  function paint(news = '') {
    const text = open ? 'Save as PDF ◂' : 'Save as PDF ▸';
    if (newWords(opener, text)) opener.textContent = text;
    opener.setAttribute('aria-expanded', String(open));
    if (!open) { room.show(false); mix.replaceChildren(); return; }
    let rows = [];
    try { rows = choices() || []; } catch (err) { console.error('pdf section', err); }
    say.textContent = news || HOW;
    mix.replaceChildren(say, ...rows.map((r) => {
      const b = doc.createElement('button');
      b.type = 'button'; b.dataset.pdfKey = r.key; b.textContent = r.label;
      b.addEventListener('click', async () => {
        let got = null;
        try { got = await r.go(); } catch (err) { console.error('pdf section', err); }
        if (!open) return;
        if (got?.ok) api.toggle(false); else paint(got?.reason || 'The PDF could not be made.');
      });
      return b;
    }));
    room.show(true);
  }
  const api = {
    toggle(want = !open) { if (!!want === open) return; open = !!want; paint(); try { onOpen?.(open); } catch (err) { console.error('pdf section', err); } },
    isOpen: () => open,
    fold() { if (open) { open = false; paint(); } },
    destroy() { open = false; opener.remove(); room.destroy(); mix.remove(); },
  };
  paint();
  return api;
}
