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

/** 기간·반복 작업의 일별 체크 칸 (최대 7칸). [{d, wd, state: done|today|missed|future}] */
export function strip(t, today) {
  let days = [];
  if (isOnce(t)) {
    if (!t.start || !t.end) return [];
    const n = diffDays(t.start, t.end) + 1;
    let from = t.start;
    if (n > 7) {
      // 오늘이 들어가는 7일 창 (범위 안으로 고정)
      const off = Math.min(Math.max(diffDays(t.start, today) - 3, 0), n - 7);
      from = shift(t.start, off);
    }
    for (let k = 0; k < Math.min(n, 7); k++) days.push(shift(from, k));
  } else {
    const wd = (parse(today).getDay() + 6) % 7;
    const mon = shift(today, -wd);
    for (let k = 0; k < 7; k++) { const d = shift(mon, k); if (occursOn(t, d)) days.push(d); }
    if (days.length <= 1) return [];
  }
  return days.map((d) => ({
    d,
    wd: WD[parse(d).getDay()],
    state: t.done.includes(d) ? 'done' : d === today ? 'today' : d < today ? ([0, 6].includes(parse(d).getDay()) ? 'off' : 'missed') : 'future',
  }));
}
