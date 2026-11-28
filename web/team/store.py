"""store.py - THE DEVICE TEAM'S MEMORY: capability cards, one job table, and the batons (note GX, rows 2.312 and 2.330).

Mike, 2026-11-27: "start small and Code can keep building on it as we work on other things." And the frame: "there
shouldn't really be a distinction between site modules, AI, devices, 3d prints, real world objects, or users. They're
all just different modules that interact with each other in different combinations."

This is version 1's first step: the data and its rules, with no network. The coordinator (next step) wraps it in a
small HTTP service run by the Nimrod Helper; workers on other machines talk to that. Standard library only (sqlite3),
like the speech program, so it runs on a Pi as well as on Windows.

WHAT IS HERE
  * CARDS. Each device has FACTS it reports about itself (memory, free disk, temperature, on a charger, idle or busy)
    and CAPS that only the coordinator sets (which kinds of job, the largest size). A new device starts with no kinds
    at all: it can do nothing until a person allows a kind. Mike: a device should not "take on more than they can do
    correctly", so a cap is never raised here by itself; `ready_for_more` only SAYS a device has earned it.
  * THE JOB TABLE. A job has a kind, an urgency (now, today, whenever), a size, a budget, a payload, a lease, a
    result with its sources, and a status: open -> leased -> done -> confirmed (or disputed). This is BOINC's pattern
    (work units, a deadline, then reissue). A job whose result must be checked (Mike's ruling, row 2.330: a small
    model's work counts only when a second device or a source check confirms it) stays `done` until a DIFFERENT
    device checks it.
  * THE PING (note HB 2): `best_workers(job)` orders the devices that may take a job, so the coordinator tells the
    best one instead of every worker asking over and over.
  * THE BATONS (register 248): one token per scarce thing (a graphics card, Claude credits, a microphone), held by one
    job at a time, given by urgency then age, and taken back when its holder goes quiet past its timeout.
  * RUN RULES per device, each a setting (RULE_DEFAULTS): only when idle, only on a charger, only at night, stop
    when hot, and whether a person's private data may be touched there at all.

Every fixed number is in DEFAULTS or RULE_DEFAULTS with its argument (Rule 1).
"""
from __future__ import annotations

import json
import sqlite3
import time
import uuid

URGENCIES = ('now', 'today', 'whenever')            # most urgent first
# `empty`: the job found nothing (no date in any article): nothing to check, and no mark against the device either way.
# `held`: the check could neither confirm nor dispute it (a date found only in an article, kiwix_dates.py): a person or a
# model decides. Both found by the first real run (2026-11-28): counting them as "disputed" put 269 marks against two
# workers whose only fault was finding nothing.
STATUSES = ('open', 'leased', 'done', 'confirmed', 'disputed', 'failed', 'empty', 'held')

DEFAULTS = {
    # A claimed job goes back on the pile when its device has not been heard from for this long. Ten minutes, argued:
    # a worker renews it with a heartbeat every minute or so, so ten misses is a device that is gone (asleep, unplugged,
    # crashed), not a slow one; shorter re-issues long Kiwix reads that are still going; longer leaves a job stuck
    # for an evening. Each job may carry its own lease.
    'lease_s': 600,
    # A job re-issued this many times is marked failed instead of going round for ever (BOINC's "max error results").
    'max_attempts': 3,
    # How many confirmed jobs of one kind before `ready_for_more` says a device may be trusted with a larger size. Ten,
    # argued: one or two can be luck; ten is a small record a person can look over. It only SAYS so; a person decides.
    'ready_after': 10,
    # A baton held past this without being released or renewed is taken back. Fifteen minutes: longer than any one
    # step of a job should hold a graphics card or a microphone without saying it is still alive.
    'baton_timeout_s': 900,
}

