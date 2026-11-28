"""model_worker.py - A LOCAL MODEL AS A WORKER for the flows (note HC 1): Ollama on this computer drafts, reviews, runs and
approves, each a handler the worker loop (worker.py) runs like the Kiwix job's.

Which model does which stage is the device's own setting (the coordinator only allows kinds): a small model as a drafter,
the strongest local one as the reviewer, or the Claude worker (later, with its credit budget) in that seat instead. Every
prompt is short and asks for a short answer, because a processor-only computer makes a few words a second.

The handlers' results are the shapes flows.py reads:
  draft     {"draft": text}
  review    {"approved": bool, "plan": text, "notes": text}
  run       {"work": text}
  approve   {"approved": bool, "notes": text}
A reply that cannot be read as an approval is NOT an approval: "approved" is true only when the model's first word is yes.
"""
from __future__ import annotations

import json
import urllib.request

OLLAMA = 'http://127.0.0.1:11434'
# How long an answer may be, in tokens. 160, argued: a draft or a verdict is a few sentences; on this processor a 7b model
# makes about 3 to 5 tokens a second, so 160 is under a minute, inside a job's ten-minute lease with room.
MAX_TOKENS = 160

ROLE_HINT = {
    'drafter': 'Write a short plan for the task.',
    'contrary': ('Write a short plan for the task that takes a DIFFERENT approach from the obvious one, and say in one '
                 'sentence what the obvious approach would get wrong.'),
}


def ask(prompt: str, model: str, *, base: str = OLLAMA, max_tokens: int = MAX_TOKENS, post=None) -> str:
    """One answer from Ollama's /api/generate (not streamed). `post(url, body) -> dict` is injectable for the suite."""
    body = {'model': model, 'prompt': prompt, 'stream': False, 'options': {'num_predict': max_tokens, 'temperature': 0.7}}
    if post is None:
        def post(url, b):
            req = urllib.request.Request(url, data=json.dumps(b).encode(), headers={'Content-Type': 'application/json'})
            with urllib.request.urlopen(req, timeout=600) as r:
                return json.loads(r.read())
    return str((post(f'{base}/api/generate', body) or {}).get('response', '')).strip()


def first_word(text: str) -> str:
    w = (text or '').strip().lstrip('*"\'#').split()
    return w[0].strip('.,:;!*').lower() if w else ''


def first_word_yes(text: str) -> bool:
    return first_word(text) in ('yes', 'approved', 'approve')


def handlers(kind: str, model: str, *, ask_fn=ask):
    """The four stage handlers for one kind of task, all on `model`."""
    def draft(p):
        role = p.get('role', 'drafter')
        return {'draft': ask_fn(f"{ROLE_HINT.get(role, ROLE_HINT['drafter'])}\nTask: {json.dumps(p.get('task'))}\n"
                                'Answer in at most five sentences.', model)}

    def review(p):
        drafts = '\n\n'.join(f"Draft {i + 1} ({d.get('role')}): {json.dumps(d.get('draft'))}" for i, d in enumerate(p.get('drafts') or []))
        # (2026-11-28, the first real flow) THREE ANSWERS, NOT TWO. Asked yes or no, the 7b reviewer said no to both drafts
        # and then wrote a better plan itself; read as a plain no, a good plan was thrown away. The advisor shape Mike
        # described improves a plan as often as it passes one, so: YES (a draft, or a combination), REVISE (its own plan,
        # which is then the plan carried out), NO (nothing is carried out).
        text = ask_fn('You review plans before anyone acts on them. Start your answer with one word: YES if one of these '
                      'drafts, or a combination, is good enough to carry out; REVISE if you have a better plan; NO if this '
                      f"should not be carried out at all.\nTask: {json.dumps(p.get('task'))}\n{drafts}\n"
                      'Then, on a new line starting PLAN:, the plan to carry out (at most five sentences), then on a line '
                      'starting NOTES:, one sentence on why.', model)
        plan = text.split('PLAN:', 1)[1].split('NOTES:', 1)[0].strip() if 'PLAN:' in text else ''
        notes = text.split('NOTES:', 1)[1].strip() if 'NOTES:' in text else ''
        verdict = first_word(text)
        ok = verdict in ('yes', 'approved', 'approve', 'revise', 'revised') and bool(plan)
        return {'approved': ok, 'revised': verdict in ('revise', 'revised'), 'plan': plan, 'notes': notes or text[:200],
                'verdict': verdict}

    def run(p):
        return {'work': ask_fn(f"Carry out this plan for the task. Task: {json.dumps(p.get('task'))}\n"
                               f"Plan: {json.dumps(p.get('plan'))}\nGive only the result.", model)}

    def approve(p):
        text = ask_fn('You check finished work. Start your answer with YES or NO: does this work carry out the plan and do '
                      f"the task well?\nTask: {json.dumps(p.get('task'))}\nPlan: {json.dumps(p.get('plan'))}\n"
                      f"Work: {json.dumps(p.get('work'))}\nThen one sentence on why.", model)
        return {'approved': first_word_yes(text), 'notes': text[:300]}

    return {f'draft:{kind}': draft, f'review:{kind}': review, f'run:{kind}': run, f'approve:{kind}': approve}
