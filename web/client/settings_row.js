// settings_row.js — A DASHBOARD'S SETTINGS ROW, OPENED SO THAT ITS SAVES ARE MERGED. The one way for a page to write it.
//
// The whole arrangement of a screen is ONE key of this row (`kiosk`), and state.js's ordinary answer to a refused save keeps a
// changed key whole. So a page that opened the row with plain `createState` laid its copy of the arrangement over a change another
// device had saved a moment before, and said nothing. The screen itself has merged since 2026-10-04; Home's composer, the corner
// clock's corner, an example's settings and the dashboard maker did not (found 2026-12-30, from a kiosk check whose stand-in for
// "the other device" saved the same plain way, and failed on a busy computer).
//
// CHECKED FIRST: the rule is doc_merge.js `mergeSettingsDoc` and the option is state.js `merge`; neither is changed. This only puts
// them together, so a new page cannot forget to. dev/settings_row_test.html reads the pages and says so when one does.
//
// `onLost(paths)`: a change made here that gave way to the other device's (doc_merge.js argues which stands); `lostEditWords` words it.

import { createState } from './state.js';
import { mergeSettingsDoc } from './doc_merge.js';

/** For a host that makes its handles its own way (kiosk.js): what to add to the options. */
export const SETTINGS_ROW = Object.freeze({ merge: (base, mine, theirs) => mergeSettingsDoc(base, mine, theirs, { prefer: 'theirs' }) });

/** state.js `createState` for a dashboard's settings row. */
export const createSettingsRow = (options) => createState({ ...SETTINGS_ROW, ...options });
