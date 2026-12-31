// Analytics: study hours, focus by paper, habit consistency, task completion, plus day-type-aware study consistency,
// subject balance (what is being neglected), effort (questions, lectures, revisions) and sleep / mood / energy.
import { store } from '../store.js';
import { esc, barRow, empty, pct, todayKey, addDays, monthDays, fmt, plural } from '../util.js';
import { barChart, lineChart } from '../charts.js';
import { minutesOn, minutesForPaper, hoursLabel, syllabusPct, habitTotals, weekHabits, habitRestDay, dayInfoFor, revisionsAll } from '../stats.js';
import { consistency, subjectBalance, effort, averageSleep, tally, NEGLECT_DAYS } from '../insights.js';
import { tasksOn, doneCount } from '../tasks.js';

export const title = 'Look how far the little steps go.';

const DOT = { goal: 'On goal', some: 'Some study', none: 'No study logged', rest: 'Rest day (not counted)' };
const NOT_YET = '<span class="muted">not logged yet</span>';
const tallyText = (list) => (list.length ? list.slice(0, 3).map(([v, n]) => `${esc(v)} ×${n}`).join(', ') : NOT_YET);

function consistencyCard(today) {
  const dates = Array.from({ length: 28 }, (_, i) => addDays(today, i - 28)); // the 4 weeks up to yesterday
  const c = consistency(dates, dayInfoFor, minutesOn);
  return `<div class="card s6"><h3>Study consistency, last 4 weeks</h3>
    <div class="consist" role="img" aria-label="${c.onGoal} of ${c.studyDays} study days on goal">${c.marks.map((m) =>
      `<span class="cdot ${m.status}" title="${esc(fmt(m.date, { weekday: 'short', day: 'numeric', month: 'short' }))}: ${DOT[m.status]}"></span>`).join('')}</div>
    <p>On goal on <b>${c.onGoal} of ${c.studyDays}</b> study days. Saturdays, judged on the light goal: <b>${c.satOnGoal} of ${c.saturdays}</b>.</p>
    <p class="muted small">${c.rest} rest days (Sundays, occasions, exams) are planned rest, not missed days.
      Key: <span class="cdot goal"></span> on goal <span class="cdot some"></span> some study <span class="cdot none"></span> none <span class="cdot rest"></span> rest</p></div>`;
}

function balanceCard(s, today) {
  const from = addDays(today, -(NEGLECT_DAYS - 1));
  const { rows, neglected } = subjectBalance(s.papers, s.sessions.filter((x) => x.date >= from && x.date <= today));
  const max = Math.max(1, ...rows.map((r) => r.minutes));
  return `<div class="card s6"><h3>Subject balance, last ${NEGLECT_DAYS} days</h3>
    <div class="stack">${rows.map((r) => barRow(r.paper.short, pct(r.minutes, max), r.paper.color, hoursLabel(r.minutes))).join('')}</div>
    <p class="${neglected.length ? 'gentle-note' : 'muted'}">${neglected.length
      ? `Could use some love: ${neglected.map((p) => esc(p.short)).join(', ')} (no focus time in ${NEGLECT_DAYS} days).`
      : `Every paper got some time in the last ${NEGLECT_DAYS} days. Lovely balance.`}</p></div>`;
}

function effortCard(s, today) {
  const e = effort(s.papers);
  const waiting = revisionsAll(today).filter((r) => r.status === 'waiting').length;
  return `<div class="card s6"><h3>Effort</h3><ul class="kv">
    <li>Question bank: <b>${e.attempted}</b> attempted${e.attempted ? `, ${pct(e.correct, e.attempted)}% correct` : ''}</li>
    <li>Lectures fully watched: ${e.lectures ? `<b>${e.lecturesDone} of ${e.lectures}</b>` : '<span class="muted">no lectures added yet</span>'}</li>
    <li>Revision completion: ${e.revPossible ? `<b>${pct(e.revDone, e.revPossible)}%</b> (${e.revDone} of ${e.revPossible} for chapters you have started)` : '<span class="muted">starts once a lecture is done</span>'}${waiting ? `, ${waiting} waiting now` : ''}</li>
    <li>Focus sessions: <b>${s.sessions.length}</b></li></ul></div>`;
}

