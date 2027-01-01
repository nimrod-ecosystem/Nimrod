// moving_stuff.js -- MATERIALS THAT MOVE, each kept as boxes and wires that somebody can open and change (Mike, 2027-01-01; beta).
//
// Mike: the letters "can be cut out, with something moving behind or inside them that fits the theme", such as grass swaying or stripes
// sliding, made as shared moving materials that people can open in the node editor to see how the movement or the glow is made.
//
// Looked for first (register.py --find material / shader / graph): materials.js is what a thing is made of, and it is still; shader_view.js
// runs a shader inside the flash and movement settings and had three looks, each one piece of text; node_graph.js draws anything that has
// ends and wires. So this is only the list, and the turning of boxes into a shader. shader_view.js has these among its looks, so every
// place that could already run a shader (a panel's or a dashboard's background, Drawing, the Shader panel) has them too.
//
//   RECIPES[name]                 { label, edge, nodes: { id: { kind, ...what it is set to } }, wires: [[from, to, into]] }
//   sourceOf(recipe)              the shader, as Shadertoy's mainImage
//   sourceFor(name) / setMine()   the shader in use here: somebody's own changed copy when they made one, else ours
//   movingLayer({...})            the same recipe as ends and wires, for node_graph.js
//
// SIZES ARE SHARES OF THE HEIGHT of whatever it fills, so a strip and a whole screen both look like themselves.
// SLOW ON PURPOSE: nothing here goes round faster than once in two seconds or so, and shader_view.js still measures each one for flashing.
// CHEAP ON PURPOSE: no loop over neighbors, and at most two looks at the pattern for each dot, for a small computer.

const col = (label, start) => ({ kind: 'color', label, start });
const num = (label, start, min, max, step) => ({ kind: 'number', label, start, min, max, step });
const into = (kind, label, start) => ({ kind, label, start });

