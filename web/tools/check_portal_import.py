"""check_portal_import.py -- the exact check of a portal-download import (2026-12-16).

The health folder's Data manager reads a patient-portal download (IHE_XDM/<name>/*.XML, HL7 C-CDA documents) and writes
results.csv and timeline.csv (web/client/ccda.js + health_import.js). A ruling of 2026-12-16: whenever health records are
stored or rebuilt in another shape, a second check confirms the new shape against the source. This is the first, exact
half of that check; anything a script cannot judge goes to a person or a second AI afterwards.

It is written apart from the site's reader on purpose (Python's own XML parser, its own walk of the documents), so a
mistake in the reader cannot also hide itself here. What it proves:

  results.csv (rows whose source is "portal download")
    1. TRACED: every row is an observation in a Results or Vital signs section, same day, test name, value and unit;
       its low/high are that observation's normal range (or blank where it has none).
    2. COMPLETE: every dated numeric observation in those sections is a row; no row appears twice.
    3. AS SHOWN: the observation's value appears in the table row the portal itself shows for it (the narrative element
       the entry points to), so the coded value and the displayed one agree.
  timeline.csv
    4. Every visit is an encounter of that day, with that name and place.
    5. Every problem is a problem in the documents, dated by its earliest date there.
    6. Every medicine is a medicine in the documents, from its earliest start to its latest end.
    7. COMPLETE: every dated encounter, problem and medicine is on the timeline.

Usage:  py -3.13 web/tools/check_portal_import.py <health folder> [--download DIR] [--report FILE]
  <health folder>  the folder holding results.csv and timeline.csv
  --download DIR   the download (default: the first IHE_XDM folder under the health folder)
  --report FILE    also write the report there (Markdown)
  --stamp          write import_check.json beside the tables: pass or fail, when, and each table's SHA-256, so the
                   site can say whether what it shows is the checked version (see STAMP_FILE below)
Exit 0 when every check passes, 1 when one fails, 2 when the files are not there.
Nothing is sent anywhere, and without --stamp nothing is changed.
"""
import argparse
import csv
import hashlib
import io
import json
import os
import re
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import datetime, timedelta, timezone

H = '{urn:hl7-org:v3}'
XSI_TYPE = '{http://www.w3.org/2001/XMLSchema-instance}type'
LOINC_RESULTS, LOINC_VITALS, LOINC_ENC, LOINC_PROB = '30954-2', '8716-3', '46240-8', '11450-4'
# Medications, and Hospital discharge medications (row 2.637: the reader and this check both read only the first, and
# both skipped a medicine named only in the displayed table, so the check passed while nearly every medicine was gone).
LOINC_MEDS = ('10160-0', '10183-2')
SOURCE = 'portal download'
NUMERIC = {'PQ', 'REAL', 'INT'}
STATUS_CODE = '33999-4'   # the status observation inside a problem entry
SHOW = 12                 # failures listed per check; the counts are always whole


def clean(s):
    return re.sub(r'\s+', ' ', s or '').strip()


def day(v):
    """An HL7 stamp's day on this computer's clock (as the portal shows it); no time or no zone: the day it says."""
    m = re.match(r'(\d{4})(\d{2})(\d{2})(?:(\d{2})(\d{2})?(\d{2})?(?:\.\d+)?)?(?:([+-])(\d{2})(\d{2})?)?', v or '')
    if not m:
        return ''
    y, mo, d, h, mi, s, sign, oh, om = m.groups()
    if h is None or not sign:
        return f'{y}-{mo}-{d}'
    off = (1 if sign == '+' else -1) * (int(oh) * 60 + int(om or 0))
    try:
        t = datetime(int(y), int(mo), int(d), int(h), int(mi or 0), int(s or 0), tzinfo=timezone(timedelta(minutes=off)))
    except ValueError:
        return f'{y}-{mo}-{d}'
    return t.astimezone().strftime('%Y-%m-%d')


def name_of(code, ids=None):
    """Own words, else displayName, else a translation's; last (given `ids`), the displayed element its reference names."""
    if code is None:
        return ''
    ot = code.find(H + 'originalText')
    if ot is not None:
        words = clean((ot.text or '') + ''.join(c.tail or '' for c in ot))
        if words:
            return words
    dn = clean(code.get('displayName'))
    if dn:
        return dn
    for t in code.findall(H + 'translation'):
        if clean(t.get('displayName')):
            return clean(t.get('displayName'))
    if ids is not None and ot is not None:
        ref = ot.find(H + 'reference')
        v = (ref.get('value') or '') if ref is not None else ''
        if v.startswith('#') and ids.get(v[1:]) is not None:
            return clean(' '.join(ids[v[1:]].itertext()))
    return ''


