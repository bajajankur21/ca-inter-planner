// Occasions: special days (a birthday, a wedding, a festival) marked as a no-study, light-study or normal study day.
// What that means for the study goal is decided in dayType.js (an occasion outranks Sunday rest and Saturday light).
// Habits: an occasion day is a rest day, so an unticked habit never breaks a streak.
import { store } from './store.js';
import { esc, field, openModal, onAction, toast, todayKey, addDays, fmt, uid, icon } from './util.js';
import { pickOccasion, OCCASION_STUDY } from './dayType.js';

export const { OFF, LIGHT, NORMAL } = OCCASION_STUDY;
const STUDY = { [OFF]: 'No study day', [LIGHT]: 'Light study day', [NORMAL]: 'Normal study day' };
const UPCOMING_DAYS = 7;
const cleanStudy = (v) => (STUDY[v] ? v : OFF);

export const studyLabel = (o) => STUDY[o.study] ?? STUDY[OFF];
const isBirthday = (o) => /birthday/i.test(o.name);
const byDate = (a, b) => a.date.localeCompare(b.date);

/** The occasion that sets a day's study level, or null. The quietest occasion on a day wins. */
export const occasionOn = (key) => pickOccasion(store.state.occasions, key);
export const occasionsIn = (from, to) => store.state.occasions.filter((o) => o.date >= from && o.date <= to).sort(byDate);

const HERO = {
  [OFF]: { birthday: 'No study today, just celebrate.', lead: (n) => `It is ${n}! No study today, enjoy it.`,
    note: 'No study target today. Your plan picks up again on the next study day.', slogan: 'Rest is part of the plan.' },
  [LIGHT]: { birthday: 'Keep study very light today.', lead: (n) => `${n} today. A very light study day.`,
    note: 'Light day: one or two small study wins is plenty, then enjoy the day.', slogan: 'Slow is still progress.' },
  [NORMAL]: { birthday: 'A normal study day, with cake later.', lead: (n) => `${n} today, and a normal study day.`,
    note: 'You chose to study today. Your usual goal applies.', slogan: 'Show up, then celebrate.' },
};

/** Dashboard hero on the day itself. `extra` is appended inside it (the coming-week note). */
export function occasionHero(o, name, extra = '') {
  const h = HERO[cleanStudy(o.study)];
  const headline = isBirthday(o) ? `Happy birthday${name ? `, ${esc(name)}` : ''}! ${h.birthday}` : h.lead(esc(o.name));
  return `<div class="hero occasion">
    <div class="eyebrow">${esc(o.name)}: ${studyLabel(o).toLowerCase()}</div>
    <h3>${headline}</h3>
    <div class="muted">${h.note}</div>
    <div class="slogan">${h.slogan}</div>
    ${extra}
  </div>`;
}

/** Heads-up for the coming week, shown in the dashboard hero ("Tomorrow: Birthday, no study day"). */
export function upcomingNote(today) {
  const next = occasionsIn(addDays(today, 1), addDays(today, UPCOMING_DAYS));
  if (!next.length) return '';
  const when = (d) => (d === addDays(today, 1) ? 'Tomorrow' : fmt(d, { weekday: 'long', day: 'numeric', month: 'short' }));
  return `<ul class="occ-next">${next.map((o) => `<li>${icon('star')} <b>${when(o.date)}:</b> ${esc(o.name)}, ${studyLabel(o).toLowerCase()}</li>`).join('')}</ul>`;
}

/** List of occasions with a remove button (Monthly page). */
export const occasionRow = (o) => `<div class="item"><span class="grow"><b>${esc(o.name)}</b>
  <small class="muted">${esc(fmt(o.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))}</small></span>
  <span class="tag${o.study === OFF || !STUDY[o.study] ? ' late' : ''}">${studyLabel(o)}</span>
  <button class="icon-btn" data-act="occasion-del" data-id="${esc(o.id)}" aria-label="Remove ${esc(o.name)}">${icon('x')}</button></div>`;

onAction('occasion-new', (el) => {
  const body = `${field({ label: 'Occasion', name: 'name', required: true, placeholder: 'e.g. My birthday, Diwali, cousin\'s wedding' })}
    <div class="form2">${field({ label: 'Date', name: 'date', type: 'date', value: el.dataset.date || addDays(todayKey(), 1), required: true })}
    ${field({ label: 'Study that day', name: 'study', type: 'select', value: OFF, choices: Object.entries(STUDY) })}</div>`;
  openModal('New occasion', body, (d) => {
    const name = d.name.trim();
    if (!name || !d.date) return false;
    const study = cleanStudy(d.study);
    store.update((s) => s.occasions.push({ id: uid(), date: d.date, name, study }));
    toast(`${name} added: ${fmt(d.date, { day: 'numeric', month: 'long' })} is a ${STUDY[study].toLowerCase()}.`);
  }, { submitLabel: 'Add occasion' });
});

onAction('occasion-del', (el) => {
  const o = store.state.occasions.find((x) => x.id === el.dataset.id);
  if (!o || !confirm(`Remove "${o.name}" on ${fmt(o.date, { day: 'numeric', month: 'long' })}?`)) return;
  store.update((s) => { s.occasions = s.occasions.filter((x) => x.id !== o.id); });
});
