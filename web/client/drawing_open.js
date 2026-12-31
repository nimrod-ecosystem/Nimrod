// drawing_open.js - ANY .svg, AND ANY OF OUR DRAWINGS, AS SOMETHING THE DRAWING PANEL CAN CHANGE (row 2.878, beta).
//
//   *** svg_sanitize.js READS IT FIRST. *** Nothing in the file runs, and nothing is fetched. What comes out of that is put on the page where nobody sees it, and the browser is asked how each shape came out: its color
//   after every rule in the file, and where it is. So a color said by a class, or by a group round it, comes along too.
//
//   *** WHAT IS LEFT OUT IS SAID. *** An .svg can hold things this can't change: shadows, movement, pictures inside it. `left` has them in plain words, so nobody finds out by looking for one.
//
// Words are not in what svg_sanitize.js keeps, so each one leaves an empty rectangle of its own there, and comes back as words in its place.
import { sanitizeSvg, svgMarkup, newSvgUid, SVG_LIMITS } from './svg_sanitize.js';
import { FORMAT, readDrawing, placeItem, newId, cleanWords, ITEMS_MOST } from './drawing.js';
import { artUrl, artName } from './artwork.js';

const NS = 'http://www.w3.org/2000/svg', XLINK = 'http://www.w3.org/1999/xlink', GRAY = '#9a9a9a';
const WHY = Object.freeze({ empty: 'There is nothing in that file.', 'too-big': 'That drawing is too big to open here. It may be a photo turned into shapes.', 'too-many': 'That drawing has too many shapes to open here.', 'too-deep': 'That drawing has too many groups inside groups to open here.',
  doctype: 'That file has something in it that isn’t safe to open.', 'use-loop': 'That file has a shape inside itself, so it can’t be drawn.' }), NOT = 'That is not an .svg drawing, or it is broken.';
