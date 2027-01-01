"""The AI office's numbers (office.py) and GET /office: which station a job is at, a batch's progress, the baton, and the
guards on the one answer given without the team key (this computer only; a browser hands it only to the site's pages).

Run from web/:  py -3.13 -m unittest team.test_office -v      (127.0.0.1 only, nothing kept)
"""
import json
import re
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

from team.office import station_of, office_view
from team.report import AFTER_NO_S, EVERY_S, PATH, Reporter, told
from team.store import TeamStore
from team.coordinator import Coordinator, serve
from team.threads import FINISHED_S, KINDS, OTHER, STALE_S, Threads, kind_of, threads_view, asked_now, say_waiting, ai_names, say_name, on_now, say_on, kept_salt, CHARACTERS, POOL, HAIR_COLOURS, look_choices, read_look, say_look, looks_now, name_clash


def J(i, kind, status, t, finished=None):
    return {'id': f'j{i}', 'kind': kind, 'status': status, 'created_at': t, 'updated_at': finished if finished is not None else t}


class StationTest(unittest.TestCase):
    def test_each_kind_goes_to_its_station(self):
        self.assertEqual(station_of('kiwix-dates'), 'research')
        self.assertEqual(station_of('check:kiwix-dates'), 'checking')
        self.assertEqual(station_of('review:facts'), 'checking')
        self.assertEqual(station_of('approve:facts'), 'checking')
        self.assertEqual(station_of('tone-clips'), 'music')
        self.assertEqual(station_of('run:song'), 'music')
        self.assertEqual(station_of('draw:symbols'), 'drawing')
        self.assertEqual(station_of('draft:facts'), 'research')
        self.assertEqual(station_of(''), 'research')
        self.assertEqual(station_of('partial'), 'research')   # "art" only as a word


class ViewTest(unittest.TestCase):
    def test_a_batch_runs_from_its_oldest_unfinished_job(self):
        jobs = [J(1, 'kiwix-dates', 'confirmed', 1, 3), J(2, 'kiwix-dates', 'confirmed', 2, 4),   # an old batch, finished
                J(3, 'kiwix-dates', 'done', 10, 14),     # this batch's, added before the oldest open one, finished during it
                J(4, 'kiwix-dates', 'open', 11), J(5, 'kiwix-dates', 'leased', 12),
                J(6, 'kiwix-dates', 'empty', 13, 15)]
        v = office_view(jobs, [])
        self.assertEqual(v['stations']['research'], {'progress': 50.0, 'done': 2, 'of': 4})

    def test_a_station_with_nothing_unfinished_has_no_number(self):
        v = office_view([J(1, 'check:x', 'confirmed', 1), J(2, 'tone-clips', 'open', 2)], [])
        self.assertNotIn('checking', v['stations'])
        self.assertEqual(v['stations']['music']['progress'], 0.0)
        self.assertEqual(office_view([], []), {'stations': {}, 'baton': None, 'waiting': []})

    def test_a_station_waits_only_when_everything_it_runs_is_in_line(self):
        jobs = [J(1, 'draw:symbols', 'leased', 1), J(2, 'draw:symbols', 'leased', 2),
                J(3, 'tone-clips', 'leased', 3), J(4, 'kiwix-dates', 'leased', 4),
                J(5, 'check:x', 'held', 5), J(6, 'check:y', 'open', 6)]
        v = office_view(jobs, [{'name': 'gpu', 'holder_job': 'j4'}], in_line=['j1', 'j2', 'j3'])
        self.assertEqual(sorted(v['waiting']), ['drawing', 'music'])
        # one of drawing's two jobs runs without the line: it is working
        self.assertEqual(office_view(jobs, [], in_line=['j1', 'j3'])['waiting'], ['music'])
        # a held check and an open one nobody has taken are not waiting
        self.assertNotIn('checking', v['waiting'])
        self.assertEqual(office_view(jobs, [])['waiting'], [])

    def test_the_baton_is_at_the_station_of_the_job_holding_it(self):
        jobs = [J(1, 'kiwix-dates', 'leased', 1), J(2, 'check:kiwix-dates', 'leased', 2)]
        self.assertEqual(office_view(jobs, [{'name': 'gpu', 'holder_job': 'j2'}])['baton'], 'checking')
        self.assertIsNone(office_view(jobs, [{'name': 'gpu', 'holder_job': 'gone'}])['baton'])


