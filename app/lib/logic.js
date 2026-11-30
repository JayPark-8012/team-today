import { parse, WD, diffDays, shift } from './dates.js';

const IDX = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };
const isOnce = (t) => !t.repeat || t.repeat === '없음';

/** 스케줄상 d에 해당하는가 (상태 무시) */
export function occursOn(t, d) {
  if (!t.start) return true; // 날짜 없음 = 끝날 때까지 매일
  if (d < t.start) return false;
  if (isOnce(t)) return d <= (t.end || t.start);
  if (t.end && d > t.end) return false;
  const wd = parse(d).getDay();
  if (t.repeat === '매일') return true;
  if (t.repeat === '평일') return wd >= 1 && wd <= 5;
  if (t.repeat === '매주') {
    const days = t.days?.length ? t.days : [WD[parse(t.start).getDay()]];
    return days.some((x) => IDX[x] === wd);
  }
  return false;
}

/** d의 '할 일' 항목 (today 기준 지연 포함) */
export function itemFor(t, d, today) {
  if (t.status === '보류') return null;
  const done = t.done.includes(d);
  if (t.status === '완료' && !done) return null;
  if (occursOn(t, d)) return { task: t, done, overdue: 0 };
  if (d === today && isOnce(t) && t.start && (t.end || t.start) < today)
    return { task: t, done, overdue: diffDays(t.end || t.start, today) };
  return null;
}

export function listFor(tasks, d, today, who) {
  return tasks
    .filter((t) => !who || t.assignee === who)
    .map((t) => itemFor(t, d, today))
    .filter(Boolean)
    .sort(
      (a, b) =>
        a.done - b.done ||
        b.overdue - a.overdue ||
        (a.task.end || a.task.start || '9').localeCompare(b.task.end || b.task.start || '9')
    );
}

export function progress(items) {
  const done = items.filter((i) => i.done).length;
  return { done, total: items.length, left: items.length - done, overdue: items.some((i) => i.overdue && !i.done) };
}

/** 체크 토글 후 변경될 {done, status} */
export function toggled(t, d) {
  let done = t.done.slice();
  let status = t.status || '진행';
  if (done.includes(d)) {
    done = done.filter((x) => x !== d);
    if (status === '완료') status = '진행';
  } else {
    done.push(d);
    done.sort();
    done = done.slice(-120);
    if (isOnce(t) && d >= (t.end || t.start || d)) status = '완료';
  }
  return { done, status };
}

/** 주간 보드 셀 표시 여부 */
export function boardItem(t, d) {
  if (t.status === '보류' || !t.start || !occursOn(t, d)) return null;
  if (t.status === '완료' && !isOnce(t) && !t.done.includes(d)) return null;
  return { task: t, done: t.done.includes(d) || (isOnce(t) && t.status === '완료') };
}

/** 보드 드래그 이동 패치 */
export function movePatch(t, from, to, member) {
  const p = { assignee: member };
  if (isOnce(t) && from !== to) {
    const n = diffDays(from, to);
    p.start = shift(t.start, n);
    p.end = t.end ? shift(t.end, n) : null;
  }
  return p;
}

export function scheduleText(t) {
  const md = (s) => `${+s.slice(5, 7)}/${+s.slice(8, 10)}`;
  if (isOnce(t)) return t.end ? `${md(t.start)}~${md(t.end)}` : t.start ? md(t.start) : '날짜 없음';
  if (t.repeat === '매주') return `매주 ${(t.days?.length ? t.days : [WD[parse(t.start).getDay()]]).join('·')}`;
  return t.repeat;
}