def when(el):
    if el is None:
        return ''
    t = el.find(H + 'effectiveTime')
    if t is None:
        return ''
    lo, hi = t.find(H + 'low'), t.find(H + 'high')
    return day(t.get('value')) or day(lo.get('value') if lo is not None else '') or day(hi.get('value') if hi is not None else '')


def num(s):
    try:
        f = float(str(s).strip())
        return f if str(s).strip() != '' else None
    except (TypeError, ValueError):
        return None


def num_text(v):
    """How the site writes a number it has as a number: 30 not 30.0."""
    if v is None:
        return ''
    f = float(v)
    return str(int(f)) if f.is_integer() else repr(f)


class Doc:
    def __init__(self, path):
        self.path = path
        self.root = ET.parse(path).getroot()
        self.parent = {c: p for p in self.root.iter() for c in p}
        self.ids = {}
        for e in self.root.iter():
            if e.get('ID') and e.get('ID') not in self.ids:
                self.ids[e.get('ID')] = e

    def sections(self, loinc):
        want = (loinc,) if isinstance(loinc, str) else tuple(loinc)
        for sec in self.root.iter(H + 'section'):
            c = sec.find(H + 'code')
            if c is not None and c.get('code') in want:
                yield sec

    def up(self, el, n):
        for _ in range(n):
            el = self.parent.get(el)
            if el is None:
                return None
        return el


def measures(doc):
    """Every observation with a numeric value in Results and Vital signs."""
    out = []
    for loinc in (LOINC_RESULTS, LOINC_VITALS):
        for sec in doc.sections(loinc):
            for obs in sec.iter(H + 'observation'):
                v = obs.find(H + 'value')
                if v is None or v.get(XSI_TYPE, '').split(':')[-1] not in NUMERIC:
                    continue
                if num(v.get('value')) is None:
                    continue
                org = doc.up(obs, 2)
                org = org if org is not None and org.tag == H + 'organizer' else None
                date = when(obs) or when(org)
                test = name_of(obs.find(H + 'code'))
                if not date or not test:
                    continue
                lo = hi = None
                r = obs.find(H + 'referenceRange/' + H + 'observationRange')
                if r is not None:
                    rv = r.find(H + 'value')
                    if rv is not None:
                        lo = num(rv.find(H + 'low').get('value')) if rv.find(H + 'low') is not None else None
                        hi = num(rv.find(H + 'high').get('value')) if rv.find(H + 'high') is not None else None
                    if lo is None and hi is None:
                        m = re.search(r'(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)', clean(''.join(r.find(H + 'text').itertext())) if r.find(H + 'text') is not None else '')
                        if m:
                            lo, hi = num(m[1]), num(m[2])
                ref = obs.find(H + 'text/' + H + 'reference')
                shown = None
                if ref is not None and (ref.get('value') or '').startswith('#'):
                    el = doc.ids.get(ref.get('value')[1:])
                    shown = clean(' '.join(el.itertext())) if el is not None else ''
                out.append({'date': date, 'test': test, 'value': clean(v.get('value')), 'unit': clean(v.get('unit')),
                            'low': lo, 'high': hi, 'shown': shown, 'doc': os.path.basename(doc.path)})
    return out


def encounters(doc):
    out = []
    for sec in doc.sections(LOINC_ENC):
        for enc in sec.iter(H + 'encounter'):
            d = when(enc)
            if not d:
                continue
            where = ''
            for p in enc.iter(H + 'playingEntity'):
                n = p.find(H + 'name')
                if n is not None and clean(''.join(n.itertext())):
                    where = clean(''.join(n.itertext()))
                    break
            out.append({'date': d, 'title': name_of(enc.find(H + 'code')) or 'Visit', 'where': where})
    return out


def problems(doc):
    out = []
    for sec in doc.sections(LOINC_PROB):
        for obs in sec.iter(H + 'observation'):
            c = obs.find(H + 'code')
            if c is not None and c.get('code') == STATUS_CODE:
                continue
            n = name_of(obs.find(H + 'value'))
            if n:
                out.append({'date': when(obs) or when(doc.up(obs, 2)), 'title': n})
    return out


