"""pull_research.py - THE SITE'S RESEARCH PACKS, TAKEN FROM THE PUBLIC RESEARCH REPO (nimrod-research; Code note HG 5).

    py -3.13 web/tools/pull_research.py ../nimrod-research           show what would change
    py -3.13 web/tools/pull_research.py ../nimrod-research --write   change web/client/research

From now on the research repo is where a fact or quote is checked and kept; the site takes a copy at a known commit.
Argued against the other two ways:
  * the page fetching packs from GitHub at run time: a bedside Pi may be offline, a page must not call a third party
    for its content, and a push there would change every screen at once with no check on the site's side;
  * a git submodule: GitHub Desktop and Render both handle them awkwardly, and the site's suites read plain files.
A copy is plain files, works offline, and goes through the site's own checks and deploy like any other change.

MERGED BY ID, THEN FIELD BY FIELD, so nothing disappears from a screen. An item only in the research repo is added; one only on
the site stays and is counted. For an item in both, each field is compared with the copy the site took LAST TIME (the research
repo at index.json's `research_commit`), which says who changed it since:
  * only the research repo changed it: its version is taken (a correction arrives);
  * only the site changed it, added it, or took it out: the site's stays (dates and places were added on the site first);
  * both changed it, or there is no last time to compare with: the run STOPS and names it. `--take-research` takes its version.
A field only the site has is kept whatever is asked. A run that would drop an item, a field, or an entry of a list (a source)
stops before anything is written: until 2026-12-29 an item in both was swapped whole, and one run took 247 places and 126 dates
off the site's copy. index.json records the commit taken. The clone must be clean, and not older than the commit the site has.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

SITE = Path(__file__).resolve().parents[1] / 'client' / 'research'


GONE = object()      # "not there", which is not the same as empty


def merged_item(site: dict, repo: dict, base: dict | None) -> tuple[dict, list[str]]:
    """(the item to write, the fields both sides changed). PURE. A field in the list holds the SITE's version."""
    out, clash = dict(site), []
    for k in [*site, *(k for k in repo if k not in site)]:
        a, b = site.get(k, GONE), repo.get(k, GONE)
        if a == b or b is GONE:
            continue
        old = base.get(k, GONE) if base else GONE
        if base and b == old:
            continue                          # the research repo did not touch it: the site's change (or its taking out) stays
        if a is GONE and old is GONE or base and a == old:
            out[k] = b
        else:
            clash.append(k)
    return out, clash


def merged(site_pack: dict | None, repo_pack: dict, base_pack: dict | None = None, take: bool = False) -> tuple[dict, dict]:
    """(the pack to write, {'matched','added','kept' counts, 'clashes': ['id: field']}). PURE."""
    if not site_pack:
        return repo_pack, {'matched': 0, 'added': len(repo_pack.get('items', [])), 'kept': 0, 'clashes': []}
    theirs = {it['id']: it for it in repo_pack.get('items', [])}
    before = {it['id']: it for it in (base_pack or {}).get('items', [])}
    out, n = [], {'matched': 0, 'added': 0, 'kept': 0, 'clashes': []}
    for it in site_pack.get('items', []):
        if it.get('id') in theirs:
            theirs_now = theirs.pop(it['id'])
            both, clash = merged_item(it, theirs_now, before.get(it['id']))
            if take:
                both.update({k: theirs_now[k] for k in clash})
            else:
                n['clashes'] += [f"{it['id']}: {k}" for k in clash]
            out.append(both)
            n['matched'] += 1
        else:
            out.append(it)
            n['kept'] += 1
    out += theirs.values()
    n['added'] = len(theirs)
    head = {k: v for k, v in site_pack.items() if k not in ('items', 'from')}
    return {**head, 'items': out}, n


def _key(entry):
    """What an entry of a list IS: a source is its address, whatever else about it is mended."""
    return entry.get('url') or json.dumps(entry, sort_keys=True) if isinstance(entry, dict) else json.dumps(entry)


