// "Revisions due" card (dashboard + papers page) and the revision actions. Rules: revision.js. Wording stays gentle:
// a revision from an earlier day is "waiting for you", never "overdue" or "missed".
import { store } from './store.js';
import { shareButton } from './museUi.js';
import { esc, fmt, todayKey, field, openModal, onAction, toast } from './util.js';
import { STAGES, revisionBuckets, dayInfoFor, studyDayFrom } from './stats.js';

const stageName = (key) => STAGES.find((s) => s.key === key)?.name ?? key;
const short = (key) => fmt(key, { weekday: 'short', day: 'numeric', month: 'short' });

function revRow(r, { showDate = false } = {}) {
  const ref = `data-id="${esc(r.paper.id)}" data-k="${esc(r.chapter.id)}" data-stage="${esc(r.stage)}"`;
  return `<div class="item rev-row" style="--tone:${esc(r.paper.color)}">
    <span class="tag" style="--pc:${esc(r.paper.color)}">${esc(r.paper.short)}</span>
    <span class="grow"><b>${esc(stageName(r.stage))}</b> · ${esc(r.chapter.name)}${showDate ? ` <small class="muted">${esc(short(r.due))}</small>` : ''}</span>
    <button class="btn small primary" data-act="rev-done" ${ref}>Done</button>
    <button class="btn small" data-act="rev-next" ${ref}>Next study day</button>
    <button class="btn small" data-act="rev-move" ${ref}>Pick a date</button>
  </div>`;
}

/** @param {{ span?: string, compact?: boolean }} opts compact = dashboard (no upcoming list) */
export function revisionCard({ span = 's12', compact = false } = {}) {
  const today = todayKey();
  const info = dayInfoFor(today);
  const { today: due, waiting, upcoming } = revisionBuckets(today);
  const nothing = !due.length && !waiting.length;
  const waitingNote = waiting.length ? ` ${waiting.length} from earlier day${waiting.length === 1 ? '' : 's'} will be here too.` : '';
  const restNote = info.studyOff ? `<p class="muted">${esc(info.label)}: no revisions today. They wait for your next study day.${waitingNote}</p>` : '';
  const anyChapters = store.state.papers.some((p) => p.chapters.length);
  const emptyNote = !anyChapters ? '<p class="muted">Add your chapters on Papers &amp; revision. When you tick a chapter\'s lecture, its revisions get planned for you.</p>'
    : nothing ? '<p class="muted">Nothing due today. Tick "Lecture" on a chapter and Revision 1, 2 and 3 get planned automatically.</p>' : '';
  return `<div class="card ${esc(span)} rev-card">
    <div class="spread"><h3>Revisions due today ${due.length ? `<span class="count soft">${due.length}</span>` : ''}</h3>
      ${compact ? '<a class="btn small" href="#study">All revisions</a>' : `<div class="row">${shareButton('revisions', { label: 'Share revisions with Muse' })}${shareButton('progress', { label: 'Share progress with Muse' })}</div>`}</div>
    ${restNote}
    ${info.studyOff ? '' : `<div class="list">${due.map((r) => revRow(r)).join('')}</div>`}
    ${!info.studyOff && waiting.length ? `<h4 class="mt">From earlier days <small class="muted">(no stress, pick them up when you can)</small></h4>
      <div class="list">${waiting.slice(0, compact ? 3 : 50).map((r) => revRow(r, { showDate: true })).join('')}</div>
      ${compact && waiting.length > 3 ? `<a class="small" href="#study">${waiting.length - 3} more on Papers &amp; revision</a>` : ''}` : ''}
    ${!compact && upcoming.length ? `<h4 class="mt">Coming up this week</h4><div class="list">${upcoming.map((r) => `<div class="item"><span class="tag" style="--pc:${esc(r.paper.color)}">${esc(r.paper.short)}</span>
      <span class="grow">${esc(stageName(r.stage))} · ${esc(r.chapter.name)}</span><small class="muted">${esc(short(r.due))}</small></div>`).join('')}</div>` : ''}
    ${info.studyOff ? '' : emptyNote}
  </div>`;
}

/** Find the chapter a revision button points at (inside store.update). */
const chapterOf = (s, el) => s.papers.find((p) => p.id === el.dataset.id)?.chapters.find((c) => c.id === el.dataset.k);

/** Tick a step (from the table or a revision row): remember when, so the next revision counts from that day. */
export function markStage(chapter, stage, done) {
  chapter.marks = { ...chapter.marks, [stage]: done };
  chapter.markDates = { ...chapter.markDates };
  chapter.revDue = { ...chapter.revDue };
  if (done) chapter.markDates[stage] = chapter.markDates[stage] || todayKey();
  else delete chapter.markDates[stage];
  delete chapter.revDue[stage];
}

function moveTo(el, date) {
  store.update((s) => {
    const c = chapterOf(s, el);
    if (c) c.revDue = { ...c.revDue, [el.dataset.stage]: date };
  });
  toast(`${stageName(el.dataset.stage)} moved to ${short(date)}.`);
}

onAction('rev-done', (el) => {
  store.update((s) => { const c = chapterOf(s, el); if (c) markStage(c, el.dataset.stage, true); });
  toast(`${stageName(el.dataset.stage)} done. The next one is planned for you.`);
});
onAction('rev-next', (el) => moveTo(el, studyDayFrom(todayKey(), { after: true })));
onAction('rev-move', (el) => {
  const tomorrow = studyDayFrom(todayKey(), { after: true });
  openModal(`Move ${stageName(el.dataset.stage)}`, field({ label: 'New date', name: 'date', type: 'date', value: tomorrow, required: true, attrs: `min="${esc(todayKey())}"` }), (d) => {
    if (!d.date) return false;
    if (dayInfoFor(d.date).studyOff && !confirm(`${short(d.date)} is a ${dayInfoFor(d.date).label.toLowerCase()}. Plan the revision there anyway?`)) return false;
    moveTo(el, d.date);
  }, { submitLabel: 'Move' });
});