def medicines(doc, lost=None):
    """Every medicine entry with a name. `lost` (a dict), if given, counts entries that hold a medicine but no name any
    reader could give it ('unnamed'), so a silent drop like row 2.637's shows in the report."""
    out = []
    mm = H + 'consumable/' + H + 'manufacturedProduct/' + H + 'manufacturedMaterial'
    for sec in doc.sections(LOINC_MEDS):
        for sa in sec.iter(H + 'substanceAdministration'):
            mat = sa.find(mm)
            n = name_of(mat.find(H + 'code'), doc.ids) if mat is not None else ''
            if not n and mat is not None and mat.find(H + 'name') is not None:
                n = clean(''.join(mat.find(H + 'name').itertext()))
            if not n:
                if mat is not None and lost is not None:
                    lost['unnamed'] = lost.get('unnamed', 0) + 1
                continue
            lo = hi = ''
            for t in sa.findall(H + 'effectiveTime'):
                if t.find(H + 'low') is not None or t.find(H + 'high') is not None:
                    lo = day(t.find(H + 'low').get('value')) if t.find(H + 'low') is not None else ''
                    hi = day(t.find(H + 'high').get('value')) if t.find(H + 'high') is not None else ''
                    break
            out.append({'date': lo, 'until': hi, 'title': n})
    return out


def same_num(a, b):
    """A CSV cell against a number (or None = blank)."""
    if b is None:
        return (a or '').strip() == ''
    x = num(a)
    return x is not None and abs(x - b) < 1e-9


def shown_has(shown, value):
    """-> 'same', 'rounded' (the row shows it rounded: 37.1 for 37.11) or ''. 8,657 is read as 8657."""
    if value in shown:
        return 'same'
    v = num(value)
    if v is None:
        return ''
    flat = re.sub(r'(?<=\d),(?=\d{3}\b)', '', shown)
    nums = re.findall(r'-?\d+(?:\.\d+)?', flat)
    if any(abs(float(t) - v) < 1e-9 for t in nums):
        return 'same'
    for t in nums:
        places = len(t.split('.')[1]) if '.' in t else 0
        # within half of the shown last place, so 54.25 shown as 54.3 (rounding half up) agrees, and 54.2 would too
        if float(t) != 0 and abs(v - float(t)) <= 0.5 * 10 ** -places + 1e-9:
            return 'rounded'
    return ''


def shown_day(shown):
    """The day the displayed row gives (MM/DD/YYYY, the way the portal writes it), or ''."""
    m = re.search(r'\b(\d{2})/(\d{2})/(\d{4})\b', shown or '')
    return f'{m[3]}-{m[1]}-{m[2]}' if m else ''


def read_csv(path):
    with io.open(path, encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))


def find_download(folder):
    for dp, dn, fn in os.walk(folder):
        dn[:] = [d for d in dn if not d.startswith('.')]
        if os.path.basename(dp).upper() == 'IHE_XDM':
            return dp
    return None


def xml_files(d):
    out = []
    for dp, dn, fn in os.walk(d):
        out += [os.path.join(dp, f) for f in fn if f.lower().endswith('.xml')]
    return sorted(out)


