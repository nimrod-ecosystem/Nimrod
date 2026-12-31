// share_zip.js - A SHARE FILE AND THE FILES THAT GO WITH IT, IN ONE ZIP (row 2.878, beta). share_file.js said this would be needed for somebody's own models.
//
// CHECKED FIRST: zip_store.js writes a zip and zip_read.js reads one. This is only which file is where in it, and how much is read of one that came from anybody.
//
//   project.nimrod.json     what share_file.js makes, the same as without a zip
//   files/<n>/<name>        the files of the n-th thing that has some
import { zipBytes } from './zip_store.js';
import { zipEntries, zipEntryBlob } from './zip_read.js';

export const MAIN = 'project.nimrod.json';
export const ZIP_MOST = 100000000;       // bytes, packed or not: all of it is in memory while it is made or opened, and a small computer has two gigabytes for everything. A guess
export const FILES_MOST = 200;           // a model is one file, or a few with its pictures
/** A name with no folder in it and nothing a computer minds. Pure. */
export const plainName = (v) => String(v || '').replace(/^.*[\\/]/, '').replace(/[\u0000-\u001f<>:"|?*]/g, '_').slice(0, 120) || 'file';

/** The zip: `groups` is [[{ name, blob }]], in order. Its bytes, or null when it would be too big. */
export async function makeShareZip(text, groups) {
  if (groups.flat().length > FILES_MOST || groups.flat().reduce((n, f) => n + f.blob.size, text.length) > ZIP_MOST) return null;
  const entries = [{ name: MAIN, text }];
  for (const [i, files] of groups.entries()) for (const f of files) entries.push({ name: `files/${i + 1}/${plainName(f.name)}`, bytes: new Uint8Array(await f.blob.arrayBuffer()) });
  return zipBytes(entries);
}
/** Whether a file somebody picked is a zip, by how it begins and not by its name. */
export async function isZip(file) { try { const b = new Uint8Array(await file.slice(0, 4).arrayBuffer()); return b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4; } catch { return false; } }

/** One from anybody: { main: File, group(n): Promise<[File]> } or { why }. What is packed small and comes out huge is stopped at the most there may be. */
export async function openShareZip(file) {
  if (file.size > ZIP_MOST) return { why: 'That file is too big to be opened here.' };
  const { entries, problem } = await zipEntries(file), main = entries.find((e) => e.name === MAIN);
  if (problem || !main) return { why: 'That zip is not something somebody saved from Nimrod to give away.' };
  if (entries.length > FILES_MOST + 1) return { why: 'There are too many files in that zip.' };
  let left = ZIP_MOST;
  const read = async (e) => { const b = await zipEntryBlob(file, e, '', { most: left }); left -= b.size; return new File([b], plainName(e.name)); };
  try {
    return { main: await read(main), async group(n) { const out = []; for (const e of entries) if (e.name.startsWith(`files/${n}/`) && e.name.split('/').length === 3) out.push(await read(e)); return out; } };
  } catch { return { why: 'That zip could not be read.' }; }
}
