"""Make web/client/module_settings.json again: every setting the modules declare, which the server checks an AI's change against.

    py -3.13 web/tools/make_module_settings.py            makes it, and says whether it changed; then commit it
    py -3.13 web/tools/make_module_settings.py --check    changes nothing; exit 1 when it is out of date

Run it after a module gains, loses, or renames a setting (dev/ai_settings_list_test.html fails until then). ship.py runs it
too, and stops before anything is public when the file was out of date.

The modules are JavaScript, so a browser reads them: one hidden, silent Chrome (quiet_browser.py) opens that same test page on a
file server of its own, for about ten seconds. Nothing else has to be running, and nobody is signed in. What it writes is what
the page shows. When the page's other checks fail, nothing is written. Exit 2: it could not be made.
"""
import asyncio
import os
import shutil
import sys
import tempfile
import threading
from pathlib import Path

HERE = Path(__file__).resolve().parent
CLIENT = HERE.parent / 'client'
FILE = CLIENT / 'module_settings.json'
OWN_CHECK = 'module_settings.json has what the modules declare now'      # the page's check of this very file


def problem(result: dict, text) -> str:
    """Why this page's answer cannot be used, or ''. The one check that may fail is the one this is run to fix."""
    if result['failed'] < 0:
        return result['text']
    other = [f for f in result['fails'] if f.startswith('FAIL') and OWN_CHECK not in f]      # the red total is in there too
    if other:
        return '; '.join(other)
    return '' if isinstance(text, str) and text.startswith('{"about"') and text.endswith('}\n') else 'the page did not show the list'


def keep(text: str, file: Path, write: bool = True) -> bool:
    """True when the file was out of date. Line endings are git's business and are not a difference."""
    old = file.read_text(encoding='utf-8') if file.exists() else ''
    if old == text:                                       # read_text gives \n for either kind
        return False
    if write:
        file.write_bytes(text.encode('utf-8'))
    return True


async def read_page():
    """(what run_suite.py says of the page, the text it shows)"""
    sys.path.insert(0, str(HERE))
    import quiet_browser
    import run_suite as rs
    import websockets
    if not rs.CHROME:
        raise RuntimeError('no Chrome found (CHROME_PATH says where one is)')
    srv = quiet_browser.serve(CLIENT)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    rs.BASE = f'http://127.0.0.1:{srv.server_port}'
    profile = tempfile.mkdtemp(prefix='nimrod_suite_')    # run_suite.py sweeps away one that a stopped run left
    with quiet_browser.turn():
        proc = quiet_browser.launch([rs.CHROME, '--headless=new', f'--remote-debugging-port={rs.PORT}', f'--user-data-dir={profile}',
                                     '--no-first-run', '--no-default-browser-check', '--enable-automation', 'about:blank'])
        try:
            page = next(t for t in rs.http_json('/json/list') if t['type'] == 'page')
            async with websockets.connect(page['webSocketDebuggerUrl'], ping_interval=None, max_size=32 * 1024 * 1024) as ws:
                cdp = rs.CDP(ws)
                await cdp.send('Page.enable')
                await cdp.send('Runtime.enable')
                await cdp.send('Page.addScriptToEvaluateOnNewDocument', source=quiet_browser.first_script())
                result = await rs.run_one(cdp, f'{rs.BASE}/dev/ai_settings_list_test.html')
                return result, await cdp.js("document.getElementById('made')?.value")
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=10)
            except Exception:
                proc.kill()
            srv.shutdown()
            shutil.rmtree(profile, ignore_errors=True)


def main(argv) -> int:
    try:
        result, text = asyncio.run(read_page())
        why = problem(result, text)
    except Exception as err:
        why = f'{type(err).__name__}: {err}'
    if why:
        print(f'module_settings.json was not made: {why}')
        return 2
    check = '--check' in argv
    if not keep(text, FILE, write=not check):
        print('module_settings.json is up to date.')
        return 0
    print('module_settings.json is out of date. Run  py -3.13 web/tools/make_module_settings.py' if check
          else 'module_settings.json was out of date, and is made again. Commit web/client/module_settings.json.')
    return 1 if check else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
