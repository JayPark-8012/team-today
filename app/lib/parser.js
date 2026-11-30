// 한 줄 빠른 입력 파서: "로그인 버그 수정 내일까지 @영욱"
import { fmt, addDays, dayOf, mondayOf } from './dates.js';

const MON_FIRST = '월화수목금토일'; // index 0 = 월
const DATE_SRC =
  '(?:오늘|내일|모레|글피' +
  '|(?:이번\\s?주|다음\\s?주|담주)\\s?[월화수목금토일](?:요일)?' +
  '|(?:이번\\s?주|다음\\s?주|담주)' +
  '|[월화수목금토일]요일' +
  '|\\d{4}[-./]\\d{1,2}[-./]\\d{1,2}' +
  '|\\d{1,2}\\/\\d{1,2}' +
  '|\\d{1,2}월\\s?\\d{1,2}일' +
  '|\\d+\\s?일\\s?(?:후|뒤))';

const RANGE = new RegExp(`(${DATE_SRC})\\s*(?:~|부터|-)\\s*(${DATE_SRC}|\\d{1,2}일?(?![\\d/]))(?:\\s*까지)?`);
const UNTIL = new RegExp(`(${DATE_SRC})\\s*까지`);
const FROM = new RegExp(`(${DATE_SRC})\\s*부터`);
const SINGLE = new RegExp(`(${DATE_SRC})`);

function inferYear(m, d, base) {
  let dt = new Date(base.getFullYear(), m - 1, d);
  if (dt < addDays(base, -60)) dt = new Date(base.getFullYear() + 1, m - 1, d);
  return dt;
}

/** returns {start: Date, end: Date|null} */
export function resolveDate(expr, base) {
  const e = expr.replace(/\s+/g, '');
  const rel = { 오늘: 0, 내일: 1, 모레: 2, 글피: 3 };
  if (e in rel) return { start: addDays(base, rel[e]), end: null };

  let m;
  if ((m = e.match(/^(이번주|다음주|담주)([월화수목금토일])(?:요일)?$/))) {
    const mon = addDays(mondayOf(base), m[1] === '이번주' ? 0 : 7);
    return { start: addDays(mon, MON_FIRST.indexOf(m[2])), end: null };
  }
  if ((m = e.match(/^(이번주|다음주|담주)$/))) {
    const mon = mondayOf(base);
    if (m[1] === '이번주') {
      const fri = addDays(mon, 4);
      return { start: base, end: base <= fri ? fri : addDays(mon, 6) };
    }
    return { start: addDays(mon, 7), end: addDays(mon, 11) };
  }
  if ((m = e.match(/^([월화수목금토일])요일$/))) {
    const cur = (base.getDay() + 6) % 7;
    const tgt = MON_FIRST.indexOf(m[1]);
    return { start: addDays(base, (tgt - cur + 7) % 7), end: null };
  }
  if ((m = e.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/)))
    return { start: new Date(+m[1], +m[2] - 1, +m[3]), end: null };
  if ((m = e.match(/^(\d{1,2})\/(\d{1,2})$/)) || (m = e.match(/^(\d{1,2})월(\d{1,2})일$/)))
    return { start: inferYear(+m[1], +m[2], base), end: null };
  if ((m = e.match(/^(\d+)일(?:후|뒤)$/))) return { start: addDays(base, +m[1]), end: null };
  return null;
}

export function matchMember(name, members = []) {
  if (!name) return name;
  if (members.includes(name)) return name;
  const pre = members.filter((x) => x.startsWith(name));
  if (pre.length === 1) return pre[0];
  const inc = members.find((x) => name.startsWith(x)); // "@영욱님"
  return inc || name;
}

/**
 * @returns {{title, assignee, start, end, repeat, days}}  start/end = 'YYYY-MM-DD' | null
 */