/** What a box can be. `glsl`: one function `n_<kind>(ins..., knobs...)`. `start`: what an end with no wire gets. */
export const KINDS = Object.freeze({
  place: { label: 'Where you are', out: 'place', what: 'How far across and how far up each dot is.', ins: {}, knobs: { zoom: num('How many times it repeats, up and down', 1, 0.25, 6, 0.25) },
    glsl: 'vec2 n_place(float zoom) { return gl_FragCoord.xy / iResolution.y * zoom; }' },
  time: { label: 'Time', out: 'number', what: 'A number that keeps going up. It is what makes anything move.', ins: {}, knobs: { speed: num('Speed', 1, 0, 2, 0.1) },
    glsl: 'float n_time(float speed) { return iTime * speed; }' },
  slide: { label: 'Slide', out: 'place', what: 'Moves everything along in one direction as time goes by.', ins: { at: into('place', 'Where', 'vec2(0.0)'), t: into('number', 'Time', '0.0') },
    knobs: { across: num('How far sideways', 0.15, -1, 1, 0.05), up: num('How far up', 0, -1, 1, 0.05) },
    glsl: 'vec2 n_slide(vec2 at, float t, float across, float up) { return at - vec2(across, up) * t; }' },
  wave: { label: 'Wave', out: 'number', what: 'Goes up and down, smoothly, between 0 and 1. Along a place, it travels like wind over a field.', ins: { at: into('place', 'Where', 'vec2(0.0)'), t: into('number', 'Time', '0.0') },
    knobs: { long: num('How far apart the waves are', 2, 0.25, 8, 0.25), beat: num('Seconds for one wave', 4, 2, 20, 1) },
    glsl: 'float n_wave(vec2 at, float t, float wide, float beat) { float a = 6.2832 * (at.x / wide + at.y * 0.13 - t / beat); return 0.5 + 0.35 * sin(a) + 0.15 * sin(a * 2.3 + 1.0); }' },
  blades: { label: 'Blades of grass', out: 'number', what: 'Rows of blades, each row in front of the one above. Dark at the root, light at the tip. What goes into “Lean” bends them.',
    ins: { at: into('place', 'Where', 'vec2(0.0)'), lean: into('number', 'Lean', '0.5') },
    knobs: { across: num('Blades across', 12, 3, 40, 1), rows: num('Rows', 4, 1, 12, 1), bend: num('How far they bend', 1.6, 0, 4, 0.1) },
    glsl: `float n_blade(vec2 p, float row, float lean, float bend) {
  float h = (p.y - row) * 0.5, one = fract(sin(row * 12.99) * 437.58);
  float x = p.x + one * 7.0 - (lean - 0.5) * bend * h * h * 2.0, id = floor(x), two = fract(sin(id * 78.23 + row * 37.7) * 437.58);
  float tall = 0.7 + 0.3 * two, wide = 0.56 * (1.0 - h / tall);
  if (h > tall || abs(fract(x) - 0.5 + (two - 0.5) * 0.3 * h) > wide) return -1.0;
  return clamp(0.12 + 0.72 * h + 0.3 * (two - 0.35) * h + 0.1 * (fract(x) - 0.5), 0.0, 1.0);
}
float n_blades(vec2 at, float lean, float across, float rows, float bend) {
  vec2 p = vec2(at.x * across, at.y * rows); float r = floor(p.y);
  float front = n_blade(p, r - 1.0, lean, bend); if (front >= 0.0) return front;
  float here = n_blade(p, r, lean, bend); return here >= 0.0 ? here : 0.05;
}` },
  stripes: { label: 'Stripes', out: 'number', what: 'Stripes, 0 in one and 1 in the next.', ins: { at: into('place', 'Where', 'vec2(0.0)') },
    knobs: { many: num('How many', 3, 1, 12, 0.5), slant: num('Slant', 0.6, -2, 2, 0.1), soft: num('How soft the edges are', 0.1, 0.05, 1, 0.05) },
    glsl: 'float n_stripes(vec2 at, float many, float slant, float soft) { float w = abs(fract((at.x + at.y * slant) * many) - 0.5) * 2.0; return smoothstep(0.5 - soft * 0.5, 0.5 + soft * 0.5, w); }' },
  ripples: { label: 'Water', out: 'number', what: 'Light moving on water: three waves that cross and push each other about.', ins: { at: into('place', 'Where', 'vec2(0.0)'), t: into('number', 'Time', '0.0') },
    knobs: { many: num('How many', 2.5, 0.5, 8, 0.5), push: num('How much they push each other', 1.2, 0, 3, 0.1) },
    glsl: `float n_ripples(vec2 at, float t, float many, float push) {
  vec2 p = at * many * 3.0; p += push * vec2(sin(p.y * 1.3 + t * 0.7), cos(p.x * 1.1 - t * 0.5));
  float w = sin(p.x + t * 0.6) + sin(p.y * 1.7 - t * 0.5) + sin((p.x + p.y) * 0.9 + t * 0.4);
  return pow(1.0 - abs(w) / 3.0, 3.0);
}` },
  spots: { label: 'Sparks', out: 'number', what: 'Soft round lights, brightest in the middle, that swell and fade in their own time.', ins: { at: into('place', 'Where', 'vec2(0.0)'), t: into('number', 'Time', '0.0') },
    knobs: { many: num('How many', 7, 1, 20, 1), big: num('How big', 0.9, 0.2, 1, 0.05) },
    glsl: `float n_spots(vec2 at, float t, float many, float big) {
  vec2 p = at * many; p.x += 0.5 * mod(floor(p.y), 2.0); vec2 c = floor(p), f = fract(p) - 0.5;
  float one = fract(sin(dot(c, vec2(12.99, 78.23))) * 437.58), two = fract(one * 91.7), r = 0.5 * big * (0.45 + 0.55 * two);
  f -= (0.5 - r) * vec2(one * 2.0 - 1.0, two * 2.0 - 1.0);
  return smoothstep(r, 0.0, length(f)) * (0.65 + 0.35 * sin(t * (0.8 + two) + one * 6.28));
}` },
  add: { label: 'Add', out: 'number', what: 'Puts two numbers together: some of one and some of the other.', ins: { a: into('number', 'One', '0.0'), b: into('number', 'The other', '0.0') },
    knobs: { one: num('How much of one', 1, 0, 2, 0.05), two: num('How much of the other', 0.5, 0, 2, 0.05) },
    glsl: 'float n_add(float a, float b, float one, float two) { return clamp(a * one + b * two, 0.0, 1.0); }' },
  colors: { label: 'Colors', out: 'color', what: 'Turns a number into a color: the first at 0, the last at 1, and the one between halfway.', ins: { at: into('number', 'The number', '0.5') },
    knobs: { low: col('At 0', '#2c6e49'), mid: col('Halfway', '#4f9d4f'), high: col('At 1', '#bfe07a') },
    glsl: 'vec3 n_colors(float at, vec3 low, vec3 mid, vec3 high) { return at < 0.5 ? mix(low, mid, at * 2.0) : mix(mid, high, clamp(at * 2.0 - 1.0, 0.0, 1.0)); }' },
  glow: { label: 'Glow', out: 'color', what: 'Adds light of one color, more where the number is higher.', ins: { base: into('color', 'The color', 'vec3(0.0)'), at: into('number', 'Where it glows', '0.0') },
    knobs: { light: col('The light', '#ffd27a'), much: num('How bright', 0.6, 0, 1.5, 0.05) },
    glsl: 'vec3 n_glow(vec3 base, float at, vec3 light, float much) { return base + light * at * at * much; }' },
  out: { label: 'What you see', out: null, what: 'The picture. Whatever color reaches this box is what is drawn.', ins: { color: into('color', 'The color', 'vec3(0.5)') }, knobs: {} },
});

