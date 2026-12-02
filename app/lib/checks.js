// 프로젝트 체크리스트 (노션 '체크리스트' DB): 항목 · 일정 · 목표
// 상태 흐름: 미확인 → 진행 중 → 컨펌 요청 → 완료(책임자 컨펌) · 막힘 · 보류
import { diffDays } from './dates.js';

export const STATES = ['미확인', '진행 중', '컨펌 요청', '완료', '막힘', '보류'];
export const RISKS = ['낮음', '중간', '높음', '매우 높음'];
const TXT = { code: 'ID', pass: '통과 기준', how: '확인 방법', ch: '담당', memo: '메모', ev: '증거', report: '보고', by: '요청자', confirm: '컨펌', reject: '반려 사유',
  ctoJudge: 'CTO 판정', ctoWhy: 'CTO 근거', left: '남은 것', size: '크기', need: '필요한 것' };
const SEL = { kind: '종류', goal: '목표', group: '그룹', status: '상태', boss: '책임자', risk: '위험' };
const text = (arr) => (arr || []).map((x) => x.plain_text).join('');
const rt = (s) => (s ? [{ text: { content: String(s).slice(0, 1900) } }] : []);
const clean = (s) => (s || '').replace(/,/g, ' ').trim();

export function toCheck(p) {
  const pr = p.properties, o = { id: p.id, url: p.url, updated: p.last_edited_time, title: text(pr['항목']?.title) };
  for (const [k, n] of Object.entries(TXT)) o[k] = text(pr[n]?.rich_text);
  for (const [k, n] of Object.entries(SEL)) o[k] = pr[n]?.select?.name || '';
  o.kind ||= '항목';
  o.status ||= '미확인';
  o.due = pr['마감']?.date?.start?.slice(0, 10) || null;
  o.reqDate = pr['요청일']?.date?.start?.slice(0, 10) || null;
  o.order = pr['순서']?.number ?? 9999;
  o.project = (pr['프로젝트']?.relation || [])[0]?.id || null;
  return o;
}
export function checkProps(c) {
  const o = {};
  if ('title' in c) o['항목'] = { title: rt(c.title) };
  for (const [k, n] of Object.entries(TXT)) if (k in c) o[n] = { rich_text: rt(c[k]) };
  for (const [k, n] of Object.entries(SEL)) if (k in c) o[n] = { select: c[k] ? { name: clean(c[k]) } : null };
  if ('due' in c) o['마감'] = { date: c.due ? { start: c.due } : null };
  if ('reqDate' in c) o['요청일'] = { date: c.reqDate ? { start: c.reqDate } : null };
  if ('order' in c) o['순서'] = { number: c.order ?? null };
  if ('project' in c) o['프로젝트'] = { relation: c.project ? [{ id: c.project }] : [] };
  return o;
}

// ---------- 모델 ----------
const byOrder = (a, b) => a.order - b.order || (a.code < b.code ? -1 : 1);
/** 화면에서 쓰는 상태: '완료'인데 컨펌 기록이 없으면 '컨펌 요청'으로 본다 */
export const st = (c) => (c.status === '완료' && !c.confirm ? '컨펌 요청' : c.status);
export const isOpen = (c) => !['완료', '보류'].includes(st(c));
export const isLate = (c, today) => c.kind === '항목' && c.due && c.due < today && isOpen(c) && st(c) !== '컨펌 요청';
export const hasBoard = (projectId, checks) => checks.some((c) => c.project === projectId);

export function board(projectId, checks) {
  const xs = checks.filter((c) => c.project === projectId);
  const goals = xs.filter((c) => c.kind === '목표').sort(byOrder);
  const miles = xs.filter((c) => c.kind === '일정').sort((a, b) => (a.due || '9').localeCompare(b.due || '9') || byOrder(a, b));
  const items = xs.filter((c) => c.kind === '항목').sort(byOrder);
  // 항목에만 있고 목표 행이 없는 목표 이름도 섹션으로
  const names = goals.map((g) => g.title);
  items.forEach((i) => { const g = i.goal || '목표 없음'; if (!names.includes(g)) names.push(g); });
  const sections = names.map((name) => {
    const head = goals.find((g) => g.title === name) || null;
    const its = items.filter((i) => (i.goal || '목표 없음') === name);
    const groups = [];
    its.forEach((i) => { const k = i.group || ''; let G = groups.find((g) => g.name === k); if (!G) groups.push((G = { name: k, items: [] })); G.items.push(i); });
    return { name, head, items: its, groups };
  });
  const dates = [...miles.map((m) => m.due), ...items.map((i) => i.due)].filter(Boolean).sort();
  const launch = miles.length ? miles[miles.length - 1].due : dates[dates.length - 1] || null;
  return { goals, miles, items, sections, start: dates[0] || null, end: dates[dates.length - 1] || null, launch };
}
export function counts(items) {
  const c = Object.fromEntries(STATES.map((s) => [s, 0]));
  items.forEach((i) => c[st(i)]++);
  return c;
}
/** 내가 컨펌할 것 (책임자 = 나, 책임자 없으면 누구나) */
export const confirmQueue = (checks, me) =>
  checks.filter((c) => c.kind === '항목' && st(c) === '컨펌 요청' && (!c.boss || c.boss === me)).sort((a, b) => (a.reqDate || '').localeCompare(b.reqDate || ''));
/** 오늘 화면에 올릴 내 책임 항목: 오늘 마감 · 지연 */
export const myDue = (checks, me, today) =>
  checks.filter((c) => c.kind === '항목' && c.boss === me && isOpen(c) && st(c) !== '컨펌 요청' && c.due && c.due <= today).sort((a, b) => a.due.localeCompare(b.due) || byOrder(a, b));
