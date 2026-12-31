// Single source of truth. Everything lives in one localStorage key, so a task typed once shows up on every page.
import { toast, uid } from './util.js';
import { sanitizeState } from './sanitize.js';

// Never rename: every device and backup reads this key. The app's visible name (CA Atelier) is separate.
const KEY = 'ca-inter-hq-v1';
// Too big for the cloud document (vision images are data URLs), so these stay on the device that added them.
const DEVICE_ONLY = ['vision'];

// CA Inter (ICAI scheme applicable from May 2024). Chapters are added by the student.
// Muted, clearly different tones that read well on the dark theme (and on the light one).
const PAPERS = [
  ['p1', 'P1', 'Advanced Accounting', 'Group I', '#c98a9b'],
  ['p2', 'P2', 'Corporate and Other Laws', 'Group I', '#d8a86a'],
  ['p3', 'P3', 'Taxation (Income Tax + GST)', 'Group I', '#9db89a'],
  ['p4', 'P4', 'Cost and Management Accounting', 'Group II', '#a99ac9'],
  ['p5', 'P5', 'Auditing and Ethics', 'Group II', '#d49a7a'],
  ['p6', 'P6', 'Financial Management and Strategic Management', 'Group II', '#8fb0c9'],
];
// The first version's pastel paper colours. A paper still on its old default moves to the new tone; a colour she
// picked herself is kept.
const OLD_PAPER_COLORS = { p1: '#f2b8c2', p2: '#f5d27a', p3: '#a9d3a5', p4: '#c3b3e3', p5: '#f4bf9a', p6: '#9cc6e4' };
const newPaperColor = Object.fromEntries(PAPERS.map(([id, , , , color]) => [id, color]));
const recolor = (p) => (p && OLD_PAPER_COLORS[p.id] && p.color === OLD_PAPER_COLORS[p.id] ? { ...p, color: newPaperColor[p.id] } : p);

/** Backups from both names are accepted; new ones say ca-atelier. */
const BACKUP_APPS = ['ca-atelier', 'ca-inter-hq'];

export const BLANK_DAY = Object.freeze({
  water: 0, mood: '', energy: '', wake: '', bed: '', affirmation: '', notes: '', workout: '', wins: '',
  meals: Object.freeze({ breakfast: '', lunch: '', snacks: '', dinner: '' }),
});

function defaults() {
  return {
    version: 1,
    profile: {
      name: '', examDate: '', attempt: '', weekStart: 1, dailyGoalHours: 6, saturdayGoalHours: 2, waterTarget: 8, sound: true,
      remindersOn: true, quietOn: false, quietFrom: '22:30', quietTo: '07:00', theme: 'dark',
      // Day types (js/dayType.js): Sunday rest on/off; CA study 'light' or 'pause' for bcomLeadDays days before a B.Com exam.
      sundayRest: true, bcomMode: 'light', bcomLeadDays: 2,
      revisionDay: 'saturday', // weekly revision (R3) lands on the next 'saturday' or 'monday'
    },
    timer: { focus: 25, short: 5, long: 15, longEvery: 4 },
    tasks: [],         // {id,title,date,from,to,priority,type,paper,top3,event,skill,done,doneAt,snooze:{at,of}|null}
    days: {},          // 'YYYY-MM-DD' -> BLANK_DAY shape
    habits: [],        // {id,name,days:['YYYY-MM-DD'],schedule?:'week'|'sunday',paused?} no schedule = 'week' (Mon-Sat)
    habitNotes: {},    // 'YYYY-MM' -> {reflection,learned}
    goals: [],         // {id,title,area,month,done,steps:[{id,text,done}]}
    vision: [],        // {id,src,caption}
    papers: PAPERS.map(([id, short, name, group, color]) => ({ id, short, name, group, color, chapters: [] })),
    sessions: [],      // {id,date,minutes,paper,chapter?,lecture?,task?,label,note?,distractions,ts}
    skills: [],        // {id,name,goal,length,start,days:['YYYY-MM-DD'],paused?}  days = manual "practised" ticks; one active at a time
    reminderLog: [],   // newest last: {key,taskId,kind,title,message,at,status:'shown'|'quiet'|'skipped',response}
    occasions: [],     // special days: {id,date:'YYYY-MM-DD',name,study:'off'|'light'|'normal'}
    bcom: { subjects: [] }, // {id,name,examDate,examTime,topics:[{id,name,status}],questions:[{id,text,done}]}
    library: [],       // reusable tasks: {id,title,type,paper,priority,duration,notes,fav,archived,uses,lastUsed} (js/library.js)
    trash: [],         // deleted things, kept 30 days: {id,kind,from,item,deletedAt} (js/trash.js)
    doubts: [],        // {id,text,paper,chapter,lecture,date,resolved,answer}
    mistakes: [],      // {id,text,fix,paper,chapter,source,date,revised}
    mocks: [],         // MTP/RTP/past paper attempts: {id,kind,paper,title,date,marks|null,outOf,notes} (pages/mocks.js)
    muse: { note: '', noteDate: '', share: null }, // Share with Muse: pasted note + last share choices (js/muse.js)
  };
}

