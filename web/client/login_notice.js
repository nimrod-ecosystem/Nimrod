// login_notice.js - WHAT A PAGE SAYS WHEN THE SIGN-IN ON THIS BROWSER CHANGED (auth.js decides when, and fetches this beforehand).
//
// `cover`: over the whole page, because what is under it is for the person who was signed in. With a button, so nobody has to wait.
// `say`: one line on the page that loaded after it. Neither says who, or what: it may be somebody else reading.

const LAYER = 2147483647;          // the most a browser allows: over a full-screen dashboard and its menus
let el = null;

function box(text, css, label, press) {
  const d = document.createElement('div');
  d.setAttribute('role', 'alert');
  d.style.cssText = `position:fixed;z-index:${LAYER};background:var(--surface,#fff);color:var(--text,#111);font-size:1.25rem;line-height:1.4;text-align:center;${css}`;
  const p = document.createElement('p');
  p.textContent = text; p.style.margin = '0 0 .8em';
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = label;
  b.style.cssText = 'font:inherit;min-width:9em;min-height:3em;padding:.5em 1em;border:2px solid currentColor;border-radius:.5em;background:transparent;color:inherit;cursor:pointer';
  b.addEventListener('click', press);
  d.append(p, b);
  const put = () => { (document.fullscreenElement || document.body).append(d); };
  if (document.body) put(); else document.addEventListener('DOMContentLoaded', put, { once: true });
  return d;
}

export function cover(text, now) {
  uncover();
  el = box(text, 'inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:2em', 'Load it now', now);
}
export function uncover() { el?.remove(); el = null; }

const SAY_MS = 20 * 1000;          // as long as a slow reader needs for two sentences, and then off a screen nobody is standing at. A guess.
export function say(text) {
  const d = box(text, 'left:1em;right:1em;bottom:1em;max-width:40em;margin:0 auto;padding:1em;border:2px solid var(--border,#888);border-radius:.5em', 'OK', () => d.remove());
  setTimeout(() => d.remove(), SAY_MS);
  return d;
}
