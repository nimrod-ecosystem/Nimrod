// scene_people_art.js — ONE PERSON OF scene_people.js, DRAWN, for any scene with places for people.
import { figureBody } from './character_kit.js';

/** A person's words, made safe to put in a drawing. */
export const sceneWords = (v, most = 40) => [...String(v ?? '')].slice(0, most).join('').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Words that read on any picture: pale, with a dark edge. */
export const sceneText = (words, x, y, size, anchor = 'middle') => `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" font-weight="800" style="font-family:var(--font,sans-serif)" fill="#ffffff" stroke="#0b0e18" stroke-width="${(size * 0.22).toFixed(1)}" stroke-linejoin="round" paint-order="stroke">${sceneWords(words)}</text>`;
/**
 * One person in the figure's own space (200 wide, feet at 304): SVG markup.
 * `poseData`, `face`: how they stand. `on`: what they hold or wear over that. `own`: the look to use when they bring none. `flip`: turned the
 * other way, but for what has words on it. `data-stands` marks them on the page, so what floats over it can keep clear (clock_place.js). `label`: whether their label goes over them. `body: false`: only what is over them. `strands`: for one shown large.
 */
export function scenePersonArt(p = {}, { poseData, face, on = '', own = {}, flip = false, label = true, body: drawn = true, strands = false } = {}) {
  const body = !drawn ? '' : figureBody(p.look || own, { outfit: p.outfit, ...(poseData ? { poseData } : {}), ...(face ? { face } : {}), ...(p.short ? { sleeves: 'short' } : {}), ...(strands ? { strands } : {}) }) + on;
  const top = p.over?.behind || p.over?.front ? -128 : 14;
  return (p.over?.behind || '') + (body && `<g data-stands=""${flip ? ' transform="translate(200 0) scale(-1 1)"' : ''}>${body}</g>`) + (p.over?.front || '') + (label && p.label ? sceneText(p.label, 100, top, 40) : '');
}
