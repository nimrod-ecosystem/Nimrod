// routine.js - A TASK THAT IS A ROUTINE: steps walked one at a time, a schedule, every run recorded, missed runs flagged
// (row 2.559, note JE 1; medical's MD 1 items a to c). PURE: text in, text out; nothing here touches a disk or a clock.
//
// Mike, 2026-12-12: the home log, care checklists and reminders go into the shared task list rather than a separate care
// app. His example: giving medicine, the task walks him through its steps, and each step's check is timestamped and kept.
//
// A ROUTINE IS AN ORDINARY TASK IN THE TO-DO FILE (todo_md.js) WITH OBSIDIAN TASKS' REPEAT SIGN IN ITS WORDS:
//
//     - [ ] Water the plants 🕒 08:00 18:00 🔁 every day ^t7f3a
//         - [ ] Fill the can
//         - Use the rain barrel when it has water.
//         - [ ] The two by the window
//         - [ ] The fern, a little only
//
//   * 🔁 and its rule are the Obsidian Tasks plugin's own recurrence sign and wording ("every day", "every weekday",
//     "every week on Monday, Thursday", "every 2 days", "every month on the 1st"), checked against its docs 2026-12-10
//     (Reference/Task Formats). The rules read here are the list above; any other rule still shows, as "repeats: ...",
//     and is not tracked for missed runs (said on the panel, not guessed).
//   * 🕒 and the times of day are NOT part of Obsidian Tasks (it has dates, not times). Put them BEFORE 🔁: the plugin
//     reads its signs from the end of the line, so a 🕒 after the rule would hide the rule from it. Read in either order
//     here. No times: once a day, any time that day.
//   * The steps are the task's indented lines, IN FILE ORDER: a checkbox is a step, a plain line is a note shown with
//     the step before it (or before the first step). The file's checkboxes are the routine's WRITTEN steps and are never
//     ticked by a run; a run's ticks go to its record. So the routine reads the same every time it is run.
//   * NO MEDICAL DEFAULTS (MD 1 b): the steps, and any "stop and call" line, are the caregiver's own words. Nothing here
//     writes, suggests or checks medical content.
//
// WHY THE SCHEDULE STAYS IN THE TASK'S WORDS, argued: todo_md.js and the helper's todo_md.py already keep unknown text
// byte for byte, so neither copy of the format changes and the two cannot drift over this. AGAINST: the words carry the
// signs, so this file strips them for showing (routineTitle). Accepted: one reader, here.
//
// THE RECORD: one markdown file per routine, "<Nimrod folder>/To-do/Records/<routine>.md" (the place is a setting; the
// health folder once the Nimrod folder is on E:, MD 4). Never a repository, never the server. Each run appended:
//
//     ## 2026-12-13 08:04 · for 08:00 · by mike · finished
//     - [x] 08:04 Fill the can
//     - [x] 08:06 The two by the window
//     - [-] 08:07 The fern, a little only (skipped)
//
//   Outcomes: "finished" (every step reached, done or skipped), "stopped at step N of M" (somebody pressed Stop), "left
//   unfinished" (nobody pressed anything for a while; the panel went back to the list). [-] is Obsidian Tasks' cancelled
//   sign, so a skipped step reads as one there too.

import { shownTime } from './clock_hours.js';

