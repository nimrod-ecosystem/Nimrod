// picture_for_ai.js -- A PHOTO, MADE SMALL ENOUGH TO SEND TO SOMEBODY'S OWN AI, on this device. Nothing is sent from here.
//
// CHECKED FIRST: card_face.js crops a picture to a square card, and art_check.js only measures one. Nothing made a data URL for ai.js.
//
// THE SIZE, argued: 1600 on the long side. For bigger: small print in a photo of a whole book page. For smaller: a model on somebody's
// own computer takes longer over a bigger picture, and paid ones charge for it. A phone's photo is 4000 or so, so this is a real saving,
// and a page's print is still about 20 dots high. A caller can pass its own.
export const PICTURE_SIDE = 1600;
const QUALITY = 0.85;

/** The size a picture is sent at: never bigger than it is. PURE. */
export function fitWithin(w, h, side = PICTURE_SIDE) {
  const k = Math.min(1, side / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** A picture file as a JPEG data URL. { ok, url } or { ok: false, reason }. A phone's sideways photo comes out the right way up
 * (createImageBitmap reads the turn a photo carries), and what a photo says about where it was taken is left behind. */
export async function pictureForAI(file, { side = PICTURE_SIDE, doc = document } = {}) {
  let bmp;
  try { bmp = await createImageBitmap(file); }
  catch { return { ok: false, reason: 'This browser cannot open that picture. Try a screenshot of it, or a JPG or PNG.' }; }
  try {
    const { w, h } = fitWithin(bmp.width, bmp.height, side);
    const c = doc.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';            // a see-through screenshot would turn black as a JPEG
    g.fillRect(0, 0, w, h);
    g.drawImage(bmp, 0, 0, w, h);
    return { ok: true, url: c.toDataURL('image/jpeg', QUALITY), w, h };
  } catch { return { ok: false, reason: 'That picture could not be made ready.' }; } finally { bmp.close?.(); }
}
