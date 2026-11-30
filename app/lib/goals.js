import { diffDays } from './dates.js';

export function monthRange(y, m) { // m: 1~12
  const last = new Date(y, m, 0).getDate();
  const mm = String(m).padStart(2, '0');
  return { start: `${y}-${mm}-01`, end: `${y}-${mm}-${last}` };
}
export function monthOf(dateStr, add = 0) {
  const y = +dateStr.slice(0, 4), m = +dateStr.slice(5, 7) - 1 + add;
  const d = new Date(y, m, 1);
  return { y: d.getFullYear(), m: d.getMonth() + 1, ...monthRange(d.getFullYear(), d.getMonth() + 1) };
}
const ORDER = { 진행: 0, 예정: 1, 보류: 2, 완료: 3 };
export function goalsIn(goals, range) {
  return goals
    .filter((g) => g.start && g.start <= range.end && (g.end || g.start) >= range.start)
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.title.localeCompare(b.title));
}
export function linkedTasks(g, tasks) {
  return tasks.filter((t) => t.goalIds?.includes(g.id) && t.status !== '보류');
}
export function goalProgress(g, tasks) {
  const ls = linkedTasks(g, tasks);
  return { total: ls.length, done: ls.filter((t) => t.status === '완료').length };
}
/** 점검이 필요한 이유 (없으면 null) */
export function checkReason(g, tasks, today, staleDays = 7) {
  if (g.status === '완료' || g.status === '보류' || !g.start) return null;
  if (!(g.start <= today && today <= (g.end || g.start))) return null;
  const p = goalProgress(g, tasks);
  if (g.status === '예정') return { kind: 'start', text: '이번 달 목표예요 — 시작하고 다음 할 일을 정하세요' };
  if (p.total && p.done === p.total) return { kind: 'wrap', text: '연결된 작업을 모두 끝냈어요 — 목표 완료?' };
  if (p.total > p.done) return null; // 진행 중인 작업이 매일 보이므로 점검 불필요
  const days = g.updated ? diffDays(g.updated.slice(0, 10), today) : 99;
  if (days >= staleDays) return { kind: 'stale', text: `${days}일째 업데이트 없음 — 진행 상황을 적어주세요` };
  return null;
}
export function checksFor(goals, tasks, today, who) {
  return goals
    .filter((g) => !who || !g.assignee || g.assignee === who)
    .map((g) => ({ goal: g, reason: checkReason(g, tasks, today) }))
    .filter((x) => x.reason);
}
export function sinceText(iso, today) {
  if (!iso) return '';
  const d = diffDays(iso.slice(0, 10), today);
  return d <= 0 ? '오늘 업데이트' : `${d}일 전`;
}
