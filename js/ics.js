// Calendar export (.ics): exam dates and upcoming timed tasks, for Apple or Google Calendar. The planner stays the
// main system; this is a one-way copy she can re-export any time. Pure (no DOM, no store) so it is unit tested in node.
// Times are "floating" (no time zone), so a calendar shows them at the same clock time the planner does.

const DEFAULT_TASK_MIN = 30;
const DEFAULT_EXAM_MIN = 180;
const encoder = new TextEncoder();

/** RFC 5545 text: backslash, semicolon, comma and newlines are escaped. */
export const icsText = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Lines longer than 75 bytes continue on the next line after a space (never splitting a character). */
export function fold(line) {
  const parts = [];
  let cur = '';
  let size = 0;
  for (const ch of line) {
    const n = encoder.encode(ch).length;
    if (size + n > (parts.length ? 74 : 75)) { parts.push(cur); cur = ''; size = 0; }
    cur += ch;
    size += n;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

const compact = (date) => date.replace(/-/g, '');
const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const fromMin = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}${String(min % 60).padStart(2, '0')}00`;
const nextDate = (date) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const LAST_MIN = 23 * 60 + 59;

/** Start and end lines for one event: all-day when there is no time, otherwise a timed block on that day. */
function when({ date, from, to, minutes }) {
  if (!from) return [`DTSTART;VALUE=DATE:${compact(date)}`, `DTEND;VALUE=DATE:${compact(nextDate(date))}`];
  const start = toMin(from);
  const asked = to ? toMin(to) : start + minutes;
  const end = Math.min(LAST_MIN, asked > start ? asked : start + DEFAULT_TASK_MIN);
  return [`DTSTART:${compact(date)}T${fromMin(start)}`, `DTEND:${compact(date)}T${fromMin(end)}`];
}

/** Everything worth putting in a calendar, from `from` (YYYY-MM-DD) onwards: exams (CA, per paper, B.Com) and timed tasks. */
export function calendarEvents(s, from) {
  const out = [];
  const add = (uid, title, date, extra = {}) => { if (date && date >= from) out.push({ uid, title, date, ...extra }); };
  add('ca-exam', 'CA Inter exam', s.profile?.examDate);
  (s.papers || []).forEach((p) => add(`paper-${p.id}`, `CA Inter exam: ${p.name}`, p.examDate, { from: p.examTime || '', minutes: DEFAULT_EXAM_MIN }));
  (s.bcom?.subjects || []).forEach((b) => add(`bcom-${b.id}`, `B.Com exam: ${b.name}`, b.examDate, { from: b.examTime || '', minutes: DEFAULT_EXAM_MIN }));
  (s.tasks || []).filter((t) => t.from && !t.done).forEach((t) => add(`task-${t.id}`, t.title, t.date, {
    from: t.from, to: t.to || '', minutes: Number(t.duration) || DEFAULT_TASK_MIN, notes: t.notes || '',
  }));
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.from || '').localeCompare(b.from || ''));
}

/** A complete .ics file. UIDs are stable, so importing a newer export updates events instead of duplicating them. */
export function buildIcs(events, now = new Date()) {
  const stamp = `${now.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CA Atelier//Planner//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:CA Atelier'];
  events.forEach((e) => {
    lines.push('BEGIN:VEVENT', `UID:${e.uid}@ca-atelier`, `DTSTAMP:${stamp}`, ...when(e), `SUMMARY:${icsText(e.title)}`);
    if (e.notes) lines.push(`DESCRIPTION:${icsText(e.notes)}`);
    lines.push('END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
