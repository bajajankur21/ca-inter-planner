// Global search: one flat index over everything she writes, and a ranked match. Pure (no DOM, no store) so it is
// unit tested in node; js/searchUi.js shows the box and the results.

/** What each kind of result is called, and which page it opens. */
export const KINDS = {
  task: ['Task', 'daily'],
  library: ['Task library', 'library'],
  chapter: ['Chapter', 'study'],
  lecture: ['Lecture', 'study'],
  doubt: ['Doubt', 'doubts'],
  mistake: ['Mistake', 'doubts'],
  goal: ['Goal', 'goals'],
  note: ['Day note', 'daily'],
  session: ['Focus note', 'daily'],
  bcom: ['B.Com', 'bcom'],
  habit: ['Habit', 'habits'],
  skill: ['Skill sprint', 'skills'],
  mock: ['Mock / paper', 'mocks'],
  occasion: ['Occasion', 'daily'],
};
const DAY_FIELDS = ['notes', 'wins', 'affirmation', 'workout'];
export const MAX_RESULTS = 30;

const entry = (kind, title, { sub = '', text = '', date = '' } = {}) => ({ kind, title: String(title || '').trim(), sub, date, text: String(text || '') });

/** Every searchable thing as {kind, title, sub, date, text}. Titles are the visible line; text is extra matched words. */
export function buildIndex(s) {
  const paperShort = Object.fromEntries((s.papers || []).map((p) => [p.id, p.short]));
  const out = [];
  (s.tasks || []).forEach((t) => out.push(entry('task', t.title, { sub: [t.type, paperShort[t.paper]].filter(Boolean).join(' · '), text: t.notes, date: t.date })));
  (s.library || []).filter((x) => !x.archived).forEach((x) => out.push(entry('library', x.title, { sub: x.type || '', text: x.notes })));
  (s.papers || []).forEach((p) => p.chapters.forEach((c) => {
    out.push(entry('chapter', c.name, { sub: p.short, text: c.notes }));
    (c.lectures || []).forEach((l) => out.push(entry('lecture', l.title, { sub: `${p.short} · ${c.name}`, text: l.notes })));
  }));
  (s.doubts || []).forEach((d) => out.push(entry('doubt', d.text, { sub: d.resolved ? 'Resolved' : 'Open', text: d.answer, date: d.date })));
  (s.mistakes || []).forEach((m) => out.push(entry('mistake', m.text, { sub: paperShort[m.paper] || '', text: m.fix, date: m.date })));
  (s.goals || []).forEach((g) => out.push(entry('goal', g.title, { sub: g.month || '', text: (g.steps || []).map((st) => st.text).join(' ') })));
  Object.entries(s.days || {}).forEach(([date, d]) => {
    const text = DAY_FIELDS.map((k) => d?.[k]).filter((v) => typeof v === 'string' && v.trim()).join(' · ');
    if (text) out.push(entry('note', text.slice(0, 120), { text, date }));
  });
  (s.sessions || []).filter((x) => x.note).forEach((x) => out.push(entry('session', x.note, { sub: x.label || '', date: x.date })));
  (s.bcom?.subjects || []).forEach((b) => {
    out.push(entry('bcom', b.name, { date: b.examDate, text: (b.topics || []).map((t) => t.name).join(' ') }));
    (b.questions || []).forEach((q) => out.push(entry('bcom', q.text, { sub: b.name })));
  });
  (s.habits || []).forEach((h) => out.push(entry('habit', h.name)));
  (s.skills || []).forEach((k) => out.push(entry('skill', k.name, { text: k.goal })));
  (s.mocks || []).forEach((m) => out.push(entry('mock', m.title, { sub: [m.kind?.toUpperCase(), paperShort[m.paper]].filter(Boolean).join(' · '), text: m.notes, date: m.date })));
  (s.occasions || []).forEach((o) => out.push(entry('occasion', o.name, { date: o.date })));
  return out.filter((e) => e.title);
}

/**
 * Entries containing every word of the query, best first: title starts with it, then title contains it, then
 * found elsewhere. Ties: newest date first. Case-insensitive.
 */
export function search(index, query, limit = MAX_RESULTS) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const words = q.split(/\s+/);
  const rank = (e) => {
    const title = e.title.toLowerCase();
    return title.startsWith(q) ? 0 : title.includes(q) ? 1 : 2;
  };
  return index
    .filter((e) => {
      const hay = `${e.title} ${e.sub} ${e.text}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    })
    .map((e) => ({ ...e, rank: rank(e) }))
    .sort((a, b) => a.rank - b.rank || (b.date || '').localeCompare(a.date || ''))
    .slice(0, limit);
}
