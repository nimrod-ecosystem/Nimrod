"""Tests for check_portal_import.py: a made-up portal download and tables, right and wrong. No real records.
Run: py -3.13 web/tools/test_check_portal_import.py"""
import io
import os
import sys
import tempfile
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check_portal_import as C  # noqa: E402

# An evening reading: 03:59 UTC on 12 November is the evening of the 11th in the Americas. The expectation is worked out
# on this computer's clock, as the checker and the site do, so the test holds in any zone.
STAMP = '20261112035900+0000'
LOCAL = datetime(2026, 11, 12, 3, 59, tzinfo=timezone.utc).astimezone()
DAY, SHOWN = LOCAL.strftime('%Y-%m-%d'), LOCAL.strftime('%m/%d/%Y')

DOC = f'''<?xml version="1.0"?>
<ClinicalDocument xmlns="urn:hl7-org:v3" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
 <title>Summary</title>
 <component><structuredBody>
  <component><section><code code="8716-3" codeSystem="2.16.840.1.113883.6.1"/>
   <text><table><tr ID="w1"><td>Weight 63.96 kg {SHOWN} 10:59 PM</td></tr><tr ID="t1"><td>Temperature 37.1 C</td></tr></table></text>
   <entry><organizer><effectiveTime value="{STAMP}"/>
    <component><observation><code code="29463-7" codeSystem="2.16.840.1.113883.6.1" displayName="Body weight"/>
     <text><reference value="#w1"/></text><effectiveTime value="{STAMP}"/><value xsi:type="PQ" value="63.957" unit="kg"/></observation></component>
    <component><observation><code code="8310-5" codeSystem="2.16.840.1.113883.6.1"><originalText>Body temperature<reference value="#x"/></originalText></code>
     <text><reference value="#t1"/></text><effectiveTime value="20260301"/><value xsi:type="PQ" value="37.11" unit="Cel"/>
     <referenceRange><observationRange><value xsi:type="IVL_PQ"><low value="36" unit="Cel"/><high value="38" unit="Cel"/></value></observationRange></referenceRange>
    </observation></component>
   </organizer></entry>
  </section></component>
  <component><section><code code="46240-8" codeSystem="2.16.840.1.113883.6.1"/>
   <entry><encounter><code displayName="Office Visit"/><effectiveTime><low value="20260301"/></effectiveTime>
    <participant><participantRole><playingEntity><name>Clinic A</name></playingEntity></participantRole></participant></encounter></entry>
  </section></component>
  <component><section><code code="11450-4" codeSystem="2.16.840.1.113883.6.1"/>
   <entry><act><entryRelationship><observation><code code="55607006"/><effectiveTime><low value="20200105"/></effectiveTime>
    <value xsi:type="CD" displayName="Seasonal allergies"/></observation></entryRelationship></act></entry>
  </section></component>
  <component><section><code code="10160-0" codeSystem="2.16.840.1.113883.6.1"/>
   <entry><substanceAdministration><effectiveTime xsi:type="IVL_TS"><low value="20260101"/><high value="20260201"/></effectiveTime>
    <consumable><manufacturedProduct><manufacturedMaterial><code displayName="Vitamin D 1000 unit tablet"/></manufacturedMaterial></manufacturedProduct></consumable>
   </substanceAdministration></entry>
  </section></component>
 </structuredBody></component>
</ClinicalDocument>'''

HEAD_R = 'date,test,value,unit,low,high,note,source\n'
GOOD_R = [f'{DAY},Body weight,63.957,kg,,,Vital signs,portal download', '2026-03-01,Body temperature,37.11,Cel,36,38,Vital signs,portal download']
GOOD_T = ['date,kind,title,detail,source,until', '2020-01-05,problem,Seasonal allergies,,portal download,',
          '2026-01-01,medicine,Vitamin D 1000 unit tablet,,portal download,2026-02-01',
          '2026-03-01,visit,Office Visit,Clinic A,portal download,']


def run(results, timeline=GOOD_T, doc=DOC):
    return C.check(make(results, timeline, doc))


