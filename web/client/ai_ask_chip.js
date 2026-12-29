// ai_ask_chip.js — "AN AI IS ASKING TO CHANGE SOMETHING", on Home (row 2.891). Beta.
//
// A line at the top of the page with a link to where the Yes is (handoffs.js). In the page, not over it: nobody is stopped by
// it, and if it is left alone nothing changes. It reads what the hand-over list's page reads, through the same site_feed.js.
// A login with no AI key asks once and stops, so it costs those pages one small read.

import { createSiteFeed } from './site_feed.js';
import { HANDOFFS_PATH, HANDOFFS_PAGE } from './handoffs.js';

export const AI_ASKS_WORDS = Object.freeze({ say: (n) => (n === 1 ? 'An AI is asking to change something.' : `An AI is asking to change ${n} things.`), look: 'Look, and answer' });

export function mountAiAsks(host, { user = null, fetchImpl } = {}) {
  if (!host) return null;
  let shown = 0;
  const feed = createSiteFeed({ user, url: () => HANDOFFS_PATH, path: () => HANDOFFS_PATH, pollMs: 60000, ...(fetchImpl ? { fetchImpl } : {}),
    onData: (d) => {
      if (!d.keys?.some((k) => ['ask', 'free'].includes(k.may?.level))) { host.textContent = ''; shown = 0; feed.destroy(); return; }
      const n = d.changes?.asks.length || 0;
      if (n === shown) return;
      shown = n; host.textContent = '';
      if (!n) return;
      const p = document.createElement('p'), a = document.createElement('a');
      p.setAttribute('role', 'status');
      p.style.cssText = 'max-width:880px;margin:12px auto;padding:.6rem 1rem;border-left:4px solid var(--accent);background:var(--surface-alt);color:var(--text)';
      a.href = HANDOFFS_PAGE; a.textContent = AI_ASKS_WORDS.look; a.style.color = 'var(--link)';
      p.append(`${AI_ASKS_WORDS.say(n)} `, a);
      host.append(p);
    } });
  return { ready: feed.read(), read: feed.read, destroy() { feed.destroy(); host.textContent = ''; } };
}
