// indoor_scenes.js — A PLACE FOR EACH KIND OF SOUND: A BEACH, A CAMPFIRE AND THE WOODS, FOR INDOOR WEATHER (row 2.808, 2026-12-25).
//
// The fourth, a window with a hearth and a fan, is modules/indoor_weather.js's own. nature_sounds.js `sceneFor` says which goes
// with a mix. In each, a part marked `data-see="<sound>"` shows as much as that sound is up, and the classes that move
// (`iw-roll`, `iw-sway`, `iw-fall`, `iw-lick`) are the panel's, so less motion holds them all still. Simple drawings by Code,
// until there is better art; a better one keeps the `data-see` names and nothing else has to change.
//
// Drawn 320 by 180 and shown whole; the ground and sky run far past the edges, for a panel of another shape.

const line = 'fill="none" stroke-linecap="round"';
const far = (y, h, fill) => `<rect x="-600" y="${y}" width="1520" height="${h}" fill="${fill}"/>`;
const birds = (x, y, ink) => `<g data-see="birds" ${line} stroke="${ink}" stroke-width="2"><path d="M${x} ${y}q6 -7 11 0q5 -7 11 0M${x + 34} ${y - 12}q5 -6 9 0q4 -6 9 0M${x + 58} ${y + 5}q4 -5 7 0q3 -5 7 0"/></g>`;
const gusts = (y, ink) => `<g data-see="wind"><g class="iw-sway" ${line} stroke="${ink}" stroke-width="2"><path d="M60 ${y}h70q12 0 12 -9t-10 -8"/><path d="M150 ${y + 14}h84q11 0 11 8t-9 7"/><path d="M96 ${y + 26}h34"/></g></g>`;
/** Rain, a pattern 40 high that falls 40 at a time, so it does not jump. */
function rain(ink) {
  let d = '';
  for (let row = -1; row < 5; row++) for (let i = 0; i < 22; i++) d += `M${-10 + i * 16 + ((i * 7) % 11) - row * 8} ${row * 40 + ((i * 23) % 40)}l-2 10`;
  return `<g data-see="rain"><path class="iw-fall" d="${d}" stroke="${ink}" stroke-width="1.5" ${line}/></g>`;
}
const tree = (x, y, s, fill) => `<path d="M${x} ${y - 60 * s}l${20 * s} ${30 * s}h${-9 * s}l${15 * s} ${26 * s}h${-52 * s}l${15 * s} ${-26 * s}h${-9 * s}Z" fill="${fill}"/><rect x="${x - 3 * s}" y="${y - 5 * s}" width="${6 * s}" height="${8 * s}" fill="#3a2a1d"/>`;
const cricket = (x, y) => `<g data-see="crickets" transform="translate(${x} ${y})"><ellipse cx="8" cy="0" rx="9" ry="3.6" fill="#7cc05b"/><circle cx="17" cy="-1.5" r="3" fill="#7cc05b"/><g ${line} stroke="#7cc05b" stroke-width="1.5"><path d="M4 1l-6 -8l-3 11M18 -4q6 -7 12 -6"/></g><g ${line} stroke="#f1ead0" stroke-width="1.5"><path d="M-10 -11q-5 4 -5 9M-16 -14q-7 6 -7 14"/></g></g>`;
const stars = '<g fill="#f1ead0">' + [[24, 20], [62, 44], [98, 16], [140, 34], [186, 14], [222, 40], [262, 18], [300, 46]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.3"/>`).join('') + '</g>';
const wrap = (inner) => `<svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${inner}</svg>`;

const SCENES = {
  beach: () => wrap(far(-600, 700, '#8fc3dc') + '<circle cx="252" cy="36" r="15" fill="#ffe9a8"/><path d="M40 40q10 -14 24 -6q12 -10 22 4q12 0 10 10H36q-6 -6 4 -8Z" fill="#eef6fa"/>'
    + far(84, 70, '#2f7f9e') + far(84, 5, '#4f9ab5')
    + `<g data-see="waves"><g class="iw-roll" ${line} stroke="#f2fafc" stroke-width="3"><path d="M-40 102q16 -8 32 0${'t32 0'.repeat(12)}"/><path d="M-52 118q19 -10 38 0${'t38 0'.repeat(11)}"/><path d="M-46 136q22 -12 44 0${'t44 0'.repeat(9)}" stroke-width="5"/></g></g>`
    + '<path d="M-600 148Q60 132 170 146T920 142V700H-600Z" fill="#e6cf9a"/><path d="M60 164l4 -7l4 7ZM206 170a5 4 0 0 1 10 0Z" fill="#c98f6a"/>'
    + '<path d="M272 160V108" stroke="#7a5a3a" stroke-width="4"/><path d="M236 114Q272 74 308 114Z" fill="#d9695a"/><path d="M260 114Q272 80 284 114Z" fill="#f7efe0"/>'
    + birds(120, 40, '#33505e') + gusts(62, '#f2fafc') + rain('#e6f1f7')),
  camp: () => wrap(far(-600, 740, '#182338') + stars + '<path d="M250 22a14 14 0 1 0 10 24a12 12 0 0 1 -10 -24Z" fill="#f1ead0"/>'
    + far(126, 700, '#26301f') + tree(34, 132, 1.3, '#13251f') + tree(78, 128, 0.9, '#183028') + tree(292, 132, 1.4, '#13251f') + tree(248, 128, 0.9, '#183028')
    + '<path d="M176 140l34 -44l34 44Z" fill="#a8674a"/><path d="M200 140l10 -34l10 34Z" fill="#3a2118"/>'
    + '<g data-see="fire"><ellipse cx="126" cy="158" rx="70" ry="13" fill="#f0932f" opacity=".25"/><g class="iw-lick" style="--at:126px 156px"><path d="M106 156Q100 130 118 120Q118 132 128 104Q150 128 146 156Z" fill="#ee7b26"/><path d="M116 156Q113 140 126 128Q139 142 136 156Z" fill="#ffd25e"/></g></g>'
    + '<path d="M100 164L152 154M102 154L150 165" stroke="#6b4a30" stroke-width="7" stroke-linecap="round"/>'
    + cricket(196, 166) + birds(120, 60, '#c9d6e6') + gusts(74, '#b9c7da')),
  woods: (mix) => {
    const night = mix.crickets > 0 && !(mix.birds > 0);
    const [sky, back, front, ground] = night ? ['#1b2a44', '#1c3a35', '#12281f', '#22301f'] : ['#bfe0e6', '#7fae86', '#3f7a52', '#6f8f4e'];
    return wrap(far(-600, 740, sky) + (night ? stars + '<circle cx="250" cy="34" r="13" fill="#f1ead0"/>' : '<circle cx="250" cy="34" r="15" fill="#fff2b8"/>')
      + far(118, 700, ground) + [20, 62, 104, 150, 196, 238, 284, 318].map((x, i) => tree(x, 124, 0.9 + (i % 3) * 0.12, back)).join('')
      + '<path d="M140 180Q170 150 158 124H168Q190 150 190 180Z" fill="#c8a978" opacity=".7"/>' + tree(40, 160, 1.7, front) + tree(286, 162, 1.8, front) + tree(96, 148, 1.2, front)
      + birds(120, 46, night ? '#c9d6e6' : '#2c4a3a') + cricket(206, 164) + gusts(70, night ? '#b9c7da' : '#ffffff') + rain(night ? '#c9dcf0' : '#5f87a0'));
  },
};
/** One of those pictures as SVG text; '' for a name there is none for. PURE. */
export const indoorScene = (name, mix = {}) => SCENES[name]?.(mix) || '';
