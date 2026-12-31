// Turn a pasted Muse plan (JSON or a plain list of lines) into task drafts she can review. Pure: node tests it.
// Nothing here touches the planner: the UI shows the drafts, she approves or edits each one, and only then are tasks added.
import { addDays, parseKey, dateKey } from './util.js';

const MAX_ITEMS = 100;
const PRIORITIES = ['high', 'medium', 'low'];
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n) => String(n).padStart(2, '0');

/** '2pm', '14:30', '9' -> 'HH:MM', or '' when it is not a time. `meridiem` lets '2-4pm' share its 'pm'. */
export function parseTime(raw, meridiem = '') {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(String(raw ?? '').trim());
  if (!m) return '';
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  const ap = (m[3] || meridiem).toLowerCase();
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  return h > 23 || min > 59 ? '' : `${pad(h)}:${pad(min)}`;
}

/** 'today', 'tomorrow', 'Fri', '2026-12-05', '5 Dec', 'Dec 5th', '05/12' -> ISO date, or '' when it is not a date. */
export function parseDate(raw, today) {
  const s = String(raw ?? '').trim().toLowerCase().replace(/[,.]/g, ' ').replace(/\s+/g, ' ').replace(/(\d)(st|nd|rd|th)\b/g, '$1');
  if (!s) return '';
  if (s === 'today') return today;
  if (s === 'tomorrow') return addDays(today, 1);
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return valid(`${m[1]}-${m[2]}-${m[3]}`);
  const year = Number(today.slice(0, 4));
  const withYear = (y, mo, d) => {
    const iso = valid(`${y}-${pad(mo)}-${pad(d)}`);
    return iso && !m?.[3] && iso < addDays(today, -60) ? valid(`${y + 1}-${pad(mo)}-${pad(d)}`) : iso;
  };
  const named = (mon) => MONTHS.findIndex((x) => mon.startsWith(x)) + 1;
  m = /^(?:[a-z]+ )?(\d{1,2}) ([a-z]{3,9})(?: (\d{4}))?$/.exec(s);          // (Thu) 5 Dec (2026)
  if (m && named(m[2])) return withYear(Number(m[3] || year), named(m[2]), Number(m[1]));
  m = /^(?:[a-z]+ )?([a-z]{3,9}) (\d{1,2})(?: (\d{4}))?$/.exec(s);          // Dec 5 (2026)
  if (m && named(m[1])) return withYear(Number(m[3] || year), named(m[1]), Number(m[2]));
  m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(s);                       // 05/12 (2026), day first
  if (m) return withYear(Number(m[3] || year), Number(m[2]), Number(m[1]));
  const wd = WEEKDAYS.indexOf(s.slice(0, 3));
  if (wd >= 0 && /^[a-z]+$/.test(s) && s.length <= 9) {                      // 'friday': the next one, today included
    for (let i = 0; i < 7; i++) if (parseKey(addDays(today, i)).getDay() === wd) return addDays(today, i);
  }
  return '';
}
const valid = (iso) => { const d = parseKey(iso); return Number.isNaN(d.getTime()) || dateKey(d) !== iso ? '' : iso; };

const priorityIn = (text) => {
  const m = /\[(high|medium|low)\]|\((high|medium|low)\)|!(high|low)\b|\b(high|low) priority\b/i.exec(text);
  return { priority: (m && (m[1] || m[2] || m[3] || m[4]).toLowerCase()) || '', rest: m ? text.replace(m[0], ' ') : text };
};
const paperIn = (text, papers) => {
  for (const p of papers) {
    const m = new RegExp(`[\\[(]\\s*${p.short.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[\\])]`, 'i').exec(text);
    if (m) return { paper: p.id, rest: text.replace(m[0], ' ') };
  }
  return { paper: '', rest: text };
};
const tidy = (s) => s.replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').replace(/^[\s:–—-]+|[\s:–—-]+$/g, '');

const TIME = '\\d{1,2}(?::\\d{2})?\\s*(?:am|pm)?';
const RANGE = new RegExp(`^(${TIME})\\s*(?:-|–|—|to|until)\\s*(${TIME})(?![\\d:])`, 'i');
const SINGLE = new RegExp(`^(\\d{1,2}:\\d{2}\\s*(?:am|pm)?|\\d{1,2}\\s*(?:am|pm))(?![\\d:])`, 'i');

function splitTimes(line) {
  let m = RANGE.exec(line);
  if (m) {
    const end = m[2].match(/(am|pm)$/i)?.[1] ?? '';
    const startHasAp = /(am|pm)$/i.test(m[1].trim());
    let from = parseTime(m[1], startHasAp ? '' : end);
    const to = parseTime(m[2]);
    if (from && to && from > to && !startHasAp && end) from = parseTime(m[1], 'am'); // '11-1pm' means 11am-1pm
    if (from && to) return { from, to, rest: line.slice(m[0].length) };
  }
  m = SINGLE.exec(line);
  const from = m && parseTime(m[1]);
  return from ? { from, to: '', rest: line.slice(m[0].length) } : { from: '', to: '', rest: line };
}