export const ROUTINE_SIGN = '🔁';
export const TIMES_SIGN = '🕒';
const RULE_RE = /🔁️?[ \t]*([^🕒📅⏳🛫➕❌✅🔺⏫🔼🔽⏬#^]*)/u;
const TIMES_RE = /🕒️?[ \t]*((?:\d{1,2}:\d{2}[ \t,]*)+)/u;
const CREATED_RE = /➕️?[ \t]*(\d{4}-\d{2}-\d{2})/u;     // Obsidian Tasks' "created on" sign
const TIME = /^(\d{1,2}):(\d{2})$/;
const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WEEKDAY_WORDS = Object.fromEntries(DAY_NAMES.flatMap((d, i) => [[d, i], [d.slice(0, 3), i], [`${d}s`, i]]));

const pad = (n) => String(n).padStart(2, '0');
export const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const timeOf = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const minutes = (hhmm) => { const m = TIME.exec(String(hhmm || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const dateAt = (day, hhmm) => {
  const [y, mo, da] = day.split('-').map(Number);
  const mins = minutes(hhmm) ?? 0;
  return new Date(y, mo - 1, da, Math.floor(mins / 60), mins % 60);
};
const addDays = (day, n) => { const d = dateAt(day, '12:00'); d.setDate(d.getDate() + n); return dayOf(d); };

/** True when a task's words say it repeats (Obsidian Tasks' 🔁). */
export const isRoutine = (task) => typeof task?.text === 'string' && task.text.includes(ROUTINE_SIGN);

/** Read a repeat rule. Returns { kind, ... , tracked } - tracked false for wording this file does not read. */
export function parseRule(text) {
  const raw = String(text || '').trim();
  const s = raw.toLowerCase().replace(/\s+when done$/, '').replace(/\s+/g, ' ').trim();
  let m;
  if (s === 'every day' || s === 'daily') return { kind: 'days', n: 1, raw, tracked: true };
  if ((m = /^every (\d+) days?$/.exec(s))) return { kind: 'days', n: Math.max(1, Number(m[1])), raw, tracked: true, needsAnchor: Number(m[1]) > 1 };
  if (s === 'every weekday') return { kind: 'week', days: [1, 2, 3, 4, 5], raw, tracked: true };
  if (s === 'every weekend') return { kind: 'week', days: [0, 6], raw, tracked: true };
  if ((m = /^every (?:week on )?(.+)$/.exec(s))) {
    const words = m[1].split(/\s*(?:,|\band\b)\s*/).filter(Boolean);
    const days = words.map((w) => WEEKDAY_WORDS[w]);
    if (words.length && days.every((d) => Number.isInteger(d))) return { kind: 'week', days: [...new Set(days)].sort(), raw, tracked: true };
  }
  if ((m = /^every month on the (\d{1,2})(?:st|nd|rd|th)?$/.exec(s))) {
    const day = Number(m[1]);
    if (day >= 1 && day <= 31) return { kind: 'month', day, raw, tracked: true };
  }
  return { kind: 'other', raw, tracked: false };
}

/** Does the rule fall on this day ("YYYY-MM-DD")? `anchor` is a day the rule counts from (the task's 📅), for "every N days". */
export function occursOn(rule, day, anchor = null) {
  if (!rule?.tracked) return false;
  const d = dateAt(day, '12:00');
  if (rule.kind === 'days') {
    if (rule.n === 1) return true;
    if (!anchor) return false;
    const diff = Math.round((d - dateAt(anchor, '12:00')) / 86400000);
    return diff >= 0 && diff % rule.n === 0;
  }
  if (rule.kind === 'week') return rule.days.includes(d.getDay());
  if (rule.kind === 'month') {
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    return d.getDate() === Math.min(rule.day, last);     // "the 31st" falls on the month's last day in a short month
  }
  return false;
}

/** The words with the routine's signs taken out, for showing. */
export function routineTitle(text) {
  return String(text || '').replace(RULE_RE, ' ').replace(TIMES_RE, ' ').replace(CREATED_RE, ' ').replace(/[ \t]+/g, ' ').trim();
}

/** "Every day at 08:00 and 18:00", for the panel. */
export function describe(r) {
  const times = r.times.map((t) => shownTime(t));   // as the clock is set
  const at = times.length ? ` at ${times.length > 1 ? `${times.slice(0, -1).join(', ')} and ${times[times.length - 1]}` : times[0]}` : '';
  if (!r.rule.tracked) return `Repeats: ${r.rule.raw || 'no rule given'}${at}`;
  const rule = r.rule.raw.replace(/^every/i, 'Every');
  return `${rule}${at}`;
}

/**
 * A task read as a routine, or null. `lines` are the file's lines (parseTodo's doc.lines), for the steps in file order.
 * { title, rule, times, anchor, steps: [{ text, notes }], intro: [notes before the first step] }
 */
export function parseRoutine(task, lines = []) {
  if (!isRoutine(task)) return null;
  const rm = RULE_RE.exec(task.text);
  const tm = TIMES_RE.exec(task.text);
  const times = tm ? [...new Set(tm[1].split(/[ \t,]+/).filter((t) => minutes(t) !== null && minutes(t) < 1440)
    .map((t) => { const x = minutes(t); return `${pad(Math.floor(x / 60))}:${pad(x % 60)}`; }))].sort() : [];
  // todo_md.js lifts ➕ off the line into task.created (2026-12-16, for the office's waiting cue); a task read some
  // other way may still carry it in its words.
  const created = task.created ? [null, task.created] : CREATED_RE.exec(task.text);
  const out = { title: routineTitle(task.text), rule: parseRule(rm ? rm[1] : ''), times, anchor: task.due || null,
    created: created ? created[1] : null, steps: [], intro: [], id: task.id || null };
  if (out.rule.needsAnchor && !out.anchor) out.rule = { ...out.rule, tracked: false, why: 'needs a 📅 date to count from' };
  // The task's indented lines, in order, until a line indented no deeper than the task.
  const width = (s) => { let n = 0; for (const c of /^[ \t]*/.exec(s)[0]) n += c === '\t' ? 4 : 1; return n; };
  const own = Number.isInteger(task.line) && lines[task.line] != null ? width(lines[task.line]) : 0;
  for (let i = (task.line ?? -1) + 1; i >= 1 && i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim()) continue;
    if (width(line) <= own) break;
    const box = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+\[[ xX-]\][ \t]?(.*)$/.exec(line);
    if (box) { out.steps.push({ text: box[1].replace(/[ \t]+\^[A-Za-z0-9-]+[ \t]*$/, '').trim(), notes: [] }); continue; }
    const li = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+(.*)$/.exec(line);
    const note = (li ? li[1] : line).trim();
    if (out.steps.length) out.steps[out.steps.length - 1].notes.push(note); else out.intro.push(note);
  }
  return out;
}

/** The routine's slots on one day: [{ day, time }] (time null: once that day, any time). Empty on a day it does not fall on. */
export function slotsOn(r, day) {
  if (!occursOn(r.rule, day, r.anchor)) return [];
  return r.times.length ? r.times.map((time) => ({ day, time })) : [{ day, time: null }];
}

/**
 * Which slot a run started at `now` is for: today's slot nearest to now that has no run yet (one already missed this
 * morning counts, so a late run is recorded against it); null time when today has no slot left (an extra run).
 */
export function slotForRun(r, runs, now) {
  const day = dayOf(now);
  const taken = new Set((runs || []).filter((x) => x.day === day).map((x) => x.forTime ?? ''));
  const open = slotsOn(r, day).filter((s) => !taken.has(s.time ?? ''));
  if (!open.length) return { day, time: null, extra: true };
  const at = now.getHours() * 60 + now.getMinutes();
  open.sort((a, b) => Math.abs((minutes(a.time) ?? at) - at) - Math.abs((minutes(b.time) ?? at) - at));
  return { ...open[0], extra: false };
}

/**
 * Each slot's state from `lookBackDays` ago to today: 'done' (a finished run), 'partial' (a run stopped or left
 * unfinished), 'missed' (no run, and its time is more than lateAfterMin past - for a slot with no time, the day is over),
 * 'due' (from earlyMin before its time until missed), 'later'.
 * Returns { slots, today, missed, next } - missed counts only slots with no run at all.
 * NOTHING BEFORE THE ROUTINE EXISTED IS MISSED: days are counted from its ➕ created date when the line has one, else
 * from its first recorded run, else from today. (Found writing the suite: a routine added this morning showed a week
 * of misses.)
 */
export function routineStatus(r, runs, now, { lateAfterMin = 60, earlyMin = 60, lookBackDays = 7 } = {}) {
  const today = dayOf(now);
  const slots = [];
  if (!r?.rule?.tracked) return { slots, today: [], missed: [], next: null };
  const first = (runs || []).reduce((m, x) => (!m || x.day < m ? x.day : m), null);
  const since = r.created || first || today;
  for (let k = Math.max(0, lookBackDays); k >= 0; k -= 1) {
    const day = addDays(today, -k);
    if (day < since) continue;
    for (const s of slotsOn(r, day)) {
      const run = (runs || []).find((x) => x.day === day && (x.forTime ?? null) === (s.time ?? null));
      let state;
      if (run) state = run.outcome === 'finished' ? 'done' : 'partial';
      else if (s.time === null) state = day < today ? 'missed' : 'due';
      else {
        const t = dateAt(day, s.time).getTime();
        const n = now.getTime();
        state = n > t + lateAfterMin * 60000 ? 'missed' : n >= t - earlyMin * 60000 ? 'due' : 'later';
      }
      slots.push({ ...s, state, run: run || null });
    }
  }
  return { slots, today: slots.filter((s) => s.day === today), missed: slots.filter((s) => s.state === 'missed'),
    next: slots.find((s) => s.state === 'due' || s.state === 'later') || null };
}

// ---- the record ----

const cleanLine = (s) => String(s ?? '').replace(/[\r\n]+/g, ' ').replace(/[ \t]+/g, ' ').trim();
const WHO_OK = /^[^\r\n·#]{1,60}$/;

/** A run's outcome words. */
export function outcomeWords(run) {
  const n = run.steps.length;
  if (run.outcome === 'stopped') return `stopped at step ${Math.min(run.at + 1, n)} of ${n}`;
  if (run.outcome === 'unfinished') return 'left unfinished';
  return 'finished';
}

/**
 * One run, as the markdown appended to the routine's record. run: { day, start ("HH:MM"), forTime, who, outcome
 * ('finished'|'stopped'|'unfinished'), at (the step it stopped on), steps: [{ text, state: 'done'|'skipped'|'todo', time }] }
 */
export function recordEntry(run) {
  const who = WHO_OK.test(String(run.who || '').trim()) ? ` · by ${cleanLine(run.who)}` : '';
  // "for 08:00": the slot it was for. "extra": a run on a day with no slot left. Neither: a once-a-day routine's run.
  const slot = run.forTime ? ` · for ${run.forTime}` : run.extra ? ' · extra' : '';
  const head = `## ${run.day} ${run.start}${slot}${who} · ${outcomeWords(run)}`;
  const body = run.steps.map((s) => (s.state === 'done' ? `- [x] ${s.time} ${cleanLine(s.text)}`
    : s.state === 'skipped' ? `- [-] ${s.time} ${cleanLine(s.text)} (skipped)` : `- [ ] ${cleanLine(s.text)} (not reached)`));
  return [head, ...body].join('\n');
}

/** The record file with one more run: a title the first time, a blank line between runs, the file's own line ending kept. */
export function appendRun(fileText, title, run) {
  const src = typeof fileText === 'string' ? fileText : '';
  const eol = src.includes('\r\n') ? '\r\n' : '\n';
  const entry = recordEntry(run).split('\n').join(eol);
  if (!src.trim()) return `# ${cleanLine(title)} - runs${eol}${eol}${entry}${eol}`;
  return `${src.replace(/(\r?\n)*$/, '')}${eol}${eol}${entry}${eol}`;
}

const HEAD_RE = /^## (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})(?: · for (\d{2}:\d{2})|( · extra))?(?: · by ([^·]+?))? · (finished|stopped at step (\d+) of (\d+)|left unfinished)\s*$/;

/** The runs in a record file, oldest first: [{ day, start, forTime, who, outcome, steps: [{ state, time, text }] }]. */
export function parseRecords(text) {
  const runs = [];
  let cur = null;
  for (const line of String(text || '').split(/\r?\n/)) {
    const h = HEAD_RE.exec(line);
    if (h) {
      cur = { day: h[1], start: h[2], forTime: h[3] || null, extra: !!h[4], who: h[5] ? h[5].trim() : null,
        outcome: h[6] === 'finished' ? 'finished' : h[6] === 'left unfinished' ? 'unfinished' : 'stopped', steps: [] };
      runs.push(cur);
      continue;
    }
    if (!cur) continue;
    const s = /^- \[([ x-])\] (?:(\d{2}:\d{2}) )?(.*?)(?: \((?:skipped|not reached)\))?$/.exec(line);
    if (s) cur.steps.push({ state: s[1] === 'x' ? 'done' : s[1] === '-' ? 'skipped' : 'todo', time: s[2] || null, text: s[3] });
    else if (line.startsWith('#')) cur = null;
  }
  return runs;
}

/** A routine's record file name: its title with anything a file name cannot hold taken out, then ".md". */
export function recordFileName(title) {
  const clean = String(title ?? '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 120);
  return `${clean || 'Routine'}.md`;
}
