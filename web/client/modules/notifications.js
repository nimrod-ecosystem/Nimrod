// modules/notifications.js -- WHAT IS WAITING FOR THIS SCREEN'S PERSON, AS A PANEL (2026-12-01, row 2.387, chat note HK 2).
//
// Mike: "ultimately a notifications module with its own settings, in every dashboard's modules". Step (a) of the plan
// in the HK reply: the waiting list as a panel, so it can be added to any dashboard and later be the thing that pops up
// over the dashboard or swaps into a space (steps b and c).
//
// ONE SOURCE, NOT TWO: the panel is drawn by the very code that draws the corner notices (notify_host.js, given this
// panel's own list as its `stack`), with the same rules (notify.js): what waits, what is held by Do not disturb, what comes
// through, the answers, OK, the "while it was on" list. OK or an answer here clears it from every screen of theirs, as
// the corner's does. It SAYS NOTHING: the screen's corner host already says each one once; a second voice would say it
// twice.
// DO NOT DISTURB: told by the screen (`dnd/state`, asked for once with `dnd/ask` when the panel comes after it).
// WALKED like every panel: a turn lights each answer and OK in turn, a press presses it (control_walk.js).
// NOBODY'S SCREEN, OR NO ACCOUNT: it says so, rather than an empty panel that looks like nothing is waiting.
// ONLY TRIED, on the Modules page or Home: the waiting list of whoever is looking (panel_account.js), not "this screen is
// not set to a person", which is what the box it is tried in used to say to somebody signed in.

import { registerModule } from '../module.js';
import { createControlWalk, bindWalk, walkVerbs } from '../control_walk.js';
import { createNotifyHost } from '../notify_host.js';
import { DND_STATE_TOPIC, DND_ASK_TOPIC } from '../dnd.js';
import { panelAccount, signInHref } from '../panel_account.js';

export const NOTIFICATIONS_TYPE = 'notifications';
export const NOTIFICATIONS_VERB_TOPICS = walkVerbs(NOTIFICATIONS_TYPE);

const STYLE = `
.nf-root{box-sizing:border-box;height:100%;overflow:auto;padding:14px 18px;color:var(--text)}
.nf-root h2{margin:0 0 10px;font-size:1.25em}
.nf-list{display:flex;flex-direction:column;gap:10px}
.nf-list .notify-live{display:flex;flex-wrap:wrap;align-items:center;gap:.6em;padding:10px 14px;border:2px solid var(--border);border-radius:14px;background:var(--surface)}
.nf-list .notify-live[data-urgent]{background:var(--notify-emergency,#b3261e);color:var(--notify-emergency-ink,#fff);border-color:var(--notify-emergency-ink,#fff);outline:4px solid var(--notify-emergency,#b3261e);outline-offset:2px;font-weight:800}
.nf-list .notify-sym{flex:none;display:inline-flex;width:1.9em;height:1.9em;line-height:0}
.nf-list .notify-sym svg{width:100%;height:100%}
.nf-list .notify-live[data-urgent] .notify-sym{background:var(--notify-emergency-ink,#fff);color:var(--notify-emergency,#b3261e);border-radius:.3em;padding:.12em;box-sizing:border-box}
.nf-list .ml-dot{width:.7em;height:.7em;border-radius:50%;background:currentColor;flex:none}
.nf-list .notify-live[data-kind="reply"] .ml-dot{background:transparent;border:2px solid currentColor}
.nf-list .ml-word{flex:1 1 12em;font-size:1.1em}
.nf-list .notify-btn{min-height:48px;min-width:48px;padding:0 1em;border-radius:999px;border:2px solid currentColor;background:transparent;color:inherit;font:inherit;cursor:pointer}
.nf-list .notify-err{flex-basis:100%;font-size:.9em}
.nf-list .notify-err[hidden]{display:none}
.nf-list .notify-missed-list{flex-basis:100%;margin:0;padding-left:1.2em}
.nf-root .is-scan{outline:4px solid var(--scan-ring, var(--highlight));outline-offset:2px}
.nf-empty{color:var(--text-muted)}
.nf-empty a{color:inherit;font-weight:700}
.nf-list:not(:empty) + .nf-empty{display:none}
`;

/**
 * The panel, apart from the runtime (the suites drive this). `personId`: whose; `personName`: signed on an answer;
 * `makePersonEvents`, `makePersonState`: the screen's makers; `dndPhase()`: this person's Do not disturb phase.
 * `signedIn` false: no account here at all, which is said before whose screen it is. `links`: a page, where a link is safe.
 * Returns { root, list, host (the notify host, or null), ready, paint, destroy }.
 */
