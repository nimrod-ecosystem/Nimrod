// ask_ball_art.js -- THE CRYSTAL BALL (Design's note 87, docs/from_design/notes_86_88_20261129/magic8.js; on the site
// 2026-12-02). Design's drawing, unchanged but for its two "old name" aliases, which nothing here used.
//
// The site's panel (modules/ask_ball.js) keeps its own answer in HTML (read by a screen reader, said aloud, the die's
// shape and colour as before) and puts Design's glass, mist and stand BEHIND it (`crystalBallBack`), so the words are the
// page's and the drawing is decoration. Design's other look, a round window in the theme's own colours, is what the panel
// already drew; the panel's "How the ball looks" row chooses.
//
/* magic8.js: "Ask the ball" (note 85, chat 2026-11-27; redrawn for note 87, Code 2026-11-28). Ask a question; the ball gives
 * an answer chosen at random from the board's response choices (agree, disagree, joke, sarcasm).
 *
 * Redrawn so it is NOT the toy (note 87): the first drawing copied the Magic 8 Ball's own look (a black ball, a white circle
 * with an "8", a dark blue window with a die rising in it), which is Mattel's trade dress. This version has no "8", no black
 * ball and no blue liquid window. Two looks, a setting:
 *   'crystal'  (the default) a clear glass ball with a soft mist inside, on a small wooden stand
 *   'window'   a round window in the theme's own colours (`rim`, `glass`), for a theme that wants no object at all
 *
 *   ASK_BALL_DEFAULTS         the settings, each with its starting value
 *   askBallSvg({ answer, kind, phase, settings }) → '<svg …>' 400×400
 *     phase  'rest' (mist and a small sparkle), 'shake' (a slow rock, the mist stirs), 'show' (the answer rises in the ball)
 *   eightBallSvg              the old name, kept so a caller using it still works
 *
 * Calm by default: the shake is a slow rock of a few degrees, twice, and the answer fades up over a second. Nothing
 * flashes. With motion off the ball doesn't rock and the mist doesn't stir; the answer just appears. The answer is in
 * words (never a colour alone), and its kind is shown by the die's shape as well as its colour (kept from the first
 * drawing, as Code asked). The answers come from the board.
 */