def check(folder, download=None):
    """-> (ok, lines of the report, counts)."""
    rep, fails = [], 0
    download = download or find_download(folder)
    res_p, tl_p = os.path.join(folder, 'results.csv'), os.path.join(folder, 'timeline.csv')
    if not download or not os.path.isfile(res_p) or not os.path.isfile(tl_p):
        return None, ['results.csv, timeline.csv or the download is not there.'], {}
    docs, skipped = [], 0
    for p in xml_files(download):
        try:
            d = Doc(p)
        except ET.ParseError:
            skipped += 1
            continue
        if d.root.tag != H + 'ClinicalDocument':
            skipped += 1
            continue
        docs.append(d)
    rep.append(f'Download: {len(docs)} C-CDA documents ({skipped} other files) in {download}')

    # ---- results
    src = defaultdict(list)
    for d in docs:
        for m in measures(d):
            src[(m['date'], m['test'].lower(), m['value'], m['unit'])].append(m)
    rows = [r for r in read_csv(res_p) if (r.get('source') or '') == SOURCE]
    keys = [(r['date'], r['test'].lower(), r['value'], r.get('unit', '')) for r in rows]

    def section(title, bad, total):
        nonlocal fails
        fails += len(bad)
        rep.append('')
        rep.append(f'## {title}: {"PASS" if not bad else "FAIL"} ({total - len(bad)} of {total})')
        for b in bad[:SHOW]:
            rep.append(f'- {b}')
        if len(bad) > SHOW:
            rep.append(f'- ... and {len(bad) - SHOW} more')

    bad = []
    for r, k in zip(rows, keys):
        ms = src.get(k)
        if not ms:
            bad.append(f'not in the documents: {r["date"]} {r["test"]} {r["value"]} {r.get("unit", "")}')
        elif not any(same_num(r.get('low'), m['low']) and same_num(r.get('high'), m['high']) for m in ms):
            bad.append(f'range differs: {r["date"]} {r["test"]} {r["value"]}: file {r.get("low")}-{r.get("high")}, '
                       f'documents {sorted({(m["low"], m["high"]) for m in ms}, key=str)}')
    section('1. Every result row is in the documents (day, test, value, unit, range)', bad, len(rows))

    seen, dup = set(), []
    for k in keys:
        if k in seen:
            dup.append(f'twice in the file: {k}')
        seen.add(k)
    missing = [f'in the documents, not in the file: {k[0]} {src[k][0]["test"]} {k[2]} {k[3]} ({src[k][0]["doc"]})'
               for k in sorted(src) if k not in seen]
    section('2. Every dated numeric result in the documents is a row, once', dup + missing, len(src))

    shown_total, not_shown, no_ref, rounded, no_day = 0, [], 0, 0, 0
    for k, ms in src.items():
        for m in ms:
            if m['shown'] is None:
                no_ref += 1
                continue
            shown_total += 1
            how = shown_has(m['shown'], m['value'])
            sd = shown_day(m['shown'])
            if not how:
                not_shown.append(f'{m["date"]} {m["test"]}: coded {m["value"]}, shown "{m["shown"][:80]}" ({m["doc"]})')
            elif sd and sd != m['date']:
                not_shown.append(f'{m["test"]} {m["value"]}: dated {m["date"]}, shown on {sd} ({m["doc"]})')
            else:
                rounded += how == 'rounded'
                no_day += not sd
    section('3. The coded value and day are the ones the portal shows', not_shown, shown_total)
    if rounded:
        rep.append(f'- ({rounded} are shown rounded, 37.1 for 37.11; the file keeps the coded value, which is the finer one)')
    if no_day:
        rep.append(f'- ({no_day} displayed rows give no date to compare; their values agree)')
    if no_ref:
        rep.append(f'- ({no_ref} entries point to no displayed row, so they could not be compared)')

    # ---- timeline
    tl = [r for r in read_csv(tl_p) if (r.get('source') or '') == SOURCE]
    enc = {}
    prob = defaultdict(set)
    meds = defaultdict(lambda: {'date': set(), 'until': set()})
    lost = {}
    for d in docs:
        for e in encounters(d):
            enc[(e['date'], e['title'], e['where'])] = e
        for p in problems(d):
            prob[p['title'].lower()].add(p['date'])
        for m in medicines(d, lost):
            meds[m['title'].lower()]['date'].add(m['date'])
            meds[m['title'].lower()]['until'].add(m['until'])

    bad, got_visits = [], set()
    visits = [r for r in tl if r['kind'] == 'visit']
    for r in visits:
        hit = [k for k in enc if k[0] == r['date'] and k[1] == r['title'] and (not k[2] or r['detail'].startswith(k[2]))]
        if not hit:
            bad.append(f'visit not in the documents: {r["date"]} {r["title"]} ({r["detail"][:60]})')
        got_visits.update(hit)
    section('4. Every visit is an encounter of that day, name and place', bad, len(visits))

    bad, got_prob = [], set()
    plist = [r for r in tl if r['kind'] == 'problem']
    for r in plist:
        ds = prob.get(r['title'].lower())
        first = min((x for x in (ds or ()) if x), default='')
        if not ds:
            bad.append(f'problem not in the documents: {r["title"]}')
        elif r['date'] != first:
            bad.append(f'problem dated {r["date"]}, earliest in the documents {first}: {r["title"]}')
        got_prob.add(r['title'].lower())
    section('5. Every problem is in the documents, at its earliest date', bad, len(plist))

    bad, got_meds = [], set()
    mlist = [r for r in tl if r['kind'] == 'medicine']
    for r in mlist:
        m = meds.get(r['title'].lower())
        if not m:
            bad.append(f'medicine not in the documents: {r["title"]}')
            continue
        first = min((x for x in m['date'] if x), default='')
        last = max((x for x in m['until'] if x), default='')
        # The end is the `until` column (row 2.637: a span on the timeline); a table from before it has none, and fails.
        got = (r.get('until') or '').strip()
        if r['date'] != first or got != last:
            bad.append(f'{r["title"]}: file {r["date"]} to {got or "(no end)"}, documents {first} to {last or "(no end)"}')
        got_meds.add(r['title'].lower())
    section('6. Every medicine runs from its earliest start to its latest end', bad, len(mlist))

    miss = [f'encounter not on the timeline: {k[0]} {k[1]} {k[2]}' for k in sorted(enc) if k not in got_visits]
    miss += [f'problem not on the timeline: {t}' for t, ds in sorted(prob.items()) if any(ds) and t not in got_prob]
    miss += [f'medicine not on the timeline: {t}' for t, m in sorted(meds.items()) if any(m['date']) and t not in got_meds]
    total7 = len(enc) + sum(1 for ds in prob.values() if any(ds)) + sum(1 for m in meds.values() if any(m['date']))
    section('7. Every dated encounter, problem and medicine is on the timeline', miss, total7)

    # 8 (row 2.637): what checks 6 and 7 cannot see, because neither reader could read it. An entry holding a medicine
    # with no name anywhere is a FAIL: it is data the import drops, and a drop like that once passed every check.
    # A medicine with no start date in any document cannot be placed on a timeline; it is listed, not failed.
    medicine_entries = sum(1 for d in docs for _ in medicines(d))
    unnamed = lost.get('unnamed', 0)
    fails += unnamed
    rep.append('')
    rep.append(f'## 8. Every medicine entry in the documents has a name a reader can give it: '
               f'{"PASS" if not unnamed else "FAIL"} ({medicine_entries} of {medicine_entries + unnamed})')
    if unnamed:
        rep.append(f'- {unnamed} medicine entries have no name, no displayed text and no translation')
    undated = sorted(t for t, m in meds.items() if not any(m['date']))
    if undated:
        rep.append(f'- ({len(undated)} medicines have no start date in any document, so they are not on the timeline; '
                   f'they are in the download)')

    others = [r for r in read_csv(res_p) if (r.get('source') or '') != SOURCE]
    rep.append('')
    rep.append(f'Not checked here: {len(others)} result rows from other sources (a line typed in, another import); '
               f'what a medicine\'s or problem\'s free text means (a second check by a person or an AI).')
    counts = {'results': len(rows), 'events': len(tl), 'docs': len(docs), 'fails': fails}
    return fails == 0, rep, counts