RULE_DEFAULTS = {
    # Only take a job while the device says it is idle (nobody using it). ON: a worker that slows down a person's own
    # screen is the failure this whole team must not cause.
    'only_idle': True,
    # Only while on a charger. OFF by default for computers and Pis (always plugged in); a phone's card sets it ON
    # (see `default_rules`): a phone working on its battery is a phone that dies before morning.
    'only_charging': False,
    # Only between these local hours (start, end). OFF (None) by default: idle already keeps a worker out of the way,
    # and night-only would halve what an always-on Pi can do. A phone or a noisy desktop may want it.
    'only_night': None,
    # Stop when hotter than this many degrees Celsius. 80, argued: a Raspberry Pi starts slowing itself at 80 to 85 C
    # (its firmware's soft limit); a desktop processor runs hotter, so its card may raise it. None turns it off.
    'stop_hot_c': 80,
    # May a job that touches a person's private data (a job marked `private`) run here? OFF everywhere until a person
    # allows it on that device.
    'private_data': False,
}


def default_rules(kind: str = '') -> dict:
    """The run rules a new device of this kind starts with."""
    r = dict(RULE_DEFAULTS)
    if kind == 'phone':
        r['only_charging'] = True
    return r


def _j(v):
    return json.dumps(v if v is not None else {}, sort_keys=True)


def _l(s, fallback=None):
    try:
        return json.loads(s) if s else (fallback if fallback is not None else {})
    except (TypeError, ValueError):
        return fallback if fallback is not None else {}