/** Ours. `edge`: what the letters are outlined in so that they read: 'dark' (each color here is at least 3 to 1 on black, WCAG's number for large words). */
export const RECIPES = Object.freeze({
  grass: { label: 'Grass in the wind', nodes: { place: { kind: 'place' }, time: { kind: 'time' }, wind: { kind: 'wave', long: 2.5, beat: 5 }, blades: { kind: 'blades' },
    colors: { kind: 'colors', low: '#37873d', mid: '#6bb84a', high: '#e2f29a' }, out: { kind: 'out' } },
  wires: [['place', 'wind', 'at'], ['time', 'wind', 't'], ['place', 'blades', 'at'], ['wind', 'blades', 'lean'], ['blades', 'colors', 'at'], ['colors', 'out', 'color']] },
  stripes: { label: 'Sliding stripes', nodes: { place: { kind: 'place' }, time: { kind: 'time' }, slide: { kind: 'slide', across: 0.1 }, stripes: { kind: 'stripes' },
    colors: { kind: 'colors', low: '#e0453f', mid: '#f0a09a', high: '#fff6ee' }, out: { kind: 'out' } },
  wires: [['place', 'slide', 'at'], ['time', 'slide', 't'], ['slide', 'stripes', 'at'], ['stripes', 'colors', 'at'], ['colors', 'out', 'color']] },
  water: { label: 'Light on water', nodes: { place: { kind: 'place' }, time: { kind: 'time' }, water: { kind: 'ripples' }, colors: { kind: 'colors', low: '#1f8fb0', mid: '#3fb9c9', high: '#e4fbf7' }, out: { kind: 'out' } },
    wires: [['place', 'water', 'at'], ['time', 'water', 't'], ['water', 'colors', 'at'], ['colors', 'out', 'color']] },
  embers: { label: 'Rising embers', nodes: { place: { kind: 'place' }, time: { kind: 'time' }, rise: { kind: 'slide', across: 0.02, up: 0.07 }, sparks: { kind: 'spots' }, heat: { kind: 'wave', long: 3, beat: 7 },
    colors: { kind: 'colors', low: '#d2521c', mid: '#e26a1f', high: '#ee8a2c' }, glow: { kind: 'glow', light: '#ffd68a', much: 0.9 }, out: { kind: 'out' } },
  wires: [['place', 'rise', 'at'], ['time', 'rise', 't'], ['rise', 'sparks', 'at'], ['time', 'sparks', 't'], ['place', 'heat', 'at'], ['time', 'heat', 't'], ['heat', 'colors', 'at'], ['colors', 'glow', 'base'], ['sparks', 'glow', 'at'], ['glow', 'out', 'color']] },
});
/** The one that suits a theme, by the theme's id. The rest have none yet, and keep the color that goes round the letters. */
export const FOR_THEME = Object.freeze({ spring: 'grass', summer: 'grass', medieval: 'grass', ocean: 'water', christmas: 'stripes', halloween: 'embers' });

