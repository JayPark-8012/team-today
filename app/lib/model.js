// v0.6 도메인 로직: 오늘 / 밀린 일 / 언젠가 / 예정 / 프로젝트
import { WD, parse, diffDays, shift } from './dates.js';

const IDX = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };
export const isOnce = (t) => !t.repeat || t.repeat === '없음';
export const isRange = (t) => !!(t.start && t.end && t.end !== t.start);
/** 날마다 체크하는 작업 (기간 작업 · 반복 작업) */
export const isDaily = (t) => isRange(t) || !isOnce(t);
const weekend = (d) => [0, 6].includes(parse(d).getDay());

export function occursOn(t, d) {
  if (!t.start || d < t.start) return false;
  if (t.end && d > t.end) return false;
  if (isOnce(t)) return d <= (t.end || t.start);
  const wd = parse(d).getDay();
  if (t.repeat === '매일') return true;
  if (t.repeat === '평일') return wd >= 1 && wd <= 5;
  if (t.repeat === '매주') {
    const days = t.days?.length ? t.days : [WD[parse(t.start).getDay()]];
    return days.some((x) => IDX[x] === wd);
  }
  return false;
}

/** 오늘 목록 항목: {t, done, late} | null */
export function todayItem(t, today) {
  if (t.status === '보류') return null;
  const doneToday = t.done.includes(today);
  if (occursOn(t, today)) {
    if (isDaily(t)) return { t, done: doneToday, late: 0 };
    if (t.status === '완료' && !doneToday) return null;
    return { t, done: t.status === '완료', late: 0 };
  }
  if (t.status === '완료') return doneToday ? { t, done: true, late: 0 } : null;
  const last = t.end || (isOnce(t) ? t.start : null);
  if (last && last < today) return { t, done: false, late: diffDays(last, today) };
  return null;
}

export function todayList(tasks, today, who) {
  return tasks
    .filter((t) => !who || t.assignee === who)
    .map((t) => todayItem(t, today))
    .filter(Boolean)
    .sort((a, b) => a.done - b.done || b.late - a.late || (a.t.end || a.t.start || '').localeCompare(b.t.end || b.t.start || ''));
}
/** 담당자 없는 오늘 일 */
export const unassignedToday = (tasks, today) => tasks.filter((t) => !t.assignee).map((t) => todayItem(t, today)).filter((i) => i && !i.done);
/** who가 없으면 빈 목록 (전원 표시 방지) */
export const myToday = (tasks, today, who) => (who ? todayList(tasks, today, who) : []);
export const progress = (items) => {
  const done = items.filter((i) => i.done).length;
  return { total: items.length, done, left: items.length - done, late: items.filter((i) => i.late && !i.done).length };
};
export const inboxList = (tasks, me) =>
  tasks.filter((t) => !t.start && !['완료', '보류'].includes(t.status) && (!me || !t.assignee || t.assignee === me));
export const upcomingList = (tasks, today, me) =>
  tasks.filter((t) => t.start && t.start > today && !['완료', '보류'].includes(t.status) && (!me || t.assignee === me))
    .sort((a, b) => a.start.localeCompare(b.start));

// ---------- 패치 ----------
export function togglePatch(t, d) {
  let done = t.done.slice();
  let status = t.status || '진행';
  if (isDaily(t)) {
    if (done.includes(d)) { done = done.filter((x) => x !== d); if (status === '완료') status = '진행'; }
    else { done.push(d); done.sort(); done = done.slice(-120); if (t.end && d >= t.end) status = '완료'; }
  } else if (status === '완료') { status = '진행'; done = done.filter((x) => x !== d); }
  else { status = '완료'; if (!done.includes(d)) done.push(d); done = done.slice(-120); }
  return { done, status };
}
export const tomorrowPatch = (t, today) => ({ start: shift(today, 1), end: isRange(t) && t.end > shift(today, 1) ? t.end : null });
export const laterPatch = () => ({ start: null, end: null });
export const todayPatch = (t, today) => ({ start: today, end: isRange(t) && t.end >= today ? t.end : null });
/** '내일로'를 보여줄지: 하루짜리 작업이거나 밀린 일 */
export const canDefer = (it) => !it.done && (!isDaily(it.t) || it.late > 0);