/** Marks an item as a Top 3 priority: a star, [top3], (top 3) or #top3. */
const STAR = /⭐|[[(]\s*top ?3\s*[\])]|#top3/i;
const DATE_ONLY = /^(?:#+\s*)?(?:day\s*\d+\s*[:\-–]\s*)?([\w ,./-]+?)\s*:?\s*$/i;

/** Parse the plain-text form. Lines that are not bullets and have no time are treated as chat and skipped. */
function parseLines(text, ctx) {
  const items = [];
  let skipped = 0;
  let date = ctx.defaultDate;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^>+\s*/, '');
    if (!line) continue;
    const bullet = /^(?:[-*•▪◦]\s+|\d+[.)]\s+)(?:\[[ xX]?\]\s*)?/.exec(line);
    const top3 = STAR.test(line);
    const body = tidy((bullet ? line.slice(bullet[0].length) : line).replace(new RegExp(STAR, 'gi'), ' '));
    // '5 Dec: 10:00-11:00 Revise AS 2' puts the date in front of the item itself.
    const lead = /^(\S+(?: \S+)?)\s*[:–—-]\s+(.+)$/.exec(body);
    const leadDate = lead && parseDate(lead[1], ctx.today);
    const { from, to, rest } = splitTimes(leadDate ? lead[2] : body);
    if (!bullet && !from) {                                // a date heading, or chat we should ignore
      const heading = DATE_ONLY.exec(body.replace(/^[\w ]*?plan for\s+/i, ''));
      const found = heading && parseDate(heading[1], ctx.today);
      if (found) date = found; else skipped += 1;
      continue;
    }
    items.push(draft(ctx, { title: rest, date: leadDate || date, from, to, top3 }));
  }
  return { items, skipped };
}

function draft(ctx, { title, date, from, to, priority = '', type = '', paper = '', top3 = false, notes = '' }) {
  const pr = priorityIn(title);
  const pp = paperIn(pr.rest, ctx.papers);
  return {
    title: tidy(pp.rest).slice(0, 160), date: date || ctx.defaultDate, from, to: from ? to : '',
    priority: PRIORITIES.includes(priority) ? priority : pr.priority || 'medium', type, paper: paper || pp.paper,
    top3: Boolean(top3), notes: String(notes || '').slice(0, 300),
  };
}

const first = (o, keys) => keys.map((k) => o[k]).find((v) => v !== undefined && v !== null && v !== '');
function fromJson(value, ctx) {
  const list = Array.isArray(value) ? value : first(value, ['tasks', 'plan', 'items', 'schedule']);
  if (!Array.isArray(list)) return null;
  const items = [];
  let skipped = 0;
  for (const o of list) {
    if (typeof o !== 'object' || o === null) { skipped += 1; continue; }
    const title = String(first(o, ['title', 'task', 'name']) ?? '').trim();
    if (!title) { skipped += 1; continue; }
    const paperRaw = String(first(o, ['paper']) ?? '').toLowerCase();
    items.push(draft(ctx, {
      title, date: parseDate(first(o, ['date', 'day']), ctx.today) || ctx.defaultDate,
      from: parseTime(first(o, ['from', 'start', 'startTime'])), to: parseTime(first(o, ['to', 'end', 'endTime'])),
      priority: String(first(o, ['priority']) ?? '').toLowerCase(), type: String(first(o, ['type', 'category']) ?? ''),
      paper: ctx.papers.find((p) => p.id.toLowerCase() === paperRaw || p.short.toLowerCase() === paperRaw)?.id ?? '',
      top3: Boolean(first(o, ['top3', 'top', 'topPriority'])), notes: first(o, ['notes', 'note']),
    }));
  }
  return { items, skipped };
}

/**
 * @param ctx { today, defaultDate, papers:[{id,short}] }
 * @returns {{items:Array, skipped:number, truncated:boolean}}  never throws; empty items means nothing usable was found
 */
export function parseMusePlan(input, ctx) {
  const text = String(input ?? '').trim().replace(/^```[a-z]*\n?|\n?```$/gi, '').trim();
  let result = null;
  if (/^[[{]/.test(text)) {
    try { result = fromJson(JSON.parse(text), ctx); } catch { result = null; }
  }
  result = result ?? parseLines(text, ctx);
  const items = result.items.filter((i) => i.title);
  return { items: items.slice(0, MAX_ITEMS), skipped: result.skipped + (result.items.length - items.length), truncated: items.length > MAX_ITEMS };
}