export const blocked = (checks, me) => checks.filter((c) => c.kind === '항목' && st(c) === '막힘' && (!me || c.boss === me));
export const dDay = (launch, today) => (launch ? diffDays(today, launch) : null);
/** 다음 ID: 같은 목표 안 ID 접두어(A01 → A) + 다음 번호 */
export function nextId(items, goalName) {
  const inGoal = items.filter((i) => i.goal === goalName && /^[A-Z]+\d+$/.test(i.code));
  let pre;
  if (inGoal.length) pre = inGoal[0].code.match(/^[A-Z]+/)[0];
  else {
    const used = new Set(items.map((i) => (i.code.match(/^[A-Z]+/) || [''])[0]));
    pre = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find((l) => !used.has(l)) || 'X';
  }
  const n = Math.max(0, ...items.filter((i) => i.code.startsWith(pre)).map((i) => +(i.code.slice(pre.length)) || 0)) + 1;
  return pre + String(n).padStart(2, '0');
}
export const stamp = (who) => {
  const d = new Date(), p = (x) => String(x).padStart(2, '0');
  return `${who} ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

// ---------- 붙여넣기 가져오기 (시트·엑셀에서 복사한 표) ----------
const COLS = [
  ['code', /^(id|번호|코드)$/i], ['goal', /^목표$/], ['group', /^그룹$/], ['title', /^(항목|할 ?일|작업|내용)$/], ['pass', /^통과/], ['how', /^확인/],
  ['ch', /^(담당|누가)$/], ['due', /^(마감|날짜|기한|일자)$/], ['status', /^상태$/], ['memo', /^메모$/], ['boss', /^책임/], ['risk', /위험/],
  ['ctoJudge', /판정/], ['ctoWhy', /근거/], ['left', /^남은/], ['size', /^크기/], ['need', /(필요|제이·디렉터)/], ['ev', /^증거$/],
];
function splitRows(txt) {
  // 탭 구분 + 따옴표로 감싼 여러 줄 셀 지원
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (q) { if (ch === '"' && txt[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; continue; }
    if (ch === '"' && cell === '') q = true;
    else if (ch === '\t') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}
export function parseDate(s, today) {
  if (!s) return null;
  s = s.trim();
  let m = s.match(/^(\d{4})[-./\s]+(\d{1,2})[-./\s]+(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-./월\s]+(\d{1,2})/);
  if (m) {
    let y = +today.slice(0, 4);
    const k = `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    if (diffDays(today, k) < -180) y++;
    return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  }
  return null;
}
const normState = (s) => {
  if (!s) return '';
  if (/완료/.test(s)) return '완료';
  if (/컨펌/.test(s)) return '컨펌 요청';
  if (/진행/.test(s)) return '진행 중';
  if (/막힘|blocked/i.test(s)) return '막힘';
  if (/보류/.test(s)) return '보류';
  if (/미확인|대기|todo/i.test(s)) return '미확인';
  return '';
};
const normRisk = (s) => (RISKS.includes(s) ? s : /매우/.test(s) ? '매우 높음' : /높/.test(s) ? '높음' : /중/.test(s) ? '중간' : /낮/.test(s) ? '낮음' : '');
/** 붙여넣은 표 → 가져오기 계획. 같은 ID는 업데이트 */
export function planImport(txt, existing, today) {
  const rows = splitRows(txt);
  if (rows.length < 2) return { error: '첫 줄은 칸 이름, 둘째 줄부터 내용이 있어야 해요' };
  const head = rows[0];
  const map = head.map((h) => (COLS.find(([, re]) => re.test(h.replace(/\s+/g, ' ').trim())) || [null])[0]);
  const used = new Set();
  map.forEach((k, i) => { if (k && used.has(k)) map[i] = null; else if (k) used.add(k); });
  const ignored = head.filter((_, i) => !map[i]);
  const hasTitle = used.has('title');
  // 일정표 (날짜 · 할 일 · 누가)
  const isMiles = !used.has('code') && used.has('due') && hasTitle && !used.has('pass');
  if (!hasTitle && !used.has('code')) return { error: `'항목'(또는 '할 일') 칸을 찾지 못했어요. 첫 줄에 칸 이름이 있어야 해요.` };
  const out = [];
  for (const r of rows.slice(1)) {
    const o = {};
    map.forEach((k, i) => { if (k && r[i] != null && r[i] !== '' && r[i] !== '—') o[k] = r[i]; });
    if (o.due) o.due = parseDate(o.due, today);
    if (o.status) o.status = normState(o.status);
    if (o.risk) o.risk = normRisk(o.risk);
    Object.keys(o).forEach((k) => { if (!o[k]) delete o[k]; });
    if (!Object.keys(o).length) continue;
    o.kind = isMiles ? '일정' : '항목';
    const ex = o.code ? existing.find((c) => c.kind === '항목' && c.code === o.code) : isMiles ? existing.find((c) => c.kind === '일정' && c.due === o.due && c.title === o.title) : null;
    if (ex) {
      const patch = {};
      for (const [k, v] of Object.entries(o)) if (k !== 'kind' && (ex[k] || '') !== v) patch[k] = v;
      if (patch.status === '완료' && !ex.confirm) patch.confirm = '가져오기(시트에서 완료)';
      if (Object.keys(patch).length) out.push({ op: 'update', target: ex, patch });
      else out.push({ op: 'same', target: ex });
    } else if (o.title) {
      if (o.status === '완료') o.confirm = '가져오기(시트에서 완료)';
      out.push({ op: 'create', data: o });
    }
  }
  return { kind: isMiles ? '일정' : '항목', ignored, ops: out, cols: head.filter((_, i) => map[i]) };
}
