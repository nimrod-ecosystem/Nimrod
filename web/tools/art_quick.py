"""THE PART OF AN ARTWORK CHECK A SCRIPT CAN DO, for drawing files (docs/for_chat/ARTWORK_CHECKED.md, private, has the whole list).

    py -3.13 web/tools/art_quick.py concert_stage.js dnd_dungeon.js      those files, from web/client
    py -3.13 web/tools/art_quick.py --since 2026-12-31                   every client file changed since then that draws

It only reports, and each line is a thing to LOOK AT, not a fault: some have a good reason. Always exits 0.
It does not see colors, overlaps, or whether a thing makes sense. Those are makes_sense_test.html, the theme and contrast suites, and a person's eye.
Whether a piece is in the list is server/register.py --find; copied text is find_copies.py --new; colors written into CSS are check_hardcoded_colors.py.
"""
import re, subprocess, sys
from pathlib import Path

CLIENT = Path(__file__).resolve().parents[1] / 'client'
SHAPE = re.compile(r'<(?:path|rect|circle|ellipse|polygon|polyline)\b')
# A drawing has several shapes; an icon or a button's mark has one or two. By eye from this folder, 2027-01-02: below this it is mostly marks.
SHAPES_IN_A_DRAWING = 4


def code_of(text):
    """The file with its comments blanked, so that a comment about a filter is not a filter. Line numbers stay."""
    text = re.sub(r'/\*.*?\*/', lambda m: re.sub(r'[^\n]', ' ', m.group()), text, flags=re.S)
    return re.sub(r'(?m)^\s*//.*$', '', text)


def look(text):
    code, out = code_of(text), []
    def each(pattern, say):
        for m in re.finditer(pattern, code):
            out.append((code.count('\n', 0, m.start()) + 1, say(m)))
    each(r'<filter\b|\bfilter:\s*(?!none)[a-z-]+\([^)]*\)', lambda m: f'a filter: {m.group()[:40]}')
    each(r'<(?:linearGradient|radialGradient|clipPath|pattern|mask|symbol)\b[^>]*?\bid="([\w-]+)"', lambda m: f'an id every copy on the page shares: {m.group(1)}')
    if re.search(r'@keyframes|animation:', code) and not re.search(r'prefers-reduced-motion', code):
        out.append((0, 'it moves, and this file does not say "reduced motion" (the guard may be in another file)'))
    # A drawing written straight into a file and not exported: register.py --find reads tables of pieces, so it can't see these (Mortise, row 2.974).
    for m in re.finditer(r'(?ms)^(export\s+)?(?:const|function)\s+(\w+)(.*?)(?=^(?:export\s+)?(?:const|function|let|class)\s|\Z)', code):
        if not m.group(1) and len(SHAPE.findall(m.group(3))) >= SHAPES_IN_A_DRAWING:
            out.append((code.count('\n', 0, m.start()) + 1, f'a drawing only this file can use: {m.group(2)}'))
    return sorted(out)


def main(args):
    if args[:1] == ['--since'] and len(args) == 2:
        got = subprocess.run(['git', 'log', '--no-merges', f'--since={args[1]}', '--name-only', '--format=', '--', '*.js'], cwd=CLIENT, capture_output=True, text=True, encoding='utf-8', check=True).stdout
        names = sorted({p.split('web/client/')[1] for p in got.split() if 'web/client/' in p and '/dev/' not in p})
        names = [n for n in names if (CLIENT / n).exists() and len(SHAPE.findall(code_of((CLIENT / n).read_text(encoding='utf-8')))) >= SHAPES_IN_A_DRAWING]
    else:
        names = args
    if not names:
        print(__doc__); return
    for n in names:
        found = look((CLIENT / n).read_text(encoding='utf-8'))
        print(f'{n}: {len(found) or "nothing"} to look at')
        for line, say in found:
            print(f'   {line or "-"}: {say}')


if __name__ == '__main__':
    main(sys.argv[1:])
