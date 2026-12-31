// Mocks & past papers: log each MTP, RTP, past year paper or mock test with marks, see how each paper is trending,
// and send what went wrong straight to the Mistake Notebook.
import { store } from '../store.js';
import { esc, empty, field, openModal, onAction, icon, todayKey, fmt, uid, pct, plural, toast } from '../util.js';
import { moveToTrash } from '../trash.js';
import { openMistakeForm } from './doubts.js';

export const title = 'Every paper you sit makes the real one smaller.';
export const MOCK_KINDS = [['mtp', 'MTP (mock test paper)'], ['rtp', 'RTP (revision test paper)'], ['pyp', 'Past year paper'], ['mock', 'Other mock / test']];
const kindLabel = (k) => (MOCK_KINDS.find(([v]) => v === k)?.[1] ?? 'Paper').split(' (')[0];
const DEFAULT_OUT_OF = 100;

/** Percentage scored, or null when marks were not entered. */
export const scorePct = (m) => (m.outOf > 0 && m.marks != null ? pct(Number(m.marks), Number(m.outOf)) : null);

/** Per paper: attempts, average %, best %, and the last three scores oldest first (to see the trend). */
export function paperSummary(mocks, paperId) {
  const list = mocks.filter((m) => m.paper === paperId).sort((a, b) => a.date.localeCompare(b.date));
  const scores = list.map(scorePct).filter((v) => v !== null);
  return {
    attempts: list.length,
    avg: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    best: scores.length ? Math.max(...scores) : null,
    recent: scores.slice(-3),
  };
}

function summaryCards(s) {
  const rows = s.papers.map((p) => ({ p, sum: paperSummary(s.mocks, p.id) })).filter((r) => r.sum.attempts);
  if (!rows.length) return '';
  return `<div class="grid">${rows.map(({ p, sum }) => `<div class="card s4 area" style="--area:${esc(p.color)}">
    <h3>${esc(p.short)}</h3><p class="muted">${esc(plural(sum.attempts, 'attempt'))}</p>
    <div class="spread"><span>Average <b>${sum.avg ?? '-'}%</b></span><span>Best <b>${sum.best ?? '-'}%</b></span></div>
    ${sum.recent.length > 1 ? `<p class="muted small">Recent: ${sum.recent.map((v) => `${v}%`).join(' → ')}</p>` : ''}</div>`).join('')}</div>`;
}

function attemptRow(m, papers) {
  const paper = papers.find((p) => p.id === m.paper);
  const score = scorePct(m);
  return `<div class="item mock-row">
    <span class="tag">${esc(kindLabel(m.kind))}</span>
    <span class="grow">${esc(m.title)}<small class="chapter-meta">${esc([paper?.short, fmt(m.date, { day: 'numeric', month: 'short', year: 'numeric' }), m.notes].filter(Boolean).join(' · '))}</small></span>
    <span class="time">${score === null ? 'No marks yet' : `${esc(m.marks)}/${esc(m.outOf)} · ${score}%`}</span>
    <button class="btn small" data-act="mock-mistake" data-id="${esc(m.id)}">Log a mistake</button>
    <button class="icon-btn" data-act="mock-edit" data-id="${esc(m.id)}" aria-label="Edit ${esc(m.title)}">${icon('edit')}</button>
    <button class="icon-btn" data-act="mock-del" data-id="${esc(m.id)}" aria-label="Delete ${esc(m.title)}">${icon('x')}</button></div>`;
}

export function render(el) {
  const s = store.state;
  const list = s.mocks.slice().sort((a, b) => b.date.localeCompare(a.date));
  el.innerHTML = `
  <div class="sect"><div><h3>Mocks &amp; past papers</h3><p class="muted">MTPs, RTPs, past year papers and mock tests, with marks and notes.</p></div>
    <button class="btn primary" data-act="mock-new">${icon('plus')} Log an attempt</button></div>
  ${summaryCards(s)}
  <div class="card mt"><div class="list">${list.length ? list.map((m) => attemptRow(m, s.papers)).join('')
    : empty('Nothing logged yet. After your next MTP, RTP or past paper, log the marks here to see each paper trend.')}</div></div>`;
}

function openMockForm(existing) {
  const m = existing || { kind: 'mtp', paper: '', title: '', date: todayKey(), marks: null, outOf: DEFAULT_OUT_OF, notes: '' };
  const papers = [['', 'Pick a paper'], ...store.state.papers.map((p) => [p.id, `${p.short} · ${p.name}`])];
  openModal(existing ? 'Edit attempt' : 'Log an attempt', `
    <div class="form2">${field({ label: 'Type', name: 'kind', type: 'select', choices: MOCK_KINDS, value: m.kind })}
      ${field({ label: 'Paper', name: 'paper', type: 'select', choices: papers, value: m.paper, required: true })}</div>
    ${field({ label: 'Name', name: 'title', value: m.title, required: true, placeholder: 'e.g. MTP Series 1, May 2024 paper' })}
    <div class="form2">${field({ label: 'Date', name: 'date', type: 'date', value: m.date, required: true })}
      ${field({ label: 'Marks', name: 'marks', type: 'number', value: m.marks ?? '', attrs: 'min="0" step="0.5"' })}
      ${field({ label: 'Out of', name: 'outOf', type: 'number', value: m.outOf, attrs: 'min="1"' })}</div>
    ${field({ label: 'Notes (what went well, what to fix)', name: 'notes', type: 'textarea', value: m.notes, attrs: 'rows="2"' })}`, (d) => {
    const marks = d.marks === '' ? null : Math.max(0, Number(d.marks) || 0); // null = not marked yet
    const outOf = Math.max(1, Number(d.outOf) || DEFAULT_OUT_OF);
    if (marks !== null && marks > outOf) { toast('Marks cannot be more than the paper is out of.'); return false; }
    const patch = { kind: d.kind, paper: d.paper, title: d.title.trim(), date: d.date, marks, outOf, notes: d.notes.trim() };
    store.update((s) => {
      const found = existing && s.mocks.find((x) => x.id === existing.id);
      if (found) Object.assign(found, patch);
      else s.mocks.push({ id: uid(), ...patch });
    });
    return undefined;
  });
}

const findMock = (id) => store.state.mocks.find((m) => m.id === id);
onAction('mock-new', () => openMockForm());
onAction('mock-edit', (el) => openMockForm(findMock(el.dataset.id)));
onAction('mock-del', (el) => moveToTrash('mock', el.dataset.id));
onAction('mock-mistake', (el) => {
  const m = findMock(el.dataset.id);
  if (m) openMistakeForm({ paper: m.paper, source: 'mock' });
});
