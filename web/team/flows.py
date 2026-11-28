"""flows.py - AI TEAMS BY CONSENSUS, THEN REVIEW (note HC 1, row 2.355).

Mike, 2026-11-27: workers "come to a consensus and then use basically the advisor structure in Claude. Their plan gets
reviewed by a smarter model. Once approved they run it and the smarter model approves it." And: "If it's a task that
already has a plan, the smarter model just approves the work."

So two shapes of FLOW, each a chain of ordinary jobs on the one job table (store.py), started by the coordinator and moved
on as each job finishes:
  plan:   draft x N (different devices) -> review -> run -> approve
  known:  run -> approve                       (the task already has a plan)
Job kinds are `<stage>:<kind>`: draft:<kind>, review:<kind>, run:<kind>, approve:<kind>. A device does a stage only if a
person allowed it that kind (the caps), so "the smarter model" is simply the device allowed review:<kind> and
approve:<kind> - Claude through the API with its own budget, or the strongest local model (a setting, as HC 1 asks).

*** THE CONTRARY DRAFT (Code's caution, answers HC 1). *** Several copies of one small model agree with each other far more
than people do, so a consensus of three is weak evidence. One draft of each plan flow is asked to disagree (role
'contrary'); the reviewer sees every draft, the disagreement included, not a vote.

Results the handlers hand in:
  draft     anything (the draft plan)
  review    {"approved": bool, "plan": the plan to run, "notes": "..."}
  run       anything (the work done)
  approve   {"approved": bool, "notes": "..."}
A flow ends `done` (approved), `rejected` (the reviewer said no, at either point), or `failed` (a job in it failed).
"""
from __future__ import annotations

import json
import uuid

# How many drafts a plan gets: TWO, one ordinary and one contrary, argued: the least that gives the reviewer a
# disagreement to weigh; each more costs a whole generation (a four-way exchange is four times the work, the note on the
# historian). A flow may ask for more.
DRAFTS_DEFAULT = 2
STAGES = ('draft', 'review', 'run', 'approve')


class Flows:
    def __init__(self, store):
        self.store = store
        store.db.execute('CREATE TABLE IF NOT EXISTS flows (id TEXT PRIMARY KEY, kind TEXT, shape TEXT, stage TEXT, '
                         'data TEXT, created_at REAL, updated_at REAL)')
        store.db.commit()

    def _save(self, fid, **kw):
        f = self.flow(fid)
        data = {**(f['data'] if f else {}), **kw.pop('data', {})}
        stage = kw.get('stage', f['stage'] if f else 'draft')
        self.store.db.execute('UPDATE flows SET stage=?, data=?, updated_at=? WHERE id=?',
                              (stage, json.dumps(data), self.store.now(), fid))
        self.store.db.commit()

    def flow(self, fid: str) -> dict | None:
        r = self.store.db.execute('SELECT * FROM flows WHERE id=?', (fid,)).fetchone()
        if not r:
            return None
        return {'id': r['id'], 'kind': r['kind'], 'shape': r['shape'], 'stage': r['stage'], 'data': json.loads(r['data'] or '{}')}

    def _new(self, kind, shape, stage, data):
        fid = 'f' + uuid.uuid4().hex[:11]
        t = self.store.now()
        self.store.db.execute('INSERT INTO flows VALUES (?,?,?,?,?,?,?)', (fid, kind, shape, stage, json.dumps(data), t, t))
        self.store.db.commit()
        return fid

    def start_plan(self, kind: str, task, *, drafts: int = DRAFTS_DEFAULT, urgency: str = 'whenever') -> tuple[str, list[str]]:
        """A plan flow: `drafts` draft jobs, the last one contrary. Returns (flow id, the draft job ids)."""
        n = max(1, int(drafts))
        fid = self._new(kind, 'plan', 'draft', {'task': task, 'urgency': urgency})
        ids = [self.store.add_job(f'draft:{kind}', urgency=urgency, needs_check=False,
                                  payload={'flow': fid, 'distinct': True, 'task': task,
                                           'role': 'contrary' if (n > 1 and i == n - 1) else 'drafter'})
               for i in range(n)]
        self._save(fid, data={'drafts': ids})
        return fid, ids

    def start_known(self, kind: str, task, plan, *, urgency: str = 'whenever') -> tuple[str, str]:
        """A task that already has a plan: run, then approve. Returns (flow id, the run job id)."""
        fid = self._new(kind, 'known', 'run', {'task': task, 'plan': plan, 'urgency': urgency})
        jid = self._run(fid, kind, task, plan, urgency)
        return fid, jid

    def _run(self, fid, kind, task, plan, urgency):
        return self.store.add_job(f'run:{kind}', urgency=urgency, needs_check=False, payload={'flow': fid, 'task': task, 'plan': plan})

    def advance(self, job: dict, result) -> list[str]:
        """A job of a flow finished (or failed): the flow's next jobs. Returns the job ids added, to be pinged."""
        fid = (job.get('payload') or {}).get('flow')
        f = self.flow(fid) if fid else None
        if not f or f['stage'] in ('done', 'rejected', 'failed'):
            return []
        stage, _, kind = job['kind'].partition(':')
        d = f['data']
        urgency = d.get('urgency', 'whenever')
        r = result if isinstance(result, dict) else {}
        if job.get('status') in ('failed', 'empty'):
            self._save(fid, stage='failed', data={'why': f'{stage} {job["status"]}'})
            return []
        if stage == 'draft':
            drafts = [self.store.job(i) for i in d.get('drafts', [])]
            if not all(x and x['status'] in ('confirmed', 'done') for x in drafts):
                return []
            got = [{'role': x['payload'].get('role'), 'by': x['done_by'], 'draft': x['result']} for x in drafts]
            jid = self.store.add_job(f'review:{kind}', urgency=urgency, needs_check=False,
                                     payload={'flow': fid, 'task': d.get('task'), 'drafts': got})
            self._save(fid, stage='review', data={'review': jid})
            return [jid]
        if stage == 'review':
            if r.get('approved') is not True:
                self._save(fid, stage='rejected', data={'notes': r.get('notes', ''), 'at': 'review'})
                return []
            plan = r.get('plan')
            jid = self._run(fid, kind, d.get('task'), plan, urgency)
            self._save(fid, stage='run', data={'plan': plan, 'run': jid})
            return [jid]
        if stage == 'run':
            jid = self.store.add_job(f'approve:{kind}', urgency=urgency, needs_check=False,
                                     payload={'flow': fid, 'task': d.get('task'), 'plan': d.get('plan'), 'work': result,
                                              'avoid': job.get('done_by')})
            self._save(fid, stage='approve', data={'work': result, 'approve': jid})
            return [jid]
        if stage == 'approve':
            self._save(fid, stage='done' if r.get('approved') is True else 'rejected',
                       data={'notes': r.get('notes', ''), 'at': 'approve'})
            return []
        return []
