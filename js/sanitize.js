// Safety checks for everything that enters the planner. Browser storage, the cloud copy and backup files all pass
// through store.js hydrate(), which calls sanitizeState(). Pure (no DOM, no store) so it is unit tested in node.
//
// Rule: safety, not opinions.
//  - Values that end up inside HTML attributes, CSS or URLs must match strict patterns: ids, keys, dates, times,
//    colours, priorities, numbers and image sources. A bad one is repaired, or dropped when it cannot be.
//  - Free text is kept exactly as typed (it is escaped when shown), with no length limits.
//  - Unknown fields and collections pass through untouched, so an older copy of the app never strips newer data.

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const KEY = /^[\w|:.-]{1,160}$/;                 // reminder keys, e.g. `abc123|start|2026-12-01T10:00`
const TOKEN = /^[a-z][a-z-]{0,23}$/;             // priority, habit schedule, reminder kind, goal area
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;
const COLOR = /^#[0-9a-fA-F]{3,8}$/;
const NUMERIC = /^-?\d{1,15}(\.\d{1,6})?$/;
const IMAGE = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const FALLBACK_COLOR = '#d8cfc8';

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/** Clean only the fields an object already has: nothing is ever added, so valid data comes out identical. */
const fields = (obj, spec) => ({ ...obj, ...Object.fromEntries(Object.entries(spec).filter(([k]) => k in obj).map(([k, clean]) => [k, clean(obj[k])])) });

/**
 * Clean a merged planner state (defaults + saved data).
 * @param {object} raw     state to check (not modified)
 * @param {object} base    defaults(): fallback values for numbers and paper colours
 * @param {() => string} newId  id generator for repaired ids
 * @returns {{ state: object, repairs: number }} repairs = how many values had to change
 */
