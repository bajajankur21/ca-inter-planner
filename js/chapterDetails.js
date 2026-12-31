// Chapter details: Physics Wallah lectures (watched %), question bank numbers, how the topic feels, priority, and the
// lecture date that starts the revision plan. No TPP anywhere: her system is lectures, notes and question banks.
import { store } from './store.js';
import { esc, field, openModal, onAction, toast, todayKey, uid, icon } from './util.js';
import { markStage } from './revisionCard.js';

export const WEIGHTS = [['high', 'High priority'], ['medium', 'Medium'], ['low', 'Low']];
export const CONFIDENCE = [['weak', 'Weak'], ['average', 'Average'], ['strong', 'Strong']];
const MAX_DURATION = 600;

/** "12. Inventories | 95" -> {no: 12, title: 'Inventories', duration: 95}. Number and duration are optional. */
export function parseLectureLine(line, fallbackNo) {
  const [head, dur] = line.split('|').map((x) => x.trim());
  const m = head.match(/^(?:L(?:ec(?:ture)?)?\s*)?(\d{1,3})[.):\-\s]+(.*)$/i);
  const duration = Math.min(MAX_DURATION, Math.max(0, Math.round(Number(dur) || 0)));
  return { id: uid(), no: m ? Number(m[1]) : fallbackNo, title: (m ? m[2] : head).trim() || head, duration, watched: 0, doneOn: '' };
}

export const clampPct = (v) => Math.min(100, Math.max(0, Math.round(Number(v) || 0)));
const lectureRow = (l) => `<tr>
  <td><input class="field tiny" type="number" min="0" max="999" name="l_${esc(l.id)}_no" value="${esc(l.no || '')}" aria-label="Lecture number"></td>
  <td><input class="field" name="l_${esc(l.id)}_title" value="${esc(l.title)}" aria-label="Lecture topic"></td>
  <td><input class="field tiny" type="number" min="0" max="${MAX_DURATION}" name="l_${esc(l.id)}_duration" value="${esc(l.duration || '')}" aria-label="Duration in minutes"></td>
  <td><input class="field tiny" type="number" min="0" max="100" step="5" name="l_${esc(l.id)}_watched" value="${esc(l.watched || 0)}" aria-label="Watched percent: ${esc(l.title)}"></td>
  <td><label class="check"><input type="checkbox" name="l_${esc(l.id)}_remove"> <span class="sr-only">Remove ${esc(l.title)}</span>${icon('x')}</label></td>
</tr>`;

/** A lecture with a new watched %. Reaching 100% remembers the day; dropping below clears it. */
export const withWatched = (l, watched, today = todayKey()) => ({ ...l, watched, doneOn: watched >= 100 ? l.doneOn || today : '' });

/** Every lecture at 100%: tick "Lecture" (dated the day the last one finished), which starts the revision plan. */
export function tickLectureIfWatched(c, today = todayKey()) {
  const lectures = c.lectures || [];
  if (!lectures.length || c.marks?.read || !lectures.every((l) => l.watched >= 100)) return false;
  markStage(c, 'read', true);
  c.markDates.read = lectures.map((l) => l.doneOn).filter(Boolean).sort().at(-1) || today;
  return true;
}

export function openChapterDetails(paperId, chapterId) {
  const paper = store.state.papers.find((p) => p.id === paperId);
  const c = paper?.chapters.find((x) => x.id === chapterId);
  if (!c) return;
  const lectures = c.lectures || [];
  const body = `<p class="muted">${esc(paper.short)} · ${esc(paper.name)}</p>
    ${field({ label: 'Chapter', name: 'name', value: c.name, required: true })}
    <div class="form2">
      ${field({ label: 'Priority / weightage', name: 'weight', type: 'select', value: c.weight || 'medium', choices: WEIGHTS })}
      ${field({ label: 'How it feels', name: 'confidence', type: 'select', value: c.confidence || '', choices: [['', 'Not sure yet'], ...CONFIDENCE] })}
      ${field({ label: 'Question bank: attempted', name: 'qAttempted', type: 'number', value: c.qAttempted || '', attrs: 'min="0" max="9999"' })}
      ${field({ label: 'Question bank: correct', name: 'qCorrect', type: 'number', value: c.qCorrect || '', attrs: 'min="0" max="9999"' })}
      ${field({ label: 'Lecture finished on (starts the revision plan)', name: 'lectureDate', type: 'date', value: c.markDates?.read || '' })}
    </div>
    <h4 class="mt">Physics Wallah lectures</h4>
    <p class="muted small">Watched % counts as progress, so half a lecture is half done. At 100% for every lecture, "Lecture" ticks itself.</p>
    ${lectures.length ? `<div class="tablewrap"><table class="tbl lectures"><thead><tr><th>No.</th><th>Topic</th><th>Min</th><th>Watched %</th><th><span class="sr-only">Remove</span></th></tr></thead>
      <tbody>${lectures.map(lectureRow).join('')}</tbody></table></div>` : ''}
    ${field({ label: 'Add lectures (one per line, e.g. "4. Inventories | 90")', name: 'newLectures', type: 'textarea', attrs: 'rows="3"', placeholder: '1. Introduction | 60\n2. AS 2 Valuation | 95' })}
    ${field({ label: 'Notes about this chapter', name: 'notes', type: 'textarea', value: c.notes || '', attrs: 'rows="2"' })}`;
  openModal('Chapter details', body, (d) => saveDetails(paperId, chapterId, d), { submitLabel: 'Save chapter' });
}

function saveDetails(paperId, chapterId, d) {
  const today = todayKey();
  const name = String(d.name || '').trim();
  if (!name) return false;
  store.update((s) => {
    const c = s.papers.find((p) => p.id === paperId)?.chapters.find((x) => x.id === chapterId);
    if (!c) return;
    const kept = (c.lectures || []).filter((l) => !d[`l_${l.id}_remove`]).map((l) => {
      return withWatched({
        ...l, no: Number(d[`l_${l.id}_no`]) || 0, title: String(d[`l_${l.id}_title`] ?? l.title).trim() || l.title,
        duration: Math.min(MAX_DURATION, Math.max(0, Math.round(Number(d[`l_${l.id}_duration`]) || 0))),
      }, clampPct(d[`l_${l.id}_watched`]), today);
    });
    const added = String(d.newLectures || '').split('\n').map((x) => x.trim()).filter(Boolean)
      .map((line, i) => parseLectureLine(line, kept.length + i + 1));
    Object.assign(c, {
      name, weight: d.weight || 'medium', notes: String(d.notes || ''),
      qAttempted: Math.max(0, Math.round(Number(d.qAttempted) || 0)), qCorrect: Math.max(0, Math.round(Number(d.qCorrect) || 0)),
      lectures: [...kept, ...added],
    });
    if (d.confidence) c.confidence = d.confidence;
    else delete c.confidence; // "not sure yet" is the absence of a value, so the sanitizer never has to repair ''
    // Lecture date: typed by her, else the day the last lecture reached 100%.
    if (d.lectureDate) {
      markStage(c, 'read', true);
      c.markDates.read = d.lectureDate;
    } else if (!tickLectureIfWatched(c, today) && c.markDates?.read) {
      c.markDates = { ...c.markDates };
      delete c.markDates.read; // she cleared the date: no revision plan until she sets one
    }
  });
  toast('Chapter saved.');
}

onAction('chapter-details', (el) => openChapterDetails(el.dataset.id, el.dataset.k));