// ---------- 기간/반복 진행 ----------
export function spanInfo(t, today) {
  if (!isRange(t)) return null;
  const n = diffDays(t.start, t.end) + 1;
  const i = Math.min(Math.max(diffDays(t.start, today) + 1, 1), n);
  return { n, i, doneCount: t.done.filter((d) => d >= t.start && d <= t.end).length };
}
/** 날짜별 체크 칸: [{d, state: done|today|missed|off|future}] (기간 작업: 전체 최대 14칸, 반복: 이번 주) */
export function dayCells(t, today, max = 14) {
  let days = [];
  if (isRange(t)) {
    const n = diffDays(t.start, t.end) + 1;
    let from = t.start;
    if (n > max) from = shift(t.start, Math.min(Math.max(diffDays(t.start, today) - Math.floor(max / 2), 0), n - max));
    for (let k = 0; k < Math.min(n, max); k++) days.push(shift(from, k));
    if (!isOnce(t)) days = days.filter((d) => occursOn(t, d));
  } else if (!isOnce(t)) {
    const mon = shift(today, -((parse(today).getDay() + 6) % 7));
    for (let k = 0; k < 7; k++) { const d = shift(mon, k); if (occursOn(t, d)) days.push(d); }
  }
  return days.map((d) => ({
    d,
    state: t.done.includes(d) ? 'done' : d === today ? 'today' : d > today ? 'future' : weekend(d) ? 'off' : 'missed',
  }));
}

// ---------- 프로젝트 ----------
const PALETTE = ['#7c5cff', '#f0a313', '#2f5bea', '#1f9d63', '#d9434a', '#0ea5b7', '#e0618f', '#8a6d3b', '#5b8def', '#c2410c', '#10b981', '#a855f7'];
let assigned = new Map();
/** 프로젝트 색: 해시 색을 쓰되 겹치면 다음 빈 색으로 (이름순 고정 배정) */
export function setProjects(goals = []) {
  const m = new Map(), used = new Set();
  [...new Set(goals.map((g) => g.title))].sort().forEach((t) => {
    let i = hashIdx(t);
    for (let k = 0; k < PALETTE.length && used.has(i); k++) i = (i + 1) % PALETTE.length;
    used.add(i); m.set(t, PALETTE[i]);
  });
  assigned = m;
}
function hashIdx(name) {
  let h = 5381;
  for (const c of name) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return h % PALETTE.length;
}
export function colorOf(name = '') {
  if (assigned.has(name)) return assigned.get(name);
  let h = 5381;
  for (const c of name) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
/** 프로젝트의 월 오프셋 (이번 달 0, 다음 달 1 …), 기간 없으면 null */
export function monthOff(p, today) {
  if (!p.start) return null;
  const a = parse(today), b = parse(p.start);
  return (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
}
export function projectOf(t, goals) {
  if (t.goalIds?.length) {
    const g = goals.find((x) => x.id === t.goalIds[0]);
    if (g) return g;
  }
  if (t.group) return { id: 'grp:' + t.group, title: t.group, virtual: true };
  return null;
}
export function projectStats(p, tasks, today) {
  const xs = tasks.filter((t) => t.goalIds?.includes(p.id) && t.status !== '보류');
  const done = xs.filter((t) => t.status === '완료').length;
  const hasToday = xs.some((t) => { const it = todayItem(t, today); return it && !it.done; });
  return { total: xs.length, done, hasToday, tasks: xs };
}
/** 사이드바·추천용: 이번 달 목표 + 기간 없는 진행 프로젝트 */
export const activeProjects = (goals, today) =>
  goals.filter((g) => !['완료', '보류'].includes(g.status) && (monthOff(g, today) === null || monthOff(g, today) === 0));
