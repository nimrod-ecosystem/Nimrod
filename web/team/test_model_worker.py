"""model_worker.py with a fake model: the prompts carry the role, the review is read safely, an unclear answer is no.
Run from web/:  py -3.13 -m unittest team.test_model_worker -v"""
import unittest

from team.model_worker import handlers, first_word_yes, ask


class ModelWorkerTest(unittest.TestCase):
    def test_yes_means_yes_and_nothing_else_does(self):
        self.assertTrue(first_word_yes('YES. Draft 2 is better.'))
        self.assertTrue(first_word_yes('**Yes**, combine them.'))
        self.assertFalse(first_word_yes('No, neither.'))
        self.assertFalse(first_word_yes('Maybe yes.'))
        self.assertFalse(first_word_yes(''))

    def test_the_contrary_draft_is_asked_to_differ(self):
        seen = []
        h = handlers('summary', 'm', ask_fn=lambda prompt, model: seen.append(prompt) or 'a plan')
        h['draft:summary']({'task': 't', 'role': 'contrary'})
        h['draft:summary']({'task': 't', 'role': 'drafter'})
        self.assertIn('DIFFERENT', seen[0])
        self.assertNotIn('DIFFERENT', seen[1])

    def test_a_review_needs_yes_and_a_plan(self):
        ok = handlers('s', 'm', ask_fn=lambda p, m: 'YES\nPLAN: do draft 2\nNOTES: it keeps the story')['review:s']({'task': 't', 'drafts': []})
        self.assertEqual((ok['approved'], ok['revised'], ok['plan'], ok['notes']), (True, False, 'do draft 2', 'it keeps the story'))
        no_plan = handlers('s', 'm', ask_fn=lambda p, m: 'YES, looks fine')['review:s']({'task': 't', 'drafts': []})
        self.assertFalse(no_plan['approved'])                     # yes without a plan is not an approval
        # The first real flow: the reviewer improved the plan. That is carried out, marked revised.
        rev = handlers('s', 'm', ask_fn=lambda p, m: 'REVISE\nPLAN: The Mona Lisa vanished in 1911.\nNOTES: shorter')['review:s']({'task': 't'})
        self.assertEqual((rev['approved'], rev['revised'], rev['plan']), (True, True, 'The Mona Lisa vanished in 1911.'))
        no = handlers('s', 'm', ask_fn=lambda p, m: 'NO\nPLAN: none\nNOTES: harmful')['review:s']({'task': 't'})
        self.assertFalse(no['approved'])

    def test_ask_reads_ollama_reply(self):
        got = ask('hi', 'qwen2.5:3b', post=lambda url, body: {'response': '  hello  '} if url.endswith('/api/generate') else {})
        self.assertEqual(got, 'hello')


if __name__ == '__main__':
    unittest.main()