/** "목표 1월 기술보증기금 진행 @영욱" */
export function parseGoal(text, { members = [], now = new Date() } = {}) {
  const base = dayOf(now);
  let s = ` ${text.replace(/^\s*목표\s*[:：]?/, '')} `;
  const out = { kind: 'goal', title: '', assignee: null, start: null, end: null };
  s = s.replace(/@(\S+)/g, (_, n) => ((out.assignee = matchMember(n, members)), ' '));
  let y = base.getFullYear(), m = base.getMonth() + 1, mm;
  if ((mm = s.match(/(\d{4})\s*년\s*(\d{1,2})\s*월/))) { y = +mm[1]; m = +mm[2]; s = s.replace(mm[0], ' '); }
  else if ((mm = s.match(/(?<![\d/])(\d{1,2})\s*월(?!\s*\d)/))) { m = +mm[1]; if (m < base.getMonth() + 1) y++; s = s.replace(mm[0], ' '); }
  else if ((mm = s.match(/다음\s?달|담달/))) { m++; s = s.replace(mm[0], ' '); }
  else if ((mm = s.match(/이번\s?달/))) { s = s.replace(mm[0], ' '); }
  const d0 = new Date(y, m - 1, 1), d1 = new Date(y, m, 0);
  out.start = fmt(d0); out.end = fmt(d1);
  out.title = s.replace(/\s+/g, ' ').trim();
  return out;
}
export const isGoalInput = (text) => /^\s*목표(\s|[:：])/.test(text);

export function matchGoal(kw, goals = []) {
  const k = kw.replace(/\s/g, '');
  const open = goals.filter((g) => g.status !== '완료');
  return open.find((g) => g.title.replace(/\s/g, '') === k) || open.find((g) => g.title.replace(/\s/g, '').includes(k)) || null;
}

export function parseQuick(text, { members = [], me = null, now = new Date(), goals = [] } = {}) {
  if (isGoalInput(text)) return parseGoal(text, { members, now });
  const base = dayOf(now);
  let group = null;
  const gm = text.match(/^\s*([^>]+?)\s*>\s*(.*)$/); // "그룹 > 작업"
  if (gm) { group = gm[1].trim(); text = gm[2]; }
  let s = ` ${text} `;
  const out = { kind: 'task', group, title: '', assignee: me, start: null, end: null, repeat: '없음', days: [], goalIds: [], goalTitle: null, goalMiss: null };
  s = s.replace(/#(\S+)/g, (_, k) => {
    const g = matchGoal(k, goals);
    if (g) { out.goalIds = [g.id]; out.goalTitle = g.title; } else out.goalMiss = k;
    return ' ';
  });

  s = s.replace(/@(\S+)/g, (_, n) => {
    out.assignee = matchMember(n, members);
    return ' ';
  });

  // 반복
  s = s.replace(/(?:매\s?)?주말(?:마다)?/, () => {
    out.repeat = '매주';
    out.days = ['토', '일'];
    return ' ';
  });
  s = s.replace(/매\s?주\s*((?:[월화수목금토일](?:요일)?\s*[,·/]?\s*)+)(?:마다)?/, (_, g) => {
    out.repeat = '매주';
    out.days = [...new Set(g.match(/[월화수목금토일]/g))];
    return ' ';
  });
  s = s.replace(/매\s?주(?:마다)?/, () => {
    if (out.repeat === '없음') {
      out.repeat = '매주';
      out.days = ['일월화수목금토'[base.getDay()]];
    }
    return ' ';
  });
  s = s.replace(/매일(?:마다)?/, () => ((out.repeat = '매일'), ' '));
  s = s.replace(/(?:매\s?)?평일(?:마다)?/, () => ((out.repeat = '평일'), ' '));

  // 날짜
  let start = null, end = null, m;
  if ((m = s.match(RANGE))) {
    const a = resolveDate(m[1], base);
    let b = resolveDate(m[2], base);
    if (!b) {
      const day = parseInt(m[2], 10);
      b = { start: new Date(a.start.getFullYear(), a.start.getMonth(), day), end: null };
      if (b.start < a.start) b.start = new Date(a.start.getFullYear(), a.start.getMonth() + 1, day);
    }
    start = a.start;
    end = b.end || b.start;
    s = s.replace(m[0], ' ');
  } else if ((m = s.match(UNTIL))) {
    const a = resolveDate(m[1], base);
    end = a.end || a.start;
    start = a.end ? a.start : base;
    if (end < start) start = end;
    s = s.replace(m[0], ' ');
  } else if ((m = s.match(FROM))) {
    start = resolveDate(m[1], base).start;
    s = s.replace(m[0], ' ');
  } else if ((m = s.match(SINGLE))) {
    const a = resolveDate(m[1], base);
    start = a.start;
    end = a.end;
    s = s.replace(m[0], ' ');
  }
  if (!start) start = base;
  if (end && fmt(end) === fmt(start)) end = null;

  out.start = fmt(start);
  out.end = end ? fmt(end) : null;
  out.title = s.replace(/\s+/g, ' ').trim();
  return out;
}