def SE(i, status, age_s, name='', now=1_000_000.0, **kw):
    return {'pid': i, 'sessionId': f'real-session-{i}', 'cwd': 'C:/somewhere/private', 'name': name, 'status': status,
            'statusUpdatedAt': int((now - age_s) * 1000), **kw}


class ThreadsTest(unittest.TestCase):
    NOW = 1_000_000.0

    def test_the_kind_comes_from_a_fixed_list(self):
        self.assertEqual(kind_of('Fix the floor lamp and the light tiles'), 'lights')
        self.assertEqual(kind_of('A new card game'), 'games')
        self.assertEqual(kind_of('Test the kiosk'), 'testing')
        self.assertEqual(kind_of('Quarterly thing'), 'other')
        self.assertEqual(kind_of(None), 'other')

    def test_private_work_looks_like_work_that_says_nothing(self):
        plain = threads_view([SE(1, 'busy', 5, 'Quarterly thing')], self.NOW, 's')
        for title in ('Check the medication list game', 'Doctor visit notes', 'A game for Zebulon'):
            self.assertEqual(threads_view([SE(1, 'busy', 5, title)], self.NOW, 's', ['zebulon']), plain)

    def test_the_page_knows_every_kind(self):
        page = (Path(__file__).resolve().parents[1] / 'client' / 'office_room.js').read_text(encoding='utf-8')
        labels = page.split('WORK_LABELS = Object.freeze({')[1].split('})')[0]
        self.assertEqual(re.findall(r'(\w+): \'', labels), [k for k, _ in KINDS] + [OTHER])

    def test_the_states(self):
        got = [threads_view([SE(1, st, age)], self.NOW, 's') for st, age in (
            ('busy', 5), ('waiting', 5), ('idle', 5), ('idle', FINISHED_S + 1), ('busy', STALE_S + 1), ('new word', 5))]
        self.assertEqual([g[0]['state'] if g else None for g in got], ['working', 'waiting', 'finished', 'resting', None, None])

    def test_a_session_that_asked_waits_until_it_works_again_or_is_answered(self):
        with tempfile.TemporaryDirectory() as d:
            box, mark = Path(d, 'waiting'), 'abcdef12-3456'
            see = lambda st, age: threads_view([{**SE(1, st, age), 'sessionId': mark}], self.NOW, 's', asked=asked_now(box))[0]['state']
            self.assertEqual(see('idle', 5), 'finished')                     # no folder yet
            self.assertTrue(say_waiting(mark, True, box))
            self.assertEqual([see('idle', 5), see('idle', FINISHED_S + 1), see('busy', 5)], ['waiting', 'waiting', 'working'])
            self.assertTrue(say_waiting(mark, False, box) and say_waiting(mark, False, box))
            self.assertEqual(see('idle', 5), 'finished')
            for bad in ('', None, '../../somewhere', 'a/b'):
                self.assertFalse(say_waiting(bad, True, box))
            self.assertEqual(asked_now(box), set())

    def test_the_mark_goes_when_the_session_starts_working_again(self):
        with tempfile.TemporaryDirectory() as d:
            box, ids, now = Path(d, 'waiting'), ['session-one', 'session-two', 'session-three'], time.time()
            for i in ids:
                say_waiting(i, True, box)
            # one began before its mark (the turn that asked), one after it, one has stopped
            for n, (i, st, since) in enumerate(zip(ids, ('busy', 'busy', 'idle'), (now - 60, now + 60, now + 60))):
                Path(d, f'{n}.json').write_text(json.dumps({'pid': 1, 'sessionId': i, 'status': st, 'statusUpdatedAt': since * 1000}), encoding='utf-8')
            co = Coordinator(TeamStore(), threads=Threads(d, alive=lambda pid: True, words=[], waiting=box))
            co.sweep()
            self.assertEqual(asked_now(box), {'session-one', 'session-three'})
            co.store.close()

    def test_nothing_but_a_state_a_kind_and_a_made_up_id(self):
        v = threads_view([SE(7, 'idle', 5), SE(8, 'busy', 5, 'Secret title about a game')], self.NOW, 'salt')
        self.assertEqual([sorted(t) for t in v], [['id', 'state', 'work']] * 2)
        self.assertEqual([t['state'] for t in v], ['working', 'finished'])     # the busiest first
        said = json.dumps(v)
        for word in ('Secret', 'title', 'somewhere', 'real-session', '1000000'):
            self.assertNotIn(word, said)
        self.assertNotEqual(v[0]['id'], threads_view([SE(8, 'busy', 5)], self.NOW, 'other salt')[0]['id'])

    def test_names_only_when_asked_and_never_a_private_one(self):
        ids = {'bridgeSessionId': 'session_01AbCdEfGhIj'}
        v = threads_view([SE(1, 'busy', 5, 'A  card game', **ids), SE(2, 'waiting', 5, 'Doctor visit', **ids),
                          SE(3, 'idle', 5, 'For Zebulon', bridgeSessionId='https://bad.example/')], self.NOW, 's', ['zebulon'], names=True)
        self.assertEqual([(t.get('name'), t.get('private'), t.get('open')) for t in v],
                         [('A card game', None, 'session_01AbCdEfGhIj'), (None, True, 'session_01AbCdEfGhIj'), (None, True, None)])
        for word in ('Doctor', 'Zebulon', 'somewhere', 'real-session'):
            self.assertNotIn(word, json.dumps(v))

    def test_the_folder_is_read_ended_and_broken_ones_left_out_and_not_read_again_at_once(self):
        with tempfile.TemporaryDirectory() as d:
            for i in (1, 2):
                Path(d, f'{i}.json').write_text(json.dumps(SE(i, 'busy', 5, 'A game')), encoding='utf-8')
            Path(d, '3.json').write_text('{"half', encoding='utf-8')
            Path(d, '1.abc.key').write_text('not read', encoding='utf-8')
            t = [self.NOW]
            th = Threads(d, now=lambda: t[0], alive=lambda pid: pid == 1, words=[])
            self.assertEqual([(x['state'], x['work']) for x in th()], [('working', 'games')])
            Path(d, '1.json').unlink()
            self.assertEqual(len(th()), 1)
            t[0] += 3
            self.assertEqual(th(), [])
            self.assertEqual(Threads(Path(d, 'none'), words=[])(), [])


