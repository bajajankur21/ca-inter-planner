// CA Inter papers: chapter-wise tracker (lecture, notes, three revisions, question bank, weekly test) and exam countdown.
import { store } from '../store.js';
import { esc, ring, bar, empty, field, openModal, onAction, onChange, uid, toast, icon, fmt } from '../util.js';
import { STAGES, paperPct, stagePct, syllabusPct, minutesForPaper, hoursLabel, daysToExam, lectureShare, nextRevisionOf } from '../stats.js';
import { moveToTrash } from '../trash.js';
import { revisionCard, markStage } from '../revisionCard.js';
import { CONFIDENCE } from '../chapterDetails.js';

export const title = 'Every chapter, every revision.';

const findPaper = (s, id) => s.papers.find((p) => p.id === id);
const label = (pairs, key) => pairs.find(([k]) => k === key)?.[1] ?? '';

/** One line under the chapter name: lectures watched, priority, feel, question bank and the next revision. */
function chapterMeta(c) {
  const bits = [];
  const lectures = c.lectures || [];
  if (lectures.length) bits.push(`${lectures.filter((l) => l.watched >= 100).length}/${lectures.length} lectures (${Math.round(lectureShare(c) * 100)}%)`);
  if (c.weight === 'high') bits.push('<span class="tag hot">High priority</span>');
  if (c.confidence) bits.push(`<span class="tag conf-${esc(c.confidence)}">${esc(label(CONFIDENCE, c.confidence))}</span>`);
  if (c.qAttempted) bits.push(`Q bank ${c.qCorrect || 0}/${c.qAttempted}`);
  const doubts = store.state.doubts.filter((d) => d.chapter === c.id && !d.resolved).length;
  const mistakes = store.state.mistakes.filter((m) => m.chapter === c.id && !m.revised).length;
  if (doubts) bits.push(`<a href="#doubts">${doubts} open doubt${doubts === 1 ? '' : 's'}</a>`);
  if (mistakes) bits.push(`<a href="#doubts">${mistakes} mistake${mistakes === 1 ? '' : 's'} to revise</a>`);
  const next = nextRevisionOf(c);
  if (next?.due) bits.push(`Next: ${esc(STAGES.find((s) => s.key === next.stage).short)} ${esc(fmt(next.due, { weekday: 'short', day: 'numeric', month: 'short' }))}`);
  return bits.length ? `<small class="chapter-meta">${bits.join(' · ')}</small>` : '';
}

function paperCard(p) {
  const progress = paperPct(p);
  const ref = (c) => `data-id="${esc(p.id)}" data-k="${esc(c.id)}"`;
  const rows = p.chapters.map((c) => `<tr>
      <td class="wide"><button class="linkish" data-act="chapter-details" ${ref(c)}>${esc(c.name)}</button>${chapterMeta(c)}</td>
      ${STAGES.map((st) => `<td><input type="checkbox" data-change="chapter-mark" data-id="${esc(p.id)}" data-k="${esc(c.id)}:${esc(st.key)}" ${c.marks?.[st.key] ? 'checked' : ''} aria-label="${esc(st.name)}: ${esc(c.name)}"></td>`).join('')}
      <td><button class="icon-btn" data-act="chapter-del" ${ref(c)} aria-label="Remove ${esc(c.name)}">${icon('x')}</button></td>
    </tr>`).join('');
  return `<div class="card s6 paper" style="--tone:${esc(p.color)}">
    <div class="paper-head">
      ${ring(progress, `${progress}%`, { color: p.color })}
      <div class="grow"><span class="eyebrow">${esc(p.group)} - ${esc(p.short)}</span><h3>${esc(p.name)}</h3>
        <small class="muted">${p.chapters.length} chapters - ${hoursLabel(minutesForPaper(p.id))} focused</small></div>
    </div>
    <div class="stagebars">${STAGES.map((st) => `<div><small>${esc(st.short)}</small>${bar(stagePct(p, st.key), p.color)}</div>`).join('')}</div>
    ${p.chapters.length ? `<div class="tablewrap"><table class="tbl chapters"><thead><tr><th>Chapter</th>${STAGES.map((st) => `<th title="${esc(`${st.name}: ${st.does}`)}">${esc(st.short)}</th>`).join('')}<th><span class="sr-only">Remove</span></th></tr></thead><tbody>${rows}</tbody></table></div>`
      : empty('Add the chapters from your ICAI module, or paste them all at once.')}
    <div class="addrow"><input class="field" data-paper-input="${esc(p.id)}" placeholder="Add a chapter..." aria-label="New chapter for ${esc(p.short)}">
      <button data-act="chapter-add" data-id="${esc(p.id)}" aria-label="Add chapter">${icon('plus')}</button></div>
    <button class="btn mt" data-act="chapter-bulk" data-id="${esc(p.id)}">Paste chapter list</button>
  </div>`;
}