# THE STAMP (inbox JY 3: "until a rebuild passes, it is marked unchecked where it is shown"). With --stamp, the check
# writes STAMP_FILE beside the tables: the result, when, and each table's SHA-256 as it was checked. The site
# (data_hub.js importCheck) shows a table as checked only when its bytes still hash the same; a rebuild, or a row added by
# hand, makes it "changed since its check" until the next run. The hashes are taken before and after the check, so a file
# rewritten while the check read it is not stamped. Off unless asked: without --stamp nothing is written beside the tables.
STAMP_FILE = 'import_check.json'
STAMP_TABLES = ('results.csv', 'timeline.csv')


def table_hashes(folder):
    out = {}
    for name in STAMP_TABLES:
        p = os.path.join(folder, name)
        if os.path.isfile(p):
            with open(p, 'rb') as f:
                out[name] = hashlib.sha256(f.read()).hexdigest()
    return out


def stamp_record(ok, hashes, when=None):
    """The stamp's contents. PURE."""
    when = when or datetime.now(timezone.utc)
    return {'by': 'check_portal_import.py', 'checked': when.strftime('%Y-%m-%dT%H:%M:%SZ'), 'ok': bool(ok), 'tables': dict(hashes)}


def write_stamp(folder, rec):
    p = os.path.join(folder, STAMP_FILE)
    tmp = p + '.part'
    with io.open(tmp, 'w', encoding='utf-8', newline='\n') as f:
        f.write(json.dumps(rec, indent=2) + '\n')
    os.replace(tmp, p)
    return p


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('folder')
    ap.add_argument('--download')
    ap.add_argument('--report')
    ap.add_argument('--stamp', action='store_true', help=f'write {STAMP_FILE} beside the tables (the site shows it)')
    a = ap.parse_args(argv)
    before = table_hashes(a.folder)
    ok, rep, counts = check(a.folder, a.download)
    if a.stamp and ok is not None:
        if table_hashes(a.folder) == before:
            rep.append(f'Stamp: {write_stamp(a.folder, stamp_record(ok, before))}')
        else:
            rep.append('Stamp: not written, because a table changed while it was being checked; run it again.')
    head = ('# Check of the portal import: ' + ('PASS' if ok else 'FAIL' if ok is not None else 'NOT RUN'))
    text = '\n'.join([head, ''] + rep) + '\n'
    sys.stdout.write(text)
    if a.report:
        tmp = a.report + '.part'
        with io.open(tmp, 'w', encoding='utf-8', newline='\n') as f:
            f.write(text)
        os.replace(tmp, a.report)
    return 2 if ok is None else 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