class TeamStore:
    """The cards, the jobs and the batons, in one SQLite file (':memory:' for the tests).

    `now()` is seconds since the epoch; `local_hour()` is this coordinator's local hour (0-23). Both are injectable so
    the suite can move time.
    """

    def __init__(self, path: str = ':memory:', *, now=time.time, local_hour=None, settings: dict | None = None):
        # One connection, shared by the coordinator's threads under its own lock (coordinator.py), hence not thread-bound.
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.now = now
        self.local_hour = local_hour or (lambda: time.localtime(self.now()).tm_hour)
        self.cfg = {**DEFAULTS, **(settings or {})}
        self.db.executescript('''
            CREATE TABLE IF NOT EXISTS devices (
              id TEXT PRIMARY KEY, name TEXT, kind TEXT, facts TEXT, caps TEXT, rules TEXT,
              seen_at REAL, record TEXT);
            CREATE TABLE IF NOT EXISTS jobs (
              id TEXT PRIMARY KEY, kind TEXT, urgency TEXT, size INTEGER, budget TEXT, payload TEXT,
              needs_check INTEGER, private INTEGER, status TEXT, holder TEXT, lease_s REAL, lease_until REAL,
              attempts INTEGER, result TEXT, sources TEXT, done_by TEXT, checked_by TEXT, created_at REAL, updated_at REAL);
            CREATE TABLE IF NOT EXISTS batons (
              name TEXT PRIMARY KEY, holder_job TEXT, until REAL, timeout_s REAL);
            CREATE TABLE IF NOT EXISTS baton_wait (
              name TEXT, job TEXT, urgency TEXT, asked_at REAL, PRIMARY KEY (name, job));
        ''')
        self.db.commit()

    def close(self):
        self.db.close()

    # ---- cards ---------------------------------------------------------------------------------------------------

    def add_device(self, device_id: str, name: str = '', kind: str = '', rules: dict | None = None) -> dict:
        """A device joins with no kinds allowed (it can do nothing until a person allows one)."""
        r = {**default_rules(kind), **(rules or {})}
        self.db.execute('INSERT OR IGNORE INTO devices VALUES (?,?,?,?,?,?,?,?)',
                        (device_id, name or device_id, kind, _j({}), _j({'kinds': {}}), _j(r), None, _j({})))
        self.db.commit()
        return self.device(device_id)

    def device(self, device_id: str) -> dict | None:
        row = self.db.execute('SELECT * FROM devices WHERE id=?', (device_id,)).fetchone()
        if not row:
            return None
        return {'id': row['id'], 'name': row['name'], 'kind': row['kind'], 'facts': _l(row['facts']),
                'caps': _l(row['caps'], {'kinds': {}}), 'rules': _l(row['rules']), 'seen_at': row['seen_at'],
                'record': _l(row['record'])}

    def devices(self) -> list[dict]:
        return [self.device(r['id']) for r in self.db.execute('SELECT id FROM devices ORDER BY id')]

    def report(self, device_id: str, facts: dict) -> dict:
        """A device says what it is like now (memory, disk, temperature, charging, idle). Also its heartbeat."""
        d = self.device(device_id)
        if not d:
            raise KeyError(device_id)
        merged = {**d['facts'], **(facts or {})}
        self.db.execute('UPDATE devices SET facts=?, seen_at=? WHERE id=?', (_j(merged), self.now(), device_id))
        self.db.commit()
        return self.device(device_id)

    def allow(self, device_id: str, kind: str, largest: int = 1) -> dict:
        """THE COORDINATOR'S CALL: this device may take jobs of `kind` up to `largest`. 0 takes the kind away."""
        d = self.device(device_id)
        if not d:
            raise KeyError(device_id)
        kinds = dict(d['caps'].get('kinds') or {})
        if largest and largest > 0:
            kinds[kind] = int(largest)
        else:
            kinds.pop(kind, None)
        self.db.execute('UPDATE devices SET caps=? WHERE id=?', (_j({**d['caps'], 'kinds': kinds}), device_id))
        self.db.commit()
        return self.device(device_id)

    def set_rules(self, device_id: str, **rules) -> dict:
        d = self.device(device_id)
        if not d:
            raise KeyError(device_id)
        unknown = set(rules) - set(RULE_DEFAULTS)
        if unknown:
            raise ValueError(f'unknown rule: {sorted(unknown)}')
        self.db.execute('UPDATE devices SET rules=? WHERE id=?', (_j({**d['rules'], **rules}), device_id))
        self.db.commit()
        return self.device(device_id)

    def ready_for_more(self, device_id: str) -> list[str]:
        """The kinds this device has a record in (DEFAULTS ready_after confirmed, none disputed since). Only said."""
        d = self.device(device_id) or {'record': {}}
        out = []
        for kind, rec in sorted(d['record'].items()):
            if rec.get('confirmed', 0) >= self.cfg['ready_after'] and not rec.get('disputed_since', 0):
                out.append(kind)
        return out

    def _record(self, device_id: str, kind: str, field: str):
        d = self.device(device_id)
        if not d:
            return
        rec = dict(d['record'])
        k = dict(rec.get(kind) or {})
        k[field] = k.get(field, 0) + 1
        if field == 'disputed':
            k['disputed_since'] = k.get('disputed_since', 0) + 1
        if field == 'confirmed' and k.get('disputed_since'):
            # a run of good work after a dispute: the dispute stops counting once as many confirmations follow it
            k['since_dispute'] = k.get('since_dispute', 0) + 1
            if k['since_dispute'] >= self.cfg['ready_after']:
                k['disputed_since'] = 0
                k['since_dispute'] = 0
        rec[kind] = k
        self.db.execute('UPDATE devices SET record=? WHERE id=?', (_j(rec), device_id))

    # ---- may this device take this job now? -----------------------------------------------------------------------

    def may_take(self, device: dict, job: dict) -> tuple[bool, str]:
        """(yes, why not). The caps first, then the device's own run rules against its latest facts."""
        largest = (device['caps'].get('kinds') or {}).get(job['kind'])
        if not largest:
            return False, 'kind not allowed'
        if job['size'] > largest:
            return False, 'too big for its cap'
        r, f = device['rules'], device['facts']
        # A check job names the device whose work it checks: never that device (row 2.330).
        pl = job.get('payload') or {}
        avoid = pl.get('avoid')
        if avoid == device['id'] or (isinstance(avoid, list) and device['id'] in avoid):
            return False, 'its own work'
        # (HC 1) a flow's drafts come from different devices: one that drafted (or is drafting) this flow takes no other.
        if pl.get('flow') and pl.get('distinct') and device['id'] in self.flow_workers(pl['flow'], job['kind'], but=job['id']):
            return False, 'already drafting this one'
        if job.get('private') and not r.get('private_data'):
            return False, 'not allowed to touch private data'
        if r.get('only_idle') and f.get('idle') is False:
            return False, 'busy'
        if r.get('only_charging') and f.get('charging') is False:
            return False, 'not charging'
        night = r.get('only_night')
        if night:
            start, end = int(night[0]), int(night[1])
            h = self.local_hour()
            inside = (start <= h < end) if start < end else (h >= start or h < end)
            if not inside:
                return False, 'outside its hours'
        hot = r.get('stop_hot_c')
        if hot is not None and isinstance(f.get('temp_c'), (int, float)) and f['temp_c'] >= hot:
            return False, 'too hot'
        return True, ''

    def best_workers(self, job_id: str) -> list[str]:
        """THE PING ORDER: devices that may take this job now, best first: the longest record of confirmed work of this
        kind, then the one heard from most recently. The coordinator pings the first; no answer, the next."""
        job = self.job(job_id)
        if not job:
            return []
        ok = []
        for d in self.devices():
            yes, _ = self.may_take(d, job)
            if yes:
                conf = ((d['record'].get(job['kind']) or {}).get('confirmed', 0))
                ok.append((-conf, -(d['seen_at'] or 0), d['id']))
        return [x[2] for x in sorted(ok)]

    # ---- jobs ------------------------------------------------------------------------------------------------------

    def add_job(self, kind: str, *, urgency: str = 'whenever', size: int = 1, budget: dict | None = None,
                payload: dict | None = None, needs_check: bool = True, private: bool = False,
                lease_s: float | None = None) -> str:
        if urgency not in URGENCIES:
            raise ValueError(f'urgency must be one of {URGENCIES}')
        jid = uuid.uuid4().hex[:12]
        t = self.now()
        self.db.execute('INSERT INTO jobs VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                        (jid, kind, urgency, int(size), _j(budget), _j(payload), 1 if needs_check else 0,
                         1 if private else 0, 'open', None, float(lease_s or self.cfg['lease_s']), None, 0,
                         None, None, None, None, t, t))
        self.db.commit()
        return jid

    def job(self, job_id: str) -> dict | None:
        r = self.db.execute('SELECT * FROM jobs WHERE id=?', (job_id,)).fetchone()
        if not r:
            return None
        return {'id': r['id'], 'kind': r['kind'], 'urgency': r['urgency'], 'size': r['size'],
                'budget': _l(r['budget']), 'payload': _l(r['payload']), 'needs_check': bool(r['needs_check']),
                'private': bool(r['private']), 'status': r['status'], 'holder': r['holder'],
                'lease_until': r['lease_until'], 'attempts': r['attempts'], 'result': _l(r['result'], None),
                'sources': _l(r['sources'], []), 'done_by': r['done_by'], 'checked_by': r['checked_by'],
                'created_at': r['created_at']}

    def flow_jobs(self, flow_id: str, kind: str | None = None) -> list[dict]:
        """The jobs of one flow (flows.py), oldest first; of one kind when given."""
        pat = f'%"flow": {json.dumps(flow_id)}%'
        q = 'SELECT id FROM jobs WHERE payload LIKE ?' + (' AND kind=?' if kind else '') + ' ORDER BY created_at, id'
        return [self.job(r['id']) for r in self.db.execute(q, (pat, kind) if kind else (pat,))]

    def flow_workers(self, flow_id: str, kind: str, but: str | None = None) -> set:
        """The devices holding or having done a job of this kind in this flow (`but` that job)."""
        out = set()
        for j in self.flow_jobs(flow_id, kind):
            if j['id'] != but:
                out.update(x for x in (j['holder'], j['done_by']) if x)
        return out

    def jobs(self, status: str | None = None) -> list[dict]:
        q = 'SELECT id FROM jobs' + (' WHERE status=?' if status else '') + ' ORDER BY created_at, id'
        return [self.job(r['id']) for r in self.db.execute(q, (status,) if status else ())]

    def _order(self, jobs):
        return sorted(jobs, key=lambda j: (URGENCIES.index(j['urgency']), j['created_at'], j['id']))

    def claim(self, device_id: str, job_id: str | None = None) -> dict | None:
        """A device takes a job: the one it was pinged for, or the most urgent, oldest open one it may take."""
        self.expire()
        d = self.device(device_id)
        if not d:
            raise KeyError(device_id)
        cands = [self.job(job_id)] if job_id else self._order(self.jobs('open'))
        for j in cands:
            if not j or j['status'] != 'open':
                continue
            if self.may_take(d, j)[0]:
                lease = self.db.execute('SELECT lease_s FROM jobs WHERE id=?', (j['id'],)).fetchone()['lease_s']
                cur = self.db.execute("UPDATE jobs SET status='leased', holder=?, lease_until=?, updated_at=? "
                                      "WHERE id=? AND status='open'", (device_id, self.now() + lease, self.now(), j['id']))
                self.db.commit()
                if cur.rowcount:
                    self.report(device_id, {})
                    return self.job(j['id'])
        return None

    def heartbeat(self, device_id: str, job_id: str) -> bool:
        """The holder is still working: the lease starts again."""
        j = self.job(job_id)
        if not j or j['status'] != 'leased' or j['holder'] != device_id:
            return False
        lease = self.db.execute('SELECT lease_s FROM jobs WHERE id=?', (job_id,)).fetchone()['lease_s']
        self.db.execute('UPDATE jobs SET lease_until=?, updated_at=? WHERE id=?', (self.now() + lease, self.now(), job_id))
        self.db.commit()
        self.report(device_id, {})
        return True

    def expire(self) -> list[str]:
        """Leases that ran out go back on the pile (or fail after max_attempts). Returns the ids moved."""
        t = self.now()
        moved = []
        for r in self.db.execute("SELECT id, attempts FROM jobs WHERE status='leased' AND lease_until < ?", (t,)).fetchall():
            n = r['attempts'] + 1
            status = 'failed' if n >= self.cfg['max_attempts'] else 'open'
            self.db.execute('UPDATE jobs SET status=?, holder=NULL, lease_until=NULL, attempts=?, updated_at=? WHERE id=?',
                            (status, n, t, r['id']))
            self._release_batons_of(r['id'])
            moved.append(r['id'])
        self.db.commit()
        return moved

    def finish(self, device_id: str, job_id: str, result, sources: list | None = None, nothing: bool = False) -> dict:
        """The holder hands in its result. A job that needs a check waits for one from another device. `nothing`: the
        job found nothing to hand in (status `empty`): no check, and nothing on the device's record."""
        j = self.job(job_id)
        if not j or j['status'] != 'leased' or j['holder'] != device_id:
            raise PermissionError('only the holder of a leased job may finish it')
        status = 'empty' if nothing else ('done' if j['needs_check'] else 'confirmed')
        self.db.execute('UPDATE jobs SET status=?, holder=NULL, lease_until=NULL, result=?, sources=?, done_by=?, '
                        'updated_at=? WHERE id=?', (status, json.dumps(result), json.dumps(sources or []), device_id,
                                                     self.now(), job_id))
        if status == 'confirmed':
            self._record(device_id, j['kind'], 'confirmed')
        self._release_batons_of(job_id)
        self.db.commit()
        return self.job(job_id)

    def check(self, device_id: str, job_id: str, agrees: bool, held: bool = False) -> dict:
        """A DIFFERENT device (or a source check run there) confirms or disputes a done job (row 2.330). `held`: the
        check can do neither (status `held`, for a person or a model), and nothing goes on the worker's record."""
        j = self.job(job_id)
        if not j or j['status'] != 'done':
            raise ValueError('only a done job can be checked')
        if j['done_by'] == device_id:
            raise PermissionError('a device cannot check its own work')
        status = 'held' if held else ('confirmed' if agrees else 'disputed')
        self.db.execute('UPDATE jobs SET status=?, checked_by=?, updated_at=? WHERE id=?',
                        (status, device_id, self.now(), job_id))
        if not held:
            self._record(j['done_by'], j['kind'], 'confirmed' if agrees else 'disputed')
        self.db.commit()
        return self.job(job_id)

    # ---- batons ----------------------------------------------------------------------------------------------------

    def ask_baton(self, name: str, job_id: str, timeout_s: float | None = None) -> bool:
        """A job asks for a scarce thing. True: it holds it now. False: it waits in line (urgency, then age)."""
        self._baton_timeouts()
        j = self.job(job_id)
        if not j:
            raise KeyError(job_id)
        row = self.db.execute('SELECT * FROM batons WHERE name=?', (name,)).fetchone()
        if row and row['holder_job'] == job_id:
            return True
        if row is None or row['holder_job'] is None:
            ahead = self._waiting(name)
            if not ahead or ahead[0] == job_id:
                self._grant(name, job_id, timeout_s)
                return True
            # Free, but somebody was already waiting (should not happen: a release passes it on): they go first.
            self._pass(name)
        self.db.execute('INSERT OR IGNORE INTO baton_wait VALUES (?,?,?,?)', (name, job_id, j['urgency'], self.now()))
        self.db.commit()
        return False

    def renew_baton(self, name: str, job_id: str) -> bool:
        row = self.db.execute('SELECT * FROM batons WHERE name=?', (name,)).fetchone()
        if not row or row['holder_job'] != job_id:
            return False
        self.db.execute('UPDATE batons SET until=? WHERE name=?', (self.now() + row['timeout_s'], name))
        self.db.commit()
        return True

    def release_baton(self, name: str, job_id: str) -> str | None:
        """The holder is done with it; the next in line gets it. Returns the new holder's job id, or None."""
        row = self.db.execute('SELECT * FROM batons WHERE name=?', (name,)).fetchone()
        if not row or row['holder_job'] != job_id:
            return None
        return self._pass(name)

    def baton(self, name: str) -> dict:
        self._baton_timeouts()
        row = self.db.execute('SELECT * FROM batons WHERE name=?', (name,)).fetchone()
        return {'name': name, 'holder': row['holder_job'] if row else None, 'waiting': self._waiting(name)}

    def _waiting(self, name):
        rows = self.db.execute('SELECT job, urgency, asked_at FROM baton_wait WHERE name=?', (name,)).fetchall()
        rows = sorted(rows, key=lambda r: (URGENCIES.index(r['urgency']) if r['urgency'] in URGENCIES else 9, r['asked_at'], r['job']))
        return [r['job'] for r in rows]

    def _grant(self, name, job_id, timeout_s=None):
        t = float(timeout_s or self.cfg['baton_timeout_s'])
        self.db.execute('INSERT OR REPLACE INTO batons VALUES (?,?,?,?)', (name, job_id, self.now() + t, t))
        self.db.execute('DELETE FROM baton_wait WHERE name=? AND job=?', (name, job_id))
        self.db.commit()

    def _pass(self, name):
        nxt = self._waiting(name)
        if nxt:
            self._grant(name, nxt[0])
            return nxt[0]
        self.db.execute('UPDATE batons SET holder_job=NULL, until=NULL WHERE name=?', (name,))
        self.db.commit()
        return None

    def _baton_timeouts(self):
        for r in self.db.execute('SELECT name FROM batons WHERE holder_job IS NOT NULL AND until < ?', (self.now(),)).fetchall():
            self._pass(r['name'])

    def _release_batons_of(self, job_id):
        for r in self.db.execute('SELECT name FROM batons WHERE holder_job=?', (job_id,)).fetchall():
            self._pass(r['name'])
        self.db.execute('DELETE FROM baton_wait WHERE job=?', (job_id,))
