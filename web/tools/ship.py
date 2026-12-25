"""ship.py - CHECK, THEN PUSH (note HE; Mike's ruling 2026-11-28: "go to auto push with something checking it").

This replaces "Mike pushes, Code never pushes" on one condition: every check passes. Code runs it at each task boundary,
after committing; nothing here commits. What is checked is what is about to leave this computer: every commit between
origin/main and HEAD as they are when it starts, their messages and the files they change. ONLY THAT COMMIT IS PUSHED: one made
while the checks run stays here for the next push (2026-12-25: it used to push whatever was newest at the end, unchecked).

THE CHECKS, IN ORDER (the first failure stops it; nothing is pushed):
  1. PERSONAL INFORMATION: web/server/test_no_family_names.py --push over the range, the same check the pre-push hook runs
     (family names and medical-record detail, in the files AND the commit messages: messages are where exposure happened
     before). The hook runs again on the push itself.
  2. SECRETS: the added lines are searched for the shapes of keys and tokens (a private-key block, GitHub, Anthropic,
     OpenAI, AWS, Slack and Google API keys), and no file may be named like a secret (.env, *.pem, team_key.txt,
     credentials.json). A key in the repo is never fixed by a later commit: it stays in the history.
  3. SIZES: GitHub refuses a file over 100 MiB. Anything over 95 MiB fails; over 50 MiB is said.
  4. TESTS: the client suites that touch what changed (each changed suite; each suite that imports a changed client file;
     the core set: kiosk, speech, modules_catalog, screen_controls), run headless against a FRESH throwaway server with
     its own scratch database; and the Python tests beside any changed Python (web/team's unittest modules, web/tools'
     test_*.py). The full sweep (all suites, about an hour) is the nightly job, not this: argued, a push should take
     minutes, and the sweep's own sweep-only timing reds are read by a person, not by a gate.
     Then, SAID AND NEVER A REASON TO STOP (Mike, 2026-12-24: is something being built twice?): a module's own version of a
     shared part (web/server/test_one_version.py) and code newly copied from another file (find_copies.py --new).
  5. PUSH: `git push origin <the checked commit>:main`, with every sign-in window forbidden (GCM_INTERACTIVE=never), so it can never put a
     pop-up on the screen. With no stored sign-in it fails and says so; Mike signs in once (see `--help`).

A FAILURE writes a short note saying what failed and where: to the screen, and to --note FILE when given (Code passes its
private list there). Exit status 0 only when pushed (or with --dry-run, when everything would have been).

  py -3.13 web/tools/ship.py              check and push
  py -3.13 web/tools/ship.py --dry-run    check only
  py -3.13 web/tools/ship.py --note <file>

ONE SIGN-IN, ONCE: terminal git signs in through Git Credential Manager, which keeps the sign-in in Windows'
credential store. GitHub Desktop's own sign-in is a different one. To sign in once (a browser window opens; nothing
is typed into a terminal):  git credential-manager github login
"""
from __future__ import annotations

import argparse
import datetime
import os
import re
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CLIENT = ROOT / 'web' / 'client'
DEV = CLIENT / 'dev'
CORE_SUITES = ('kiosk', 'speech', 'modules_catalog', 'screen_controls')
MAX_BYTES = 95 * 1024 * 1024
WARN_BYTES = 50 * 1024 * 1024
SUITE_CAP = 40          # more than this many touched suites: the changed ones and the core set only (the sweep has the rest)

SECRET_SHAPES = [
    ('a private key', re.compile(r'-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY')),
    ('a GitHub token', re.compile(r'\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{60,}')),
    ('an Anthropic key', re.compile(r'\bsk-ant-[A-Za-z0-9_\-]{20,}')),
    ('an OpenAI key', re.compile(r'\bsk-(?:proj-)?[A-Za-z0-9]{32,}')),
    ('an AWS key', re.compile(r'\bAKIA[0-9A-Z]{16}\b')),
    ('a Slack token', re.compile(r'\bxox[abprs]-[A-Za-z0-9-]{10,}')),
    ('a Google API key', re.compile(r'\bAIza[0-9A-Za-z_\-]{35}\b')),
]
SECRET_NAMES = re.compile(r'(^|/)(\.env(\..*)?|.*\.pem|team_key\.txt|credentials\.json|id_(rsa|ed25519))$', re.I)


