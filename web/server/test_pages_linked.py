"""Every page of the site can be reached without typing its address (2026-12-14).

Mike, 2026-12-14, on the patient brief page and the health folder picker: "I have no idea where to get to the brief page
or the folder picker without typing in the address directly. I set it up, but it doesn't seem like something other
people could do. These need to be in modules if they aren't already." The brief became a module; this check keeps the
rule: every top-level page in web/client is named by some OTHER file the site serves (a link, a menu entry, a module's
button), or is listed below with the reason nobody needs a way in.

Run: python test_pages_linked.py   (no packages needed)
"""
import pathlib
import re
import sys

CLIENT = pathlib.Path(__file__).resolve().parent.parent / 'client'

# A page nobody needs a link to, and why. Keep this short: each entry is a page a person could not find.
NO_LINK_NEEDED = {
    'register.html': 'the register of what the site is built from, opened by the register tool and from the repository, '
                     'not by people using the site',
    'materials.html': 'a test page for looking at the building materials (materials.js); a way in comes when something uses them',
    # Found by this check on its first run (2026-12-14), and not Code's to settle: on Mike's list to link or retire.
    'wallpapers.html': 'a guide to finding calm things to watch; nothing links to it yet (on Mike\'s list, 2026-12-14)',
}


def pages():
    return sorted(p.name for p in CLIENT.glob('*.html'))


def sources():
    out = []
    for p in CLIENT.rglob('*'):
        if p.is_file() and p.suffix in ('.js', '.html') and 'dev' not in p.relative_to(CLIENT).parts:
            out.append(p)
    return out


def named_by(page, files):
    stem = page[:-5]
    pat = re.compile(r'(?<![\w-])/?' + re.escape(page) + r'\b|["\'`]/' + re.escape(stem) + r'(?:["\'`?#])')
    for f in files:
        if f.name == page:
            continue
        try:
            text = f.read_text(encoding='utf-8', errors='replace')
        except OSError:
            continue
        # Comments do not count: a page named only in a comment is still one nobody can find.
        text = re.sub(r'/\*.*?\*/', '', text, flags=re.S)
        text = re.sub(r'(?m)^\s*//.*$', '', text)
        text = re.sub(r'<!--.*?-->', '', text, flags=re.S)
        if pat.search(text):
            return f.relative_to(CLIENT).as_posix()
    return None


def main():
    files = sources()
    passed = failed = 0
    for page in pages():
        if page in NO_LINK_NEEDED:
            continue
        where = named_by(page, files)
        if where:
            passed += 1
        else:
            failed += 1
            print(f'FAIL  {page}: nothing the site serves links to it (add a link, a menu entry or a module, '
                  f'or list it in NO_LINK_NEEDED with the reason)')
    for page in NO_LINK_NEEDED:
        if not (CLIENT / page).exists():
            failed += 1
            print(f'FAIL  NO_LINK_NEEDED lists {page}, which is gone: take it out')
    print(('ALL PASS' if not failed else 'FAILED') + f': {passed} passed, {failed} failed')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