const HEX = /^#[0-9a-f]{6}$/i, own = (o, k) => !!o && typeof o === 'object' && Object.hasOwn(o, k);
export const NODES_MOST = 24;            // boxes in one: ours have five to eight, and a small computer works each out for every dot. A guess
const OUT = 'out';

/** A recipe from anywhere, made safe: only kinds there are, numbers in range, one wire into each end, wires that fit, and no ring. Null without an `out`. PURE. */
export function cleanRecipe(raw) {
  if (!own(raw, 'nodes') || raw.nodes?.[OUT]?.kind !== 'out') return null;
  const nodes = {}, wires = [];
  for (const [id, n] of Object.entries(raw.nodes)) {
    if (!/^[a-z][a-z0-9]{0,19}$/.test(id) || !own(KINDS, n?.kind) || (n.kind === 'out') !== (id === OUT) || (id !== OUT && Object.keys(nodes).length >= NODES_MOST)) continue;
    nodes[id] = { kind: n.kind };
    for (const [k, f] of Object.entries(KINDS[n.kind].knobs)) {
      const v = n[k];
      if (f.kind === 'color') { if (HEX.test(v || '')) nodes[id][k] = v.toLowerCase(); } else if (Number.isFinite(v)) nodes[id][k] = Math.min(f.max, Math.max(f.min, v));
    }
  }
  for (const w of Array.isArray(raw.wires) ? raw.wires : []) if (Array.isArray(w) && !whyNot({ nodes, wires }, w[0], w[1], w[2]) && !wires.some((x) => x[1] === w[1] && x[2] === w[2])) wires.push([w[0], w[1], w[2]]);
  const at = {};
  for (const [id, p] of Object.entries(own(raw, 'at') && raw.at ? raw.at : {})) if (own(nodes, id) && Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) at[id] = p.map(Math.round);
  return { nodes, wires, ...(Object.keys(at).length ? { at } : {}) };
}
/** Why `from` can't go into `to`'s end `name`, in words, or ''. PURE. */
export function whyNot({ nodes, wires }, from, to, name) {
  if (!own(nodes, from) || !own(nodes, to)) return 'One of those boxes is gone.';
  const gives = KINDS[nodes[from].kind].out, end = KINDS[nodes[to].kind].ins;
  if (!own(end, name) || end[name].kind !== gives) return 'These two do not fit together.';
  const seen = new Set(), walk = (id) => id === from || (!seen.has(id) && (seen.add(id), wires.some((w) => w[0] === id && walk(w[1]))));
  return walk(to) ? 'That would go round in a ring.' : '';
}
const float = (v) => { const s = String(Math.round(v * 10000) / 10000); return /[.]/.test(s) ? s : `${s}.0`; };
const vec3 = (hex) => `vec3(${[1, 3, 5].map((i) => float(parseInt(hex.slice(i, i + 2), 16) / 255)).join(', ')})`;
/** The shader for it: only what reaches the picture, each box worked out once. PURE. */
export function sourceOf(recipe) {
  const r = cleanRecipe(recipe); if (!r) return '';
  const lines = [], done = new Set(), used = new Set(), type = { number: 'float', place: 'vec2', color: 'vec3' };
  const inputs = (id) => Object.entries(KINDS[r.nodes[id].kind].ins).map(([name, end]) => { const w = r.wires.find((x) => x[1] === id && x[2] === name); if (!w) return end.start; work(w[0]); return `v_${w[0]}`; });
  function work(id) {
    if (done.has(id)) return; done.add(id);
    const n = r.nodes[id], k = KINDS[n.kind], given = inputs(id); used.add(n.kind);
    const set = Object.entries(k.knobs).map(([key, f]) => (f.kind === 'color' ? vec3 : float)(n[key] ?? f.start));
    lines.push(`  ${type[k.out]} v_${id} = n_${n.kind}(${[...given, ...set].join(', ')});`);
  }
  const [picture] = inputs(OUT);
  return `${[...used].map((k) => KINDS[k].glsl).join('\n')}\nvoid mainImage(out vec4 o, in vec2 f) {\n${lines.join('\n')}\n  o = vec4(clamp(${picture}, 0.0, 1.0), 1.0);\n}`;
}
/** Every color it is drawn in, for asking whether words can be read. PURE. */
export const colorsOf = (recipe) => Object.values(recipe.nodes).flatMap((n) => Object.entries(KINDS[n.kind].knobs).filter(([k, f]) => f.kind === 'color' && !(n.kind === 'glow' && k === 'light')).map(([k, f]) => n[k] ?? f.start));

