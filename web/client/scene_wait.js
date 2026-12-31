// scene_wait.js — WHAT A 3D PICTURE SAYS UNTIL IT CAN BE DRAWN (row 2.878).
//
// The first time a computer draws one it gets it ready for seconds, and the canvas is black until then. The World Builder, the Escape room, its maker, and the Module Maker each had
// these words and this style of their own.
//
// A FILE OF ITS OWN, not in scene3d.js: the Escape room's player is handed its scene and does not load that file until there is something to draw.
//
//   `${waitCss('.wb', '.wb-stage')}` in a panel's style, and data-wait="1" on the first of the two while scene.render() gives false.

export const waitWords = (what = 'room') => `Opening the ${what}. The first time takes a few seconds.`;

/** `box`: what gets data-wait. `stage`: what holds the canvas, inside it, or '' when it is the box itself. `more`: other style for the words. */
export const waitCss = (box, stage = '', { what = 'room', more = '' } = {}) => {
  const at = `${box}[data-wait="1"]${stage && ` ${stage}`}`;
  return `${at} canvas{visibility:hidden}
${at}::before{content:"${waitWords(what)}";position:absolute;inset:0;display:grid;place-items:center;padding:1rem;text-align:center${more && `;${more}`}}`;
};