/**
 * Defaults first, saved data on top (new settings appear without wiping old data), then the safety checks.
 * Every way data gets in (this browser, the cloud copy, a backup file) comes through here.
 */
function hydrateChecked(raw) {
  const base = defaults();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { state: base, repairs: 0 };
  const merged = {
    ...base,
    ...raw,
    profile: { ...base.profile, ...raw.profile },
    timer: { ...base.timer, ...raw.timer },
    bcom: { ...base.bcom, ...raw.bcom },
    muse: { ...base.muse, ...raw.muse },
    papers: Array.isArray(raw.papers) && raw.papers.length ? raw.papers.map(recolor) : base.papers,
  };
  return sanitizeState(merged, base, uid);
}
const hydrate = (raw) => hydrateChecked(raw).state;

function load() {
  try {
    return hydrate(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return defaults();
  }
}

let state = load();
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());
// Edits made on this device (not ones arriving from the cloud or another tab): the sync layer pushes these.
const editListeners = new Set();
const edited = () => editListeners.forEach((fn) => fn());

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    toast('Storage is full. Remove a few vision-board images or export a backup.');
    return false;
  }
}

// Another tab saved: pick it up so two open tabs never overwrite each other with stale data.
window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  state = load();
  notify();
});

export const store = {
  get state() { return state; },

  /** Mutate state, save, re-render. Use silent for typing in text boxes (keeps the cursor where it is). */
  update(mutator, { silent = false } = {}) {
    mutator(state);
    persist();
    edited();
    if (!silent) notify();
  },

  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  onLocalEdit(fn) {
    editListeners.add(fn);
    return () => editListeners.delete(fn);
  },

  /** Has anything been entered yet (here, or in a cloud copy)? Decides whether a first sign-in must ask before replacing data. */
  hasData(s = state) {
    return Boolean(s.tasks.length || s.sessions.length || s.habits.length || s.goals.length || s.skills.length || Object.keys(s.days).length
      || s.library?.length || s.doubts?.length || s.mistakes?.length
      || s.profile.name || s.profile.examDate || s.papers.some((p) => p.chapters.length));
  },

  /** The part of the state that syncs. */
  cloudData() {
    const copy = { ...state };
    DEVICE_ONLY.forEach((k) => delete copy[k]);
    return copy;
  },

  /** A copy of everything that syncs, taken before a bulk change or import so it can be undone in one tap. */
  snapshot() {
    return structuredClone(this.cloudData());
  },

  /** Put a snapshot back (undo). Device-only parts stay as they are now. A local edit, so it syncs. */
  restore(snap) {
    const keep = Object.fromEntries(DEVICE_ONLY.map((k) => [k, state[k]]));
    state = hydrate({ ...snap, ...keep });
    persist();
    edited();
    notify();
  },

  /** Take the cloud copy, keeping device-only parts. Not a local edit, so it is not pushed back. */
  applyCloud(data) {
    const keep = Object.fromEntries(DEVICE_ONLY.map((k) => [k, state[k]]));
    state = hydrate({ ...data, ...keep });
    persist();
    notify();
  },

  /** Read-only view of a day; never creates empty entries. */
  dayView(key) {
    const d = state.days[key];
    return d ? { ...BLANK_DAY, ...d, meals: { ...BLANK_DAY.meals, ...d.meals } } : BLANK_DAY;
  },

  /** Writable day record (call inside update). */
  dayRecord(s, key) {
    s.days[key] ??= { ...BLANK_DAY, meals: { ...BLANK_DAY.meals } };
    s.days[key].meals ??= { ...BLANK_DAY.meals };
    return s.days[key];
  },

  exportJson(data = state) {
    return JSON.stringify({ app: 'ca-atelier', exportedAt: new Date().toISOString(), data }, null, 2);
  },

  /** Replace everything with a backup file. Returns how many unsafe values had to be repaired (0 for a real backup). */
  importJson(text) {
    const parsed = JSON.parse(text);
    const data = BACKUP_APPS.includes(parsed?.app) ? parsed.data : parsed;
    if (!data || !Array.isArray(data.tasks) || !Array.isArray(data.papers)) throw new Error('Not a CA Atelier backup');
    const { state: checked, repairs } = hydrateChecked(data);
    state = checked;
    persist();
    edited();
    notify();
    return repairs;
  },

  reset() {
    state = defaults();
    persist();
    edited();
    notify();
  },
};
