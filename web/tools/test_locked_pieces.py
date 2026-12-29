"""test_locked_pieces.py - the check for things kept inside one module. Run: python web/tools/test_locked_pieces.py"""
import unittest

import locked_pieces as L

GAME = """import { roll } from '../rng.js';
import { deal } from '../only_game.js';
import { helper } from '../both.js';
const DIE = 6;
export function rollDie(rng) {
  const a = 1;
  const b = 2;
  return roll(rng, a, b);
}
// KEPT HERE: only this game's map has these corners.
export function turnCorner(x) {
  return x;
}
export function sharedTurn(x) { return x; }
function draw() { return `<button class="btn" aria-label="Next">x</button><button>Roll again</button>`; }
"""
OTHER = """import { helper } from '../both.js';
import { sharedTurn } from './game.js';
export function mountOther() { requestAnimationFrame(draw); return sharedTurn(helper); }
"""
SRC = {'modules/game.js': GAME, 'modules/other.js': OTHER, 'rng.js': 'export function roll() {}\n',
       'only_game.js': 'export function dealCards() {\n  return 1;\n}\n', 'both.js': 'export function helper() {}\n'}


class Locked(unittest.TestCase):
    def setUp(self):
        self.own, self.back = L.owned(SRC)
        self.rows = L.private(SRC, self.own, self.back)
        self.by = {r['name']: r for r in self.rows}

    def data(self, rows=None, **more):
        return {'rows': self.rows if rows is None else rows, 'bar': {}, 'frames': {}, 'ways': {}, 'taken': [], **more}

    def test_a_file_only_one_module_imports_belongs_to_it(self):
        self.assertIn('only_game.js', self.own['modules/game.js'])
        self.assertNotIn('both.js', self.own['modules/game.js'])

    def test_a_file_on_the_parts_list_is_in_the_pool_whoever_uses_it(self):
        own, back = L.owned(SRC, {'only_game.js'})
        self.assertNotIn('only_game.js', own['modules/game.js'])
        self.assertNotIn('dealCards', {r['name'] for r in L.private(SRC, own, back)})
        self.assertIn('rng.js', L.shared_parts())

    def test_a_piece_nobody_else_uses_is_locked_and_one_in_use_is_not(self):
        self.assertIn('rollDie', self.by)
        self.assertIn('dealCards', self.by)
        self.assertNotIn('sharedTurn', self.by)
        self.assertNotIn('helper', self.by)

    def test_its_length_and_line(self):
        self.assertEqual((self.by['rollDie']['line'], self.by['rollDie']['lines']), (5, 5))

    def test_dice_are_found_by_name_however_short(self):
        self.assertIn('rollDie', L.families(self.rows)[0]['dice']['game'])
        self.assertIn('piece game rollDie', L.keys(self.data()))

    def test_a_reason_beside_it_keeps_it_out_of_what_is_new(self):
        self.assertTrue(self.by['turnCorner']['kept'])
        self.assertNotIn('piece game turnCorner', L.keys(self.data()))

    def test_the_words_in_a_name(self):
        self.assertEqual(L.words('rollDieHTML'), ['roll', 'die', 'html'])
        self.assertEqual(L.words('NOT_A_ROLL'), ['not', 'a', 'roll'])

    def test_a_button_the_bar_has(self):
        self.assertEqual(L.bar_buttons(SRC, self.own), {'game': {'next': 1}})

    def test_animations_and_who_moves_things_itself(self):
        frames, ways = L.motion(SRC, {'a.css': '@keyframes pop {}', 'b.css': '@keyframes pop {} @keyframes pop {}'}, self.own)
        self.assertEqual(frames, {'pop': ['a.css', 'b.css']})
        self.assertEqual(ways, {'other': ['its own frame loop']})

    def test_code_from_elsewhere_needs_an_address(self):
        say = lambda t: len(L.taken({'x.js': t}))
        self.assertEqual(say('// adapted from a demo by somebody\n'), 1)
        self.assertEqual(say('// adapted from https://example.com/demo\n'), 0)
        self.assertEqual(say('// ported from Cici\n'), 0)
        self.assertEqual(say("const s = 'adapted from a book';\n"), 0)


if __name__ == '__main__':
    unittest.main()
