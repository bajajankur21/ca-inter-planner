// Occasions: special days (a birthday, a wedding, a festival) marked as a no-study or a light-study day.
// The dashboard, the study goal and the monthly calendar follow them. An occasion only ever makes a day lighter:
// it can lower the study goal, never raise it. Occasions are about study only: habits and their streaks are unaffected.
import { store } from './store.js';
import { esc, field, openModal, onAction, toast, todayKey, addDays, fmt, uid, icon } from './util.js';

export const OFF = 'off';
export const LIGHT = 'light';
const STUDY = { [OFF]: 'No study day', [LIGHT]: 'Light study day' };
const UPCOMING_DAYS = 7;

export const studyLabel = (o) => STUDY[o.study] ?? STUDY[OFF];
const isBirthday = (o) => /birthday/i.test(o.name);
const byDate = (a, b) => a.date.localeCompare(b.date);

/** The occasion that sets a day's study level, or null. A no-study occasion wins over a light one on the same day. */
export function occasionOn(key) {
  const list = store.state.occasions.filter((o) => o.date === key);
  return list.find((o) => o.study !== LIGHT) ?? list[0] ?? null;
}
export const occasionsIn = (from, to) => store.state.occasions.filter((o) => o.date >= from && o.date <= to).sort(byDate);

/** A day's study goal after its occasion: no study = 0, light = the light-day goal. Never more than the usual goal. */
export function occasionGoal(key, usualHours, lightHours) {
  const o = occasionOn(key);
  if (!o) return usualHours;
  return Math.min(Number(usualHours), o.study === LIGHT ? Number(lightHours) : 0);
}

/** Dashboard hero on the day itself. `extra` is appended inside it (the coming-week note). */
export function occasionHero(o, name, extra = '') {
  const off = o.study !== LIGHT;
  const headline = isBirthday(o)
    ? `Happy birthday${name ? `, ${esc(name)}` : ''}! ${off ? 'No study today, just celebrate.' : 'Keep study very light today.'}`
    : off ? `It is ${esc(o.name)}! No study today, enjoy it.` : `${esc(o.name)} today. A very light study day.`;
  return `<div class="hero occasion">
    <div class="eyebrow">${esc(o.name)}: ${studyLabel(o).toLowerCase()}</div>
    <h3>${headline}</h3>
    <div class="muted">${off ? 'No study target today. Your plan picks up again tomorrow.' : 'Light day: one or two small study wins is plenty, then enjoy the day.'}</div>
    <div class="slogan">${off ? 'Rest is part of the plan.' : 'Slow is still progress.'}</div>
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
  <span class="tag${o.study === LIGHT ? '' : ' late'}">${studyLabel(o)}</span>
  <button class="icon-btn" data-act="occasion-del" data-id="${esc(o.id)}" aria-label="Remove ${esc(o.name)}">${icon('x')}</button></div>`;

onAction('occasion-new', (el) => {
  const body = `${field({ label: 'Occasion', name: 'name', required: true, placeholder: 'e.g. My birthday, Diwali, cousin\'s wedding' })}
    <div class="form2">${field({ label: 'Date', name: 'date', type: 'date', value: el.dataset.date || addDays(todayKey(), 1), required: true })}
    ${field({ label: 'Study that day', name: 'study', type: 'select', value: OFF, choices: Object.entries(STUDY) })}</div>`;
  openModal('New occasion', body, (d) => {
    const name = d.name.trim();
    if (!name || !d.date) return false;
    store.update((s) => s.occasions.push({ id: uid(), date: d.date, name, study: d.study === LIGHT ? LIGHT : OFF }));
    toast(`${name} added: ${fmt(d.date, { day: 'numeric', month: 'long' })} is a ${STUDY[d.study === LIGHT ? LIGHT : OFF].toLowerCase()}.`);
  }, { submitLabel: 'Add occasion' });
});

onAction('occasion-del', (el) => {
  const o = store.state.occasions.find((x) => x.id === el.dataset.id);
  if (!o || !confirm(`Remove "${o.name}" on ${fmt(o.date, { day: 'numeric', month: 'long' })}?`)) return;
  store.update((s) => { s.occasions = s.occasions.filter((x) => x.id !== o.id); });
});