export function sanitizeState(raw, base, newId) {
  let repairs = 0;
  const fix = (value) => { repairs++; return value; };

  // Missing and null values are left alone (the app treats them as "not set"); only wrong values are repaired.
  const id = (v) => (typeof v === 'string' && ID.test(v) ? v : fix(newId()));
  const match = (re) => (v) => (v == null || v === '' || (typeof v === 'string' && re.test(v)) ? v : fix(''));
  const ref = match(ID);
  const date = match(DATE);
  const month = match(MONTH);
  const time = match(TIME);
  const token = (fallback) => (v) => (v == null || (typeof v === 'string' && TOKEN.test(v)) ? v : fix(fallback));
  // Numbers typed into forms may be saved as numeric strings ("6"); both are safe, so both are kept as they are.
  const num = (fallback) => (v) => (v == null || Number.isFinite(v) || (typeof v === 'string' && NUMERIC.test(v)) ? v : fix(fallback));
  const dates = (list) => (Array.isArray(list) ? list.filter((d) => (typeof d === 'string' && DATE.test(d)) || fix(false)) : fix([]));
  /** Keep only objects (anything else in a list cannot be planner data), then clean each one. */
  const each = (list, clean) => (Array.isArray(list) ? list.filter((x) => isObject(x) || fix(false)).map(clean) : fix([]));
  /** Object keyed by date or month: drop bad keys, keep only object values. */
  const keyed = (obj, re, clean = (v) => v) => (isObject(obj)
    ? Object.fromEntries(Object.entries(obj).filter(([k, v]) => (re.test(k) && isObject(v)) || fix(false)).map(([k, v]) => [k, clean(v)]))
    : fix({}));

  const paperColor = Object.fromEntries(base.papers.map((p) => [p.id, p.color]));
  const color = (p) => (v) => (typeof v === 'string' && COLOR.test(v) ? v : fix(paperColor[p.id] ?? FALLBACK_COLOR));
  /** Number fields of profile/timer, judged against the type of the default value. */
  const numbers = (defaults) => Object.fromEntries(Object.keys(defaults).filter((k) => typeof defaults[k] === 'number').map((k) => [k, num(defaults[k])]));

  const profile = isObject(raw.profile) ? raw.profile : fix(base.profile);
  const timer = isObject(raw.timer) ? raw.timer : fix(base.timer);
  /** {stage: 'YYYY-MM-DD'} maps on a chapter (when a step was ticked, when a revision was moved to). */
  const stageDates = (obj) => (isObject(obj)
    ? Object.fromEntries(Object.entries(obj).filter(([k, v]) => (TOKEN.test(k) && (v === '' || (typeof v === 'string' && DATE.test(v)))) || fix(false)))
    : fix({}));

  // One cleaner per kind of thing, shared by its list and by the trash (a restored item must be as safe as a live one).
  const clean = {
    task: (t) => fields(t, {
      id, date, from: time, to: time, priority: token('medium'), paper: ref, skill: ref, doneAt: num(0), duration: num(0), libId: ref, chapter: ref,
      snooze: (s) => (s === null || s === undefined ? s : isObject(s) ? fields(s, { at: num(0), of: token('start') }) : fix(null)),
    }),
    library: (x) => fields(x, { id, paper: ref, priority: token('medium'), duration: num(0), uses: num(0), lastUsed: num(0) }),
    chapter: (c) => fields(c, {
      id, markDates: stageDates, revDue: stageDates, qAttempted: num(0), qCorrect: num(0), confidence: token('average'), weight: token('medium'),
      lectures: (l) => each(l, (x) => fields(x, { id, no: num(0), duration: num(0), watched: num(0), doneOn: date })),
    }),
    habit: (h) => fields(h, { id, days: dates, schedule: token('week') }),
    doubt: (d) => fields(d, { id, paper: ref, chapter: ref, lecture: ref, date }),
    mistake: (m) => fields(m, { id, paper: ref, chapter: ref, source: token('qbank'), date }),
    mock: (m) => fields(m, { id, paper: ref, kind: token('mock'), date, marks: num(null), outOf: num(100) }),
    bcom: (b) => fields(b, {
      id, examDate: date, examTime: time,
      topics: (l) => each(l, (t) => fields(t, { id, status: token('todo') })),
      questions: (l) => each(l, (q) => fields(q, { id })),
    }),
  };
  const trashEntry = (e) => {
    const kept = fields(e, { id, kind: token('task'), from: ref, deletedAt: num(0) });
    return clean[kept.kind] && isObject(kept.item) ? { ...kept, item: clean[kept.kind](kept.item) } : fix(null);
  };

  const state = {
    ...raw,
    profile: fields(profile, {
      ...numbers(base.profile), examDate: date, quietFrom: time, quietTo: time, theme: token('dark'), bcomMode: token('light'), revisionDay: token('saturday'),
    }),
    timer: fields(timer, numbers(base.timer)),
    tasks: each(raw.tasks, clean.task),
    days: keyed(raw.days, DATE, (d) => fields(d, { water: num(0), wake: time, bed: time, restart: (r) => (isObject(r) ? fields(r, { top: ref, small: ref }) : fix(null)) })),
    habits: each(raw.habits, clean.habit),
    habitNotes: keyed(raw.habitNotes, MONTH),
    goals: each(raw.goals, (g) => fields(g, { id, month, area: token('studies'), steps: (list) => each(list, (st) => fields(st, { id })) })),
    // A vision image is a picture she uploaded, always stored as a data: URL. Anything else (a web address that
    // could track her, or script) cannot come from the app, so that image is dropped.
    vision: each(raw.vision, (v) => fields(v, { id })).filter((v) => (typeof v.src === 'string' && IMAGE.test(v.src)) || fix(false)),
    papers: each(raw.papers, (p) => fields(p, { id, color: color(p), examDate: date, examTime: time, chapters: (list) => each(list, clean.chapter) })),
    sessions: each(raw.sessions, (s) => fields(s, { id, date, paper: ref, task: ref, chapter: ref, lecture: ref, minutes: num(0), ts: num(0) })), // note: free text
    skills: each(raw.skills, (k) => fields(k, { id, start: date, length: num(30), days: dates, paused: (v) => v === true })),
    reminderLog: each(raw.reminderLog, (r) => fields(r, {
      key: (v) => (typeof v === 'string' && KEY.test(v) ? v : fix(newId())), taskId: ref, kind: token('start'), at: num(0),
    })),
    occasions: each(raw.occasions, (o) => fields(o, { id, date, study: token('off') })),
    // Missing = data from before B.Com existed: left out (the store's defaults fill it), not a repair.
    ...(raw.bcom !== undefined && { bcom: isObject(raw.bcom) ? fields(raw.bcom, { subjects: (list) => each(list, clean.bcom) }) : fix({ subjects: [] }) }),
    // Newer collections: missing = older data, left to the store's defaults (not a repair).
    ...(raw.library !== undefined && { library: each(raw.library, clean.library) }),
    ...(raw.doubts !== undefined && { doubts: each(raw.doubts, clean.doubt) }),
    ...(raw.mistakes !== undefined && { mistakes: each(raw.mistakes, clean.mistake) }),
    ...(raw.mocks !== undefined && { mocks: each(raw.mocks, clean.mock) }),
    ...(raw.trash !== undefined && { trash: each(raw.trash, trashEntry).filter((e) => e !== null) }),
    ...(raw.muse !== undefined && { muse: isObject(raw.muse) ? fields(raw.muse, {
      noteDate: date,
      share: (v) => (v == null ? v : isObject(v) ? fields(v, {
        preset: token('today'), from: date, to: date,
        cats: (c) => (isObject(c) ? Object.fromEntries(Object.entries(c).filter(([k, on]) => (TOKEN.test(k) && typeof on === 'boolean') || fix(false))) : fix({})),
      }) : fix(null)),
    }) : fix({ note: '', noteDate: '', share: null }) }),
  };
  return { state, repairs };
}
