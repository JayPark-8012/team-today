// 빠른 입력 해석: 기존 파서 + '언젠가' + 그룹(>) 호환
import { parseQuick } from './parser.js';

export function parseInput(text, { members = [], me = null, goals = [] } = {}) {
  let later = false;
  const s = ` ${text} `.replace(/\s언젠가(?=\s)/, () => ((later = true), ' '));
  const open = goals.filter((g) => g.status !== '완료');
  const q = parseQuick(s.trim(), { members, me, goals: open });
  if (q.kind === 'goal') return q;
  if (later) { q.start = null; q.end = null; }
  if (q.group && !q.goalIds.length) {
    const g = open.find((x) => x.title === q.group);
    if (g) { q.goalIds = [g.id]; q.goalTitle = g.title; } else q.goalMiss = q.group;
  }
  delete q.group;
  return q;
}
