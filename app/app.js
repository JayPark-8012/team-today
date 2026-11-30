import { getSettings, getCache, saveCache, client, sync } from './lib/store.js';
import { parseQuick } from './lib/parser.js';
import { listFor, progress, toggled, boardItem, movePatch, scheduleText, strip } from './lib/logic.js';
import { goalsIn, monthOf, goalProgress, linkedTasks, checksFor, checkReason, sinceText } from './lib/goals.js';
import { todayStr, fmt, parse, addDays, mondayOf, WD, label, diffDays } from './lib/dates.js';

const MODE = document.body.dataset.mode;
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = { settings: null, tasks: [], goals: [], members: [], syncedAt: 0, view: 'today', week: null, syncing: false, error: null, draft: '', modal: null, gOff: 0 };
const LS = { get(k, d) { try { return JSON.parse(localStorage.getItem('ui:' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('ui:' + k, JSON.stringify(v)); } catch {} } };
let collapsed = new Set(LS.get('collapsed', []));
let showDone = LS.get('showDone', false);
const api = () => client(S.settings);

// ================= data =================
async function load() {
  S.settings = await getSettings();
  Object.assign(S, await getCache());
  S.week = S.week || fmt(mondayOf(parse(todayStr())));
  render();
  if (S.settings.token) refresh();
}
async function refresh() {
  if (S.syncing) return;
  S.syncing = true; renderStatus();
  try { Object.assign(S, await sync()); S.error = null; }
  catch (e) { S.error = e.message === 'NO_TOKEN' ? null : e.message; }
  S.syncing = false; render();
}
const persist = () => saveCache({ tasks: S.tasks, goals: S.goals, members: S.members, syncedAt: S.syncedAt });

async function optimistic(list, id, patch, call) {
  const i = S[list].findIndex((x) => x.id === id);
  if (i < 0) return;
  const prev = S[list][i];
  S[list][i] = { ...prev, ...patch };
  render(); persist();
  try { S[list][i] = await call(); persist(); render(); }
  catch (e) { S[list][i] = prev; render(); toast('저장 실패: ' + e.message); }
}
const mutate = (id, patch) => optimistic('tasks', id, patch, () => api().update(id, patch));
const mutateGoal = (id, patch) => optimistic('goals', id, { ...patch, updated: new Date().toISOString() }, () => api().updateGoal(id, patch));

async function ensureMember(name) {
  if (name && !S.members.includes(name)) { await api().addMember(name); S.members.push(name); }
}
async function createTask(t) {
  const { kind, goalTitle, goalMiss, ...data } = t;
  const tmp = { id: 'tmp' + Date.now(), url: '', status: '진행', done: [], memo: '', goalIds: [], ...data };
  S.tasks.push(tmp); render();
  try {
    await ensureMember(data.assignee);
    const real = await api().create(data);
    S.tasks = S.tasks.map((x) => (x.id === tmp.id ? real : x)); persist(); render();
    toast(`추가됨 · ${real.assignee || ''} ${scheduleText(real)}${goalTitle ? ' · 🎯' + goalTitle : ''}`);
  } catch (e) { S.tasks = S.tasks.filter((x) => x.id !== tmp.id); render(); toast('추가 실패: ' + e.message); }
}
async function createGoal(g) {
  const { kind, ...data } = g;
  const tmp = { id: 'tmpg' + Date.now(), url: '', status: '예정', next: '', updated: new Date().toISOString(), ...data };
  S.goals.push(tmp); render();
  try {
    await ensureMember(data.assignee);
    const real = await api().createGoal(data);
    S.goals = S.goals.map((x) => (x.id === tmp.id ? real : x)); persist(); render();
    toast(`목표 추가됨 · ${+data.start.slice(5, 7)}월`);
  } catch (e) { S.goals = S.goals.filter((x) => x.id !== tmp.id); render(); toast('추가 실패: ' + e.message); }
}
async function archive(list, id) {
  const prev = S[list];
  S[list] = S[list].filter((x) => x.id !== id); render(); persist();
  try { await api().archive(id); toast('삭제됨 · 노션 휴지통에서 복구 가능'); }
  catch (e) { S[list] = prev; render(); toast('삭제 실패: ' + e.message); }
}
function check(id, d) {
  const t = S.tasks.find((x) => x.id === id);
  if (t) mutate(id, toggled(t, d));
}
const parseInput = (text) => parseQuick(text, { members: S.members, me: S.settings.me || null, goals: S.goals });

// ================= render =================
let pending = false;
const typing = () => document.activeElement?.id === 'quick' && S.draft.trim();
function render() {
  if (typing()) { pending = true; return renderStatus(); }
  pending = false;
  const hadFocus = document.activeElement?.id === 'quick';
  const app = $('#app');
  if (!S.settings.token) {
    app.innerHTML = `<div class="onboard"><h1>오늘 할 일</h1><p>노션 연결이 필요해요.</p><button class="primary" data-act="options">설정 열기</button></div>`;
    return;
  }
  const today = todayStr(), me = S.settings.me;
  const mine = listFor(S.tasks, today, today, me || null);
  const checks = checksFor(S.goals, S.tasks, today, me || null);
  const p = progress(mine);
  const d = parse(today);
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  const summary = p.total ? (p.left ? `할 일 ${p.total}개 중 <b>${p.done}개</b> 완료` : `오늘 할 일을 모두 끝냈어요 🎉`) : '오늘 할 일이 없어요';

  const tab = MODE === 'tab';
  const input = `<div class="add">
      <input id="quick" placeholder="${tab ? '할 일 입력 — 예) 견적 요청 내일까지 @영욱   ·   [SI] 앱 > 앱 QA 12/1~12/5   ·   목표 1월 기술보증기금' : '할 일 입력 후 Enter'}" value="${esc(S.draft)}" autocomplete="off">
      <div id="preview" class="preview"></div></div>`;
  const head = `<header class="top">
    <div>
      <h1 class="date">${d.getMonth() + 1}월 ${d.getDate()}일 <span>${WD[d.getDay()]}요일</span></h1>
      <p class="sub">${me ? esc(me) + '님 · ' : ''}${summary}</p>
    </div>
    ${p.total ? `<div class="ring" style="--p:${pct}"><span>${pct}<small>%</small></span></div>` : ''}
  </header>`;
  const foot = `<footer><span id="status"></span>
    <span class="links">${MODE === 'popup' ? '<a data-act="opentab">전체 보기</a>' : ''}<a data-act="refresh">새로고침</a><a data-act="notion">노션</a><a data-act="options">설정</a></span></footer>`;

  if (!tab) {
    app.innerHTML = head + input + `<main>${mineHTML(today, mine, checks)}</main>` + foot;
  } else {
    const tabs = `<nav class="tabs"><button data-view="today" class="${S.view === 'today' ? 'on' : ''}">오늘</button><button data-view="week" class="${S.view === 'week' ? 'on' : ''}">주간</button></nav>`;
    app.innerHTML = head + (S.view === 'week'
      ? `<div class="wtop">${input}${tabs}</div>${goalsHTML(today, true)}${weekHTML(today)}`
      : `<div class="layout"><div class="maincol">${input}${tabs}${mineHTML(today, mine, checks)}</div>
         <aside>${goalsHTML(today)}${teamHTML(today)}</aside></div>`) + foot;
  }
  renderPreview(); renderStatus();
  refreshLinked();
  if (MODE === 'popup' || hadFocus || document.activeElement === document.body) $('#quick')?.focus();
}

// ---------- 목표 (이번 달 + 다음 달, ◀ ▶ 이동) ----------
function goalsHTML(today, wide = false) {
  const months = [monthOf(today, S.gOff), monthOf(today, S.gOff + 1)];
  const label = (m) => `${m.y !== +today.slice(0, 4) ? m.y + '년 ' : ''}${m.m}월`;
  const block = (m, k) => {
    const gl = goalsIn(S.goals, m);
    const isCur = S.gOff + k === 0;
    return `<div class="gmonth ${isCur ? 'cur' : ''}">
      <div class="gmh"><b>${label(m)}</b>${isCur ? '<span class="pill">이번 달</span>' : S.gOff + k === 1 ? '<span class="pill soft">다음 달</span>' : ''}<a data-act="newgoal" data-month="${m.start}" title="목표 추가">+</a></div>
      ${gl.length ? `<ul>${gl.map((g) => goalRow(g, today)).join('')}</ul>` : `<p class="gempty">목표 없음</p>`}</div>`;
  };
  return `<section class="goals ${wide ? 'wide' : ''}">
    <div class="ghead"><h2>목표</h2><div class="gnav">
      ${S.gOff !== 0 ? '<button data-goff="0" class="sm">이번 달</button>' : ''}
      <button data-goff="-1" aria-label="이전 달">‹</button><button data-goff="1" aria-label="다음 달">›</button></div></div>
    <div class="gmonths">${months.map(block).join('')}</div></section>`;
}
function goalRow(g, today) {
  const pr = goalProgress(g, S.tasks);
  const reason = checkReason(g, S.tasks, today);
  const sub = pr.total
    ? `<span class="gbar"><i style="width:${(pr.done / pr.total) * 100}%"></i></span><span class="gnum">${pr.done}/${pr.total}</span>`
    : `<span class="gsub">${g.next ? '다음: ' + esc(g.next) : '다음 할 일 없음'}</span>`;
  return `<li class="grow s-${g.status}" data-goal="${g.id}">
    <div class="gl1"><span class="dot"></span><span class="gt">${esc(g.title)}</span>${g.assignee ? `<span class="who">${esc(g.assignee)}</span>` : ''}${reason ? '<span class="flag">점검</span>' : ''}</div>
    <div class="gl2">${sub}</div></li>`;
}

// ---------- 오늘 ----------
function stripHTML(t, today) {
  const cells = strip(t, today);
  if (!cells.length) return '';
  return `<div class="strip">${cells.map((c) => `<button type="button" class="day ${c.state}" ${c.d <= today ? `data-day="${t.id}" data-date="${c.d}"` : 'disabled'} title="${label(c.d)}${c.state === 'done' ? ' 완료' : c.state === 'missed' ? ' 체크 안 함' : ''}"><i>${c.wd}</i></button>`).join('')}</div>`;
}
function itemHTML(i, d, compact = false) {
  const t = i.task;
  const goal = !compact && t.goalIds?.length ? S.goals.find((g) => g.id === t.goalIds[0]) : null;
  const tags = [];
  if (i.overdue && !i.done) tags.push(`<span class="tag red">${i.overdue}일 지연</span>`);
  else if (!compact && t.end) tags.push(`<span class="tag">~${label(t.end)}</span>`);
  else if (!compact && t.repeat && t.repeat !== '없음') tags.push(`<span class="tag">${esc(scheduleText(t))}</span>`);
  const pre = compact && t.group ? `<span class="gpre">${esc(t.group)} ›</span> ` : '';
  return `<li class="item ${i.done ? 'done' : ''} ${i.overdue && !i.done ? 'late' : ''}">
    <button class="cb" data-check="${t.id}" data-date="${d}" aria-label="오늘 완료"></button>
    <div class="body"><div class="l1"><span class="title" data-edit="${t.id}">${pre}${esc(t.title)}</span>${goal ? `<em class="goal">${esc(goal.title)}</em>` : ''}${tags.join('')}</div>
      ${compact ? '' : stripHTML(t, d)}</div></li>`;
}
function groupHTML(name, items, today) {
  const done = items.filter((i) => i.done).length;
  const open = !collapsed.has(name);
  const active = items.filter((i) => !i.done);
  return `<li class="grp ${open ? 'open' : ''}">
    <button type="button" class="gh" data-grp="${esc(name)}"><span class="caret">›</span><b>${esc(name)}</b>
      <span class="gcount">${done}/${items.length}</span><span class="gbar"><i style="width:${(done / items.length) * 100}%"></i></span></button>
    ${open ? `<ul>${active.map((i) => itemHTML(i, today)).join('') || '<li class="muted gdone">모두 완료 ✓</li>'}</ul>` : ''}</li>`;
}
/** 정렬 순서를 지키면서 그룹은 첫 항목 자리에 묶음 */
function arrange(items, today) {
  const out = [], seen = new Set();
  for (const i of items) {
    const g = i.task.group;
    if (!g) { if (!i.done) out.push(itemHTML(i, today)); continue; }
    if (seen.has(g)) continue;
    seen.add(g);
    const gi = items.filter((x) => x.task.group === g);
    if (gi.some((x) => !x.done)) out.push(groupHTML(g, gi, today));
  }
  return out.join('');
}
function mineHTML(today, mine, checks) {
  const done = mine.filter((i) => i.done && !(i.task.group && mine.some((x) => x.task.group === i.task.group && !x.done)));
  const late = mine.filter((i) => i.overdue && !i.done);
  const now = mine.filter((i) => !i.overdue || i.done);
  const left = mine.filter((i) => !i.done).length;
  const checkRow = checks.length ? `<div class="checks"><span class="ck-label">🎯 목표 점검</span>${checks.map((c) => `<button type="button" class="ck" data-goal="${c.goal.id}" title="${esc(c.reason.text)}">${esc(c.goal.title)}</button>`).join('')}</div>` : '';
  const body = late.length || now.some((i) => !i.done)
    ? `${late.length ? `<div class="sec red">지연 ${late.length}</div><ul class="list">${arrange(late, today)}</ul>` : ''}
       ${now.some((i) => !i.done) ? `${late.length ? '<div class="sec">오늘</div>' : ''}<ul class="list">${arrange(now, today)}</ul>` : ''}`
    : `<div class="empty">${mine.length ? '오늘 할 일을 모두 끝냈어요 🎉' : '오늘 할 일이 없어요.<br>위 입력창에 한 줄로 추가해 보세요.'}</div>`;
  const doneBox = done.length ? `<div class="donebox"><button type="button" class="dh" data-act="toggledone">${showDone ? '▾' : '▸'} 완료 ${done.length}</button>
      ${showDone ? `<ul class="list">${done.map((i) => itemHTML(i, today)).join('')}</ul>` : ''}</div>` : '';
  return `<section class="mine">
    <div class="sh"><h2>내 할 일</h2>${left ? `<span class="cnt">${left}개 남음</span>` : ''}</div>
    ${checkRow}<div class="panel">${body}${doneBox}</div></section>`;
}
function teamHTML(today) {
  const me = S.settings.me;
  const cards = S.members.filter((m) => m !== me).map((m) => {
    const items = listFor(S.tasks, today, today, m);
    const p = progress(items);
    const open = items.filter((i) => !i.done);
    return `<div class="card">
      <div class="ch"><b>${esc(m)}</b><span class="${p.overdue ? 'red' : 'muted'}">${p.total ? `${p.done}/${p.total}` : '-'}</span></div>
      <div class="bar"><i style="width:${p.total ? (p.done / p.total) * 100 : 0}%"></i></div>
      ${open.length ? `<ul class="list small">${open.slice(0, 5).map((i) => itemHTML(i, today, true)).join('')}</ul>` : `<p class="muted cm">${p.total ? '모두 완료 ✓' : '오늘 할 일 없음'}</p>`}
      ${open.length > 5 ? `<p class="muted cm">+ ${open.length - 5}개 더</p>` : ''}</div>`;
  }).join('');
  return `<section class="team"><h2>팀</h2>${cards || '<p class="muted cm">팀원이 없어요</p>'}</section>`;
}

// ---------- 주간 ----------
function weekHTML(today) {
  const mon = parse(S.week);
  const days = [...Array(7)].map((_, k) => fmt(addDays(mon, k)));
  const head = days.map((d) => `<div class="wh ${d === today ? 'now' : ''}">${label(d)}</div>`).join('');
  const rows = S.members.map((m) => `<div class="wm">${esc(m)}</div>` + days.map((d) => {
    const cards = S.tasks.filter((t) => t.assignee === m).map((t) => boardItem(t, d)).filter(Boolean)
      .map((i) => `<div class="wc ${i.done ? 'done' : ''} ${i.task.repeat !== '없음' ? 'rep' : ''}" draggable="true" title="${esc((i.task.group ? i.task.group + ' › ' : '') + i.task.title)}" data-card="${i.task.id}" data-from="${d}" data-edit="${i.task.id}">${i.task.group ? `<small>${esc(i.task.group)}</small>` : ''}${esc(i.task.title)}</div>`).join('');
    return `<div class="cell ${d === today ? 'now' : ''}" data-drop="${d}" data-member="${esc(m)}">${cards}<button class="plus" data-new="${d}" data-member="${esc(m)}">+</button></div>`;
  }).join('')).join('');
  return `<div class="wtool"><button data-week="-7">‹</button><button data-week="0">이번 주</button><button data-week="7">›</button><span class="muted">끌어서 날짜·담당자 변경</span></div>
    <div class="board"><div></div>${head}${rows}</div>`;
}

function renderPreview() {
  const el = $('#preview'); if (!el) return;
  if (!S.draft.trim()) { el.innerHTML = ''; return; }
  const q = parseInput(S.draft);
  if (q.kind === 'goal') {
    el.innerHTML = `<span class="chip g">🎯 목표</span><span class="chip">📅 ${+q.start.slice(5, 7)}월</span><span class="chip">👤 ${esc(q.assignee || '팀 전체')}</span><span class="chip t">${esc(q.title || '목표를 입력하세요')}</span><span class="hint">Enter</span>`;
    return;
  }
  const groups = [...new Set(S.tasks.map((t) => t.group).filter(Boolean))];
  const gchip = q.group ? `<span class="chip grp">📁 ${esc(q.group)}${groups.includes(q.group) ? '' : ' (새 그룹)'}</span>` : '';
  el.innerHTML = gchip + `<span class="chip">👤 ${esc(q.assignee || '미지정')}${q.assignee && !S.members.includes(q.assignee) ? ' (새 팀원)' : ''}</span><span class="chip">📅 ${esc(scheduleText(q))}</span>${q.goalTitle ? `<span class="chip g">🎯 ${esc(q.goalTitle)}</span>` : ''}${q.goalMiss ? `<span class="chip warn">#${esc(q.goalMiss)} 목표 없음</span>` : ''}<span class="chip t">${esc(q.title || '제목을 입력하세요')}</span><span class="hint">Enter</span>`;
}
function renderStatus() {
  const el = $('#status'); if (!el) return;
  if (S.syncing) el.textContent = '동기화 중…';
  else if (S.error) el.innerHTML = `<span class="red">${esc(S.error)}</span>`;
  else if (S.syncedAt) el.textContent = `${new Date(S.syncedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })} 동기화`;
}

// ================= modals =================
const opt = (arr, v) => arr.map((x) => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('');
function renderModal() {
  const m = S.modal, el = $('#modal');
  if (!m) { el.innerHTML = ''; return; }
  el.innerHTML = m.type === 'task' ? taskModal(m) : goalModal(m);
  el.querySelector(m.type === 'goal' && m.id ? '[name=sub]' : '[name=title]')?.focus();
}
function taskModal({ id, preset }) {
  const t = id ? S.tasks.find((x) => x.id === id) : { title: '', group: null, assignee: preset.member, start: preset.date, end: null, repeat: '없음', days: [], status: '진행', memo: '', goalIds: preset.goalIds || [] };
  if (!t) return '';
  const openGoals = S.goals.filter((g) => g.status !== '완료' || t.goalIds?.includes(g.id));
  return `<div class="back" data-act="close"></div><form class="dlg" data-form="task">
    <h3>${id ? '작업 수정' : '새 작업'}</h3>
    <div class="row"><label style="flex:2">작업<input name="title" value="${esc(t.title)}" required></label>
      <label>그룹<input name="group" list="grplist" value="${esc(t.group || '')}" placeholder="없음"></label></div>
    <datalist id="grplist">${[...new Set(S.tasks.map((x) => x.group).filter(Boolean))].map((g) => `<option value="${esc(g)}">`).join('')}</datalist>
    <div class="row"><label>담당자<select name="assignee">${opt(S.members, t.assignee)}</select></label>
      <label>상태<select name="status">${opt(['진행', '완료', '보류'], t.status)}</select></label></div>
    <div class="row"><label>시작<input type="date" name="start" value="${t.start || ''}"></label>
      <label>종료 <small>(하루면 비워두기)</small><input type="date" name="end" value="${t.end || ''}"></label></div>
    <div class="row"><label>반복<select name="repeat">${opt(['없음', '매일', '평일', '매주'], t.repeat)}</select></label>
      <label>요일 <small>(매주)</small><div class="days">${'월화수목금토일'.split('').map((x) => `<label><input type="checkbox" name="days" value="${x}" ${t.days?.includes(x) ? 'checked' : ''}>${x}</label>`).join('')}</div></label></div>
    <label>목표<select name="goal"><option value="">없음</option>${openGoals.map((g) => `<option value="${g.id}" ${t.goalIds?.includes(g.id) ? 'selected' : ''}>${esc(g.title)} (${+g.start?.slice(5, 7)}월)</option>`).join('')}</select></label>
    <label>메모<textarea name="memo" rows="2">${esc(t.memo)}</textarea></label>
    <div class="acts">${id ? `<button type="button" class="danger" data-act="del" data-kind="tasks" data-id="${id}">삭제</button>${t.url ? `<a href="${esc(t.url)}" target="_blank">노션</a>` : ''}` : ''}
      <span class="sp"></span><button type="button" data-act="close">취소</button><button class="primary">저장</button></div></form>`;
}
function goalModal({ id, preset }) {
  const today = todayStr();
  const g = id ? S.goals.find((x) => x.id === id) : { title: '', start: preset.month, end: monthOf(preset.month).end, assignee: null, status: '예정', next: '' };
  if (!g) return '';
  const ls = id ? linkedTasks(g, S.tasks) : [];
  const reason = id ? checkReason(g, S.tasks, today) : null;
  const seg = ['예정', '진행', '완료', '보류'].map((x) => `<label class="seg"><input type="radio" name="status" value="${x}" ${x === g.status ? 'checked' : ''}><span>${x}</span></label>`).join('');
  return `<div class="back" data-act="close"></div><form class="dlg" data-form="goal" data-id="${id || ''}">
    <h3>🎯 ${id ? '목표' : '새 목표'}</h3>
    ${reason ? `<div class="notice">${esc(reason.text)}</div>` : ''}
    <label>목표<input name="title" value="${esc(g.title)}" required></label>
    <div class="row"><label>월<input type="month" name="month" value="${(g.start || today).slice(0, 7)}"></label>
      <label>담당<select name="assignee"><option value="">팀 전체</option>${opt(S.members, g.assignee)}</select></label></div>
    <label>상태<div class="segs">${seg}</div></label>
    <label>다음 할 일 <small>(작업으로 쪼개기 전, 챙겨야 할 것)</small><input name="next" value="${esc(g.next)}" placeholder="예) 담당자 미팅 일정 잡기"></label>
    ${id ? `<label>연결된 작업 <small class="lcount">${linkedCount(ls)}</small>
      <ul class="list small linked">${linkedItems(ls)}</ul>
      <input name="sub" placeholder="+ 작업 추가  예) 견적 요청 12/3 @영욱   (Enter)" autocomplete="off"></label>` : ''}
    <div class="acts">${id ? `<button type="button" class="danger" data-act="del" data-kind="goals" data-id="${id}">삭제</button>${g.url ? `<a href="${esc(g.url)}" target="_blank">노션</a>` : ''}<span class="muted upd">${esc(sinceText(g.updated, today))}</span>` : ''}
      <span class="sp"></span><button type="button" data-act="close">취소</button><button class="primary">${reason ? '점검 완료' : '저장'}</button></div></form>`;
}
function linkedItems(ls) {
  return ls.map((t) => `<li class="item ${t.status === '완료' ? 'done' : ''}"><button type="button" class="cb" data-gtoggle="${t.id}"></button><span class="title" data-edit="${t.id}">${esc(t.title)}</span><span class="tag">${esc(t.assignee || '')} · ${esc(scheduleText(t))}</span></li>`).join('');
}
const linkedCount = (ls) => (ls.length ? `${ls.filter((t) => t.status === '완료').length}/${ls.length} 완료` : '작업으로 쪼개면 매일 할 일에 나와요');
function refreshLinked() {
  if (S.modal?.type !== 'goal' || !S.modal.id) return;
  const g = S.goals.find((x) => x.id === S.modal.id), ul = $('#modal .linked');
  if (!g || !ul) return;
  const ls = linkedTasks(g, S.tasks);
  ul.innerHTML = linkedItems(ls);
  $('#modal .lcount').textContent = linkedCount(ls);
}
function submitForm(f) {
  if (f.dataset.form === 'task') {
    const id = S.modal.id;
    const v = {
      title: f.title.value.trim(), assignee: f.assignee.value, status: f.status.value,
      start: f.start.value || null, end: f.end.value && f.end.value !== f.start.value ? f.end.value : null,
      repeat: f.repeat.value, days: [...f.querySelectorAll('[name=days]:checked')].map((x) => x.value), memo: f.memo.value,
      goalIds: f.goal.value ? [f.goal.value] : [],
      group: f.group.value.trim() || null,
    };
    if (v.end && v.start && v.end < v.start) return toast('종료일이 시작일보다 빨라요');
    closeModal();
    id ? mutate(id, v) : createTask(v);
  } else {
    const id = f.dataset.id;
    const [y, m] = f.month.value.split('-').map(Number);
    const v = { title: f.title.value.trim(), start: monthOf(`${y}-${String(m).padStart(2, '0')}-01`).start, end: monthOf(`${y}-${String(m).padStart(2, '0')}-01`).end,
      assignee: f.assignee.value || null, status: f.querySelector('[name=status]:checked').value, next: f.next.value.trim() };
    closeModal();
    id ? mutateGoal(id, v) : createGoal(v);
  }
}
const openModal = (m) => { S.modal = m; renderModal(); };
const closeModal = () => { S.modal = S.modal?.back ? { ...S.modal.back } : null; renderModal(); };
let toastT;
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.className = 'show'; clearTimeout(toastT); toastT = setTimeout(() => (el.className = ''), 2600); }

// ================= events =================
document.addEventListener('focusout', (e) => { if (e.target.id === 'quick' && pending) setTimeout(render, 0); });
document.addEventListener('input', (e) => { if (e.target.id === 'quick') { S.draft = e.target.value; renderPreview(); } });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing && e.target.id === 'quick') {
    const q = parseInput(S.draft);
    if (!q.title) return toast(q.kind === 'goal' ? '목표 이름을 입력하세요' : '제목을 입력하세요');
    S.draft = ''; e.target.value = '';
    q.kind === 'goal' ? createGoal(q) : createTask(q);
  }
  if (e.key === 'Enter' && !e.isComposing && e.target.name === 'sub') {
    e.preventDefault();
    const q = parseInput(e.target.value);
    if (!q.title || q.kind === 'goal') return;
    q.goalIds = [S.modal.id]; q.goalTitle = null;
    e.target.value = '';
    createTask(q);
  }
  if (e.key === 'Escape') closeModal();
});
document.addEventListener('submit', (e) => { e.preventDefault(); submitForm(e.target); });
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-check],[data-day],[data-grp],[data-goff],[data-gtoggle],[data-edit],[data-goal],[data-act],[data-view],[data-week],[data-new]');
  if (!el) return;
  const ds = el.dataset;
  if (ds.check) return check(ds.check, ds.date);
  if (ds.day) return check(ds.day, ds.date);
  if (ds.grp !== undefined) { collapsed.has(ds.grp) ? collapsed.delete(ds.grp) : collapsed.add(ds.grp); LS.set('collapsed', [...collapsed]); return render(); }
  if (ds.goff) { S.gOff = ds.goff === '0' ? 0 : S.gOff + +ds.goff; return render(); }
  if (ds.gtoggle) { const t = S.tasks.find((x) => x.id === ds.gtoggle); return t && mutate(t.id, { status: t.status === '완료' ? '진행' : '완료' }); }
  if (ds.new) return openModal({ type: 'task', preset: { date: ds.new, member: ds.member } });
  if (ds.edit) return openModal({ type: 'task', id: ds.edit, back: S.modal?.type === 'goal' ? S.modal : null });
  if (ds.goal) return openModal({ type: 'goal', id: ds.goal });
  if (ds.view) { S.view = ds.view; return render(); }
  if (ds.week) { S.week = ds.week === '0' ? fmt(mondayOf(parse(todayStr()))) : fmt(addDays(parse(S.week), +ds.week)); return render(); }
  const a = ds.act;
  if (a === 'options') chrome.runtime.openOptionsPage();
  if (a === 'refresh') refresh();
  if (a === 'notion') chrome.tabs.create({ url: `https://www.notion.so/${S.settings.db.replace(/-/g, '')}` });
  if (a === 'opentab') chrome.tabs.create({});
  if (a === 'newgoal') openModal({ type: 'goal', preset: { month: ds.month } });
  if (a === 'close') closeModal();
  if (a === 'toggledone') { showDone = !showDone; LS.set('showDone', showDone); render(); }
  if (a === 'del') {
    if (el.dataset.confirm) { closeModal(); archive(ds.kind, ds.id); }
    else { el.dataset.confirm = '1'; el.textContent = '한 번 더 누르면 삭제'; }
  }
});
let drag = null;
document.addEventListener('dragstart', (e) => { const c = e.target.closest('[data-card]'); if (c) { drag = { id: c.dataset.card, from: c.dataset.from }; e.dataTransfer.effectAllowed = 'move'; } });
document.addEventListener('dragover', (e) => { const c = e.target.closest('[data-drop]'); if (c && drag) { e.preventDefault(); c.classList.add('over'); } });
document.addEventListener('dragleave', (e) => e.target.closest?.('[data-drop]')?.classList.remove('over'));
document.addEventListener('drop', (e) => {
  const c = e.target.closest('[data-drop]'); if (!c || !drag) return;
  e.preventDefault();
  const t = S.tasks.find((x) => x.id === drag.id);
  if (t) mutate(t.id, movePatch(t, drag.from, c.dataset.drop, c.dataset.member));
  drag = null;
});

chrome.storage.onChanged.addListener((ch) => {
  if (ch.settings) load();
  else if (ch.cache && !S.syncing) { Object.assign(S, ch.cache.newValue); render(); }
});
let lastDay = todayStr();
setInterval(() => { if (todayStr() !== lastDay) { lastDay = todayStr(); render(); } }, 60_000);
setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 180_000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - S.syncedAt > 60_000) refresh(); });
// 목록을 3초 이상 보면 알림 '확인' 처리
let seenT;
function markSeen() { clearTimeout(seenT); if (document.visibilityState === 'visible' && S.settings?.token) seenT = setTimeout(() => chrome.runtime.sendMessage({ type: 'seen' }), 3000); }
document.addEventListener('visibilitychange', markSeen);
load().then(markSeen);