def git(*args, check=True, env=None) -> str:
    r = subprocess.run(['git', '-C', str(ROOT), *args], capture_output=True, text=True, encoding='utf-8', errors='replace', env=env)
    if check and r.returncode != 0:
        raise RuntimeError(f'git {" ".join(args)}: {r.stderr.strip() or r.stdout.strip()}')
    return r.stdout


def changed_files(rng: str) -> list[str]:
    return [l for l in git('diff', '--name-only', '--diff-filter=AMR', rng).splitlines() if l.strip()]


def check_secrets(rng: str, files: list[str]) -> list[str]:
    bad = [f'{f}: a file named like a secret' for f in files if SECRET_NAMES.search(f)]
    diff = git('diff', '--unified=0', '--no-color', rng)
    cur = '?'
    for line in diff.splitlines():
        if line.startswith('+++ '):
            cur = line[6:] if line.startswith('+++ b/') else line[4:]
        elif line.startswith('+') and not line.startswith('+++'):
            for what, pat in SECRET_SHAPES:
                if pat.search(line):
                    bad.append(f'{cur}: what looks like {what}')
    return bad


def check_sizes(files: list[str]) -> tuple[list[str], list[str]]:
    bad, said = [], []
    for f in files:
        p = ROOT / f
        if not p.is_file():
            continue
        n = p.stat().st_size
        if n > MAX_BYTES:
            bad.append(f'{f}: {n / 1048576:.0f} MiB (GitHub refuses over 100 MiB)')
        elif n > WARN_BYTES:
            said.append(f'{f}: {n / 1048576:.0f} MiB')
    return bad, said


# A HUB is a file most suites load (kiosk.js, modules.css): running every suite that loads it is the sweep. A changed hub
# adds the suites written down as the ones that must follow it (kiosk: kiosk, speech, screen_controls; view; the bars),
# rather than all of them.
HUB_SUITES = ('kiosk', 'speech', 'screen_controls', 'view', 'home_page', 'transport', 'bar_toggle', 'dashboard_stage4', 'module_try',
              'theme_boot')   # missed twice (2026-12-25): kiosk.js painted a second theme on every load, and nothing here looked
# Suites that must follow a file without importing it (written down after each was missed: view_test mounts the bar and
# the arrangement inside a dashboard, and sat red for two weeks because no kiosk-side change ran it).
FOLLOWS = {
    'kiosk.js': ('view', 'home_page', 'transport', 'dashboard_stage4'),
    'transport_bar.js': ('view', 'transport'), 'arrangement.js': ('view',), 'doc_merge.js': ('view',),
    'actions.js': ('speech', 'screen_controls'), 'modules_catalog.js': ('modules_catalog', 'library', 'library_page'),
}


def suites_for(files: list[str]) -> list[str]:
    """The client suites touching these files: each changed suite, each suite importing a changed client file (a hub's
    own list instead of all of its importers), and the core set."""
    names = set(CORE_SUITES)
    changed_js = set()
    for f in files:
        p = Path(f)
        if p.parts[:3] == ('web', 'client', 'dev') and p.name.endswith('_test.html'):
            names.add(p.name[:-len('_test.html')])
        elif p.parts[:2] == ('web', 'client') and p.suffix in ('.js', '.css', '.html'):
            changed_js.add(p.name)
    srcs = {}
    for t in DEV.glob('*_test.html'):
        try:
            srcs[t.name[:-len('_test.html')]] = t.read_text(encoding='utf-8', errors='ignore')
        except OSError:
            pass
    for n in changed_js:
        pat = re.compile(r"['\"/]" + re.escape(n) + r"['\"?]")
        users = {s for s, src in srcs.items() if pat.search(src)}
        names |= set(HUB_SUITES) if len(users) > SUITE_CAP else users
        names |= set(FOLLOWS.get(n, ()))
    return sorted(n for n in names if (DEV / f'{n}_test.html').exists())


def free_port() -> int:
    s = socket.socket()
    s.bind(('127.0.0.1', 0))
    p = s.getsockname()[1]
    s.close()
    return p