export const ASK_BALL_DEFAULTS = {
  look: 'crystal', dieScale: 1.4, rockDegrees: 6, rockMs: 1400, revealMs: 1100,
  /* the crystal look */
  mist: '#d9cff0', glass: '#eef4fb', stand: '#8a5f3c',
  /* the window look: the theme passes its own */
  rim: '#14636A', windowGlass: '#fbf6ec',
  kinds: {
    agree: { label: 'Agree', die: '#2e7d5b', shape: 'triangle' },
    disagree: { label: 'Disagree', die: '#9a3a3a', shape: 'triangleDown' },
    joke: { label: 'Joke', die: '#7a5cc0', shape: 'star' },
    sarcasm: { label: 'Sarcasm', die: '#2a5a9a', shape: 'diamond' },
  },
};
const FONT = "ui-rounded, 'Segoe UI', system-ui, sans-serif";
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/* break the answer into up to four short lines for the die */
function lines(t, max = 12) {
  const out = [];
  for (const w of String(t).split(/\s+/)) { if (out.length && (out[out.length - 1] + ' ' + w).length <= max) out[out.length - 1] += ' ' + w; else out.push(w); }
  return out.slice(0, 4);
}
const SHAPES = {
  triangle: 'M0 -62L58 40H-58Z',
  triangleDown: 'M0 62L58 -40H-58Z',
  star: 'M0 -64L17 -20L62 -20L26 8L40 54L0 26L-40 54L-26 8L-62 -20L-17 -20Z',
  diamond: 'M0 -62L56 0L0 62L-56 0Z',
};
let N = 0;
export function askBallSvg({ answer = '', kind = 'agree', phase = 'rest', settings = {} } = {}) {
  const s = { ...ASK_BALL_DEFAULTS, ...settings, kinds: { ...ASK_BALL_DEFAULTS.kinds, ...(settings.kinds || {}) } };
  const k = s.kinds[kind] || s.kinds.agree, id = 'ab' + ++N, crystal = s.look !== 'window';
  const cx = 200, cy = crystal ? 176 : 196;
  const css = `<style>@media (prefers-reduced-motion: no-preference){#${id} .rock{animation:${id}r ${s.rockMs}ms ease-in-out 2;transform-origin:200px 360px}@keyframes ${id}r{0%,100%{transform:rotate(0)}30%{transform:rotate(-${s.rockDegrees}deg)}70%{transform:rotate(${s.rockDegrees}deg)}}#${id} .rise{animation:${id}f ${s.revealMs}ms ease-out both}@keyframes ${id}f{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}#${id} .stir{animation:${id}s ${s.rockMs * 2}ms ease-in-out;transform-origin:${cx}px ${cy}px}@keyframes ${id}s{from{transform:rotate(0)}to{transform:rotate(200deg)}}}</style>`;
  const ls = lines(answer, k.shape === 'star' ? 9 : 11), fs = ls.some((l) => l.length > 8) ? 16 : 19, DS = s.dieScale;
  const die = `<g class="rise"><path d="${SHAPES[k.shape]}" fill="${k.die}" stroke="#1b1d22" stroke-width="3" transform="translate(${cx} ${cy - 8}) scale(${DS})"/>${ls.map((l, i) => `<text x="${cx}" y="${cy - 4 + (i - (ls.length - 1) / 2) * (fs + 2) + fs * .35}" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="${fs}" fill="#ffffff">${esc(l)}</text>`).join('')}</g>`;
  const sparkle = `<path d="M${cx} ${cy - 22}l6 16 16 6 -16 6 -6 16 -6 -16 -16 -6 16 -6Z" fill="#9a86c8" opacity=".9"/>`;
  const mist = `<g class="${phase === 'shake' ? 'stir' : ''}"><path d="M${cx - 96} ${cy + 20}q40 -40 90 -10t100 -6" fill="none" stroke="#ffffff" stroke-width="18" stroke-linecap="round" opacity=".45"/><path d="M${cx - 80} ${cy + 56}q50 -26 100 -4t70 -10" fill="none" stroke="#ffffff" stroke-width="12" stroke-linecap="round" opacity=".35"/><path d="M${cx - 60} ${cy - 50}q40 20 90 -2" fill="none" stroke="#ffffff" stroke-width="10" stroke-linecap="round" opacity=".3"/></g>`;
  const inside = phase === 'show' ? die : phase === 'rest' ? sparkle : '';
  const label = phase === 'show' ? `The ball says: ${answer} (${k.label})` : phase === 'shake' ? 'The ball is thinking' : 'Ask the ball. Ask a question, then shake.';
  let body;
  if (crystal) {
    body = `<defs><radialGradient id="${id}g" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="${s.glass}"/><stop offset="1" stop-color="${s.mist}"/></radialGradient><clipPath id="${id}c"><circle cx="${cx}" cy="${cy}" r="132"/></clipPath></defs>`
      + `<ellipse cx="200" cy="378" rx="120" ry="12" fill="#000" opacity=".18"/>`
      /* the stand: a wooden ring on three short feet, drawn behind the ball's lower edge */
      + `<path d="M104 318Q200 352 296 318L282 360Q200 380 118 360Z" fill="${s.stand}" stroke="#2a1e12" stroke-width="4" stroke-linejoin="round"/><path d="M130 362l-8 14M200 372v12M270 362l8 14" stroke="#2a1e12" stroke-width="8" stroke-linecap="round"/>`
      + `<g class="${phase === 'shake' ? 'rock' : ''}"><circle cx="${cx}" cy="${cy}" r="132" fill="url(#${id}g)" stroke="#7a6a9a" stroke-width="4"/>`
      + `<g clip-path="url(#${id}c)">${mist}${inside}</g>`
      + `<ellipse cx="${cx - 56}" cy="${cy - 70}" rx="36" ry="18" fill="#fff" opacity=".7" transform="rotate(-32 ${cx - 56} ${cy - 70})"/></g>`
      + `<path d="M104 318Q200 352 296 318" fill="none" stroke="#2a1e12" stroke-width="4"/>`;
  } else {
    body = `<defs><clipPath id="${id}c"><circle cx="${cx}" cy="${cy}" r="128"/></clipPath></defs>`
      + `<g class="${phase === 'shake' ? 'rock' : ''}"><circle cx="${cx}" cy="${cy}" r="150" fill="${s.rim}" stroke="#1b1d22" stroke-width="4"/><circle cx="${cx}" cy="${cy}" r="128" fill="${s.windowGlass}" stroke="#1b1d22" stroke-width="3"/>`
      + `<g clip-path="url(#${id}c)"><g opacity=".9">${mist.replace(/#ffffff/g, s.rim).replace(/opacity="\.(\d+)"/g, (m, d) => `opacity=".${Math.max(1, +d[0] - 2)}"`)}</g>${phase === 'rest' ? sparkle.replace('#9a86c8', s.rim) : phase === 'show' ? die : ''}</g></g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" id="${id}" role="img" aria-label="${esc(label)}"><title>${esc(label)}</title>${css}${body}`
    + (phase === 'show' ? `<text x="200" y="${cy + 118}" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="17" fill="#1b1d22">${esc(k.label)}</text>` : '')
    + `</svg>`;
}

/**
 * (Code) The crystal look with nothing inside it, for the panel to put its own answer over: phase 'shake' (the slow rock and
 * the stirring mist) while it thinks, unless `still`; otherwise empty glass and mist. Decorative: no title, hidden from a
 * screen reader (the panel's words say what it means).
 */
export function crystalBallBack({ thinking = false, still = false } = {}) {
  const svg = askBallSvg({ phase: thinking && !still ? 'shake' : 'blank', settings: { look: 'crystal' } });
  return svg.replace(/<title>[\s\S]*?<\/title>/, '').replace(/ role="img" aria-label="[^"]*"/, ' aria-hidden="true" focusable="false"');
}
