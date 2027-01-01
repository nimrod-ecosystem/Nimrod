// The compiled page code, run once by Node: it needs nothing from outside, and a game draws and scores in it.
import { readFileSync } from 'node:fs';
const { instance } = await WebAssembly.instantiate(readFileSync(process.argv[2]), {});
const w = instance.exports, must = (ok, what) => { if (!ok) { console.error('FAIL', what); process.exit(1); } };
must(w.games() === 5, 'five games');
for (let g = 0; g < 10; g++) {
  w.shape(g > 4 ? 1 : 0);
  must(w.width() * w.height() === 256, 'the shape');
  w.begin(g % 5, 7);
  let most = 0;
  for (let k = 0; k < 2400 && !w.over(); k++) { w.tick(0.025, Math.sin(k * 0.03), 0, k % 20 < 10 ? 1 : 0, 0, 0, 0); most = Math.max(most, w.score()); }
  const lit = new Uint8Array(w.memory.buffer, w.picture(), 768).some((v) => v > 0);
  must(lit, `game ${g} draws`); must(most > 0, `game ${g} scores`);
  console.log('game', g, 'score', most, 'level', w.level());
}
