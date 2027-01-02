// scene_clock_art.js: A CLOCK SOMEBODY IN THE SCENE KEEPS: the snowman who writes the time in the snow (row 2.954, 2027-01-02, beta).
//
// Mike: "have like a snowman and have the clock written in the snow in front of the snowman ... whenever the minute changes, have the snowman
// erase however much he has to. So if it was like 8:08 going to 8:09, he would just have to erase the 8 and draw a 9."
//
// THE TIME IS RIGHT FIRST. Drawn with the digits already there, and a page that comes back after a while (asleep, another tab, the clock
// put right) gets them at once: he only redraws when it is the very next minute, while somebody could be looking. With movement off, and
// where the page is too slow to draw it in time, the new digits are simply there.
//
// READ FROM ACROSS A ROOM. The digits are dark lines on a patch of smooth snow of its own, so they do not depend on which hour's snow or
// which tree is behind. One color pair for each light (LIGHTS), each over 7 to 1 (scene_clock_test.html measures it).
//
// Which scene has a clock, and where, is scene_clock.js.

const NS = 'http://www.w3.org/2000/svg';

/** Each digit as the one line a stick would draw, in a box 60 wide and 100 tall. */
export const DIGITS = Object.freeze([
  'M30 6C10 6 6 30 6 50C6 72 12 94 30 94C48 94 54 72 54 50C54 30 50 6 30 6',
  'M16 22L32 6L32 94',
  'M8 28C8 -1 52 -1 52 28C52 48 20 66 8 94L54 94',
  'M9 16C20 0 50 4 50 27C50 42 38 48 26 48C42 48 54 56 54 71C54 98 18 100 7 82',
  'M43 94L43 6L6 66L56 66',
  'M50 6L16 6L12 44C26 34 54 40 54 66C54 96 20 100 8 84',
  'M46 8C20 20 6 44 6 66C6 104 54 104 54 68C54 40 16 40 8 62',
  'M6 6L54 6L24 94',
  'M30 48C4 42 6 6 30 6C54 6 56 42 30 48C0 54 0 94 30 94C60 94 60 54 30 48',
  'M52 34C52 -4 6 -4 6 32C6 58 44 58 52 34C52 60 44 84 26 94',
]);

/** The smooth snow and the line drawn in it, for each light a winter has. The line's far side catches the light (`rim`). */
export const LIGHTS = Object.freeze({
  day: Object.freeze({ snow: '#edf3f7', line: '#26405c', rim: '#ffffff', body: '#f8fbfd', shade: '#c3d1dc' }),
  dawn: Object.freeze({ snow: '#efe4e8', line: '#3c3152', rim: '#fff6f2', body: '#f9eff0', shade: '#c9b9c6' }),
  dusk: Object.freeze({ snow: '#cfdbe4', line: '#16263c', rim: '#eef4f8', body: '#e2eaf0', shade: '#93a6b8' }),
  // Over the night's wash, not under it (scene_clock.js), so it is dim already: moonlight, and the bright things on him with it.
  night: Object.freeze({ snow: '#93a4b5', line: '#0a1422', rim: '#b3c1ce', body: '#8a9aab', shade: '#56677a', scarf: '#7d2f2a', knot: '#6c2823', nose: '#94602f' }),
});
const lightOf = (time) => LIGHTS[Object.prototype.hasOwnProperty.call(LIGHTS, time) ? time : 'dusk'];
const BRIGHT = { scarf: '#c9483b', knot: '#b03d31', nose: '#e0842c' };

// Where each digit goes: ten-hours, hours, ten-minutes, minutes. They keep their places when one comes or goes (9:59 to 10:00), so a digit
// that did not change is never moved.
const VIEW = [400, 300], TOP = 176, SLOTS = [44, 118, 222, 296];
// How long each takes, by looking: a person drawing one in snow with a stick, quick enough to be done well inside the minute.
const WIPE_MS = 900, DRAW_MS = 1400, REACH_MS = 350;
const SHOULDER = { l: [162, 104], r: [238, 104] }, REST = { l: [116, 150], r: [286, 152] };

