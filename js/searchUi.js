// The search box: header button, "/" or Ctrl/Cmd+K anywhere, live results as you type, Enter opens the top hit.
import { store } from './store.js';
import { $, esc, fmt, openModal, closeModal, onAction, plural } from './util.js';
import { go } from './router.js';
import { buildIndex, search, KINDS } from './search.js';

let index = [];
let results = [];

function paintResults(q) {
  results = search(index, q);
  const typed = q.trim();
  $('#searchResults').innerHTML = !typed
    ? '<p class="muted">Tasks, chapters, lectures, doubts, mistakes, goals, notes, B.Com, mocks and more.</p>'
    : results.length
      ? results.map((r, i) => `<button type="button" class="item search-hit" data-act="search-go" data-i="${i}">
          <span class="tag">${esc(KINDS[r.kind][0])}</span>
          <span class="grow">${esc(r.title)}${r.sub ? `<small class="chapter-meta">${esc(r.sub)}</small>` : ''}</span>
          ${r.date ? `<span class="time">${esc(fmt(r.date, { day: 'numeric', month: 'short' }))}</span>` : ''}</button>`).join('')
      : `<p class="muted">Nothing matches "${esc(typed)}".</p>`;
  $('#searchCount').textContent = typed ? plural(results.length, 'result') : '';
}

/** Open the page a result lives on (the day itself for dated tasks, notes and occasions). */
function openHit(r) {
  const page = KINDS[r.kind][1];
  go(page, page === 'daily' && r.date ? { date: r.date } : {});
}

export function openSearch() {
  index = buildIndex(store.state); // the planner cannot change while the dialog is open
  openModal('Search everything', `
    <label class="lbl">Search<input class="field" type="search" id="searchQ" name="q" autocomplete="off" placeholder="e.g. AS 2, deferred tax, wedding"></label>
    <p class="sr-only" id="searchCount" role="status" aria-live="polite"></p>
    <div class="list search-results" id="searchResults"></div>`, () => {
    if (!results.length) return false;
    openHit(results[0]);
    return undefined;
  }, { submitLabel: 'Open top result' });
  $('#searchQ').addEventListener('input', (e) => paintResults(e.target.value));
  paintResults('');
}

onAction('search-open', openSearch);
onAction('search-go', (el) => {
  const hit = results[Number(el.dataset.i)];
  closeModal();
  if (hit) openHit(hit);
});

const typing = (el) => el?.matches?.('input, textarea, select, [contenteditable="true"]');
document.addEventListener('keydown', (e) => {
  if (!$('#modalbg').hidden) return;
  const slash = e.key === '/' && !typing(e.target) && !e.ctrlKey && !e.metaKey && !e.altKey;
  const combo = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
  if (!slash && !combo) return;
  e.preventDefault();
  openSearch();
});