export function render(el) {
  const s = store.state;
  const days = daysToExam();
  const syl = syllabusPct();
  const groups = [...new Set(s.papers.map((p) => p.group))];
  el.innerHTML = `
  <div class="grid">
    <div class="card s4 center">${ring(syl, `${syl}%`, { big: true })}<h3 class="mt">Syllabus ticked</h3>
      <small class="muted">Each chapter counts all ${STAGES.length} steps below.</small></div>
    <div class="card s8"><h3>Exam countdown</h3>
      <div class="countdown"><strong>${days == null ? '--' : Math.max(days, 0)}</strong><span>days left</span></div>
      <div class="form2 mt">
        <label class="lbl">Exam start date<input class="field" type="date" value="${esc(s.profile.examDate)}" data-change="profile" data-field="examDate"></label>
        <label class="lbl">Attempt<input class="field" value="${esc(s.profile.attempt)}" placeholder="e.g. May 2027, both groups" data-change="profile" data-field="attempt"></label>
      </div>
    </div>
    <div class="card s12"><h3>What each column means</h3>
      <dl class="stagekey">${STAGES.map((st) => `<div><dt>${esc(st.name)}${st.short !== st.name ? ` <span class="tag">${esc(st.short)}</span>` : ''}</dt><dd>${esc(st.does)}</dd></div>`).join('')}</dl>
      <p class="muted small">Tap a chapter's name for its lectures, question bank, priority and how it feels.</p>
    </div>
    ${revisionCard()}
  </div>
  ${groups.map((g) => `<div class="sect"><h3>${esc(g)}</h3></div><div class="grid">${s.papers.filter((p) => p.group === g).map(paperCard).join('')}</div>`).join('')}`;
}

function addChapters(paperId, names) {
  const clean = names.map((n) => n.trim()).filter(Boolean);
  if (!clean.length) return;
  store.update((s) => findPaper(s, paperId).chapters.push(...clean.map((name) => ({ id: uid(), name, marks: {}, weight: 'medium' }))));
  toast(`${clean.length} chapter${clean.length > 1 ? 's' : ''} added`);
}

onAction('chapter-add', (el) => {
  const input = document.querySelector(`[data-paper-input="${esc(el.dataset.id)}"]`);
  addChapters(el.dataset.id, [input.value]);
});
onAction('chapter-bulk', (el) => {
  const paper = findPaper(store.state, el.dataset.id);
  openModal(`Chapters for ${paper.short}`, field({ label: 'One chapter per line', name: 'list', type: 'textarea', placeholder: 'Chapter 1\nChapter 2\n...', attrs: 'rows="10"' }),
    (data) => addChapters(paper.id, data.list.split('\n')), { submitLabel: 'Add chapters' });
});
onAction('chapter-del', (el) => moveToTrash('chapter', el.dataset.k, el.dataset.id));
onChange('chapter-mark', (el) => store.update((s) => {
  const [chapterId, stage] = el.dataset.k.split(':');
  const chapter = findPaper(s, el.dataset.id).chapters.find((c) => c.id === chapterId);
  markStage(chapter, stage, el.checked);
}));
