"""python -m nimrod_helper <run | status | install | uninstall | register | unregister | secret | connect | disconnect | mcp>

    connect      pair this helper with a Nimrod account (a code approved on the site), for the AI tools below.
    disconnect   forget that pairing on this computer.
    mcp          the MCP server an AI app runs (nimrod_mcp.py): the person's Nimrod buttons, set up by an AI.

    run          the supervisor (what starts with Windows). Ctrl+C stops it.
    status       print what is running (from http://127.0.0.1:<statusPort>/status)
    install      copy the program to %LOCALAPPDATA%\\Programs\\Nimrod Helper, add it to the Apps list,
                 start it with Windows, start it now. From a built package folder: --payload <folder>.
                 From this checkout: --use-this-python (the Python running this command does the work).
                 --allow-host <name>: the speech program also answers to that name (`tailscale serve`).
                 --share-ai on: also start the AI relay (this computer's Ollama for the house's other screens).
                 --home-assistant on: also start the Home Assistant bridge (connect it once with
                 `python app\\kiosk_installer\\deploy\\nimrod-ha-bridge.py --connect http://homeassistant.local:8123`).
    secret      ask for the speech program's pass phrase (not shown as it is typed) and keep it in the
                 data folder; a running helper restarts the speech program with it. --clear removes it.
    uninstall    stop it and remove everything install wrote (what the Apps list's Uninstall runs)
    register     start-with-Windows + Start menu + start now (a setup.exe calls this after copying files)
    unregister   stop it, and remove start-with-Windows, the Start menu shortcuts and the data folder
"""
from __future__ import annotations

import argparse
import getpass
import json
import sys
import urllib.request
from pathlib import Path

from . import settings as S

HERE = Path(__file__).resolve().parent          # .../nimrod_helper
APP_DIR = HERE.parent                           # the folder holding nimrod_helper, speech_service, media_agent


def say(lines, quiet=False):
    if quiet or sys.stdout is None:             # pythonw (the Apps list's Uninstall) has nowhere to print
        return
    for line in lines:
        print(line)


def host_list(values) -> list[str]:
    """--allow-host values (each may be comma-separated) as a clean list, no repeats."""
    out = []
    for v in values or ():
        for s in str(v).split(','):
            s = s.strip()
            if s and s not in out:
                out.append(s)
    return out


def install_settings(a) -> dict | None:
    """What `install` lays over the settings file, from its flags. None: nothing (the settings stay as they are)."""
    speech = {}
    if a.models_dir:
        speech['modelsDir'] = str(Path(a.models_dir).expanduser())
    if a.allow_host is not None:          # `--allow-host ""` empties the list
        speech['allowHosts'] = host_list(a.allow_host)
    out = {'speech': speech} if speech else {}
    if getattr(a, 'share_ai', None) is not None:     # --share-ai on | off (row 2.231, settings.py 'ai')
        out['ai'] = {'on': a.share_ai == 'on'}
    if getattr(a, 'home_assistant', None) is not None:    # --home-assistant on | off (row 2.125, settings.py)
        out['homeAssistant'] = {'on': a.home_assistant == 'on'}
    return out or None