export function mountNotifications(mount, { personId = '', personName = () => '', makePersonEvents = null, makePersonState = null,
  signedIn = true, links = false, dndPhase = () => 'off', dndSince = () => NaN, now, setInterval, clearInterval } = {}) {
  const doc = mount.ownerDocument;
  const style = doc.createElement('style');
  style.textContent = STYLE;
  const root = doc.createElement('div');
  root.className = 'nf-root';
  mount.append(style, root);
  let host = null;
  if (!signedIn) {
    root.innerHTML = `<h2>Notifications</h2><p class="nf-empty" data-nf-why="no-account">Nobody is signed in here yet. ${links
      ? `<a href="${signInHref(doc)}" target="_blank" rel="noopener" data-walk-skip>Sign in</a>` : 'Sign in'}, and what is waiting for you shows here.</p>`;
  } else if (!personId) {
    root.innerHTML = '<h2>Notifications</h2><p class="nf-empty" data-nf-why="nobody">This screen is not set to a person yet, so nothing is sent to it. Set it to somebody (the name on the bar), and what is waiting for them shows here.</p>';
  } else if (typeof makePersonEvents !== 'function' || typeof makePersonState !== 'function') {
    root.innerHTML = '<h2>Notifications</h2><p class="nf-empty" data-nf-why="no-account">This screen is not signed in to an account, so nothing reaches it here.</p>';
  } else {
    root.innerHTML = '<h2>Notifications</h2><div class="nf-list" data-nf-list role="list"></div><p class="nf-empty" data-nf-empty>Nothing waiting.</p>';
    const list = root.querySelector('[data-nf-list]');
    host = createNotifyHost({
      host: root, stack: () => list, selfId: () => personId, selfName: personName,
      makePersonEvents, makePersonState, say: null, alert: null, dndPhase, dndSince,
      askGlow: () => root.closest('.kiosk')?.dataset.askLight || 'move',   // the screen's setting (kiosk.js)
      ...(now ? { now } : {}), ...(setInterval ? { setInterval } : {}), ...(clearInterval ? { clearInterval } : {}),
    });
  }
  return {
    root, list: root.querySelector('[data-nf-list]'), host, ready: host ? host.ready : Promise.resolve(),
    paint: () => host?.paint(),
    destroy() { try { host?.destroy(); } catch { /* gone */ } host = null; style.remove(); root.remove(); },
  };
}

registerModule(
  { type: NOTIFICATIONS_TYPE, title: 'Notifications', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'What is waiting for this screen’s person: “come here”, questions, answers and emergencies, with their answer buttons and OK.',
    settings: [] },
  (ctx) => {
    const { mount, bus } = ctx;
    let panel = null, walk = null, offWalk = null, offDnd = null, phase = 'off', since = NaN, gone = false;
    return {
      async init() {
        try { await ctx.personKnown?.whenSettled?.(); } catch { /* drawn without */ }
        const account = panelAccount(ctx);
        const pid = account.personId();
        // The page has no bar to say the name an answer is signed with, so it is read; first.
        if (account.trying) { try { await account.people(); } catch (err) { console.error('notifications: the name', err); } }
        if (gone) return;
        panel = mountNotifications(mount, { personId: pid, personName: account.personName, signedIn: account.signedIn, links: ctx.isScreen === false,
          makePersonEvents: account.makePersonEvents, makePersonState: account.makePersonState,
          dndPhase: () => phase, dndSince: () => since });
        // The screen's Do not disturb, as the Dial hears it; asked for once, for a panel that came after the screen said it.
        offDnd = bus?.subscribe?.(DND_STATE_TOPIC, (s) => {
          const me = (s?.people || []).find((p) => p.id === pid);
          phase = me?.phase || 'off';
          since = Number(me?.since);
          panel?.paint();
        }) || null;
        try { bus?.publish?.(DND_ASK_TOPIC, {}); } catch { /* nobody to ask */ }
        walk = createControlWalk(panel.root);
        offWalk = bindWalk(bus, NOTIFICATIONS_TYPE, walk);
        await panel.ready;
      },
      async refresh() { panel?.paint(); },
      onResize() {},
      onHide() {},
      destroy() {
        gone = true;
        try { offWalk?.(); } catch { /* gone */ }
        try { typeof offDnd === 'function' && offDnd(); } catch { /* gone */ }
        walk?.destroy(); walk = null;
        try { panel?.destroy(); } catch { /* gone */ }
        panel = null;
        mount.innerHTML = '';
      },
      __probe: () => ({ waiting: panel?.list ? panel.list.querySelectorAll('.notify-live').length : 0 }),
    };
  },
);