/** The four places for a time: ['', '8', '0', '9']. `hour12`: 12-hour. Pure. */
export function timeDigits(date, hour12 = true) {
  const h = date.getHours(), hh = hour12 ? h % 12 || 12 : h, two = (n) => String(n).padStart(2, '0');
  const a = hour12 ? String(hh).padStart(2, ' ') : two(hh);
  return [...a, ...two(date.getMinutes())].map((c) => (c === ' ' ? '' : c));
}
/** Which places differ. Pure. */
export const changedPlaces = (was, now) => now.map((c, i) => (c === was[i] ? -1 : i)).filter((i) => i >= 0);
const minuteOf = (date) => Math.floor(date.getTime() / 60000);

/**
 * Keeps a scene's clock right, for whoever draws it (this snowman, scene_clock_sign.js). `shown()`: the digits up now; `busy()`: still at the
 * last change; `setNow(digits)`: put them up at once; `turn(digits)`: change to them with a show of it, asked for only when it is the very
 * next minute, with movement on, and the page in front. Starts at once. Returns { sync(), stop() }.
 */
export function keepMinutes(doc, { now, still, hour12, shown, busy, setNow, turn }) {
  const win = doc.defaultView;
  let minute = null, timer = 0, stopped = false;
  function sync() {
    if (stopped) return;
    win.clearTimeout(timer);
    const d = now(), m = minuteOf(d), next = timeDigits(d, hour12() !== false);
    // Already changing (two at once), a jump, or nobody there to see it: the right time at once.
    if (changedPlaces(shown(), next).length) { if (minute !== null && m === minute + 1 && !busy() && !still() && !doc.hidden) turn(next); else setNow(next); }
    minute = m;
    // Just after the minute turns, by the clock on the wall, not 60 seconds from now.
    timer = win.setTimeout(sync, 60000 - (d.getTime() % 60000) + 30);
  }
  const back = () => { if (!doc.hidden) sync(); else if (busy()) setNow(shown()); };
  doc.addEventListener('visibilitychange', back);
  sync();
  return { sync, stop() { stopped = true; win.clearTimeout(timer); doc.removeEventListener('visibilitychange', back); } };
}

/**
 * Puts the snowman and his clock in `host`, which he fills as large as he fits. `still()`: is movement off. `hour12()`: 12-hour time.
 * `now()`: the time, for a test. Returns { setLight(time), sync(), destroy() }.
 */