class NameTest(unittest.TestCase):
    def test_an_ai_says_its_name_and_it_goes_only_with_the_titles(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertTrue(say_name('sess-0001', ' Splice  the 2nd ', d))
            self.assertFalse(say_name('sess-0001', '<b>', d) or say_name('../x', 'Splice', d) or say_name('sess-0001', '', d))
            self.assertEqual(ai_names(d), {'sess-0001': 'Splice the 2nd'})
            s = [{'sessionId': 'sess-0001', 'status': 'busy', 'statusUpdatedAt': 1000, 'name': 'Card game'}]
            self.assertEqual(threads_view(s, 2, 'x', names=True, called=ai_names(d))[0]['ai'], 'Splice the 2nd')
            self.assertNotIn('ai', threads_view(s, 2, 'x', called=ai_names(d))[0])
            self.assertNotIn('ai', threads_view(s, 2, 'x', ['splice'], names=True, called=ai_names(d))[0])
        self.assertEqual(ai_names(Path(d, 'gone')), {})


class OnTest(unittest.TestCase):
    def test_an_ai_says_what_it_is_on_and_a_private_one_is_not_told(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertTrue(say_on('sess-0001', ' Photos  module ', d))
            self.assertFalse(say_on('../x', 'Photos', d))
            self.assertEqual(on_now(d), {'sess-0001': 'Photos module'})
            s = [{'sessionId': 'sess-0001', 'status': 'busy', 'statusUpdatedAt': 1000, 'name': 'Fix five things'}]
            one = lambda **k: threads_view(s, 2, 'x', **k)[0]  # noqa: E731
            self.assertEqual((one(names=True, on=on_now(d))['on'], one(names=True, on=on_now(d))['name']), ('Photos module', 'Fix five things'))
            self.assertNotIn('on', one(on=on_now(d)))
            self.assertNotIn('on', one(names=True, on={'sess-0001': 'My lab results'}))
            say_on('sess-0001', '', d)
            self.assertEqual(on_now(d), {})

    def test_the_made_up_id_outlives_a_restart(self):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d, 'a', 'salt')
            self.assertEqual(kept_salt(f), kept_salt(f))
            f.write_text('not one', encoding='utf-8')
            self.assertRegex(kept_salt(f), '^[0-9a-f]{32}$')


class HttpTest(unittest.TestCase):
    def setUp(self):
        self.s = TeamStore()
        self.co = Coordinator(self.s)
        self.srv = serve(self.co, 'k' * 64, '127.0.0.1', 0, sweep_s=60, origins=('https://nimrodecosystem.com',))
        import threading
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.base = f'http://127.0.0.1:{self.srv.server_address[1]}'

    def tearDown(self):
        self.srv.shutdown()
        self.srv.server_close()
        self.srv.stop_sweeper.set()
        self.s.close()

    def get(self, path, headers=None, method='GET'):
        req = urllib.request.Request(self.base + path, headers=headers or {}, method=method)
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                return r.status, dict(r.headers), r.read()
        except urllib.error.HTTPError as e:
            return e.code, dict(e.headers), e.read()

    def test_office_answers_without_the_key_with_counts_only(self):
        self.co.add_job(kind='kiwix-dates', payload={'secret': 'x'})
        code, h, body = self.get('/office')
        self.assertEqual(code, 200)
        v = json.loads(body)
        self.assertEqual(v['stations']['research'], {'progress': 0.0, 'done': 0, 'of': 1})
        self.assertNotIn('secret', body.decode())
        self.assertNotIn('j', ''.join(v['stations']))   # no job ids anywhere in it

    def test_office_says_who_is_in_line_for_a_baton(self):
        ida = self.s.add_job('kiwix-dates', payload={})
        idb = self.s.add_job('draw:symbols', payload={})
        self.s.db.execute("UPDATE jobs SET status='leased', holder='d1' WHERE id IN (?, ?)", (ida, idb))
        self.s.db.commit()
        self.assertTrue(self.s.ask_baton('gpu', ida))
        self.assertFalse(self.s.ask_baton('gpu', idb))
        v = json.loads(self.get('/office')[2])
        self.assertEqual(v['baton'], 'research')
        self.assertEqual(v['waiting'], ['drawing'])
        self.s.release_baton('gpu', ida)
        v = json.loads(self.get('/office')[2])
        self.assertEqual((v['baton'], v['waiting']), ('drawing', []))

    def test_threads_only_when_turned_on(self):
        self.assertNotIn('threads', json.loads(self.get('/office')[2]))
        self.co.threads = lambda names: [{'id': 'ab', 'state': 'working', 'work': 'games', **({'name': 'Card game'} if names else {})}]
        self.assertEqual(json.loads(self.get('/office')[2])['threads'], [{'id': 'ab', 'state': 'working', 'work': 'games'}])
        self.assertEqual(json.loads(self.get('/office?names=0')[2])['threads'][0].get('name'), None)
        self.assertEqual(json.loads(self.get('/office?names=1')[2])['threads'][0]['name'], 'Card game')

    def test_a_website_pointing_its_own_name_here_is_refused(self):
        self.assertEqual(self.get('/office', {'Host': 'evil.example:8799'})[0], 403)
        self.assertEqual(self.get('/office', {'Host': 'localhost:8799'})[0], 200)

    def test_everything_else_still_needs_the_key(self):
        self.assertEqual(self.get('/status')[0], 403)

    def test_a_browser_gets_the_answer_only_on_the_sites_own_pages(self):
        _, h, _ = self.get('/office', {'Origin': 'https://nimrodecosystem.com'})
        self.assertEqual(h.get('Access-Control-Allow-Origin'), 'https://nimrodecosystem.com')
        self.assertEqual(h.get('Access-Control-Allow-Private-Network'), 'true')
        _, h2, _ = self.get('/office', {'Origin': 'https://evil.example'})
        self.assertNotIn('Access-Control-Allow-Origin', h2)

    def test_the_preflight_is_answered_for_office_only(self):
        code, h, _ = self.get('/office', {'Origin': 'https://nimrodecosystem.com', 'Access-Control-Request-Private-Network': 'true'}, 'OPTIONS')
        self.assertEqual(code, 204)
        self.assertEqual(h.get('Access-Control-Allow-Private-Network'), 'true')
        self.assertEqual(self.get('/status', {'Origin': 'https://nimrodecosystem.com'}, 'OPTIONS')[0], 403)



class ReportTest(unittest.TestCase):
    """What this computer tells the site (report.py)."""
    VIEW = {'stations': {'music': {'progress': 50.0, 'done': 1, 'of': 2}}, 'baton': 'music', 'waiting': []}

    def reporter(self, key=lambda: {'site': 'https://site.example/', 'key': 'k1'}, status=200):
        self.t, self.sent, self.said, self.status, self.names = [0], [], [], [status], False
        self.view = {**self.VIEW, 'threads': [{'id': 'ab', 'state': 'working', 'work': 'games', 'name': 'Card game', 'open': 'session_x'}]}

        def http(*a):
            self.sent.append(a)
            if self.status[0] is None:
                raise OSError('no answer')
            return self.status[0], {'ok': True, 'names': self.names}
        self.asked = []
        return Reporter(lambda names: (self.asked.append(names), self.view)[1], key=key, http=http, now=lambda: self.t[0], say=self.said.append)

    def test_no_title_and_no_address_of_a_chat_is_sent(self):
        r = self.reporter()
        self.assertTrue(r.look())
        method, url, body, headers = self.sent[0]
        self.assertEqual((method, url, headers), ('POST', 'https://site.example' + PATH, {'X-Device-Key': 'k1'}))
        self.assertEqual(body, {'stations': {'music': {'done': 1, 'of': 2}}, 'baton': 'music', 'waiting': [],
                                'threads': [{'id': 'ab', 'state': 'working', 'work': 'games'}]})
        self.assertNotIn('threads', told(self.VIEW))

    def test_titles_go_only_once_the_site_says_the_account_shows_them(self):
        r = self.reporter()
        self.names = True
        r.look()
        self.assertEqual(self.asked, [False])
        self.assertNotIn('name', self.sent[0][2]['threads'][0])
        self.t[0] = 5
        self.names = False
        self.assertTrue(r.look())
        self.assertEqual(self.sent[1][2]['threads'], [{'id': 'ab', 'state': 'working', 'work': 'games', 'name': 'Card game'}])
        self.t[0] = 10
        self.assertTrue(r.look())
        self.assertNotIn('name', self.sent[2][2]['threads'][0])
        self.assertEqual(told({**self.VIEW, 'threads': [{'id': 'a', 'state': 'resting', 'work': 'other', 'private': True}]}, True)['threads'][0]['private'], True)

    def test_a_change_goes_at_once_and_the_same_once_a_minute(self):
        r = self.reporter()
        r.look(); r.look()
        self.assertEqual(len(self.sent), 1)
        self.view = {**self.view, 'baton': None}
        self.t[0] = 5
        self.assertTrue(r.look())
        self.t[0] = 5 + EVERY_S
        self.assertTrue(r.look())
        self.assertEqual(len(self.sent), 3)

    def test_a_site_that_does_not_answer_is_left_alone_a_while_and_the_key_is_never_said(self):
        r = self.reporter(status=None)
        self.assertFalse(r.look())
        self.t[0] = AFTER_NO_S - 1
        self.assertFalse(r.look())
        self.assertEqual(len(self.sent), 1)
        self.t[0], self.status[0] = AFTER_NO_S, 200
        self.assertTrue(r.look())
        self.assertNotIn('k1', ' '.join(self.said))

    def test_a_computer_paired_with_no_account_sends_nothing(self):
        r = self.reporter(key=lambda: None)
        self.assertFalse(r.look())
        self.assertEqual(self.sent, [])


class NameClash(unittest.TestCase):
    """Each AI its own name (Mike, 2026-12-31): not another's, not a character's, not a person's."""

    def test_what_is_refused_and_what_is_kept(self):
        called = {'sess-0001': 'Inkwell'}
        no = lambda n, who='sess-0002', **k: bool(name_clash(who, n, called, ['Ann Example'], ['zeb'], **k))      # noqa: E731
        self.assertTrue(no('inkwell') and no('Claude') and no('ann') and no('Zeb') and no('Splice'))
        self.assertFalse(no('Inkwell', 'sess-0001') or no('Pebble') or no('Splice', mine=True) or no('Thimble', mine=True))
        self.assertTrue(no('Thimble'))

    def test_the_characters_are_the_ones_the_site_has(self):
        text = (Path(__file__).resolve().parents[1] / 'client' / 'ai_characters.js').read_text(encoding='utf-8')
        text = text[text.index('export const SEED_CHARACTERS'):text.index('export const seedById')]
        self.assertEqual({n.lower() for n in re.findall(r"\bid: '[a-z-]+', name: '([^']+)'", text)}, set(CHARACTERS))
        pool = (Path(__file__).resolve().parents[1] / 'client' / 'character_pool.js').read_text(encoding='utf-8')
        self.assertEqual(set(re.findall(r"^  who\('([a-z]+)'", pool, re.M)), set(POOL))


class Look(unittest.TestCase):
    """How an AI looks, in the drawing kit's own pieces."""

    def test_what_the_kit_has_and_what_is_read(self):
        c = look_choices()
        kit = (Path(__file__).resolve().parents[1] / 'client' / 'character_kit.js').read_text(encoding='utf-8')
        self.assertEqual(kit.split('HAIR_COLOURS = [')[1].split(']')[0].count('#'), len(HAIR_COLOURS))
        self.assertTrue(c['skin'] > 5 and 'curly' in c['hair'] and {'royal', 'harvestApron', 'librarianRobe'} <= set(c['outfits']))
        self.assertEqual(read_look('6 curly Copper glasses harvestapron'.split(), c), {'tone': 5, 'hair': 'curly', 'color': 4, 'glasses': True, 'outfit': 'harvestApron'})
        self.assertEqual(read_look('1 bald royal'.split(), c)['color'], 0)
        self.assertIn('outfit', read_look(['6', 'curly', 'copper'], c))
        self.assertTrue(all(isinstance(read_look([w], c), str) for w in ('0', '99', '<b>', 'constructor')))

    def test_it_is_kept_and_told_with_names_only(self):
        with tempfile.TemporaryDirectory() as d:
            look = {'tone': 1, 'hair': 'bun', 'color': 0, 'glasses': False, 'outfit': 'royal'}
            self.assertTrue(say_look('sess-0001', look, d) and not say_look('../x', look, d))
            s = [{'sessionId': 'sess-0001', 'name': 'Songs', 'status': 'busy', 'statusUpdatedAt': 1000}]
            self.assertEqual(threads_view(s, 2, 'x', names=True, looks=looks_now(d))[0]['look'], look)
            self.assertNotIn('look', threads_view(s, 2, 'x', looks=looks_now(d))[0])


if __name__ == '__main__':
    unittest.main()