const LOST = [['soft shadows and blurs', 'filter'], ['pictures inside it', 'image'], ['patterns (a plain gray is there now)', 'pattern'], ['the ends of its arrows', 'marker'], ['movement', 'animate animateTransform animateMotion animateColor set'], ['web pages inside it', 'foreignObject'], ['code', 'script'], ['words on a curve', 'textPath']];
const LOST_STYLE = [['soft shadows and blurs', /(^|[;{\s])filter\s*:\s*(?!none)/i], ['movement', /@keyframes|(^|[;{\s])animation(-name)?\s*:\s*(?!none)/i], ['colors mixed with what is behind them', /mix-blend-mode\s*:\s*(?!normal)/i], ['the ends of its arrows', /(^|[;{\s])marker(-\w+)?\s*:\s*(?!none)/i], ['a different look for some screens', /@media/i]];
const UNIT = { px: 1, '': 1, pt: 4 / 3, pc: 16, in: 96, cm: 96 / 2.54, mm: 96 / 25.4 };
const size = (v) => { const m = /^\s*([\d.]+)\s*(px|pt|pc|in|cm|mm|)\s*$/.exec(v || ''); return m && Number(m[1]) > 0 ? Number(m[1]) * UNIT[m[2]] : 0; };
const four = (v) => { const n = String(v || '').trim().split(/[\s,]+/).map(Number); return n.length === 4 && n.every(Number.isFinite) && n[2] > 0 && n[3] > 0 ? n : null; };
const said = (el, name) => { for (let x = el; x?.getAttribute; x = x.parentNode) { const s = new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, 'i').exec(x.getAttribute('style') || '')?.[1] || x.getAttribute(name); if (s) return s.trim(); } return ''; };

/** The file made ready to be read: what would be thrown away with something good inside it is unpacked, and what can't come is counted. */
function ready(doc, left, texts) {
  const top = doc.documentElement, all = (tag) => [...top.getElementsByTagNameNS(NS, tag)], make = (tag) => doc.createElementNS(NS, tag);
  const unpack = (el, into) => { while (el.firstChild) into.append(el.firstChild); el.replaceWith(into); };
  // A name svg_sanitize.js would not keep ("paint0:1") gets one it does, and every way of writing where a color is becomes the one it knows.
  const names = new Map(); for (const el of top.querySelectorAll('[id]')) if (!/^[A-Za-z_][\w-]{0,63}$/.test(el.id)) { const to = `named${names.size}`; if (!names.has(el.id)) names.set(el.id, to); el.id = names.get(el.id); }
  const link = (v) => v.replace(/url\(\s*["']?#([^)"']+)["']?\s*\)/g, (_, id) => `url(#${names.get(id) || id})`);
  for (const el of [top, ...top.querySelectorAll('*')]) for (const a of [...el.attributes]) { if (a.value.includes('url(')) a.value = link(a.value); else if (a.localName === 'href' && names.has(a.value.slice(1))) a.value = `#${names.get(a.value.slice(1))}`; }
  for (const el of all('style')) if (el.textContent.includes('url(')) el.textContent = link(el.textContent);
  if (!four(top.getAttribute('viewBox'))) top.setAttribute('viewBox', `0 0 ${size(top.getAttribute('width')) || 300} ${size(top.getAttribute('height')) || 150}`);      // 300 by 150 is what a browser takes for one that doesn't say
  for (const [words, tags] of LOST) if (tags.split(' ').some((t) => all(t).length)) left.add(words);
  const css = all('style').map((x) => x.textContent).join('\n');
  for (const [words, re] of LOST_STYLE) if (re.test(css) || [...top.querySelectorAll('[style]')].some((x) => re.test(x.getAttribute('style')))) left.add(words);
  // A color with a name of its own, var(--x, blue): there is nobody here to say what x is, so it is the one after it.
  const plain = (v) => { let t = v; for (let i = 0; i < 5 && /var\(/.test(t); i += 1) t = t.replace(/var\(\s*--[\w-]+\s*,\s*((?:[^()]|\([^()]*\))*)\)/g, '$1'); return t; };
  for (const el of [top, ...top.querySelectorAll('*')]) for (const a of [...el.attributes]) if (a.value.includes('var(')) a.value = plain(a.value);
  for (const el of all('style')) if (el.textContent.includes('var(')) el.textContent = plain(el.textContent);
  for (const el of [...all('a'), ...all('switch')]) { const g = make('g'); for (const k of ['transform', 'fill', 'stroke', 'opacity', 'class', 'style', 'id']) if (el.hasAttribute(k)) g.setAttribute(k, el.getAttribute(k)); unpack(el, g); }
  // A drawing inside the drawing is a group, in the place and at the size it had.
  const inner = (el, wide, high) => {
    for (const x of [...el.children]) {
      let w = wide, h = high;
      if (x.namespaceURI === NS && x.localName === 'svg') {
        const part = (k, whole) => { const v = x.getAttribute(k) || ''; return /%\s*$/.test(v) ? (parseFloat(v) / 100) * whole : size(v) || (k === 'width' || k === 'height' ? whole : parseFloat(v) || 0); };
        const W = part('width', wide), H = part('height', high), b = four(x.getAttribute('viewBox')) || [0, 0, W, H], how = x.getAttribute('preserveAspectRatio') || '', g = make('g'); let sx = W / b[2], sy = H / b[3], dx = 0, dy = 0;
        if (!/none/.test(how)) { const s = /slice/.test(how) ? Math.max(sx, sy) : Math.min(sx, sy), side = (min, max) => (min.test(how) ? 0 : max.test(how) ? 1 : 0.5); dx = (W - b[2] * s) * side(/xMin/, /xMax/); dy = (H - b[3] * s) * side(/YMin/, /YMax/); sx = s; sy = s; }
        g.setAttribute('transform', `translate(${part('x', wide) + dx} ${part('y', high) + dy}) scale(${sx} ${sy}) translate(${-b[0]} ${-b[1]})`);
        for (const k of ['fill', 'stroke', 'stroke-width', 'opacity', 'class', 'style', 'id']) if (x.hasAttribute(k)) g.setAttribute(k, x.getAttribute(k));
        unpack(x, g); [w, h] = [b[2], b[3]]; inner(g, w, h);
      } else inner(x, w, h);
    }
  };
  const box = four(top.getAttribute('viewBox')); inner(top, box[2], box[3]);
  // Paint that isn't in the file, or is a pattern, would come out black.
  const ids = new Set([...top.querySelectorAll('linearGradient[id],radialGradient[id]')].map((x) => x.id)), gone = (v) => v.replace(/url\(\s*["']?#([^)"']+)["']?\s*\)(\s*(?:#\w+|none|[a-z]+))?/gi, (all1, id, next) => (ids.has(id) ? `url(#${id})` : (next || GRAY).trim()));
  for (const el of top.querySelectorAll('*')) { for (const k of ['fill', 'stroke']) if (el.hasAttribute(k)) el.setAttribute(k, gone(el.getAttribute(k))); if (el.hasAttribute('style')) el.setAttribute('style', el.getAttribute('style').replace(/((?:^|;)\s*(?:fill|stroke)\s*:)([^;]+)/gi, (_, k, v) => `${k}${gone(v)}`)); }
  for (const el of all('style')) el.textContent = el.textContent.replace(/([{;\s](?:fill|stroke)\s*:)([^;}]+)/gi, (_, k, v) => `${k}${gone(v)}`);
  // Words. A piece of them with a place of its own is on its own.
  for (const el of all('text')) {
    const runs = [], first = (x, k) => { const v = parseFloat(x.getAttribute(k)); return Number.isFinite(v) ? v : null; }; let now = { x: first(el, 'x') ?? 0, y: first(el, 'y') ?? 0, words: '', of: el }; runs.push(now);
    const read = (node, of) => { for (const x of node.childNodes) { if (x.nodeType === 3 || x.nodeType === 4) { if (!now.words) now.of = of; now.words += x.data; } else if (x.localName === 'tspan') { const px = first(x, 'x'), py = first(x, 'y'), dy = first(x, 'dy'), em = /em\s*$/.test(x.getAttribute('dy') || '') ? parseFloat(said(x, 'font-size')) || 16 : 1; if (px !== null || py !== null || dy) { now = { x: px ?? now.x, y: (py ?? now.y) + (dy || 0) * em, words: '', of: x }; runs.push(now); } read(x, x); } } };
    read(el, el); const g = make('g'); for (const k of ['transform', 'opacity', 'class', 'style', 'fill', 'stroke', 'stroke-width', 'id']) if (el.hasAttribute(k)) g.setAttribute(k, el.getAttribute(k));
    for (const r of runs) {
      const words = r.words.replace(/\s+/g, ' ').trim(); if (!words) continue;
      const id = `nimrodWords${texts.size}`, face = said(r.of, 'font-family').toLowerCase(), from = said(r.of, 'text-anchor'), it = make('rect'); it.setAttribute('id', id); it.setAttribute('width', '1'); it.setAttribute('height', '1');
      if (r.of !== el) for (const k of ['class', 'style', 'fill', 'stroke', 'stroke-width', 'opacity']) if (r.of.hasAttribute(k)) it.setAttribute(k, r.of.getAttribute(k));
      texts.set(id, { x: r.x, y: r.y, words: cleanWords(words, 500), size: size(said(r.of, 'font-size')) || 16, ...(/mono|courier|consol/.test(face) ? { font: 'typed' } : /comic|cursive|hand/.test(face) ? { font: 'hand' } : /serif|georgia|times|garamond/.test(face) && !/sans/.test(face) ? { font: 'book' } : {}),
        ...(/bold|[6-9]00/.test(said(r.of, 'font-weight')) ? { bold: true } : {}), ...(/italic|oblique/.test(said(r.of, 'font-style')) ? { slant: true } : {}), ...(['middle', 'end'].includes(from) ? { from } : {}) });
      g.append(it);
    }
    el.replaceWith(g);
  }
  if (texts.size) left.add('the exact kind of letters (yours may look a little different)');
}
/** What a <use> shows, in its place, as things of its own: afterwards one can be changed without the other. */
function unfold(clean) {
  const ids = new Map(), look = (n) => { const id = n.attrs.find((a) => a.name === 'id'); if (id) ids.set(id.value, n); n.children.forEach(look); }; look(clean.root);
  const val = (n, k) => n.attrs.find((a) => a.name === k)?.value, noId = (n) => ({ ...n, attrs: n.attrs.filter((a) => a.name !== 'id'), children: n.children.map(noId) }), at = (value) => [{ name: 'transform', value, refs: [] }];
  const go = (n) => {
    if (n.tag !== 'use') return { ...n, children: n.children.map(go) };
    const of = ids.get(n.attrs.find((a) => a.name === 'href')?.idRef), rest = n.attrs.filter((a) => !['href', 'x', 'y', 'width', 'height'].includes(a.name)); if (!of) return { tag: 'g', attrs: rest, children: [] };
    let body = noId(go(of)), fit = '';
    if (of.tag === 'symbol') { const b = four(val(of, 'viewBox')), w = parseFloat(val(n, 'width')), h = parseFloat(val(n, 'height')); body = { ...body, tag: 'g', attrs: body.attrs.filter((a) => a.name !== 'viewBox' && a.name !== 'preserveAspectRatio') };
      if (b) { const W = w || Number(clean.viewBox.split(' ')[2]), H = h || Number(clean.viewBox.split(' ')[3]), s = Math.min(W / b[2], H / b[3]); fit = ` translate(${(W - b[2] * s) / 2} ${(H - b[3] * s) / 2}) scale(${s}) translate(${-b[0]} ${-b[1]})`; } }
    return { tag: 'g', attrs: rest, children: [{ tag: 'g', attrs: at(`translate(${parseFloat(val(n, 'x')) || 0} ${parseFloat(val(n, 'y')) || 0})${fit}`), children: [body] }] };
  };
  return { ...clean, root: go(clean.root), parts: { eyes: null, mouth: null } };
}

const px = (v, d = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; }, two = (n) => Math.round(n).toString(16).padStart(2, '0');
/** 'rgb(1, 2, 3)' as ['#010203', how much it is seen]. */
function color(v) {
  const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(v || ''); if (!m) return null;
  return [`#${two(px(m[1]))}${two(px(m[2]))}${two(px(m[3]))}`, m[4] === undefined ? 1 : px(m[4], 1) / (m[4].endsWith('%') ? 100 : 1)];
}
/** Read off the page: every shape under `root`, as items. */
function readOff(root, uid, texts, left) {
  const view = root.ownerDocument.defaultView, css = (el) => view.getComputedStyle(el), byRef = (v) => { const id = /url\(\s*["']?[^"')]*#([^"')]+)["']?\s*\)/.exec(v || '')?.[1]; return id ? root.querySelector(`#${view.CSS.escape(id)}`) : null; };
  const place = (el, cs, attr = 'transform') => {
    const m = /^matrix\(([^)]+)\)$/.exec(cs.transform || ''); let p = m ? m[1].split(',').map(Number) : null;
    if (p) { const [x, y] = (cs.transformOrigin || '').split(' ').map((v) => px(v)); let o = [x || 0, y || 0]; if (cs.transformBox === 'fill-box' && el.getBBox) { const b = el.getBBox(); o = [o[0] + b.x, o[1] + b.y]; } if (o[0] || o[1]) p = [p[0], p[1], p[2], p[3], p[4] + o[0] - p[0] * o[0] - p[2] * o[1], p[5] + o[1] - p[1] * o[0] - p[3] * o[1]]; return p; }
    const t = el[attr]?.baseVal?.consolidate?.()?.matrix; return t ? [t.a, t.b, t.c, t.d, t.e, t.f] : null;
  };
  const len = (el, k, d = 0) => { const v = el[k]?.baseVal?.value; return Number.isFinite(v) ? v : d; };
  function gradient(el) {
    const chain = []; for (let x = el; x && chain.length < 8 && !chain.includes(x);) { chain.push(x); const id = (x.getAttribute('href') || x.getAttributeNS(XLINK, 'href') || '').slice(1); x = id ? root.querySelector(`#${view.CSS.escape(id)}`) : null; }
    const of = (k) => chain.find((x) => x.hasAttribute(k))?.getAttribute(k), stopsIn = chain.find((x) => x.querySelector('stop')), linear = el.localName === 'linearGradient', own = of('gradientUnits') !== 'userSpaceOnUse', [, , W, H] = root.viewBox.baseVal ? [0, 0, root.viewBox.baseVal.width, root.viewBox.baseVal.height] : [0, 0, 1, 1];
    const n = (k, d, whole) => { const v = of(k) ?? d; return /%$/.test(v) ? (parseFloat(v) / 100) * (own ? 1 : whole) : px(v); }, at = linear ? [n('x1', '0%', W), n('y1', '0%', H), n('x2', '100%', W), n('y2', '0%', H)] : [n('cx', '50%', W), n('cy', '50%', H), n('r', '50%', Math.hypot(W, H) / Math.SQRT2)];
    if (!linear) at.push(of('fx') ? n('fx', '50%', W) : at[0], of('fy') ? n('fy', '50%', H) : at[1], n('fr', '0%', 1));
    const holder = chain.find((x) => x.hasAttribute('gradientTransform')), t = holder?.gradientTransform?.baseVal?.consolidate?.()?.matrix; let last = 0;
    const stops = [...(stopsIn?.querySelectorAll('stop') || [])].map((s) => { const cs = css(s), c = color(cs.stopColor) || ['#000000', 1], v = s.getAttribute('offset') || '0'; last = Math.max(last, Math.min(1, px(v) / (/%/.test(v) ? 100 : 1))); return [last, c[0], c[1] * px(cs.stopOpacity, 1)]; });
    return stops.length ? { kind: linear ? 'linear' : 'radial', at, ...(own ? { own: true } : {}), ...(t ? { m: [t.a, t.b, t.c, t.d, t.e, t.f] } : {}), ...(of('spreadMethod') ? { spread: of('spreadMethod') } : {}), stops } : 'none';
  }
  /** [the paint, how much it is seen] */
  const paint = (v, see) => { if (!v || v === 'none') return ['none', 1]; if (/^url/.test(v)) { const g = byRef(v); return [g ? gradient(g) : GRAY, px(see, 1)]; } const c = color(v); return c ? [c[0], c[1] * px(see, 1)] : ['#000000', px(see, 1)]; };
  const JUNK = /^(path|rect|circle|ellipse|g|group|layer|svg|polygon|line|use|shape|vector|_)?[-_ ]*[\dx_-]*$/i;
  function cutOf(el, cs) {
    const clip = byRef(cs.clipPath && cs.clipPath !== 'none' ? cs.clipPath : el.getAttribute('clip-path')), mask = byRef(cs.mask) || byRef(cs.maskImage) || byRef(el.getAttribute('mask')), c = clip || mask; if (!c) return null;
    if (clip && mask) left.add('a second cut on the same shape');
    const own = c.getAttribute(clip ? 'clipPathUnits' : 'maskContentUnits') === 'objectBoundingBox', m = clip ? place(c, css(c)) : null, sides = ['x', 'y', 'width', 'height'].map((k) => c.getAttribute(k)), atOwn = c.getAttribute('maskUnits') !== 'userSpaceOnUse';
    return { how: clip ? 'clip' : 'mask', ...(own ? { own: true } : {}), ...(m ? { m } : {}), ...(!clip && sides.every((v) => v !== null) ? { at: sides.map((v) => px(v) / (/%/.test(v) ? 100 : 1)), ...(atOwn ? { atOwn: true } : {}) } : {}), items: [...c.children].map((x) => item(x)).filter(Boolean) };
  }
  function item(el) {
    const tag = el.localName; if (['defs', 'symbol', 'clipPath', 'mask', 'linearGradient', 'radialGradient', 'stop', 'style'].includes(tag)) return null;
    const cs = css(el), id = (el.id || '').replace(`${uid}-`, ''), text = texts.get(id), m = place(el, cs), see = px(cs.opacity, 1), cut = cutOf(el, cs), off = cs.display === 'none' || (tag !== 'g' && cs.visibility !== 'visible'), base = { ...(id && !text && !JUNK.test(id) ? { name: id.replace(/[-_]+/g, ' ') } : {}), ...(m ? { m } : {}), ...(see < 1 ? { see } : {}), ...(off ? { hidden: true } : {}), ...(cut ? { cut } : {}) };
    if (tag === 'g') { const items = [...el.children].map(item).filter(Boolean); if (!items.length) return null; const only = items.length === 1 && !cut && see === 1 && !off ? items[0] : null; return only ? { ...(m ? placeItem(only, m) : only), ...(only.name || !base.name ? {} : { name: base.name }) } : { kind: 'group', ...base, items }; }
    const [fill, fillSee] = paint(cs.fill, cs.fillOpacity), [line, lineSee] = paint(cs.stroke, cs.strokeOpacity), dash = /\d/.test(cs.strokeDasharray) ? cs.strokeDasharray.split(/[\s,]+/).map((v) => px(v)) : null;
    const look = { fill, line, thick: px(cs.strokeWidth, 1), fillSee, lineSee, ends: cs.strokeLinecap, corners: cs.strokeLinejoin, miter: px(cs.strokeMiterlimit, 4), rule: el.closest('clipPath') ? cs.clipRule : cs.fillRule, ...(dash ? { dash, dashAt: px(cs.strokeDashoffset) } : {}), ...(/^stroke/.test(cs.paintOrder || '') ? { under: true } : {}) };
    if (text) return { kind: 'text', ...base, ...text, ...look };
    if (tag === 'rect') { const w = len(el, 'width'), h = len(el, 'height'), rx = el.hasAttribute('rx') ? len(el, 'rx') : len(el, 'ry'); return w > 0 && h > 0 ? { kind: 'rect', ...base, x: len(el, 'x'), y: len(el, 'y'), wide: w, high: h, round: Math.min(rx, w / 2, h / 2), ...look } : null; }
    if (tag === 'circle' || tag === 'ellipse') { const rx = len(el, tag === 'circle' ? 'r' : 'rx'), ry = len(el, tag === 'circle' ? 'r' : 'ry'); return rx > 0 && ry > 0 ? { kind: 'ellipse', ...base, x: len(el, 'cx'), y: len(el, 'cy'), rx, ry, ...look } : null; }
    if (tag === 'line') return { kind: 'path', ...base, d: `M${len(el, 'x1')} ${len(el, 'y1')}L${len(el, 'x2')} ${len(el, 'y2')}`, ...look };
    if (tag === 'polyline' || tag === 'polygon') { const p = [...(el.points || [])]; return p.length > 1 ? { kind: 'path', ...base, d: `M${p.map((q) => `${Math.round(q.x * 1000) / 1000} ${Math.round(q.y * 1000) / 1000}`).join('L')}${tag === 'polygon' ? 'Z' : ''}`, ...look } : null; }
    if (tag === 'path') { const d = el.getAttribute('d') || ''; return d.trim() ? { kind: 'path', ...base, d, ...look } : null; }
    left.add('a kind of shape this can’t change'); return null;
  }
  return [...root.querySelectorAll(':scope > g')].flatMap((g) => { const got = item(g); return !got ? [] : got.kind === 'group' && !got.name && !got.cut && !got.m && got.see === undefined && !got.hidden ? got.items : [got]; });
}

/** The text of an .svg as { drawing, left: [what was left out, in words] }, or { why }. */
export function openSvg(text, { name = 'A drawing', id = newId(), doc = globalThis.document } = {}) {
  if (typeof text !== 'string' || !text.trim()) return { why: WHY.empty };
  if (text.length > SVG_LIMITS.maxChars) return { why: WHY['too-big'] };
  const bare = text.replace(/<!DOCTYPE\s+svg\b[^>[]*>/i, ''); if (/<!DOCTYPE|<!ENTITY/i.test(bare)) return { why: WHY.doctype };       // the plain one many programs write is no harm, and it is taken off
  let file; try { file = new DOMParser().parseFromString(bare, 'image/svg+xml'); } catch { return { why: NOT }; }
  const top = file.documentElement; if (!top || top.namespaceURI !== NS || top.localName !== 'svg' || file.getElementsByTagName('parsererror').length) return { why: NOT };
  if (file.getElementsByTagName('*').length > SVG_LIMITS.maxElements) return { why: WHY['too-many'] };
  const left = new Set(), texts = new Map(); ready(file, left, texts);
  const clean = sanitizeSvg(new XMLSerializer().serializeToString(file), { maxChars: SVG_LIMITS.maxChars * 2 }); if (!clean.ok) return { why: WHY[clean.reason] || NOT };
  if (clean.dropped.some((d) => /^value |^dangling-url|^css-too-big/.test(d))) left.add('a color or a setting this doesn’t know');
  const uid = newSvgUid(), host = doc.createElement('div'); host.setAttribute('aria-hidden', 'true'); host.style.cssText = 'position:fixed;left:-9999px;top:0;width:800px;height:800px;opacity:0;pointer-events:none;color:#000'; host.innerHTML = svgMarkup(unfold(clean), { uid, animate: false });
  doc.body.append(host); let items; try { items = readOff(host.querySelector('svg'), uid, texts, left); } finally { host.remove(); }
  const count = (list) => list.reduce((n, x) => n + 1 + count(x.items || []) + count(x.cut?.items || []), 0), made = count(items); if (made > ITEMS_MOST) return { why: WHY['too-many'] };
  if (!items.length) return { why: left.size ? `Nothing in that file can be changed here. It has only ${[...left].join(', ')}.` : 'There is nothing to see in that file.' };
  const drawing = readDrawing({ format: FORMAT, id, name, last: 0, box: clean.viewBox.split(' ').map(Number), paper: 'none', items });
  if (count(drawing.items) < made) left.add('a shape too long to change here');
  return { drawing, left: [...left] };
}
/** One of our own drawings (artwork.js), the same way. */
export async function openArt(id, opts = {}) {
  const url = artUrl(id); if (!url) return { why: 'That drawing is not here.' };
  let text = ''; if (url.startsWith('data:')) text = decodeURIComponent(url.slice(url.indexOf(',') + 1)); else { try { const r = await fetch(url); if (!r.ok) throw new Error(String(r.status)); text = await r.text(); } catch { return { why: 'That drawing could not be fetched. Try again when the connection is back.' }; } }
  return openSvg(text, { name: artName(id), ...opts });
}
/** What was left out, as one sentence, or ''. */
export const leftWords = (left) => (left?.length ? `Left out, because this can’t change ${left.length === 1 ? 'it' : 'them'} yet: ${left.length === 1 ? left[0] : `${left.slice(0, -1).join(', ')}, and ${left.at(-1)}`}.` : '');
