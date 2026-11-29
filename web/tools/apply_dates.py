"""apply_dates.py - write reviewed dates into the research packs (notes GZ, HC 2, GX).

The device team's Kiwix run (team/kiwix_dates.py) proposes a `when` for research items and a second device checks it.
Those results wait for a person's review (chat's, then Mike's) before anything is written: a date shown on the Timeline
and on Did you know is a claim, and the run itself said most of its first proposals were wrong until the rules were
tightened. This writes ONLY what the review approved.

WHAT IT WRITES, PER APPROVED ITEM:
  * `when`, exactly as the run found it (checked against the pack schema's own pattern first);
  * the article it came from, added to the item's `sources` (title, publisher, licence, url), so the credit line shows
    with the date: Simple English Wikipedia is CC BY-SA 4.0, which asks for it. Not added twice.

WHAT IT NEVER DOES:
  * write a result that is not `confirmed` (disputed, held and empty are never written, whatever the list says);
  * write an id the review did not name (`--approve id,id` or `--approved-file`, one id a line; `#` starts a comment);
  * replace a `when` an item already has;
  * reformat a pack: it first checks that reading and writing the file gives back the same bytes, and refuses that pack
    if not, rather than rewrite it in a new shape.

Without --write it only says what it would do. From the repo root:
  py -3.13 web/tools/apply_dates.py <results.json> --approved-file approved.txt            (look)
  py -3.13 web/tools/apply_dates.py <results.json> --approved-file approved.txt --write    (do it)
Then run web/tools/research_check.py on the packs it names.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
PACKS = HERE.parent / 'client' / 'research'
SCHEMA = HERE / 'research_pack.schema.json'


def when_pattern() -> re.Pattern:
    s = json.loads(SCHEMA.read_text(encoding='utf-8'))
    return re.compile(s['$defs']['item']['properties']['when']['properties']['from']['pattern'])


def approved_ids(approve: str | None, path: str | None) -> set[str]:
    ids = set()
    if approve:
        ids |= {x.strip() for x in approve.split(',') if x.strip()}
    if path:
        for line in Path(path).read_text(encoding='utf-8').splitlines():
            line = line.split('#', 1)[0].strip()
            if line:
                ids.add(line)
    return ids


def dump_like(obj, original: str) -> str | None:
    """The JSON text in the original file's own shape, or None when that shape cannot be reproduced exactly."""
    m = re.search(r'\n( +)"', original)
    indent = len(m.group(1)) if m else None
    for ascii_ in (False, True):
        text = json.dumps(json.loads(original), indent=indent, ensure_ascii=ascii_) + ('\n' if original.endswith('\n') else '')
        if text == original:
            return json.dumps(obj, indent=indent, ensure_ascii=ascii_) + ('\n' if original.endswith('\n') else '')
    return None


def plan(results: list[dict], ids: set[str], packs_dir: Path = PACKS) -> dict:
    """{pack file: [(item id, when, source)]} to write, and the reasons for what is not. Reads only."""
    pat = when_pattern()
    by_id = {r.get('id'): r for r in results}
    where = {}
    for f in sorted(packs_dir.glob('*.json')):
        try:
            d = json.loads(f.read_text(encoding='utf-8'))
        except (OSError, ValueError):
            continue
        for it in d.get('items', []) if isinstance(d, dict) else []:
            where.setdefault(it.get('id'), f)
    todo, skipped = {}, []
    for i in sorted(ids):
        r = by_id.get(i)
        if not r:
            skipped.append((i, 'not in the results')); continue
        if r.get('status') != 'confirmed':
            skipped.append((i, f"status {r.get('status')}, not confirmed")); continue
        w = r.get('when') or {}
        if not pat.match(str(w.get('from', ''))) or not pat.match(str(w.get('to', w.get('from', '')))):
            skipped.append((i, 'the date does not match the schema')); continue
        pack = where.get(i)
        if pack is None:
            skipped.append((i, 'in no pack')); continue
        todo.setdefault(pack, []).append((i, w, r.get('source') or {}))
    return {'todo': todo, 'skipped': skipped}


def apply(todo: dict, write: bool) -> list[str]:
    lines = []
    for pack, rows in todo.items():
        original = pack.read_text(encoding='utf-8')
        data = json.loads(original)
        items = {it.get('id'): it for it in data.get('items', [])}
        changed = 0
        for i, w, src in rows:
            it = items.get(i)
            if it is None:
                lines.append(f'  {i}: not in {pack.name}'); continue
            if it.get('when'):
                lines.append(f'  {i}: already has a date, left as it is'); continue
            it['when'] = {k: w[k] for k in ('from', 'to', 'precision', 'about', 'note') if k in w}
            credit = {k: src[k] for k in ('url', 'title', 'publisher', 'licence') if src.get(k)}
            if credit.get('url') and not any(s.get('url') == credit['url'] for s in it.get('sources') or []):
                it.setdefault('sources', []).append(credit)
            changed += 1
            lines.append(f'  {i}: when {w.get("from")}{"" if w.get("to") in (None, w.get("from")) else " to " + w.get("to")}'
                         f' ({w.get("precision")}), from {credit.get("title", "?")}')
        if not changed:
            continue
        text = dump_like(data, original)
        if text is None:
            lines.append(f'{pack.name}: REFUSED, its formatting cannot be kept exactly; nothing written to it')
            continue
        if write:
            pack.write_text(text, encoding='utf-8', newline='\n')
        lines.append(f'{pack.name}: {changed} dated{"" if write else " (not written: add --write)"}')
    return lines


def main(argv=None):
    ap = argparse.ArgumentParser(description='Write reviewed dates into the research packs.')
    ap.add_argument('results', help='the team run results file (team_run_kiwix_dates_*.json)')
    ap.add_argument('--approve', default=None, help='approved item ids, comma separated')
    ap.add_argument('--approved-file', default=None, help='approved item ids, one a line')
    ap.add_argument('--write', action='store_true')
    a = ap.parse_args(argv)
    ids = approved_ids(a.approve, a.approved_file)
    if not ids:
        print('No ids approved: name them with --approve or --approved-file. Nothing is written without a review.')
        return 1
    doc = json.loads(Path(a.results).read_text(encoding='utf-8'))
    p = plan(doc.get('results', doc) if isinstance(doc, dict) else doc, ids)
    for i, why in p['skipped']:
        print(f'skipped {i}: {why}')
    for line in apply(p['todo'], a.write):
        print(line)
    return 0


if __name__ == '__main__':
    sys.exit(main())
