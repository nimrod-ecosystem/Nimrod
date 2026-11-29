"""boinc.py - THE SHARE OF IDLE TIME GIVEN TO BOINC'S SCIENCE PROJECTS (note HF 2; Mike, 2026-11-28: "a certain percent to go,
like 25% or something" to BOINC, "good causes").

  * OFF UNTIL MIKE TURNS IT ON: the share is 0 unless he sets it. 25 percent is the SUGGESTED value, shown beside the
    setting, never applied by itself. The projects are his to choose, in BOINC's own Manager (this never joins one).
  * BOINC'S OWN LIMITS, NOT OURS (chat's note): this writes BOINC's standard override file, global_prefs_override.xml, in
    BOINC's data folder, which the BOINC client reads and enforces:
      - run only when the computer is not in use: `run_if_user_active` 0, `run_gpu_if_user_active` 0;
      - at most the share of the processors: `max_ncpus_pct` and `cpu_usage_limit`, both the share;
      - stay idle for a few minutes first: `idle_time_to_run` 3 (BOINC's own default).
    So the device team's run rules and BOINC never both decide: BOINC follows its file, and the team's jobs come first
    because BOINC only runs when the computer is idle and gives way the moment it is used.
  * NOT INSTALLED HERE (2026-11-28): BOINC is a download that needs Mike's yes. Without its data folder this writes
    nothing and says so.

  py -3.13 -m team.boinc --share 25          write the file (BOINC must be installed); --share 0 removes it
  py -3.13 -m team.boinc --show              what it would write, and where
"""
from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path

SUGGESTED_SHARE = 25
OVERRIDE = 'global_prefs_override.xml'
IDLE_MINUTES = 3          # BOINC's own default for "in use", kept rather than chosen here


def data_dir() -> Path | None:
    """BOINC's data folder on this computer, where it is installed; None where it is not."""
    cands = [Path(os.environ.get('PROGRAMDATA', r'C:\ProgramData')) / 'BOINC', Path('/var/lib/boinc-client'),
             Path('/var/lib/boinc'), Path.home() / 'Library' / 'Application Support' / 'BOINC Data']
    return next((p for p in cands if p.is_dir()), None)


def clean_share(v) -> int:
    try:
        n = int(round(float(v)))
    except (TypeError, ValueError):
        return 0
    return max(0, min(100, n))


def prefs_xml(share) -> str:
    """BOINC's override file for a share of idle time (1 to 100). PURE."""
    s = clean_share(share)
    if s <= 0:
        raise ValueError('a share of 0 writes no file (BOINC off)')
    return ('<global_preferences>\n'
            '  <run_if_user_active>0</run_if_user_active>\n'
            '  <run_gpu_if_user_active>0</run_gpu_if_user_active>\n'
            f'  <idle_time_to_run>{IDLE_MINUTES}</idle_time_to_run>\n'
            f'  <max_ncpus_pct>{s}</max_ncpus_pct>\n'
            f'  <cpu_usage_limit>{s}</cpu_usage_limit>\n'
            '</global_preferences>\n')


def apply(share, folder: Path | None = None, reread=None) -> str:
    """Write (or, for 0, remove) the override in BOINC's folder and ask BOINC to read it. Returns what happened, in words."""
    folder = folder or data_dir()
    if folder is None:
        return 'BOINC is not installed on this computer, so nothing was written.'
    p = folder / OVERRIDE
    s = clean_share(share)
    if s <= 0:
        if p.exists():
            p.unlink()
            msg = 'BOINC share off: the override was removed.'
        else:
            msg = 'BOINC share off: there was no override to remove.'
    else:
        p.write_text(prefs_xml(s), encoding='utf-8')
        msg = f'BOINC may use {s}% of the processors, only while this computer is idle.'
    (reread or _reread)()
    return msg


def _reread():
    try:
        subprocess.run(['boinccmd', '--read_global_prefs_override'], capture_output=True, timeout=20)
    except (OSError, subprocess.SubprocessError):
        pass   # BOINC reads the file when it next starts


def main(argv=None):
    ap = argparse.ArgumentParser(description='The share of idle time given to BOINC.')
    ap.add_argument('--share', type=float, default=None, help=f'percent of the processors, idle time only (suggested {SUGGESTED_SHARE}; 0 is off)')
    ap.add_argument('--show', action='store_true')
    a = ap.parse_args(argv)
    if a.show or a.share is None:
        d = data_dir()
        print(f'BOINC data folder: {d or "not found (BOINC is not installed)"}')
        print(f'Suggested share: {SUGGESTED_SHARE}% (off until set).')
        print(prefs_xml(a.share or SUGGESTED_SHARE))
        return 0
    print(apply(a.share))
    return 0


if __name__ == '__main__':
    sys.exit(main())
