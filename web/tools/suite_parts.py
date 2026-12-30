"""suite_parts.py: which suites each of GitHub's machines runs, evened out by how long each one took there.

    python web/tools/suite_parts.py 3 8              the names for part 3 of 8, for run_suite.py
    python web/tools/suite_parts.py --show 8         every part and its minutes
    python web/tools/suite_parts.py --learn <commit> read the times of that commit's run into suite_times.json

WHY (2026-12-30). It was every eighth name. idle_cost and talk_on_open open every module and wait on each, about 25 minutes
together, and the alphabet put both in part 5: 28 minutes, where the other seven took 5 to 10. A run is as slow as its slowest part.

NOTHING IS LEFT OUT. The suites are the files in web/client/dev, never a list, and `plan` stops if any is missing or there twice.
A suite with no time yet counts as a middling one, so a new suite needs nothing written anywhere.

THOSE TWO RUN IN SHARES (`idle_cost@2/4`, dev/catalog_share.js), since their waiting is what they test. More modules, more shares.
"""
import json
import math
import re
import statistics
import sys
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEV = HERE.parent / 'client' / 'dev'
TIMES = HERE / 'suite_times.json'
IN_SHARES = ('idle_cost', 'talk_on_open')
# About five minutes for a share: half of what an even part takes, so a share never decides how long a run is. Smaller ones
# would each pay again for opening every module's file, which takes some seconds.
SHARE_S = 300
TITLE = 'Seconds for each suite'      # web.yml writes the same words
RUNS = 'https://api.github.com/repos/nimrod-ecosystem/Nimrod/'


def found(dev=DEV):
    return sorted(f.name[:-len('_test.html')] for f in Path(dev).glob('*_test.html'))


def plan(names, times, parts):
    """[[name, ...] for each part], and the seconds of each. The longest first, each to the part with the least so far."""
    others = [s for n, s in times.items() if n not in IN_SHARES]        # those two are nothing like the rest
    middling = statistics.median(others) if others else 5
    jobs = []
    for n in names:
        s = times.get(n, middling)
        k = max(1, math.ceil(s / SHARE_S)) if n in IN_SHARES else 1
        jobs += [(s / k, n if k == 1 else f'{n}@{i}/{k}') for i in range(1, k + 1)]
    out, secs = [[] for _ in range(parts)], [0.0] * parts
    for s, n in sorted(jobs, key=lambda j: (-j[0], j[1])):
        i = secs.index(min(secs))
        out[i].append(n)
        secs[i] += s
    missing = whole(out) ^ set(names)
    if missing or sum(map(len, out)) != len(jobs):
        raise SystemExit(f'suite_parts: the parts are not every suite once: {sorted(missing)}')
    return [sorted(p) for p in out], secs


def whole(parts):
    """The suites that are all there: one in shares only when every share is, once."""
    got = {}
    for n in (n for p in parts for n in p):
        name, _, share = n.partition('@')
        got.setdefault(name, []).append(share)
    return {n for n, s in got.items() if s == [''] or
            sorted(s) == sorted(f'{i}/{len(s)}' for i in range(1, len(s) + 1))}


def learned(text):
    """{suite: seconds} from what the runs said; a suite's shares added up."""
    out = {}
    for name, s in re.findall(r'([a-z0-9_]+)(?:@\d+/\d+)?:(\d+(?:\.\d+)?)', text):
        out[name] = round(out.get(name, 0) + float(s), 1)
    return out


def learn(sha):
    def get(url):
        return json.load(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'suite_parts'}), timeout=30))
    said, run = [], set()
    for c in get(f'{RUNS}commits/{sha}/check-runs?per_page=100')['check_runs']:
        # A commit on two branches has two runs: each part once.
        if ' of ' not in c['name'] or c['conclusion'] != 'success' or c['name'] in run:
            continue
        run.add(c['name'])
        said += [a['message'] for a in get(c['output']['annotations_url']) if a.get('title') == TITLE]
    times = learned(' '.join(said))
    if set(times) != set(found()):
        raise SystemExit(f'that run timed {len(times)} suites and there are {len(found())} here, so nothing was written')
    TIMES.write_text(json.dumps(times, indent=0, sort_keys=True) + '\n', encoding='utf-8', newline='\n')
    print(f'{len(times)} suites, {sum(times.values()) / 60:.0f} minutes in all')


def main(argv):
    if len(argv) == 2 and argv[0] == '--learn':
        return learn(argv[1])
    times = json.loads(TIMES.read_text(encoding='utf-8')) if TIMES.exists() else {}
    if len(argv) == 2 and argv[0] == '--show':
        for i, (p, s) in enumerate(zip(*plan(found(), times, int(argv[1]))), 1):
            print(f'{i}: {s / 60:.1f} min, {len(p)} suites, {" ".join(n for n in p if "@" in n)}')
        return
    if len(argv) != 2 or not 1 <= int(argv[0]) <= int(argv[1]):
        raise SystemExit(__doc__)
    print(' '.join(plan(found(), times, int(argv[1]))[0][int(argv[0]) - 1]))


if __name__ == '__main__':
    main(sys.argv[1:])
