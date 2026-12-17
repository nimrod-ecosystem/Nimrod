// records_remote.js -- A RECORDS FOLDER ON ANOTHER COMPUTER, READ WHERE IT IS (2026-12-16; note JZ 1, row 2.628).
//
// Mike: the person's records in Nimrod on his phone, "processed on the computer", with nothing copied. The computer that
// holds them runs a records agent (media_agent/agent.py, RECORDS MODE: read only, this computer, and through
// `tailscale serve` only to the tailnet people it names). This file makes that agent look like the folder handle a
// browser gives for a folder on its own computer, so the Data manager, Charts, Timeline and Data info read it with the
// code they already have (data_hub.js), and the phone does nothing the desktop does not.
//
// What it does with the bytes: reads them into this page, as a folder on this computer is read, and keeps nothing:
// no cache (the agent says no-store too), no copy in this browser's storage. Closing the page forgets them.
// Read only: the handle has no way to write, so an import (which writes results.csv) cannot run against it.

// A file larger than this that is not a PDF is not fetched: it is past every reader's own limit (data_hub.js reads
// tables up to 30 MB and documents up to 20 MB), so fetching it would only move bytes for nothing. PDFs are fetched
// whatever their size, and only when one is shown. [Plumbing: the readers' limits decide; this only saves the trip.]
export const REMOTE_SKIP_OVER = 32 * 1024 * 1024;
const PDF = /\.pdf$/i;

/** The address as the agent's base ('https://desk.tailnet.ts.net:8444'), or '' when it is not one. PURE. */
export function remoteBase(v) {
  const s = String(v ?? '').trim().replace(/\/+$/, '');
  try { const u = new URL(s); return /^https?:$/.test(u.protocol) && !u.username && !u.password ? `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}` : ''; } catch { return ''; }
}

/** The words for an address (its computer's first name: 'desk' for desk.tailnet.ts.net). PURE. */
export const remoteName = (base) => { try { return new URL(base).hostname.split('.')[0] || base; } catch { return String(base || ''); } };

/**
 * A directory handle for the records agent at `base`: { kind, name, entries(), getDirectoryHandle(), getFileHandle(),
 * queryPermission(), problem, remote: true }. The listing is fetched once, on the first use; a handle made again (the
 * manager's "Read the folders again") fetches it again.
 */
export function remoteFolder(base, { fetchImpl = (...a) => fetch(...a) } = {}) {
  const b = remoteBase(base);
  let tree = null;
  let loading = null;
  const top = { kind: 'directory', name: remoteName(b), remote: true, problem: '' };

  function build(items) {
    const root = { dirs: new Map(), files: new Map() };
    for (const it of items || []) {
      const parts = String(it.path || '').split('/').filter(Boolean);
      if (!parts.length) continue;
      let d = root;
      for (const p of parts.slice(0, -1)) { if (!d.dirs.has(p)) d.dirs.set(p, { dirs: new Map(), files: new Map() }); d = d.dirs.get(p); }
      d.files.set(parts.at(-1), { path: parts.join('/'), size: Number(it.size) || 0, mtime: Number(it.mtime) || 0 });
    }
    return root;
  }
  async function load() {
    if (tree) return tree;
    if (!loading) {
      loading = (async () => {
        if (!b) { top.problem = 'That is not an address.'; return null; }
        let r;
        try { r = await fetchImpl(`${b}/list`, { credentials: 'omit', cache: 'no-store' }); } catch {
          top.problem = `${remoteName(b)} did not answer. Is it on, and is this screen on the same tailnet?`; return null;
        }
        if (r.status === 403) { top.problem = `${remoteName(b)} answered, but does not share its records with this screen.`; return null; }
        if (!r.ok) { top.problem = `${remoteName(b)} answered ${r.status}.`; return null; }
        let j;
        try { j = await r.json(); } catch { top.problem = `${remoteName(b)} did not answer with a list.`; return null; }
        tree = build(j.items);
        top.problem = j.truncated ? `${remoteName(b)} listed only part of the folder (${j.truncated}).` : '';
        return tree;
      })();
    }
    return loading;
  }
  const url = (path) => `${b}/files/${path.split('/').map(encodeURIComponent).join('/')}`;
  function fileHandle(name, f) {
    return {
      kind: 'file', name,
      async getFile() {
        const lastModified = f.mtime * 1000;
        if (f.size > REMOTE_SKIP_OVER && !PDF.test(name)) {
          return { name, size: f.size, lastModified, type: '', async text() { throw new Error('too big to fetch'); } };
        }
        const r = await fetchImpl(url(f.path), { credentials: 'omit', cache: 'no-store' });
        if (!r.ok) throw new Error(`${name}: ${r.status}`);
        const blob = await r.blob();
        const type = PDF.test(name) ? 'application/pdf' : (blob.type || '');
        return new File([blob], name, { type, lastModified });
      },
    };
  }
  function dirHandle(name, node) {
    return {
      kind: 'directory', name,
      async *entries() {
        for (const [n, d] of node.dirs) yield [n, dirHandle(n, d)];
        for (const [n, f] of node.files) yield [n, fileHandle(n, f)];
      },
      async getDirectoryHandle(n) { const d = node.dirs.get(n); if (!d) throw new DOMException(n, 'NotFoundError'); return dirHandle(n, d); },
      async getFileHandle(n) { const f = node.files.get(n); if (!f) throw new DOMException(n, 'NotFoundError'); return fileHandle(n, f); },
    };
  }
  top.queryPermission = async () => ((await load()) ? 'granted' : 'denied');
  top.entries = async function* entries() { const t = await load(); if (!t) throw new Error(top.problem); yield* dirHandle(top.name, t).entries(); };
  top.getDirectoryHandle = async (n) => { const t = await load(); if (!t) throw new DOMException(n, 'NotFoundError'); return dirHandle(top.name, t).getDirectoryHandle(n); };
  top.getFileHandle = async (n) => { const t = await load(); if (!t) throw new DOMException(n, 'NotFoundError'); return dirHandle(top.name, t).getFileHandle(n); };
  return top;
}
