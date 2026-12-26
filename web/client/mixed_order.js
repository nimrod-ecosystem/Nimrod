// mixed_order.js — ONE FIXED SHUFFLE: a list mixed by its own name, the same way every time that name comes up, so somebody
// using a switch can learn where things are. A lesson's answers, the odd-one-out tiles and Word Builder's letters all use it.
//
// WHY IT IS ONE FILE (2026-12-26). There were three copies, and each multiplied two numbers too big for JavaScript to keep
// exactly: the low digits came out as zero, and the low digits chose the place. In the lessons the right answer was the last
// choice in 3,299 of 3,305 questions. `Math.imul` multiplies exactly, keeping the low 32 bits.
//
// 1103515245 and 12345 are the C standard's own example of a random-number step. Its low bits repeat after a few steps, so the
// place is chosen from the high half (`>>> 16`), as that example does.

/** A number for a piece of text, the same every time. PURE. */
export function hashOf(text) {
  let h = 0;
  for (const ch of String(text)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/** `list` in a mixed order fixed by `id`: the same id and list give the same order. The list given is not changed. PURE. */
export function mixedOrder(id, list) {
  const out = [...list];
  let h = hashOf(id);
  for (let i = out.length - 1; i > 0; i -= 1) {
    h = (Math.imul(h, 1103515245) + 12345) >>> 0;
    const j = (h >>> 16) % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