def losses(site_pack: dict | None, pack: dict) -> list[str]:
    """What the site has now that `pack` would not: items, fields, entries of a list. PURE, and it knows nothing of how the
    merge was done, so a mistake there is caught here."""
    now, gone = {it.get('id'): it for it in pack.get('items', [])}, []
    for it in (site_pack or {}).get('items', []):
        new = now.get(it.get('id'))
        if new is None:
            gone.append(f"{it.get('id')}: the whole item")
            continue
        for k, v in it.items():
            if k not in new:
                gone.append(f"{it['id']}: {k}")
            elif isinstance(v, list) and isinstance(new[k], list):
                left = {_key(e) for e in new[k]}
                gone += [f"{it['id']}: an entry of {k}" for e in v if _key(e) not in left]
    return gone


def _git(repo: Path, *a, check=True):
    return subprocess.run(['git', '-C', str(repo), *a], capture_output=True, text=True, encoding='utf-8', check=check)


def commit_of(repo: Path) -> str:
    if _git(repo, 'status', '--porcelain', '--', 'packs').stdout.strip():
        raise SystemExit(f'{repo}: packs/ has uncommitted changes; commit them first, so the copy names a real commit.')
    return _git(repo, 'rev-parse', 'HEAD').stdout.strip()


def pack_at(repo: Path, commit: str | None, name: str) -> dict | None:
    """The pack as the site took it last time, or None when it was not there then."""
    r = _git(repo, 'show', f'{commit}:packs/{name}', check=False) if commit else None
    return json.loads(r.stdout) if r and r.returncode == 0 else None


SHOWN = 12           # enough of a list to see what kind of thing it is; the count says how many


def _stop(why: str, lines: list[str], then: str):
    more = [f'  ... and {len(lines) - SHOWN} more'] if len(lines) > SHOWN else []
    raise SystemExit('\n'.join([f'STOPPED, nothing written: {why}', *(f'  {x}' for x in lines[:SHOWN]), *more, then]))


def pull(repo: Path, site: Path = SITE, write: bool = False, take: bool = False) -> list[str]:
    sha = commit_of(repo)
    ix_path = site / 'index.json'
    ix = json.loads(ix_path.read_text(encoding='utf-8'))
    last = ix.get('research_commit')
    if last and _git(repo, 'merge-base', '--is-ancestor', last, sha, check=False).returncode:
        raise SystemExit(f'STOPPED, nothing written: the site already has research commit {last[:12]}, and this copy of the research '
                         f'repo ({sha[:12]}) does not contain it. Bring the research repo up to date first.')
    said = [f'research repo at {sha[:12]}']
    names, packs_out, clashes, gone = [], [], [], []
    for f in sorted((repo / 'packs').glob('*.json')):
        mine = site / f.name
        site_pack = json.loads(mine.read_text(encoding='utf-8')) if mine.exists() else None
        pack, n = merged(site_pack, json.loads(f.read_text(encoding='utf-8')), pack_at(repo, last, f.name), take)
        said.append(f'{f.name}: {n["matched"]} in both, {n["added"]} added, {n["kept"]} only on the site')
        names.append(f.name)
        clashes += n['clashes']
        gone += losses(site_pack, pack)
        if pack != site_pack:
            packs_out.append((mine, pack))
    if clashes:
        _stop(f'the site and the research repo both have their own version of {len(clashes)} field(s).', clashes,
              'Put them right in one place, or run again with --take-research to take its version of these.')
    if gone and not take:
        _stop(f'this would take {len(gone)} thing(s) off the site.', gone,
              'If the research repo is right to have dropped them, run again with --take-research.')
    said += [f'taken off the site, as asked: {x}' for x in gone]
    packs = list(ix.get('packs', []))
    packs += [n for n in names if n not in packs]
    if write:
        for path, pack in packs_out:
            path.write_text(json.dumps(pack, indent=1, ensure_ascii=False) + '\n', encoding='utf-8', newline='\n')
        ix = {**ix, 'packs': packs, 'research_commit': sha}
        ix_path.write_text(json.dumps(ix, indent=1, ensure_ascii=False) + '\n', encoding='utf-8', newline='\n')
    said.append(f'{len(packs_out)} pack(s) ' + ('written' if write else 'would change; nothing written (add --write)'))
    return said


def main(argv=None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    repo = Path(next((a for a in argv if not a.startswith('--')), Path(__file__).resolve().parents[3] / 'nimrod-research'))
    for line in pull(repo, write='--write' in argv, take='--take-research' in argv):
        print(line)
    return 0


if __name__ == '__main__':
    sys.exit(main())