// ---- somebody's own, on this page ------------------------------------------------------------------------------------------
/** The screen's settings keep a changed copy here, by the name of the one it was made from. */
export const MINE_KEY = 'movingMine';
let mine = {}, mineSays = '{}';
const waiting = new Set();
/** Take the changed copies from the screen's settings. Whoever draws one is told only when something is different. */
export function setMine(raw) {
  const next = {};
  for (const name of Object.keys(RECIPES)) { const r = own(raw, name) ? cleanRecipe(raw[name]) : null; if (r) next[name] = r; }
  const says = JSON.stringify(next); if (says === mineSays) return;
  mine = next; mineSays = says;
  for (const fn of [...waiting]) try { fn(); } catch (err) { console.error('moving materials: a change', err); }
}
export const onMine = (fn) => { waiting.add(fn); return () => waiting.delete(fn); };
export const recipeFor = (name) => mine[name] || (own(RECIPES, name) ? RECIPES[name] : null);
/** The shader in use here for one of these, or '' when the name is not one of them. */
export const sourceFor = (name) => { const r = recipeFor(name); return r ? sourceOf(r) : ''; };

// ---- as boxes and wires ------------------------------------------------------------------------------------------------------
/** What is different when it is changed: a new recipe each time. PURE. */
export const changed = {
  set: (r, id, patch) => cleanRecipe({ ...r, nodes: { ...r.nodes, [id]: { ...r.nodes[id], ...patch } } }),
  join: (r, from, to, name) => cleanRecipe({ ...r, wires: [...r.wires.filter((w) => !(w[1] === to && w[2] === name)), [from, to, name]] }),
  cut: (r, id) => cleanRecipe({ ...r, wires: r.wires.filter((w) => w.join('>') !== id) }),
  add(r, kind) { let i = 1; while (own(r.nodes, `${kind}${i}`)) i += 1; return cleanRecipe({ ...r, nodes: { ...r.nodes, [`${kind}${i}`]: { kind } } }); },
  drop: (r, id) => (id === OUT ? r : cleanRecipe({ ...r, nodes: Object.fromEntries(Object.entries(r.nodes).filter(([k]) => k !== id)), wires: r.wires.filter((w) => w[0] !== id && w[1] !== id) })),
};
const TYPE = { number: 'number', place: 'place', color: 'color' }, port = (id, label, kind, direction) => ({ id, label, direction, class: 'continuous', type: TYPE[kind] });
/** For node_graph.js openGraph. `get()`: the recipe in use, `set(recipe | null)`: keep it, null for ours again. */
export function movingLayer({ title, get, set, picture = null }) {
  const named = (r, id) => { const k = KINDS[r.nodes[id].kind].label, same = Object.keys(r.nodes).filter((x) => r.nodes[x].kind === r.nodes[id].kind); return same.length > 1 ? `${k} ${same.indexOf(id) + 1}` : k; };
  const keep = (next) => { if (next) set(next); };
  return {
    title, picture,
    ends: () => { const r = get(); return Object.entries(r.nodes).map(([id, n]) => { const k = KINDS[n.kind]; return { id, name: named(r, id), sends: k.out ? [port('it', { number: 'The number', place: 'The place', color: 'The color' }[k.out], k.out, 'out')] : [], takes: Object.entries(k.ins).map(([name, end]) => port(name, end.label, end.kind, 'in')) }; }); },
    wires: () => { const r = get(); return r.wires.map((w) => ({ id: w.join('>'), from: { instance: w[0], port: 'it' }, to: { instance: w[1], port: w[2] }, words: `“${named(r, w[0])}” goes into “${KINDS[r.nodes[w[1]].kind].ins[w[2]].label}” of “${named(r, w[1])}”.` })); },
    notes: { get: () => ({ at: get().at || {} }), set: (n) => keep(cleanRecipe({ ...get(), at: n.at })) },
    connect: (from, to) => { const r = get(), why = whyNot({ nodes: r.nodes, wires: r.wires }, from.instance, to.instance, to.port); if (why) return { ok: false, why }; keep(changed.join(r, from.instance, to.instance, to.port)); return { ok: true }; },
    remove: (id) => keep(changed.cut(get(), id)),
    hint: () => 'It starts on the left and becomes a picture on the right. Press a box to change it.',
    options: (end) => {
      const n = get().nodes[end.id]; if (!n) return null; const k = KINDS[n.kind];
      return { plain: true, label: end.name, help: k.what, values: () => get().nodes[end.id] || {}, set: (key, value) => { keep(changed.set(get(), end.id, { [key]: value })); return true; },
        fields: Object.entries(k.knobs).map(([key, f]) => ({ key, label: f.label, kind: f.kind, level: 'standard', default: f.start, ...(f.kind === 'number' ? { min: f.min, max: f.max, step: f.step, displayDecimals: 2 } : {}) })),
        actions: end.id === OUT
          ? [{ id: 'ours', label: 'Put it back the way it came', run: () => set(null) }, ...Object.entries(KINDS).filter(([, x]) => x.out).map(([kind, x]) => ({ id: `add-${kind}`, label: `Add a box: ${x.label}`, run: () => keep(changed.add(get(), kind)) }))]
          : [{ id: 'drop', label: 'Take this box away', run: () => keep(changed.drop(get(), end.id)) }] };
    },
    watch: onMine,
  };
}
/**
 * All of them as one picture, a box each, for node_graph.js openGraph: going into a box shows how that one is made. `keep(map)` writes the changed copies where the
 * screen's settings are (MINE_KEY). `picture(el, name)`: draws one in `el`, and returns how to stop.
 */
export function movingBook({ keep, picture = null }) {
  const save = (name, r) => { const next = { ...mine }; if (r) next[name] = r; else delete next[name]; setMine(next); keep(next); };
  let at = {};
  return {
    title: 'Moving materials', ends: () => Object.keys(RECIPES).map((id) => ({ id, name: RECIPES[id].label + (mine[id] ? ' (changed)' : ''), sends: [], takes: [] })), wires: () => [],
    notes: { get: () => ({ at }), set: (n) => { at = n.at; } }, hint: () => 'Press one, then “Look inside”, to see how it moves and to change it.', watch: onMine,
    look: (id) => (own(RECIPES, id) ? movingLayer({ title: RECIPES[id].label, get: () => recipeFor(id), set: (r) => save(id, r), picture: picture && ((el) => picture(el, id)) }) : null),
  };
}