def make(results, timeline=GOOD_T, doc=DOC):
    d = tempfile.mkdtemp()
    x = os.path.join(d, 'IHE_XDM', 'P')
    os.makedirs(x)
    with io.open(os.path.join(x, 'DOC0001.XML'), 'w', encoding='utf-8') as f:
        f.write(doc)
    with io.open(os.path.join(x, 'METADATA.XML'), 'w', encoding='utf-8') as f:
        f.write('<?xml version="1.0"?><Metadata/>')
    with io.open(os.path.join(d, 'results.csv'), 'w', encoding='utf-8') as f:
        f.write(HEAD_R + '\n'.join(results) + '\n')
    with io.open(os.path.join(d, 'timeline.csv'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(timeline) + '\n')
    return d


fails = 0


def check(name, cond):
    global fails
    print(('PASS ' if cond else 'FAIL ') + name)
    fails += not cond


ok, rep, counts = run(GOOD_R)
check('right tables pass every part', ok is True and counts['results'] == 2 and counts['docs'] == 1)
check('the rounded display (37.1 for 37.11) is noted, not failed', any('shown rounded' in l for l in rep))
check('an HL7 stamp is the day on this clock', C.day(STAMP) == DAY and C.day('20260301') == '2026-03-01' and C.day('2026') == '')

utc = STAMP[:4] + '-' + STAMP[4:6] + '-' + STAMP[6:8]
ok, rep, _ = run([GOOD_R[0].replace(DAY, utc), GOOD_R[1]])
check('*** an evening reading dated by its UTC day fails (when the two days differ here) ***', ok is (utc == DAY))

ok, rep, _ = run([GOOD_R[0].replace('63.957', '63.95'), GOOD_R[1]])
check('a changed value fails parts 1 and 2', ok is False and any('## 1.' in l and 'FAIL' in l for l in rep) and any('## 2.' in l and 'FAIL' in l for l in rep))

ok, rep, _ = run([GOOD_R[0], GOOD_R[1].replace(',36,38,', ',35,38,')])
check('a wrong normal range fails', ok is False and any('range differs' in l for l in rep))

ok, rep, _ = run([GOOD_R[0]])
check('a missing row fails part 2', ok is False and any('not in the file' in l for l in rep))

ok, rep, _ = run(GOOD_R + [GOOD_R[0]])
check('a row twice fails part 2', ok is False and any('twice' in l for l in rep))

ok, rep, _ = run(GOOD_R, doc=DOC.replace('Weight 63.96 kg', 'Weight 71 kg'))
check('a coded value that is not the shown one fails part 3', ok is False and any('## 3.' in l and 'FAIL' in l for l in rep))

ok, rep, _ = run(GOOD_R, timeline=[GOOD_T[0], GOOD_T[1].replace('2020-01-05', '2021-01-05'), GOOD_T[2], GOOD_T[3]])
check('a problem at the wrong date fails', ok is False and any('earliest in the documents' in l for l in rep))

ok, rep, _ = run(GOOD_R, timeline=[GOOD_T[0], GOOD_T[1], GOOD_T[2].replace(',2026-02-01', ','), GOOD_T[3]])
check('a medicine with no end fails', ok is False and any('## 6.' in l and 'FAIL' in l for l in rep))
ok, rep, _ = run(GOOD_R, timeline=['date,kind,title,detail,source', '2020-01-05,problem,Seasonal allergies,,portal download',
                                   '2026-01-01,medicine,Vitamin D 1000 unit tablet,until 2026-02-01,portal download',
                                   '2026-03-01,visit,Office Visit,Clinic A,portal download'])
check('*** a timeline in the old shape (the end only in words, so drawn as a dot) fails part 6 until rebuilt ***',
      ok is False and any('## 6.' in l and 'FAIL' in l for l in rep))

ok, rep, _ = run(GOOD_R, timeline=GOOD_T[:3])
check('a visit left off the timeline fails part 7', ok is False and any('encounter not on the timeline' in l for l in rep))

ok, rep, _ = run(GOOD_R + ['2026-03-02,Steps,5000,,,,typed in,me'])
check('rows from another source are left alone, and counted', ok is True and any('1 result rows from other sources' in l for l in rep))

# ---- row 2.637: medicines named only by a reference to the displayed table, and the discharge section ----
REF_MEDS = f'''
  <component><section><code code="10183-2" codeSystem="2.16.840.1.113883.6.1"/>
   <text><table><tr><td ID="r1"><content>Madeup</content><content>drops</content></td></tr></table></text>
   <entry><substanceAdministration><effectiveTime xsi:type="IVL_TS"><low value="20250601"/></effectiveTime>
    <consumable><manufacturedProduct><manufacturedMaterial><code code="1"><originalText><reference value="#r1"/></originalText></code></manufacturedMaterial></manufacturedProduct></consumable>
   </substanceAdministration></entry>
   %s
  </section></component>
 </structuredBody>'''
NO_NAME = '''<entry><substanceAdministration><effectiveTime xsi:type="IVL_TS"><low value="20250701"/></effectiveTime>
    <consumable><manufacturedProduct><manufacturedMaterial><code code="2"><originalText><reference value="#gone"/></originalText></code></manufacturedMaterial></manufacturedProduct></consumable>
   </substanceAdministration></entry>'''
ref_doc = DOC.replace('\n </structuredBody>', REF_MEDS % '')
ok, rep, _ = run(GOOD_R, doc=ref_doc)
check('*** a discharge medicine named only by its table cell, left off the timeline, fails part 7 (it passed before) ***',
      ok is False and any('medicine not on the timeline: madeup drops' in l for l in rep))
ok, rep, _ = run(GOOD_R, timeline=GOOD_T[:2] + ['2025-06-01,medicine,Madeup drops,,portal download,'] + GOOD_T[2:], doc=ref_doc)
check('...and on the timeline, named the way the cell shows it, it passes; part 8 passes', ok is True
      and any('## 8.' in l and 'PASS' in l for l in rep))
ok, rep, _ = run(GOOD_R, timeline=GOOD_T[:2] + ['2025-06-01,medicine,Madeup drops,,portal download,'] + GOOD_T[2:],
                 doc=DOC.replace('\n </structuredBody>', REF_MEDS % NO_NAME))
check('*** an entry holding a medicine with no name anywhere fails part 8: a drop is never silent ***',
      ok is False and any('## 8.' in l and 'FAIL' in l for l in rep) and any('1 medicine entries have no name' in l for l in rep))

d = tempfile.mkdtemp()
check('no files: not run, exit 2', C.check(d)[0] is None and C.main([d]) == 2)
check('no files, --stamp: no stamp written', C.main([d, '--stamp']) == 2 and not os.path.exists(os.path.join(d, C.STAMP_FILE)))

# ---- the stamp (inbox JY 3: marked unchecked where it is shown until a rebuild passes) ----
import hashlib, json
import contextlib
g = make(GOOD_R)
with contextlib.redirect_stdout(io.StringIO()):
    code = C.main([g])
check('without --stamp nothing is written beside the tables', code == 0 and not os.path.exists(os.path.join(g, C.STAMP_FILE)))
with contextlib.redirect_stdout(io.StringIO()):
    code = C.main([g, '--stamp'])
st = json.load(open(os.path.join(g, C.STAMP_FILE), encoding='utf-8'))
sha = lambda n: hashlib.sha256(open(os.path.join(g, n), 'rb').read()).hexdigest()
check('*** --stamp writes pass, when, and each table\'s SHA-256 as it was checked ***', code == 0 and st['ok'] is True
      and st['tables'] == {'results.csv': sha('results.csv'), 'timeline.csv': sha('timeline.csv')} and st['checked'].endswith('Z'))
b = make([GOOD_R[0]])
with contextlib.redirect_stdout(io.StringIO()):
    code = C.main([b, '--stamp'])
check('a failed check is stamped as failed (the site says so)', code == 1 and json.load(open(os.path.join(b, C.STAMP_FILE), encoding='utf-8'))['ok'] is False)
check('the stamp\'s shape', C.stamp_record(True, {'results.csv': 'ab'}, when=datetime(2026, 12, 16, 20, 5, tzinfo=timezone.utc))
      == {'by': 'check_portal_import.py', 'checked': '2026-12-16T20:05:00Z', 'ok': True, 'tables': {'results.csv': 'ab'}})
real_check = C.check
def touching(folder, download=None):
    out = real_check(folder, download)
    with io.open(os.path.join(folder, 'results.csv'), 'a', encoding='utf-8') as f:
        f.write('2026-03-03,Steps,1,,,,typed in,me\n')
    return out
C.check = touching
r = make(GOOD_R)
with contextlib.redirect_stdout(io.StringIO()) as out:
    C.main([r, '--stamp'])
C.check = real_check
check('a table rewritten while it was being checked is not stamped', not os.path.exists(os.path.join(r, C.STAMP_FILE)) and 'not written' in out.getvalue())

print(f'{"all passed" if not fails else f"{fails} failed"}')
sys.exit(1 if fails else 0)