function wellbeingCard(s, today) {
  const dates = Array.from({ length: NEGLECT_DAYS }, (_, i) => addDays(today, i - NEGLECT_DAYS + 1));
  const sleep = averageSleep(dates, s.days);
  const moods = tally(dates, s.days, 'mood');
  const energy = tally(dates, s.days, 'energy');
  return `<div class="card s6"><h3>Sleep, mood &amp; energy, last ${NEGLECT_DAYS} days</h3><ul class="kv">
    <li>Average sleep: ${sleep ? `<b>${sleep.hours}h</b> over ${plural(sleep.nights, 'night')}` : NOT_YET}</li>
    <li>Mood: ${tallyText(moods)}</li>
    <li>Energy: ${tallyText(energy)}</li></ul>
    <p class="muted small">From Feeling, Energy, Bed time and Wake up on the daily page.</p></div>`;
}

const summaryCard = (value, label) => `<div class="card s3"><strong class="bignum">${esc(value)}</strong><div class="muted">${esc(label)}</div></div>`;

export function render(el) {
  const s = store.state;
  const today = todayKey();
  const last14 = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const hours = last14.map((d) => ({ label: fmt(d, { day: 'numeric' }), value: Math.round((minutesOn(d) / 60) * 10) / 10, highlight: d === today }));
  const totalMin = s.sessions.reduce((a, x) => a + x.minutes, 0);
  const studyDays = new Set(s.sessions.map((x) => x.date)).size;
  const best = Object.entries(s.sessions.reduce((m, x) => ({ ...m, [x.date]: (m[x.date] || 0) + x.minutes }), {})).sort((a, b) => b[1] - a[1])[0];
  const caught = s.sessions.reduce((a, x) => a + (x.distractions || 0), 0);
  const paperMax = Math.max(1, ...s.papers.map((p) => minutesForPaper(p.id)));
  const ym = today.slice(0, 7);
  const monthSoFar = monthDays(ym).filter((d) => d <= today);
  const taskPcts = last14.map((d) => { const l = tasksOn(d); return l.length ? pct(doneCount(l), l.length) : null; });

  el.innerHTML = `
  <div class="grid">
    ${summaryCard(hoursLabel(totalMin), 'Total focused')}
    ${summaryCard(String(s.sessions.length), 'Focus sessions')}
    ${summaryCard(studyDays ? hoursLabel(Math.round(totalMin / studyDays)) : '0m', 'Average per study day')}
    ${summaryCard(best ? `${hoursLabel(best[1])}` : '-', best ? `Best day, ${fmt(best[0], { day: 'numeric', month: 'short' })}` : 'Best day')}
  </div>
  <div class="grid mt">
    <div class="card s8"><h3>Study hours, last 14 days</h3>${totalMin ? barChart(hours, { unit: 'h' }) : empty('Finish a focus session to start your chart.')}</div>
    <div class="card s4"><h3>Focus by paper</h3><div class="stack">${s.papers.map((p) => barRow(p.short, pct(minutesForPaper(p.id), paperMax), p.color, hoursLabel(minutesForPaper(p.id)))).join('')}</div>
      <p class="muted">Pick a paper in the focus room to fill this in.</p></div>
    <div class="card s6"><h3>Habit consistency this month</h3>${weekHabits().length ? `<div class="stack">${weekHabits().map((h) => {
      const workDays = monthSoFar.filter((d) => !habitRestDay(d)); // Sunday, occasion and exam days rest
      const n = workDays.filter((d) => h.days.includes(d)).length;
      return barRow(h.name, pct(n, workDays.length), 'var(--c-sage)', `${n}/${workDays.length}`);
    }).join('')}</div><p class="muted">Overall ${habitTotals(monthSoFar).pct}% this month.</p>` : empty('Add habits to see consistency.')}</div>
    <div class="card s6"><h3>Tasks done per day (%)</h3>${taskPcts.some((v) => v != null) ? lineChart(taskPcts, last14.map((d) => fmt(d, { day: 'numeric' }))) : empty('Plan tasks to see your completion trend.')}
      <p class="muted">Syllabus ticked: ${syllabusPct()}%. Distractions the owl caught: ${caught}.</p></div>
  </div>
  <div class="grid mt">${consistencyCard(today)}${balanceCard(s, today)}${effortCard(s, today)}${wellbeingCard(s, today)}</div>`;
}
