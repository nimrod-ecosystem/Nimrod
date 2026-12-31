// catalog_share.js - ONE SHARE OF THE MODULES, for a suite that opens every one and waits on each (idle_cost, talk_on_open).
//
// `?part=2/4` is the second of four. web/tools/suite_parts.py gives the shares to different machines on GitHub, because the
// waiting is the test and cannot be made shorter. No `?part` is all of them, as at home.
// In runs, not every fourth: a module that leaves something working is seen on the rows after it, so neighbors stay together.
export function shareOf(list, search = location.search) {
  const said = new URLSearchParams(search).get('part');
  if (said === null) return list;
  const [, k, n] = (/^(\d+)\/(\d+)$/.exec(said) || []).map(Number);
  if (!(k >= 1 && k <= n)) throw new Error(`?part=${said} is not a share, such as 2/4`);
  return list.slice(Math.floor(((k - 1) * list.length) / n), Math.floor((k * list.length) / n));
}
