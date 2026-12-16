"""Checks for pdf_text_copies.py. Made-up PDFs only. The end-to-end checks run where poppler (and Tesseract) are
installed; give their folders in NIMROD_POPPLER / NIMROD_TESSERACT if they are not on PATH."""
import io
import os
import sys
import tempfile
import contextlib

sys.path.insert(0, os.path.dirname(__file__))
import pdf_text_copies as T  # noqa: E402

passed = failed = 0


def check(name, cond, detail=''):
    global passed, failed
    if cond:
        passed += 1
    else:
        failed += 1
        print(f'FAIL  {name}  {detail}')


def tiny_pdf(path, words):
    """A one-page PDF whose page shows `words` (lines) in Helvetica, built by hand. Empty `words`: a page with no text."""
    body = ''.join(f'BT /F1 18 Tf 72 {720 - 30 * i} Td ({w}) Tj ET\n' for i, w in enumerate(words))
    objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
            f'<< /Length {len(body)} >>\nstream\n{body}endstream', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
    out, offs = b'%PDF-1.4\n', []
    for i, o in enumerate(objs, 1):
        offs.append(len(out))
        out += f'{i} 0 obj\n{o}\nendobj\n'.encode('latin-1')
    x = len(out)
    out += f'xref\n0 {len(objs) + 1}\n0000000000 65535 f \n'.encode() + b''.join(f'{o:010d} 00000 n \n'.encode() for o in offs)
    out += f'trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{x}\n%%EOF\n'.encode()
    with open(path, 'wb') as f:
        f.write(out)


def tool_dir(env, name):
    d = os.environ.get(env)
    if d and T.find_tool(name, d):
        return d
    if T.find_tool(name, None):
        return None
    for guess in (r'C:\poppler\poppler-25.12.0\Library\bin', r'C:\Program Files\Tesseract-OCR'):
        if T.find_tool(name, guess):
            return guess
    return False


with tempfile.TemporaryDirectory() as root:
    os.makedirs(os.path.join(root, 'Sorted', '.ocr_cache'))
    os.makedirs(os.path.join(root, 'Raw'))
    os.makedirs(os.path.join(root, '.stfolder'))
    long = ['VISIT NOTE', 'ASSESSMENT: steady, made-up words only', 'PLAN: walk daily and drink water', 'More made-up text here '
            'to pass the letter count for a page that carries text.', 'And another line of ordinary words for good measure.', 'A sixth line, so a page of words is plainly more', 'than the two hundred letters a scan might carry.']
    tiny_pdf(os.path.join(root, 'Sorted', 'note one.pdf'), long)
    tiny_pdf(os.path.join(root, 'Raw', 'note one.pdf'), long)            # the same paper filed twice
    tiny_pdf(os.path.join(root, 'Sorted', 'has copy.pdf'), long)
    open(os.path.join(root, 'Sorted', '.ocr_cache', 'has copy.txt'), 'w').write('already here')
    tiny_pdf(os.path.join(root, 'Sorted', 'blank scan.pdf'), [])
    tiny_pdf(os.path.join(root, '.stfolder', 'sync.pdf'), long)
    out = os.path.join(root, T.OUT_NAME)
    todo = T.plan(root, out)
    names = sorted(os.path.basename(p) for p, _ in todo)
    check('plan: a PDF with a text file of its name anywhere is left alone; a name filed twice is done once; a sync '
          "program's folder is left out", names == ['blank scan.pdf', 'note one.pdf'], names)
    check('...copies go to <folder>/.text_copies/<name>.txt', all(t.startswith(out) and t.endswith('.txt') for _, t in todo))
    check('tidy: runs of blank lines folded; page breaks kept, one per page, none at the end', T.tidy('a  \n\n\n\nb\fc\f') == 'a\n\nb\n\f\nc\n', repr(T.tidy('a  \n\n\n\nb\fc\f')))

    pop = tool_dir('NIMROD_POPPLER', 'pdftotext')
    if pop is False:
        print('SKIP  end to end: pdftotext not found')
    else:
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            rc = T.main([root] + (['--poppler', pop] if pop else []))
        check('counts only by default: says what it would make, writes nothing', rc == 0 and not os.path.exists(out)
              and '2 PDFs have no text copy: 1 carry text, 1 are scans' in buf.getvalue(), buf.getvalue())
        with contextlib.redirect_stdout(io.StringIO()):
            rc = T.main([root, '--write'] + (['--poppler', pop] if pop else []))
        made = os.path.join(out, 'note one.txt')
        got = open(made, encoding='utf-8').read() if os.path.exists(made) else ''
        check('--write: the PDF that carries text gets its copy, with its headings kept; the scan waits for --ocr',
              rc == 0 and 'ASSESSMENT' in got and 'PLAN' in got and not os.path.exists(os.path.join(out, 'blank scan.txt')), got[:200])
        check('...and the next plan counts the copy (so the browser counts that PDF as searchable)',
              [os.path.basename(p) for p, _ in T.plan(root, out)] == ['blank scan.pdf'])
        tes = tool_dir('NIMROD_TESSERACT', 'tesseract')
        if tes is False:
            print('SKIP  reading a scan: tesseract not found')
        else:
            got = T.ocr(T.find_tool('pdftoppm', pop or None), T.find_tool('tesseract', tes or None), os.path.join(root, 'Raw', 'note one.pdf'))
            check('reading a page as a picture (pdftoppm then Tesseract) finds its words', 'PLAN' in got and 'water' in got, got[:200])

print(f'{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
