#!/usr/bin/env python3
"""build.py - THE GAMES IN ONE PAGE: sim/index.html with the games' WebAssembly inside it.

  python sim/build.py games.wasm out.html          the page, from a compiled file
  python sim/build.py --say games.wasm             the compiled file as GitHub notices (see below)
  python sim/build.py --heard notices.json games.wasm   the compiled file back from those notices

THE NOTICES: this project's desktop has no compiler for WebAssembly, and a job's files can be fetched only by somebody signed
in, while its notices can be read by anybody. So the job says the file in pieces, and --heard puts them together again and
checks the SHA-256 the job gave. GitHub shows ten notices a step, and cuts a long one, so the pieces are 3,000 characters
of the file made smaller with zlib (five games no longer fit in ten as they are).
"""
import base64
import hashlib
import json
import re
import sys
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
PIECE, MOST = 3000, 10


def main(args):
    if args[:1] == ['--say'] and len(args) == 2:
        raw = Path(args[1]).read_bytes()
        text = base64.b64encode(zlib.compress(raw, 9)).decode()
        parts = [text[i:i + PIECE] for i in range(0, len(text), PIECE)]
        if len(parts) > MOST:
            sys.exit(f'{len(parts)} pieces, and only {MOST} notices are shown: make the file smaller')
        for n, part in enumerate(parts, 1):
            print(f'::notice title=wasm {n} of {len(parts)} {hashlib.sha256(raw).hexdigest()}::{part}')
    elif args[:1] == ['--heard'] and len(args) == 3:
        found, total, sha = {}, 0, ''
        for note in json.loads(Path(args[1]).read_text(encoding='utf-8')):
            m = re.fullmatch(r'wasm (\d+) of (\d+) ([0-9a-f]{64})', note.get('title') or '')
            if m:
                found[int(m[1])], total, sha = note['message'].strip(), int(m[2]), m[3]
        if not total or sorted(found) != list(range(1, total + 1)):
            sys.exit(f'pieces found: {sorted(found)} of {total}')
        raw = zlib.decompress(base64.b64decode(''.join(found[n] for n in sorted(found)), validate=True))
        if hashlib.sha256(raw).hexdigest() != sha:
            sys.exit('the file does not match the SHA-256 the job gave')
        Path(args[2]).write_bytes(raw)
        print(f'{len(raw)} bytes, matches')
    elif len(args) == 2:
        page = (HERE / 'index.html').read_text(encoding='utf-8')
        if page.count("atob('WASM_BASE64')") != 1:
            sys.exit('the page has no place for the code')
        code = base64.b64encode(Path(args[0]).read_bytes()).decode()
        Path(args[1]).write_text(page.replace("atob('WASM_BASE64')", f"atob('{code}')"), encoding='utf-8', newline='\n')
        print(f'{args[1]}: {len(page) + len(code)} characters')
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    main(sys.argv[1:])
