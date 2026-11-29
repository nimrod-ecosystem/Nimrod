"""pull_research.py - THE SITE'S RESEARCH PACKS, TAKEN FROM THE PUBLIC RESEARCH REPO (nimrod-research; Code note HG 5).

    py -3.13 web/tools/pull_research.py ../nimrod-research           show what would change
    py -3.13 web/tools/pull_research.py ../nimrod-research --write   change web/client/research

From now on the research repo is where a fact or quote is checked and kept; the site takes a copy at a known commit.
Argued against the other two ways:
  * the page fetching packs from GitHub at run time: a bedside Pi may be offline, a page must not call a third party
    for its content, and a push there would change every screen at once with no check on the site's side;
  * a git submodule: GitHub Desktop and Render both handle them awkwardly, and the site's suites read plain files.
A copy is plain files, works offline, and goes through the site's own checks and deploy like any other change.

MERGED BY ID, so nothing disappears from a screen: an item in both takes the research repo's version (with its licence,
credit and dates); an item only in the research repo is added; an item only on the site stays (the words packs until each
word is checked, and two quotes over the research repo's length limit) and is reported. index.json records the commit
taken (`research_commit`). The clone must be clean, so the commit named is what was copied.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

SITE = Path(__file__).resolve().parents[1] / 'client' / 'research'


def merged(site_pack: dict | None, repo_pack: dict) -> tuple[dict, dict]:
    """(the pack to write, {'replaced','added','kept'} counts). PURE."""
    if not site_pack:
        return repo_pack, {'replaced': 0, 'added': len(repo_pack.get('items', [])), 'kept': 0}
    theirs = {it['id']: it for it in repo_pack.get('items', [])}
    out, n = [], {'replaced': 0, 'added': 0, 'kept': 0}
    for it in site_pack.get('items', []):
        if it.get('id') in theirs:
            out.append(theirs.pop(it['id']))
            n['replaced'] += 1
        else:
            out.append(it)
            n['kept'] += 1
    out += theirs.values()
    n['added'] = len(theirs)
    head = {k: v for k, v in site_pack.items() if k not in ('items', 'from')}
    return {**head, 'items': out}, n


def commit_of(repo: Path) -> str:
    def git(*a):
        return subprocess.run(['git', '-C', str(repo), *a], capture_output=True, text=True, check=True).stdout.strip()
    if git('status', '--porcelain', '--', 'packs'):
        raise SystemExit(f'{repo}: packs/ has uncommitted changes; commit them first, so the copy names a real commit.')
    return git('rev-parse', 'HEAD')


def pull(repo: Path, site: Path = SITE, write: bool = False) -> list[str]:
    sha = commit_of(repo)
    said = [f'research repo at {sha[:12]}']
    names = []
    for f in sorted((repo / 'packs').glob('*.json')):
        mine = site / f.name
        site_pack = json.loads(mine.read_text(encoding='utf-8')) if mine.exists() else None
        pack, n = merged(site_pack, json.loads(f.read_text(encoding='utf-8')))
        said.append(f'{f.name}: {n["replaced"]} replaced, {n["added"]} added, {n["kept"]} kept from the site')
        names.append(f.name)
        if write:
            mine.write_text(json.dumps(pack, indent=1, ensure_ascii=False) + '\n', encoding='utf-8', newline='\n')
    ix_path = site / 'index.json'
    ix = json.loads(ix_path.read_text(encoding='utf-8'))
    packs = list(ix.get('packs', []))
    packs += [n for n in names if n not in packs]
    ix = {**ix, 'packs': packs, 'research_commit': sha}
    if write:
        ix_path.write_text(json.dumps(ix, indent=1, ensure_ascii=False) + '\n', encoding='utf-8', newline='\n')
    said.append('written' if write else 'nothing written (add --write)')
    return said


def main(argv=None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    repo = Path(next((a for a in argv if not a.startswith('--')), Path(__file__).resolve().parents[3] / 'nimrod-research'))
    for line in pull(repo, write='--write' in argv):
        print(line)
    return 0


if __name__ == '__main__':
    sys.exit(main())