export function createSnowClock(host, { time = null, still = () => false, hour12 = () => true, now = () => new Date() } = {}) {
  const doc = host.ownerDocument, win = doc.defaultView;
  const svg = doc.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${VIEW[0]} ${VIEW[1]}`);
  svg.setAttribute('class', 'snow-clock'); svg.setAttribute('role', 'img');
  svg.style.cssText = 'display:block;width:100%;height:100%;overflow:visible';
  const pair = (d, extra = '') => `<path d="${d}" stroke="var(--sc-rim)" stroke-width="9" transform="translate(2.5 3)" ${extra}/><path d="${d}" stroke="var(--sc-line)" stroke-width="9" ${extra}/>`;
  svg.innerHTML = `<g fill="var(--sc-body)" stroke="var(--sc-shade)" stroke-width="2.5">
      <ellipse cx="200" cy="168" rx="92" ry="12" fill="var(--sc-shade)" stroke="none" opacity=".55"/>
      <circle cx="200" cy="130" r="46"/><circle cx="200" cy="76" r="33"/><circle cx="200" cy="34" r="24"/></g>
    <g fill="#26303f"><rect x="172" y="8" width="56" height="6" rx="3"/><path d="M182 9L184 -20H216L218 9Z"/><circle cx="192" cy="29" r="3"/><circle cx="208" cy="29" r="3"/>
      <circle cx="200" cy="72" r="3"/><circle cx="200" cy="86" r="3"/></g>
    <path d="M200 34L224 40L200 42Z" fill="var(--sc-nose)"/><path d="M190 45Q200 52 210 45" fill="none" stroke="#26303f" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M178 53Q200 64 222 53L223 62Q200 73 177 62Z" fill="var(--sc-scarf)"/><path d="M212 62L218 92L206 93L204 65Z" fill="var(--sc-knot)"/>
    <ellipse cx="200" cy="228" rx="186" ry="66" fill="var(--sc-snow)"/>
    <g fill="none" stroke-linecap="round" stroke-linejoin="round" data-write>${SLOTS.map((x, i) => `<g data-slot="${i}" transform="translate(${x} ${TOP})"></g>`).join('')}
      <g fill="var(--sc-line)" stroke="none"><circle cx="200" cy="${TOP + 34}" r="7"/><circle cx="200" cy="${TOP + 70}" r="7"/></g></g>
    <g fill="none" stroke="#6b4a2f" stroke-width="5" stroke-linecap="round"><path data-arm="l"/><path data-arm="r"/></g>`;
  const slots = [...svg.querySelectorAll('[data-slot]')], arms = { l: svg.querySelector('[data-arm="l"]'), r: svg.querySelector('[data-arm="r"]') };
  let shown = ['', '', '', ''], frame = 0, dead = false;

  const arm = (side, [x, y]) => { const [sx, sy] = SHOULDER[side]; arms[side].setAttribute('d', `M${sx} ${sy}L${x.toFixed(1)} ${y.toFixed(1)}`); };
  // A digit half rubbed out is put back whole.
  const put = (i, c) => { slots[i].style.opacity = ''; slots[i].innerHTML = c === '' ? '' : pair(DIGITS[+c]); };
  const say = () => svg.setAttribute('aria-label', `Snowman clock: ${shown[0]}${shown[1]}:${shown[2]}${shown[3]}`);
  function setLight(t) {
    const l = { ...BRIGHT, ...lightOf(t) };
    for (const k of Object.keys(l)) svg.style.setProperty(`--sc-${k}`, l[k]);
  }
  function setNow(digits) {
    if (frame) { win.cancelAnimationFrame(frame); frame = 0; }
    shown = digits; digits.forEach((c, i) => put(i, c)); arm('l', REST.l); arm('r', REST.r); say();
  }

  /** He rubs out what changed, then draws it, one place at a time from the left. */
  function redraw(next) {
    const steps = [], places = changedPlaces(shown, next);
    for (const i of places) if (shown[i] !== '') steps.push({ i, kind: 'wipe', ms: WIPE_MS });
    for (const i of places) if (next[i] !== '') steps.push({ i, kind: 'draw', ms: DRAW_MS, c: next[i] });
    const pos = { l: REST.l, r: REST.r };
    shown = next; say();
    let n = -1, began = 0, from = null, lines = null, length = 0;
    const sideOf = (i) => (i < 2 ? 'l' : 'r');
    const begin = (t) => {
      n += 1; began = t; lines = null;
      const s = steps[n];
      if (!s) { setNow(next); return false; }
      from = pos[sideOf(s.i)];
      if (s.kind === 'draw') {
        slots[s.i].innerHTML = pair(DIGITS[+s.c], 'pathLength="1" stroke-dasharray="1 2" stroke-dashoffset="1" opacity="0"');
        slots[s.i].style.opacity = '';
        lines = [...slots[s.i].children]; length = lines[1].getTotalLength();
      }
      return true;
    };
    const step = (t) => {
      if (dead) return;
      if (n < 0 && !begin(t)) return;
      const s = steps[n], side = sideOf(s.i), x0 = SLOTS[s.i], gone = t - began;
      // Across to where the work starts, then the work. getPointAtLength is in the path's own units, whatever pathLength says.
      const k = Math.min(1, Math.max(0, (gone - REACH_MS) / s.ms));
      const at = s.kind === 'draw' ? (({ x, y }) => [x0 + x, TOP + y])(lines[1].getPointAtLength(length * k))
        : [x0 + 30 + 28 * Math.sin(k * Math.PI * 7), TOP + 6 + 88 * k];
      const reach = Math.min(1, gone / REACH_MS);
      pos[side] = [from[0] + (at[0] - from[0]) * reach, from[1] + (at[1] - from[1]) * reach];
      arm(side, pos[side]);
      if (s.kind === 'wipe') slots[s.i].style.opacity = String(1 - k);
      else if (k > 0) for (const l of lines) { l.setAttribute('opacity', '1'); l.setAttribute('stroke-dashoffset', String(1 - k)); }
      if (k >= 1) { if (s.kind === 'wipe') { slots[s.i].innerHTML = ''; slots[s.i].style.opacity = ''; } if (!begin(t)) return; }
      frame = win.requestAnimationFrame(step);
    };
    frame = win.requestAnimationFrame(step);
  }

  setLight(time); setNow(shown);
  const keeper = keepMinutes(doc, { now, still, hour12, shown: () => shown, busy: () => frame !== 0, setNow, turn: redraw });
  host.append(svg);
  return {
    setLight, sync: keeper.sync,
    destroy() {
      if (dead) return;
      dead = true; keeper.stop(); if (frame) win.cancelAnimationFrame(frame); frame = 0;
      svg.remove();
    },
  };
}
