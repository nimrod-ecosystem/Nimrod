// modules/come_here.js -- "COME HERE WHEN YOU HAVE A MINUTE", SENT (notifications step 1, note HI 3; Mike named the kind).
//
// A button for each person on the account but the one this screen is for: a press puts "come here when you have a
// minute" in that person's mailbox (notify.js), and every screen of theirs shows it and says it once (notify_host.js).
// The panel says "Sent to Robin." under the buttons. Nothing waits for an answer (answers are step 2).
//
// WHAT THE BUTTONS SEND (step 2): a setting, "come here when you have a minute" by default, or "are you hungry?" (any
// kind in notify.js). Each carries its answers; the reply shows on this person's own screens ("Robin: On my way").
// FROM WHOM: the screen's person, by name, so the notice reads "Sam: come here when you have a minute". A screen with no
// person yet sends as "Somebody" rather than refusing: the message still gets the person where they are needed.
// WALKED like every panel: a turn lights each button in turn, a press presses it (control_walk.js).
// NOT A WAY TO CALL FOR HELP: a household message (aac_design.md section 8's line stands; the emergency kind is step 5).

import { registerModule } from '../module.js';
import { createControlWalk, bindWalk, walkVerbs } from '../control_walk.js';
import { NOTIFY_STREAM, NOTIFY_KINDS, notifyLetter, kindOf } from '../notify.js';

export const COME_HERE_TYPE = 'come_here';
export const COME_HERE_VERB_TOPICS = walkVerbs(COME_HERE_TYPE);
export const COME_HERE_DEFAULT_KIND = 'come-here';
export const COME_HERE_SETTINGS = Object.freeze([
  { key: 'kind', label: 'The buttons send', kind: 'choice', default: COME_HERE_DEFAULT_KIND, level: 'standard',
    options: NOTIFY_KINDS.map((k) => ({ value: k.id, label: k.label })) },
]);
const kindFrom = (row) => (kindOf(row?.kind) && row.kind !== 'reply' ? row.kind : COME_HERE_DEFAULT_KIND);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STYLE = `
.ch-root{box-sizing:border-box;height:100%;overflow:auto;padding:14px 18px;color:var(--text)}
.ch-root h2{margin:0 0 4px;font-size:1.25em}
.ch-root .ch-lead{margin:0 0 12px;color:var(--text-muted)}
.ch-list{display:flex;flex-wrap:wrap;gap:10px}
.ch-btn{min-height:56px;min-width:9em;padding:10px 18px;border:2px solid var(--border);border-radius:14px;background:var(--surface);color:var(--text);font:inherit;font-size:1.1em;font-weight:700;cursor:pointer}
.ch-btn:hover:not(:disabled){background:var(--surface-alt)}
.ch-btn:disabled{opacity:.5;cursor:default}
.ch-root .is-scan{outline:4px solid var(--scan-ring, var(--highlight));outline-offset:2px}
.ch-said{min-height:1.4em;margin:12px 0 0;font-weight:700}
`;

/**
 * The panel, apart from the runtime. `people()`: async [{ id, name }]; `self()`: { id, name } of the screen's person;
 * `send(toId, letter)`: async, appends to that person's mailbox.
 */
