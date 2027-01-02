// scene_clock_sign.js: THE MAN ON THE STREET WITH THE TIME ON HIS SIGN (row 2.954, 2027-01-02, beta).
//
// Mike: "maybe like a guy on the street side, like how those guys flip the signs, but have that sign be like the time ... in the cyberpunk
// theme or the steampunk theme". He holds it still, so it can be read, and when the minute turns he throws it up, it turns over once, and
// he catches it with the new time on it. The keeping of the time, and when he may move at all, is the snowman's (scene_clock_art.js
// keepMinutes): right the moment it opens, and with movement off the new time is simply there.
//
// A STREET'S OWN LOOK is a row in STREETS: his clothes and his sign's colors. Where he stands is scene_clock.js PLACES.

import { DIGITS, keepMinutes } from './scene_clock_art.js';
import { figureBody, SKIN_TONES, HAIR_COLOURS } from './character_kit.js';

const NS = 'http://www.w3.org/2000/svg';
/** His clothes, and his sign: the board, its edge, the digits (over 7 to 1 on the board, scene_clock_test.html), and its back. */
export const STREETS = Object.freeze({
  cyberpunk: Object.freeze({ outfit: 'cyberHoodie', board: '#0d1220', edge: '#2de2e6', line: '#d6fbff', back: '#ff2e88' }),
});
const LOOK = Object.freeze({ tone: SKIN_TONES[4], hair: 'short', hairColor: HAIR_COLOURS[0] });
// He holds it at its top corners, his hands above the digits, and throws with both hands up (character_kit.js joints).
const HOLD = { joints: { shoulderL: { rot: 72 }, shoulderR: { rot: -72 } }, face: 'neutral' }, UP = { joints: { shoulderL: { rot: 158 }, shoulderR: { rot: -158 } }, face: 'happy' };
// The board in the picture's own units (400 by 300), around its middle: an arrow, as those signs are. The digits are 84 tall of its 112.
// It is between his chin and his boots, so his trousers show under it and he has legs.
const MID = [200, 174], BOARD = 'M-180 -56H150L192 0L150 56H-180Z', SIZE = 0.84, SLOTS = [-143.5, -81.5, 6, 68];
// How long it is in the air, and how high it goes, by looking: clear of his face, and back long before anybody has to wait for it.
const THROW_MS = 1900, HIGH = 185;

/** Puts him and his sign in `host`. The same options and the same answer as createSnowClock. `street`: a row of STREETS. */
export function createSignClock(host, { street = 'cyberpunk', still = () => false, hour12 = () => true, now = () => new Date() } = {}) {
  const doc = host.ownerDocument, win = doc.defaultView, look = STREETS[street] || STREETS.cyberpunk;
  const svg = doc.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 400 300'); svg.setAttribute('class', 'sign-clock'); svg.setAttribute('role', 'img');
  svg.style.cssText = 'display:block;width:100%;height:100%;overflow:visible';
  const man = (poseData, name) => `<g data-man="${name}" transform="translate(100 -21)">${figureBody(LOOK, { outfit: look.outfit, poseData })}</g>`;
  svg.innerHTML = `<ellipse cx="200" cy="288" rx="110" ry="9" fill="#05070a" opacity=".5"/>${man(HOLD, 'hold')}${man(UP, 'up')}
    <g data-board><path d="${BOARD}" fill="${look.board}" stroke="${look.edge}" stroke-width="7" stroke-linejoin="round"/>
      <g data-front fill="none" stroke="${look.line}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round">${SLOTS.map((x, i) => `<path data-slot="${i}" transform="translate(${x} -42) scale(${SIZE})"/>`).join('')}
        <g fill="${look.line}" stroke="none"><circle cx="-12.5" cy="-14" r="6.5"/><circle cx="-12.5" cy="17" r="6.5"/></g></g>
      <path data-back d="M-120 0H90M50 -34L96 0L50 34" fill="none" stroke="${look.back}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/></g>
    <g data-hands fill="${LOOK.tone}"><circle cx="83" cy="119" r="10"/><circle cx="317" cy="119" r="10"/></g>`;
  const $ = (s) => svg.querySelector(s), slots = [...svg.querySelectorAll('[data-slot]')];
  const board = $('[data-board]'), front = $('[data-front]'), back = $('[data-back]'), hands = $('[data-hands]'), hold = $('[data-man="hold"]'), up = $('[data-man="up"]');
  let shown = ['', '', '', ''], frame = 0;

  const show = (el, on) => { el.style.display = on ? '' : 'none'; };
  // An hour of one digit leaves its first place empty: the rest move over by half a place, to the middle of the board.
  const write = (digits) => {
    digits.forEach((c, i) => slots[i].setAttribute('d', c === '' ? '' : DIGITS[+c]));
    front.setAttribute('transform', `translate(${digits[0] === '' ? (SLOTS[0] - SLOTS[1]) / 2 : 0} 0)`);
  };
  const say = () => svg.setAttribute('aria-label', `Street sign clock: ${shown[0]}${shown[1]}:${shown[2]}${shown[3]}`);
  // `k`: how far through the throw, 0 to 1. At 0 and 1 he is holding it.
  function at(k) {
    const inAir = k > 0 && k < 1, turn = Math.cos(k * Math.PI * 2), wide = Math.sign(turn || 1) * Math.max(0.02, Math.abs(turn));
    board.setAttribute('transform', `translate(${MID[0]} ${(MID[1] - HIGH * 4 * k * (1 - k)).toFixed(1)}) scale(${wide.toFixed(3)} 1)`);
    show(front, wide > 0); show(back, wide < 0); show(hands, !inAir); show(hold, !inAir); show(up, inAir);
  }
  function setNow(digits) {
    if (frame) { win.cancelAnimationFrame(frame); frame = 0; }
    shown = digits; write(digits); at(0); say();
  }
  function turn(next) {
    shown = next; say();
    let began = 0, wrote = false;
    const step = (t) => {
      began ||= t;
      const k = (t - began) / THROW_MS;
      if (k >= 1) { frame = 0; setNow(next); return; }
      // The new time goes on while its back is to us.
      if (!wrote && k > 0.3) { wrote = true; write(next); }
      at(k); frame = win.requestAnimationFrame(step);
    };
    frame = win.requestAnimationFrame(step);
  }
  setNow(shown);
  const time = keepMinutes(doc, { now, still, hour12, shown: () => shown, busy: () => frame !== 0, setNow, turn });
  host.append(svg);
  return {
    // His sign is lit, so it is the same at every hour.
    setLight() {}, sync: time.sync,
    destroy() { time.stop(); if (frame) win.cancelAnimationFrame(frame); frame = 0; svg.remove(); },
  };
}
