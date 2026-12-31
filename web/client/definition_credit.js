// definition_credit.js — WHERE A MEANING CAME FROM, in words, for every place that shows one (row 2.730).
//
// Mike, 2026-12-23: "I think we should be giving sources of the definitions no matter where they're used ... anytime a definition is
// shown." One home, so Did you know, Word Hands, Data info, Word builder, Crossword, Spelling and Word Forge say it the same way.
//
// THE ADDRESS IS WRITTEN OUT, NOT A LINK: these are shown on screens somebody cannot get back from a web page on. A licence that asks
// for a link (CC BY, CC BY-SA) takes the address, and ATTRIBUTIONS.md has the links.
// A MEANING IS REWORDED from its source (the researched words) or shown AS WRITTEN there (`asWritten`), and the line says which: both
// licences ask that a change is told. A card can hold both: `firstFrom` is where its first meanings are from, as written there.

const licenceOf = (s) => (s.licence ? ` (${s.licence})` : '');

/** The line under a card or a meaning. '' for an item that names no source and is not a word. PURE. */
export function creditWords(item) {
  if (!item) return '';
  if (item.byNimrod) return 'Nimrod’s own words, not checked in a dictionary';
  const all = item.sources || [];
  const s = all[0];
  if (item.kind === 'word') {
    if (!s) return 'Meaning written for this site';
    const written = (list) => `From ${list.map((x) => `${x.title}${x.address ? `, ${x.address}` : ''}${licenceOf(x)}`).join(' and ')}, some meanings left out or shortened`;
    if (item.firstFrom?.length) return `${written(item.firstFrom)}. The rest based on ${s.title}${licenceOf(s)}, reworded`;
    if (!item.asWritten) return `Meaning based on ${s.title || s.publisher || 'a source'}${licenceOf(s)}, reworded`;
    return written(all);
  }
  if (item.kind === 'proverb' && s) return `From ${s.title}, at ${s.publisher}${licenceOf(s)}${item.meansSource && item.meansSource.title !== s.title ? `. What it means: from ${item.meansSource.title}, at ${item.meansSource.publisher}` : ''}`;      // which old book, not only who has it now
  return s ? `From ${s.publisher || s.title || 'a source'}${licenceOf(s)}` : '';
}

/** The same for a question pack's words: the pack's own `source`, which every pack has (packs.js). PURE. */
export function packCredit(pack) {
  const s = pack && pack.source;
  const name = s && typeof s.name === 'string' ? s.name.trim().replace(/\.$/, '') : '';
  return name ? `Meanings from: ${name}${licenceOf(s)}` : '';
}