export function mountComeHere(mount, { people, self = () => ({ id: '', name: '' }), send, kind = () => COME_HERE_DEFAULT_KIND } = {}) {
  const KIND = () => { try { return kindFrom({ kind: kind() }); } catch { return COME_HERE_DEFAULT_KIND; } };
  const doc = mount.ownerDocument;
  const style = doc.createElement('style');
  style.textContent = STYLE;
  const root = doc.createElement('div');
  root.className = 'ch-root';
  root.innerHTML = `<h2 data-ch-title>${esc(kindOf(KIND()).label)}</h2><p class="ch-lead">Press a name: it shows and is said on their screens.</p>`
    + '<div class="ch-list" data-ch-list><p>Loading…</p></div><p class="ch-said" data-ch-said role="status" aria-live="polite"></p>';
  mount.append(style, root);
  const list = root.querySelector('[data-ch-list]');
  const said = root.querySelector('[data-ch-said]');
  let torn = false;
  let others = [];

  async function draw() {
    let all = [];
    try { all = (await people()) || []; } catch (err) { console.error('come here: the people', err); all = null; }
    if (torn) return;
    if (all === null) { list.innerHTML = '<p>The people on this account could not be read just now.</p>'; return; }
    const me = self() || {};
    others = all.filter((p) => p && p.id && p.id !== me.id);
    list.innerHTML = others.length
      ? others.map((p) => `<button type="button" class="ch-btn" data-ch-to="${esc(p.id)}">${esc(p.name || 'Somebody')}</button>`).join('')
      : '<p>Nobody else is on this account yet. Add people on the settings page, and they show here.</p>';
  }

  async function sendTo(id) {
    const p = others.find((x) => x.id === id);
    if (!p) return false;
    const me = self() || {};
    const letter = notifyLetter(KIND(), { fromId: me.id, fromName: me.name, toId: p.id, toName: p.name });
    const btn = list.querySelector(`[data-ch-to="${CSS.escape(id)}"]`);
    if (btn) btn.disabled = true;
    try {
      await send(p.id, letter);
      if (!torn) said.textContent = `Sent to ${p.name || 'them'}.`;
      return true;
    } catch (err) {
      console.error('come here: sending', err);
      if (!torn) said.textContent = `That did not reach ${p.name || 'them'}. Check the connection and press again.`;
      return false;
    } finally { if (btn) btn.disabled = false; }
  }

  const onClick = (e) => { const b = e.target?.closest?.('[data-ch-to]'); if (b && !b.disabled) sendTo(b.dataset.chTo); };
  root.addEventListener('click', onClick);
  const ready = draw();
  return {
    root, ready, sendTo,
    async refresh() { const t = root.querySelector('[data-ch-title]'); if (t) t.textContent = kindOf(KIND()).label; await draw(); },
    destroy() { torn = true; root.removeEventListener('click', onClick); style.remove(); root.remove(); },
  };
}

registerModule(
  { type: COME_HERE_TYPE, title: 'Ask someone to come', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'A button for each person on this account: a press asks them, on their own screens, to come here when they have a minute.',
    settings: COME_HERE_SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let panel = null, walk = null, offWalk = null;
    return {
      async init() {
        const personName = () => { try { return ctx.noteContext?.()?.person || ''; } catch { return ''; } };
        const personId = () => { try { return ctx.personId || ''; } catch { return ''; } };
        panel = mountComeHere(mount, {
          people: async () => {
            try { await ctx.personKnown?.whenSettled?.(); } catch { /* drawn without */ }
            if (typeof ctx.profiles?.people !== 'function') return [];
            return ((await ctx.profiles.people(personId() || undefined)) || []).map((p) => ({ id: p.id, name: p.name }));
          },
          self: () => ({ id: personId(), name: personName() }),
          kind: () => (state?.get?.() || {}).kind,
          send: async (toId, letter) => {
            const box = typeof ctx.makePersonEvents === 'function' ? ctx.makePersonEvents(toId, NOTIFY_STREAM) : null;
            if (!box) throw new Error('come here: this screen has no mailbox to send through');
            try { await box.append(letter.kind, letter.data); } finally { try { box.destroy?.(); } catch { /* gone */ } }
          },
        });
        state?.subscribe?.(() => { panel?.refresh(); });
        walk = createControlWalk(panel.root);
        offWalk = bindWalk(bus, COME_HERE_TYPE, walk);
        await panel.ready;
      },
      async refresh() { await panel?.refresh(); },
      onResize() {},
      onHide() {},
      destroy() {
        try { offWalk?.(); } catch { /* gone */ }
        walk?.destroy(); walk = null;
        try { panel?.destroy(); } catch { /* gone */ }
        panel = null;
        mount.innerHTML = '';
      },
      __probe: () => ({ buttons: panel ? panel.root.querySelectorAll('[data-ch-to]').length : 0 }),
    };
  },
);