def run_client_suites(names: list[str]) -> list[str]:
    """Runs them against a fresh server with a scratch database; returns the failures' lines."""
    if not names:
        return []
    port = free_port()
    db = Path(tempfile.mkdtemp(prefix='nimrod_ship_')) / 'ship.sqlite'
    env = {**os.environ, 'NIMROD_DB': str(db)}
    srv = subprocess.Popen([sys.executable, '-m', 'uvicorn', 'app:app', '--port', str(port)], cwd=str(ROOT / 'web' / 'server'),
                           env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(60):
            try:
                socket.create_connection(('127.0.0.1', port), timeout=1).close()
                break
            except OSError:
                time.sleep(0.5)
        r = subprocess.run([sys.executable, str(ROOT / 'web' / 'tools' / 'run_suite.py'), *names], capture_output=True, text=True,
                           encoding='utf-8', errors='replace',
                           env={**os.environ, 'SUITE_BASE': f'http://127.0.0.1:{port}', 'SUITE_WAIT': '400', 'NIMROD_SHIP': '1'})
        if r.returncode == 0:
            return []
        lines = [l for l in r.stdout.splitlines() if l.startswith('FAIL') or l.startswith('        FAIL')]
        return lines or [(r.stdout.strip()[-800:] or 'the suites did not finish') + (f'\n{r.stderr.strip()[-800:]}' if r.stderr.strip() else '')]
    finally:
        srv.terminate()
        try:
            srv.wait(10)
        except subprocess.TimeoutExpired:
            srv.kill()


def run_python_tests(files: list[str]) -> list[str]:
    out = []
    if any(f.startswith('web/team/') for f in files):
        mods = sorted(f'team.{p.stem}' for p in (ROOT / 'web' / 'team').glob('test_*.py'))
        r = subprocess.run([sys.executable, '-m', 'unittest', *mods], cwd=str(ROOT / 'web'), capture_output=True, text=True,
                           encoding='utf-8', errors='replace')
        if r.returncode != 0:
            out.append('web/team tests: ' + (r.stderr.strip().splitlines() or ['failed'])[-1])
    tools = sorted({f for f in files if f.startswith('web/tools/')})
    for t in sorted((ROOT / 'web' / 'tools').glob('test_*.py')):
        stem = t.stem[len('test_'):]
        if any(Path(f).stem in (t.stem, stem) or stem.startswith(Path(f).stem) for f in tools):
            r = subprocess.run([sys.executable, str(t)], cwd=str(ROOT), capture_output=True, text=True, encoding='utf-8', errors='replace')
            if r.returncode != 0:
                out.append(f'{t.name}: ' + (r.stderr.strip().splitlines() or ['failed'])[-1])
    return out


def built_twice(files: list[str]) -> list[str]:
    """What this change builds a second time, as lines to print. [] when it touches no site code or builds nothing twice."""
    if not any(f.startswith(('web/client/', 'web/server/', 'web/tools/')) and f.endswith(('.js', '.html', '.py')) for f in files):
        return []
    out = []
    for args in (['web/server/test_one_version.py'], ['web/tools/find_copies.py', '--new']):
        r = subprocess.run([sys.executable, *args], cwd=str(ROOT), capture_output=True, text=True, encoding='utf-8', errors='replace')
        if r.returncode != 0:
            said = [l.strip() for l in (r.stdout + '\n' + r.stderr).splitlines() if re.match(r'\s*(?:[\w/.-]+\.(?:js|html|mjs)(?::\d+)?: |\d+ tokens )', l)]
            out += said or [f'{args[0]} did not finish: ' + ((r.stderr or r.stdout).strip().splitlines() or ['no words'])[-1]]
        out += [l.strip() for l in r.stdout.splitlines() if 'ANOTHER IS DUE' in l]
    return out


def seen_but_not_sent(sha: str) -> list[str]:
    """Site files that differ from the commit being pushed: edits not committed, or commits made since. The tests ran with them."""
    return [f for f in git('diff', '--name-only', sha, '--', 'web').splitlines() if f.strip()]


def still_ours(sha: str) -> bool:
    """Is the checked commit still part of this branch? No after an amend or a reset: somebody replaced it while it was checked."""
    return subprocess.run(['git', '-C', str(ROOT), 'merge-base', '--is-ancestor', sha, 'HEAD'], capture_output=True).returncode == 0


def note(path: str | None, lines: list[str]):
    text = '\n'.join(lines)
    print(text)
    if path:
        stamp = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')
        with open(path, 'a', encoding='utf-8', newline='\n') as f:
            f.write(f'\n- **Not pushed ({stamp}, ship.py):** ' + ' '.join(lines) + '\n')


def main(argv=None):
    ap = argparse.ArgumentParser(description='Check what is about to leave this computer, then push it.')
    ap.add_argument('--dry-run', action='store_true', help='check only')
    ap.add_argument('--note', default=None, help='a file to append a short note to when something fails')
    ap.add_argument('--skip-suites', action='store_true', help='(for a change with no client or Python code) skip step 4')
    a = ap.parse_args(argv)
    git('fetch', 'origin', check=False)
    sha = git('rev-parse', 'HEAD').strip()
    rng = f"{git('rev-parse', 'origin/main').strip()}..{sha}"
    commits = [l for l in git('rev-list', rng).splitlines() if l.strip()]
    if not commits:
        print('Nothing to push: origin/main already has everything.')
        return 0
    files = changed_files(rng)
    print(f'{len(commits)} commit(s), {len(files)} file(s) to check, up to {sha[:8]}.')

    r = subprocess.run([sys.executable, str(ROOT / 'web' / 'server' / 'test_no_family_names.py'), '--push', rng], cwd=str(ROOT),
                       capture_output=True, text=True, encoding='utf-8', errors='replace')
    if r.returncode != 0:
        note(a.note, ['1. The personal-information check stopped it:', (r.stdout + r.stderr).strip()[-600:]])
        return 1
    print('1. personal information: clear')
    bad = check_secrets(rng, files)
    if bad:
        note(a.note, ['2. Something that looks like a secret:', '; '.join(bad[:10])])
        return 1
    print('2. secrets: none found')
    bad, said = check_sizes(files)
    if bad:
        note(a.note, ['3. A file too big for GitHub:', '; '.join(bad)])
        return 1
    print('3. sizes: fine' + (f' (large: {"; ".join(said)})' if said else ''))
    if not a.skip_suites:
        suites = suites_for(files) if any(f.startswith('web/client/') for f in files) else []
        fails = run_client_suites(suites) + run_python_tests(files)
        if fails:
            note(a.note, [f'4. Tests failed ({len(suites)} client suites run):', '; '.join(fails[:12])])
            return 1
        print(f'4. tests: {len(suites)} client suites and the Python tests beside the changes passed')
    twice = built_twice(files)
    print('   built twice: ' + ('nothing new' if not twice else 'look at these (the push goes on):\n     ' + '\n     '.join(twice[:20])))
    mixed = seen_but_not_sent(sha)
    if mixed:
        print(f'   the tests also saw {len(mixed)} file(s) that are not as this commit has them: ' + ', '.join(mixed[:8]))
    if a.dry_run:
        print('Dry run: everything passed; nothing pushed.')
        return 0
    if not still_ours(sha):
        note(a.note, [f'5. {sha[:8]} was checked, but this branch was changed and no longer has it. Nothing pushed; run this again.'])
        return 1
    env = {**os.environ, 'GCM_INTERACTIVE': 'never', 'GIT_TERMINAL_PROMPT': '0'}
    p = subprocess.run(['git', '-C', str(ROOT), 'push', 'origin', f'{sha}:refs/heads/main'], capture_output=True, text=True,
                       encoding='utf-8', errors='replace', env=env)
    if p.returncode != 0:
        why = (p.stderr or p.stdout).strip()
        hint = (' No sign-in is stored for terminal git: sign in once with  git credential-manager github login'
                if re.search(r'could not read Username|Cannot prompt|Authentication failed', why) else '')
        note(a.note, ['5. The push itself failed:', why[-400:] + hint])
        return 1
    print(f'5. pushed {len(commits)} commit(s) to origin/main, up to {sha[:8]}.')
    newer = git('rev-list', '--count', f'{sha}..HEAD').strip()
    if newer != '0':
        print(f'   {newer} newer commit(s) came while this ran. They were not checked and are not pushed.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
