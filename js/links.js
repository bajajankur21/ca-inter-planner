// Links from a doubt, mistake or focus session to a paper, chapter and lecture, shared by every form that has them.
// Pure (state in, text or choices out): node unit-tests it.

/** [[chapterId, 'P1 · Chapter name'], ...] across all papers, with a blank first choice. */
export function chapterChoices(papers, blank = 'No chapter') {
  return [['', blank], ...papers.flatMap((p) => p.chapters.map((c) => [c.id, `${p.short} · ${c.name}`]))];
}

/** [[lectureId, '3. Inventory'], ...] for one chapter, with a blank first choice. */
export function lectureChoices(papers, chapterId, blank = 'No lecture') {
  const chapter = papers.flatMap((p) => p.chapters).find((c) => c.id === chapterId);
  return [['', blank], ...(chapter?.lectures || []).map((l) => [l.id, `${l.no ? `${l.no}. ` : ''}${l.title}`])];
}

/** The paper a chapter belongs to ('' when the chapter is unknown). */
export const paperOfChapter = (papers, chapterId) => papers.find((p) => p.chapters.some((c) => c.id === chapterId))?.id ?? '';

/** 'P1 · AS 2 Inventories · L3 Cost formulas', skipping whatever is not linked. */
export function linkLabel(papers, { paper, chapter, lecture } = {}) {
  const p = papers.find((x) => x.id === paper || x.chapters.some((c) => c.id === chapter));
  const c = p?.chapters.find((x) => x.id === chapter);
  const l = c?.lectures?.find((x) => x.id === lecture);
  return [p?.short, c?.name, l && (l.no ? `L${l.no} ${l.title}` : l.title)].filter(Boolean).join(' · ');
}

const numbered = (items, line) => items.map((x, i) => `${i + 1}. ${line(x)}`).join('\n');
const tagged = (label, text) => (label ? `[${label}] ${text}` : text);

/** Doubts as plain text she can paste to Muse or a teacher. */
export function formatDoubts(papers, doubts) {
  if (!doubts.length) return '';
  return `Doubts to clear (${doubts.length})\n${numbered(doubts, (d) => tagged(linkLabel(papers, d), d.text))}`;
}

/** Unrevised mistakes as a short revision list. */
export function formatMistakes(papers, mistakes) {
  if (!mistakes.length) return '';
  return `Mistakes to revise (${mistakes.length})\n${numbered(mistakes, (m) => `${tagged(linkLabel(papers, m), m.text)}${m.fix ? ` -> ${m.fix}` : ''}`)}`;
}
