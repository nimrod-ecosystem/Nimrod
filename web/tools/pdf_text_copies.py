"""pdf_text_copies.py -- make a text copy of every PDF in a folder that has none, so it can be searched and read as text.

Mike, 2026-12-16: "Do we already have all the text that can just go on the screen without the PDF. Just text on the
panel or an MD or something?" The Data manager reads text, Markdown, HTML and portal XML in the browser, and a PDF only
through a text file of the same name (data_hub.js listDocs). This makes those text files, on this computer, with tools
already installed: poppler's pdftotext for a PDF that carries text, and for a scan poppler's pdftoppm (page pictures)
then Tesseract (reading the words off them). Nothing is sent anywhere.

    py -3.13 web/tools/pdf_text_copies.py <folder>              counts only: what would be made, nothing written
    py -3.13 web/tools/pdf_text_copies.py <folder> --write      make the copies that carry text (fast)
    py -3.13 web/tools/pdf_text_copies.py <folder> --write --ocr    also read the scans (slow: a few seconds a page)

Copies go to <folder>/.text_copies/<the PDF's name>.txt (--out to change it). A PDF already having a text file of the same
name anywhere in the folder is left alone, so it never redoes another tool's work; a copy already made is kept, so a run
stopped halfway carries on where it was. Tools are found on PATH, or given with --poppler and --tesseract.
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import tempfile
import time

TEXT_EXT = ('.txt', '.md', '.markdown', '.xml', '.htm', '.html')
# The same folders the browser leaves out (data_hub.js SKIP_DOC_DIR): a sync program's own and version control.
SKIP_DIRS = ('.stfolder', '.stversions', '.git', '.trash', '.Trash')
OUT_NAME = '.text_copies'
# A PDF whose text layer has fewer letters than this is treated as a scan. [Plumbing: a scanned page often carries a
# stray header or a page number as text; 200 letters over the first three pages is well above that, well below a page.]
MIN_LETTERS = 200
# Page pictures for Tesseract. [300 dpi is Tesseract's own advice for ordinary print; lower loses small type.]
OCR_DPI = 300
DEPTH = 3   # the browser's DATA_DEPTH


def find_tool(name: str, folder: str | None) -> str | None:
    if folder:
        p = os.path.join(folder, name + ('.exe' if os.name == 'nt' else ''))
        return p if os.path.exists(p) else None
    return shutil.which(name)


def walk(root: str, depth: int = DEPTH, skip_out: str | None = None):
    """-> (pdfs [path], text stems {stem}). The text stems include the copies folder, so made copies count."""
    pdfs, stems = [], set()
    for dp, dn, fn in os.walk(root):
        rel = os.path.relpath(dp, root)
        at = 0 if rel == '.' else rel.count(os.sep) + 1
        if at >= depth:
            dn[:] = []
        dn[:] = sorted(d for d in dn if not d.startswith(SKIP_DIRS) and d != 'node_modules')
        for n in sorted(fn):
            stem, ext = os.path.splitext(n)
            if ext.lower() == '.pdf' and not (skip_out and os.path.abspath(dp).startswith(os.path.abspath(skip_out))):
                pdfs.append(os.path.join(dp, n))
            elif ext.lower() in TEXT_EXT:
                stems.add(stem.lower())
    return pdfs, stems


def plan(root: str, out: str):
    """The PDFs still needing a copy, one per name (a name seen twice is the same paper filed twice): [(pdf, target)]."""
    pdfs, stems = walk(root, skip_out=out)
    todo, seen = [], set()
    for p in pdfs:
        stem = os.path.splitext(os.path.basename(p))[0]
        if stem.lower() in stems or stem.lower() in seen:
            continue
        seen.add(stem.lower())
        todo.append((p, os.path.join(out, stem + '.txt')))
    return todo


def letters(s: str) -> int:
    return sum(1 for c in s if c.isalnum())


def text_layer(pdftotext: str, pdf: str, first_pages: int | None = None) -> str:
    args = [pdftotext, '-q', '-layout', '-enc', 'UTF-8']
    if first_pages:
        args += ['-l', str(first_pages)]
    r = subprocess.run(args + [pdf, '-'], capture_output=True, timeout=300)
    return r.stdout.decode('utf-8', 'replace')


def ocr(pdftoppm: str, tesseract: str, pdf: str, dpi: int = OCR_DPI) -> str:
    with tempfile.TemporaryDirectory(prefix='nimrod_ocr_') as tmp:
        subprocess.run([pdftoppm, '-r', str(dpi), '-gray', '-png', pdf, os.path.join(tmp, 'p')], capture_output=True, timeout=3600, check=True)
        pages = []
        for n in sorted(os.listdir(tmp)):
            r = subprocess.run([tesseract, os.path.join(tmp, n), 'stdout'], capture_output=True, timeout=600)
            pages.append(r.stdout.decode('utf-8', 'replace').strip())
        return PAGE_BREAK.join(pages)


# Pages are kept apart by a form feed (pdftotext's own page break), so a place in the copy can name its page and the
# original can be opened there.
PAGE_BREAK = '\f'


def tidy(text: str) -> str:
    def page(t):
        out, blank = [], 0
        for ln in (x.rstrip() for x in t.splitlines()):
            blank = blank + 1 if not ln else 0
            if blank <= 1:
                out.append(ln)
        return '\n'.join(out).strip()
    pages = text.split(PAGE_BREAK)
    while len(pages) > 1 and not pages[-1].strip():   # pdftotext ends with a break
        pages.pop()
    return ('\n' + PAGE_BREAK + '\n').join(page(t) for t in pages) + '\n'


def write_atomic(path: str, text: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + '.part'
    with open(tmp, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)
    os.replace(tmp, path)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description='Make text copies of the PDFs in a folder that have none.')
    ap.add_argument('folder')
    ap.add_argument('--out', help=f'where the copies go (default <folder>/{OUT_NAME})')
    ap.add_argument('--write', action='store_true', help='make the copies (without it: counts only)')
    ap.add_argument('--ocr', action='store_true', help='also read scanned PDFs with Tesseract (slow)')
    ap.add_argument('--poppler', help='the folder holding pdftotext and pdftoppm, if not on PATH')
    ap.add_argument('--tesseract', help='the folder holding tesseract, if not on PATH')
    ap.add_argument('--limit', type=int, default=0, help='stop after this many PDFs (0: all)')
    a = ap.parse_args(argv)
    root = os.path.abspath(a.folder)
    out = os.path.abspath(a.out or os.path.join(root, OUT_NAME))
    pdftotext, pdftoppm = find_tool('pdftotext', a.poppler), find_tool('pdftoppm', a.poppler)
    tesseract = find_tool('tesseract', a.tesseract)
    if not pdftotext:
        print('pdftotext was not found: install poppler, or give its folder with --poppler.')
        return 2
    if a.ocr and not (pdftoppm and tesseract):
        print('Reading scans needs pdftoppm (poppler) and tesseract: give their folders with --poppler and --tesseract.')
        return 2
    todo = plan(root, out)
    if a.limit:
        todo = todo[:a.limit]
    made = scans = failed = skipped = 0
    start = time.time()
    for i, (pdf, target) in enumerate(todo, 1):
        try:
            head = text_layer(pdftotext, pdf, first_pages=3)
            scanned = letters(head) < MIN_LETTERS
            if not a.write:
                scans += scanned
                continue
            if scanned and not a.ocr:
                scans += 1
                continue
            text = ocr(pdftoppm, tesseract, pdf) if scanned else text_layer(pdftotext, pdf)
            if letters(text) < 20:
                skipped += 1
                continue
            write_atomic(target, tidy(text))
            made += 1
            scans += scanned
            print(f'{i}/{len(todo)} made ({"read from pictures" if scanned else "text"}), {time.time() - start:.0f} s so far', flush=True)
        except Exception as e:   # one bad file never stops the rest
            failed += 1
            print(f'{i}/{len(todo)} failed: {type(e).__name__}', flush=True)
    if not a.write:
        print(f'{len(todo)} PDFs have no text copy: {len(todo) - scans} carry text, {scans} are scans (need --ocr). Nothing written.')
    else:
        print(f'made {made} copies in {out} ({scans} read from pictures); {failed} failed; {skipped} had no words. '
              f'{time.time() - start:.0f} s.')
    return 0 if not failed else 1


if __name__ == '__main__':
    sys.exit(main())