def ask_secret(ask=getpass.getpass) -> tuple[str | None, str]:
    """(the pass phrase, '') or (None, why not). Asked twice, never shown, never printed."""
    try:
        first = ask('Pass phrase for the speech program (not shown as you type): ')
        second = ask('The same again: ')
    except (EOFError, KeyboardInterrupt):
        return None, 'nothing was saved'
    if not first:
        return None, 'the pass phrase was empty; nothing was saved (to remove one: secret --clear)'
    if first != second:
        return None, 'the two did not match; nothing was saved'
    return first, ''


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog='nimrod_helper', description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('command', choices=['run', 'status', 'install', 'uninstall', 'register', 'unregister', 'secret',
                                        'connect', 'disconnect', 'mcp', 'folder'])
    ap.add_argument('path', nargs='?', default=None,
                    help='folder: your Nimrod folder on this computer (the one the site uses); leave out to show it')
    ap.add_argument('--site', default=None,
                    help='connect: the Nimrod site to pair with (default: the settings file\'s `platform`)')
    ap.add_argument('--allow-host', action='append', default=None, metavar='NAME[,NAME...]',
                    help='install: the speech program also answers to this name, e.g. your-desktop.your-tailnet.ts.net '
                         'when `tailscale serve` gives it a secure address (speech_service/DESKTOP_SECOND_PASS.md)')
    ap.add_argument('--share-ai', choices=['on', 'off'], default=None,
                    help='install: start the AI relay, so the house\'s other screens can use this computer\'s Ollama '
                         'through `tailscale serve` (speech_service/DESKTOP_AI_MODEL.md)')
    ap.add_argument('--home-assistant', choices=['on', 'off'], default=None,
                    help='install: start the Home Assistant bridge, so a Nimrod page on this computer can turn the '
                         'lights and the heating ticked for it (docs/home-assistant-plan.md)')
    ap.add_argument('--clear', action='store_true', help='secret: remove the pass phrase')
    ap.add_argument('--payload', default=None, help='install: a folder build_windows.py made (python\\ and app\\)')
    ap.add_argument('--use-this-python', action='store_true',
                    help='install: run the helper with the Python running this command (development)')
    ap.add_argument('--models-dir', default=None,
                    help='install: keep the speech model here instead of in the data folder '
                         '(an existing cache means nothing is downloaded; uninstall leaves it alone)')
    ap.add_argument('--no-start', action='store_true', help='install/register: do not start it now')
    ap.add_argument('--keep-data', action='store_true', help='uninstall/unregister: keep settings, logs and the model')
    ap.add_argument('--quiet', action='store_true')
    a = ap.parse_args(argv)

    if a.command == 'run':
        from .supervisor import run
        return run(APP_DIR)

    if a.command == 'status':
        st, _ = S.load(S.settings_path())
        url = f'http://127.0.0.1:{int(st.get("statusPort") or 8790)}/status'
        try:
            with urllib.request.urlopen(url, timeout=3) as r:
                data = json.loads(r.read().decode())
        except OSError:
            print(f'The helper is not running here (nothing answered {url}).')
            return 1
        for p in data.get('parts', []):
            print(f'{p["label"]}: {p["state"]}{" - " + p["note"] if p.get("note") else ""}')
        hosts = (st.get('speech') or {}).get('allowHosts') or []
        if hosts:
            print(f'Speech program also answers to: {", ".join(map(str, hosts))}')
        print('Speech pass phrase: ' + ('set' if S.read_secret() else 'not set'))
        return 0

    if a.command == 'secret':
        if a.clear:
            gone = S.clear_secret()
            say([f'Removed the pass phrase ({S.secret_path()}).' if gone else 'There was no pass phrase to remove.'],
                a.quiet)
            return 0
        value, why = ask_secret(getpass.getpass)
        if value is None:
            print(why, file=sys.stderr)
            return 2
        where = S.write_secret(value)
        say([f'Saved the pass phrase in {where}.',
             'If the helper is running, it restarts the speech program with it within a few seconds.'], a.quiet)
        return 0

    # (row 2.515) WHERE THE NIMROD FOLDER IS on this computer: the speech model, pictures, history and the to-do list are
    # found in it. One line here rather than editing settings.json by hand; --clear forgets it.
    if a.command == 'folder':
        path = S.settings_path()
        st, _ = S.load(path)
        if a.clear:
            st['nimrodFolder'] = ''
            S.save(path, st)
            say(['The helper no longer has a Nimrod folder on this computer.'], a.quiet)
            return 0
        if not a.path:
            now = str(st.get('nimrodFolder') or '').strip()
            print(f'Nimrod folder: {now}' if now else 'No Nimrod folder is set. Set one: py -3.13 -m nimrod_helper folder "<path>"')
            return 0
        where = Path(a.path).expanduser()
        if not where.is_dir():
            print(f'There is no folder at {where}. Give the folder the site uses (the one with Pictures, To-do...).',
                  file=sys.stderr)
            return 2
        st['nimrodFolder'] = str(where.resolve())
        S.save(path, st)
        say([f'Nimrod folder: {st["nimrodFolder"]}',
             'If the helper is running, it picks this up within a few seconds; an AI\'s to-do tools use it at once.'],
            a.quiet)
        return 0

    # (row 2.443, step 3) THE MCP SERVER: an AI app on this computer sets up the person's Nimrod buttons (nimrod_mcp.py).
    if a.command == 'mcp':
        from .nimrod_mcp import serve
        return serve()
    if a.command == 'connect':
        from . import nimrod_mcp as M
        st, _ = S.load(S.settings_path())
        site = (a.site or st.get('platform') or 'https://nimrodecosystem.com').rstrip('/')
        key = M.connect(site)
        if not key:
            return 1
        where = M.write_key(site, key)
        say([f'Connected to {site}. The key is kept in {where}.',
             'It is listed on the site under Screens as "Nimrod Helper"; removing it there turns it off.',
             'An AI app on this computer can now use it. Add this to the app\'s MCP servers',
             '(Claude Desktop: Settings, Developer, Edit Config; Claude Code: .mcp.json):',
             json.dumps({'mcpServers': {'nimrod': M.mcp_entry(sys.executable, APP_DIR)}}, indent=2)], a.quiet)
        return 0
    if a.command == 'disconnect':
        from . import nimrod_mcp as M
        gone = M.clear_key()
        say(['Removed this helper\'s key from this computer. Remove "Nimrod Helper" under Screens on the site too.'
             if gone else 'This helper was not connected.'], a.quiet)
        return 0

    if sys.platform != 'win32':
        print('Installing is written for Windows so far. On a Mac or Linux, run `python3 -m nimrod_helper run` '
              'from a login item (Mac) or a systemd --user unit (Linux).', file=sys.stderr)
        return 2
    from . import install_windows as W
    reg = W.Registry()

    if a.command == 'install':
        if not a.payload and not a.use_this_python:
            print('install needs --payload <folder> (a built package) or --use-this-python (this checkout).',
                  file=sys.stderr)
            return 2
        lay = W.layout(python=Path(sys.executable) if a.use_this_python else None)
        over = install_settings(a)
        done = W.install(lay, reg, web_dir=None if a.payload else APP_DIR, payload=a.payload, settings_over=over,
                         start=not a.no_start)
        say(['Installed the Nimrod helper:', *[f'  - {d}' for d in done]], a.quiet)
        return 0

    # The other three act on the install this code is part of (its own folder), or the default place.
    home = APP_DIR.parent if (APP_DIR.parent / W.MARKER).exists() else None
    lay = W.layout(home=home, python=None if home and (home / 'python').exists() else Path(sys.executable))
    if a.command == 'register':
        done = W.register(lay, reg, start=not a.no_start)
    elif a.command == 'unregister':
        done = W.unregister(lay, reg, keep_data=a.keep_data)
    else:
        done = W.uninstall(lay, reg, keep_data=a.keep_data)
    say([f'{a.command}:', *[f'  - {d}' for d in done]], a.quiet)
    return 0


if __name__ == '__main__':
    sys.exit(main())
