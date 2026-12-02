import { setProjects } from './lib/model.js';
import { D, init, refresh, onChange, patchTask, patchProject, createTask, createProject, archive, addFeed, setAck, didToday, setToast, setMe, createCheck as BD_create, patchCheck as BD_patch } from './lib/data.js';
import { todayList, myToday, unassignedToday, progress, inboxList, upcomingList, togglePatch, tomorrowPatch, laterPatch, todayPatch, isDaily, isRange, dayCells, projectOf, projectStats, monthOff, activeProjects, colorOf, canDefer } from './lib/model.js';
import { todayStr, parse, shift, WD, diffDays } from './lib/dates.js';
import { monthOf } from './lib/goals.js';
import { setMembers, $, esc, md, av, pdot, toast, itemHTML } from './ui.js';
import * as BD from './board.js';
import { hasBoard, board as boardOf, isLate, confirmQueue, st as cst } from './lib/checks.js';

const T = window.__TAURI__;
setToast(toast);
const UI = { view: 'today', board: null, mile: null, sel: null, selProj: null, showDone: false, mOff: 0, modal: null, plan: null, del: false };
const me = () => D.settings?.me || null;
const today = () => todayStr();
const tk = (id) => D.tasks.find((x) => x.id === id);
const quick = () => T?.core.invoke('cmd_show_quick');

const ICON = {
  today: '<svg width="18" height="18" viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="4" fill="#f0a313"/><g stroke="#f0a313" stroke-width="1.8" stroke-linecap="round"><path d="M10 1.8v2M10 16.2v2M1.8 10h2M16.2 10h2M4.2 4.2l1.4 1.4M14.4 14.4l1.4 1.4M4.2 15.8l1.4-1.4M14.4 5.6l1.4-1.4"/></g></svg>',
  up: '<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="4" width="14" height="13" rx="2.5"/><path d="M3 8h14M7 2.5v3M13 2.5v3"/></svg>',
  inbox: '<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M3 11l2-7h10l2 7v5H3z"/><path d="M3 11h4l1 2h4l1-2h4"/></svg>',
  proj: '<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 5.5a2 2 0 012-2h3l2 2h5a2 2 0 012 2V15a2 2 0 01-2 2H5a2 2 0 01-2-2z"/></svg>',
  team: '<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="7.5" cy="7" r="3"/><circle cx="14" cy="8" r="2.3"/><path d="M2.5 16.5c.6-3 2.6-4.5 5-4.5s4.4 1.5 5 4.5M13 12.2c2.2-.2 3.8 1.2 4.4 3.8"/></svg>',
};
const ctx = () => ({ today: today(), goals: D.goals, sel: UI.sel });

// ================= 사이드바 =================
function sideHTML() {
  const td = today(), mine = myToday(D.tasks, td, me()), p = progress(mine);
  const nav = (v, ic, label, n, red) => `<button class="nav ${UI.view === v ? 'on' : ''}" data-view="${v}" title="${label}">${ic}<span>${label}</span>${n ? `<span class="n ${red ? 'red' : ''}">${n}</span>` : ''}</button>`;
  const projs = activeProjects(D.goals, td);
  const st = D.syncing ? '동기화 중…' : D.error ? `<span style="color:var(--red)">${esc(D.error)}</span>` : D.syncedAt ? `${new Date(D.syncedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })} 동기화` : '';
  const cq = me() ? confirmQueue(D.checks, me()).length : 0;
  return nav('today', ICON.today, '오늘', p.left + cq, p.late || cq) + nav('up', ICON.up, '예정', (me() ? upcomingList(D.tasks, td, me()) : []).length)
    + nav('inbox', ICON.inbox, '언젠가', (me() ? inboxList(D.tasks, me()) : []).length) + nav('proj', ICON.proj, '프로젝트·목표') + nav('team', ICON.team, '팀')
    + (projs.length ? `<h4 class="pj">진행 중인 프로젝트</h4>` + projs.map((g) => { const hb = hasBoard(g.id, D.checks); const its = hb ? boardOf(g.id, D.checks).items : []; const warn = its.filter((i) => isLate(i, td) || cst(i) === '막힘').length; const cf = its.filter((i) => cst(i) === '컨펌 요청' && (!i.boss || i.boss === me())).length;
        return `<button class="nav pj ${UI.view === 'board' && UI.board === g.id ? 'on' : ''}" data-pj="${g.id}" title="${esc(g.title)}">${pdot(g)}<span>${esc(g.title)}</span>${cf ? `<span class="n pu" title="컨펌 대기">${cf}</span>` : warn ? `<span class="n red" title="지연·막힘">${warn}</span>` : ''}</button>`; }).join('') : '')
    + `<div class="foot"><div class="me">${av(me())}<span>${esc(me() || '이름 선택 필요')}</span></div><span class="st">${st}</span>
       <span class="links"><a data-act="refresh">새로고침</a><a data-act="settings">설정</a><a data-act="notion">노션</a></span>
       <span class="links ver"><span>v${esc(UI.version || '')}</span><a data-act="update">업데이트 확인</a></span></div>`;
}

// ================= 뷰 =================
function vToday() {
  const td = today(), d = parse(td);
  const all = myToday(D.tasks, td, me()), open = all.filter((i) => !i.done), done = all.filter((i) => i.done);
  const late = open.filter((i) => i.late > 0), rest = open.filter((i) => !i.late);
  const groups = [];
  rest.forEach((i) => { const p = projectOf(i.t, D.goals); const k = p?.id || '_'; let G = groups.find((g) => g.k === k); if (!G) groups.push((G = { k, p, items: [] })); G.items.push(i); });
  groups.sort((a, b) => (a.k === '_') - (b.k === '_'));
  const pct = all.length ? Math.round((done.length / all.length) * 100) : 0;
  const planned = didToday('계획');
  const L = (xs) => `<ul class="tl">${xs.map((i) => itemHTML(i, { ...ctx() })).join('')}</ul>`;
  if (!me()) return `<div class="hd"><div><h1>오늘</h1><div class="sub">${d.getMonth() + 1}월 ${d.getDate()}일 ${WD[d.getDay()]}요일</div></div></div>${whoPickHTML()}`;
  const free = unassignedToday(D.tasks, td);
  return `<div class="hd"><div><h1>오늘</h1><div class="sub">${d.getMonth() + 1}월 ${d.getDate()}일 ${WD[d.getDay()]}요일</div></div>
      <div class="act">${planned ? '' : '<button class="btn pri" data-act="plan">☀ 오늘 계획하기</button>'}<button class="btn" data-act="wrap">마무리</button></div></div>
    ${all.length ? `<div class="prog"><span class="t"><b>${done.length}</b> / ${all.length} 완료</span><span class="bar"><i style="width:${pct}%"></i></span><span class="t">${open.length ? `남은 일 ${open.length}개` : '모두 끝! 🎉'}</span></div>` : ''}
    <button class="cap" data-act="quick">＋ 할 일 추가 — 그냥 적으면 돼요 <span class="keys"><kbd>Ctrl</kbd><kbd>Alt</kbd><kbd>Space</kbd></span></button>
    ${BD.todayChecksHTML()}
    ${late.length ? `<div class="grp"><div class="gh red">밀려온 일 <span class="c">${late.length}</span></div>${L(late)}</div>` : ''}
    ${groups.map((G) => `<div class="grp"><div class="gh">${G.p ? `${pdot(G.p)}${esc(G.p.title)}` : '기타'} <span class="c">${G.items.length}</span></div>${L(G.items)}</div>`).join('')}
    ${!open.length ? `<div class="empty">${all.length ? '오늘 할 일을 모두 끝냈어요. 수고했어요 🎉' : '오늘 할 일이 없어요.<br>Ctrl+Alt+Space로 어디서나 바로 적을 수 있어요.'}</div>` : ''}
    ${free.length ? `<div class="grp"><div class="gh">담당 없음 <span class="c">${free.length}</span><span class="hint take">누가 할지 정해지지 않은 일</span></div><ul class="tl">${free.map((i) => itemHTML(i, { ...ctx(), extra: `<button data-take="${i.t.id}">🙋 <span class="lab">내가 할게요</span></button>` })).join('')}</ul></div>` : ''}
    ${done.length ? `<button class="fold" data-act="fold">${UI.showDone ? '▾' : '▸'} 완료 ${done.length}</button>${UI.showDone ? L(done) : ''}` : ''}`;
}
function whoPickHTML() {
  return `<div class="who-pick"><h2>누구신가요?</h2><p class="hint" style="margin:0">이름을 고르면 내 할 일만 보여드려요. 팀원 일은 '팀' 화면에서 볼 수 있어요.</p>
    <div class="row">${D.members.map((w) => `<button class="btn" data-me="${esc(w)}">${av(w)}${esc(w)}</button>`).join('') || '<span class="hint">노션 동기화 중…</span>'}</div></div>`;
}
function vUp() {
  const td = today(), xs = (me() ? upcomingList(D.tasks, td, me()) : []);
  const by = new Map();
  xs.forEach((t) => { const k = t.start; if (!by.has(k)) by.set(k, []); by.get(k).push(t); });
  if (!me()) return `<div class="hd"><div><h1>예정</h1></div></div>${whoPickHTML()}`;
  return `<div class="hd"><div><h1>예정</h1><div class="sub">날이 되면 '오늘'로 자동으로 올라와요</div></div></div>
    <button class="cap" data-act="quick">＋ 날짜를 넣어 적으면 여기로 — 예) 견적 회신 금요일 <span class="keys"><kbd>Ctrl</kbd><kbd>Alt</kbd><kbd>Space</kbd></span></button>
    ${xs.length ? [...by].map(([k, ts]) => `<div class="grp"><div class="gh">${md(k)} <span class="c">${diffDays(td, k) === 1 ? '내일' : diffDays(td, k) + '일 뒤'}</span></div><ul class="tl">${ts.map((t) => itemHTML({ t, done: false, late: 0 }, { ...ctx(), extra: `<button data-totoday="${t.id}">☀ <span class="lab">오늘</span></button>` })).join('')}</ul></div>`).join('') : '<div class="empty">예정된 일이 없어요</div>'}`;
}
function vInbox() {
  const xs = (me() ? inboxList(D.tasks, me()) : []);
  if (!me()) return `<div class="hd"><div><h1>언젠가</h1></div></div>${whoPickHTML()}`;
  return `<div class="hd"><div><h1>언젠가</h1><div class="sub">날짜 없이 적어둔 일 — 아침 계획 때 골라 담아요</div></div></div>
    <button class="cap" data-act="quick">＋ 생각나는 대로 — 예) 회식 장소 알아보기 언젠가 <span class="keys"><kbd>Ctrl</kbd><kbd>Alt</kbd><kbd>Space</kbd></span></button>
    ${xs.length ? `<ul class="tl">${xs.map((t) => itemHTML({ t, done: false, late: 0 }, { ...ctx(), extra: `<button data-totoday="${t.id}">☀ <span class="lab">오늘</span></button>` })).join('')}</ul>` : '<div class="empty">비어 있어요</div>'}`;
}
function projCard(g, td) {
  const s = projectStats(g, D.tasks, td), c = colorOf(g.title);
  const off = monthOff(g, td);
  const quiet = !s.hasToday && off === 0 && g.status !== '완료';
  return `<div class="pc st-${g.status}" data-pj="${g.id}"><div class="r1">${pdot(g)}<b>${esc(g.title)}</b>${g.assignee ? av(g.assignee, 'sm') : ''}<span class="c">${s.total ? `${s.done}/${s.total}` : '할 일 없음'}</span></div>
    ${s.total ? `<div class="pb"><i style="width:${(s.done / s.total) * 100}%;background:${c}"></i></div>` : ''}
    ${g.next || quiet ? `<div class="nx">${g.next ? '다음: ' + esc(g.next) : ''}${quiet ? `${g.next ? ' · ' : ''}<span class="warn">오늘 할 일이 없어요</span>` : ''}</div>` : ''}</div>`;
}
function vProj() {
  const td = today();
  const ms = [monthOf(td, UI.mOff), monthOf(td, UI.mOff + 1)];
  const y0 = +td.slice(0, 4);
  const box = (m, k) => {
    const off = UI.mOff + k;
    const ps = D.goals.filter((g) => monthOff(g, td) === off && g.status !== '보류');
    return `<div class="mon ${off === 0 ? 'cur' : ''}"><h3>${m.y !== y0 ? m.y + '년 ' : ''}${m.m}월 ${off === 0 ? '<span class="pill">이번 달</span>' : off === 1 ? '<span class="pill g">다음 달</span>' : ''}<a data-newp="${m.start}" title="이 달 목표 추가">+</a></h3>
      ${ps.length ? ps.map((g) => projCard(g, td)).join('') : '<p class="hint">목표가 없어요</p>'}</div>`;
  };
  const free = D.goals.filter((g) => !g.start && g.status !== '보류');
  return `<div class="hd"><div><h1>프로젝트·목표</h1><div class="sub">달마다 끝낼 목표와 진행 중인 프로젝트 — 할 일을 붙이면 진척이 자동으로 차요</div></div>
      <div class="act mnav">${UI.mOff ? '<button data-moff="0" style="padding:0 12px">이번 달</button>' : ''}<button data-moff="-1" aria-label="이전 달">‹</button><button data-moff="1" aria-label="다음 달">›</button></div></div>
    <div class="months">${ms.map(box).join('')}</div>
    <div class="grp" style="margin-top:24px"><div class="gh">기간 없는 프로젝트 <span class="c">${free.length}</span></div>${free.map((g) => projCard(g, td)).join('') || '<p class="hint">없어요</p>'}</div>
    <form class="newp" data-form="newp"><input name="name" placeholder="새 프로젝트 이름 (예: [SI] 사업)" autocomplete="off"><button class="btn">추가</button></form>`;
}
function vTeam() {
  const td = today();
  const feed = [...D.feed].sort((a, b) => (b.created || '').localeCompare(a.created || ''));
  const when = (f) => { const d = f.created ? new Date(f.created) : null; const day = f.date === td ? '오늘' : f.date === shift(td, -1) ? '어제' : f.date ? md(f.date) : ''; return `${day} ${d ? d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : ''}`; };
  return `<div class="hd"><div><h1>팀</h1><div class="sub">각자 아침에 계획하고 저녁에 마무리하면 자동으로 쌓여요</div></div></div>
    <div class="team">${D.members.map((w) => { const xs = todayList(D.tasks, td, w), p = progress(xs);
      return `<div class="mc"><div class="r1">${av(w)}<b>${esc(w)}${w === me() ? ' (나)' : ''}</b><span class="s">${p.total ? `${p.done}/${p.total}` : '-'}</span></div><div class="bar"><i style="width:${p.total ? (p.done / p.total) * 100 : 0}%"></i></div>
        <ul>${xs.slice(0, 8).map((i) => `<li class="${i.done ? 'dn' : ''}">${i.done ? '✓' : '○'} <span>${esc(i.t.title)}</span>${i.late && !i.done ? '<span class="l">밀림</span>' : ''}</li>`).join('') || '<li class="hint">오늘 할 일 없음</li>'}${xs.length > 8 ? `<li class="hint">+ ${xs.length - 8}개</li>` : ''}</ul></div>`; }).join('')}</div>
    <div class="gh">팀 기록</div>
    ${feed.length ? `<ul class="feed">${feed.map((f) => `<li class="k-${esc(f.kind)}"><div>${av(f.who, 'sm')} <b>${esc(f.who)}</b> · ${f.kind === '계획' ? `오늘 계획 ${f.total ?? ''}개` : `마무리 · ${f.total ?? 0}개 중 ${f.done ?? 0}개 완료`}</div><div class="w">${esc(when(f))}</div>${f.memo ? `<div class="q">${esc(f.memo)}</div>` : ''}</li>`).join('')}</ul>` : '<p class="hint">아직 기록이 없어요. 아침 계획을 하면 여기에 올라와요.</p>'}`;
}

// ================= 상세 패널 =================
function mileHTML() {
  const m = UI.mile === 'new' ? null : D.checks.find((c) => c.id === UI.mile);
  if (UI.mile !== 'new' && !m) return '';
  return `<div class="dw"><button class="x" data-act="close" aria-label="닫기">✕</button>
    <h3 style="margin:0">${m ? '일정 고치기' : '일정 추가'}</h3>
    <form data-form="mile" class="mform">
      <div class="fld"><span>날짜</span><input type="date" name="due" value="${m?.due || ''}" required></div>
      <div class="fld"><span>할 일</span><input name="title" value="${esc(m?.title || '')}" placeholder="예) 통합 리허설 · 현장 설치" required autocomplete="off"></div>
      <div class="fld"><span>누가</span><input name="ch" value="${esc(m?.ch || '')}" placeholder="예) 제이·디렉터" autocomplete="off"></div>
      <div class="row"><button class="btn pri">${m ? '저장' : '추가'}</button>${m ? `<button type="button" class="btn ghost danger" data-act="mdel">${UI.del ? '한 번 더 누르면 삭제' : '삭제'}</button>` : ''}</div>
    </form><p class="hint">날짜 칸을 누르면 그날 마감인 항목만 보여요. 마지막 일정이 D-day 기준이에요.</p></div>`;
}
function drawerHTML() {
  const td = today();
  if (UI.mile) return mileHTML();
  if (UI.selProj) {
    const g = D.goals.find((x) => x.id === UI.selProj);
    if (!g) return '';
    const s = projectStats(g, D.tasks, td);
    return `<div class="dw"><button class="x" data-act="close" aria-label="닫기">✕</button>
      <input class="title" data-pf="title" value="${esc(g.title)}">
      <div class="fld"><span>목표 달</span><input type="month" data-pf="month" value="${g.start ? g.start.slice(0, 7) : ''}"></div>
      <p class="hint" style="margin:-6px 0 0 88px">비우면 기간 없는 프로젝트</p>
      <div class="fld"><span>상태</span><select data-pf="status">${['예정', '진행', '완료', '보류'].map((x) => `<option ${g.status === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      <div class="fld"><span>담당</span><select data-pf="assignee"><option value="">팀 전체</option>${D.members.map((w) => `<option ${g.assignee === w ? 'selected' : ''}>${esc(w)}</option>`).join('')}</select></div>
      <div class="fld"><span>다음 할 일</span><input data-pf="next" value="${esc(g.next)}" placeholder="작업으로 쪼개기 전 챙길 것"></div>
      <div class="fld stk"><span>할 일 · ${s.done}/${s.total}</span><ul class="tl">${s.tasks.map((t) => itemHTML({ t, done: t.status === '완료', late: 0 }, { ...ctx(), showWho: true, showProj: false, showDate: true, acts: false })).join('') || '<li class="hint">아직 없어요</li>'}</ul></div>
      <form data-form="ptask"><input name="t" placeholder="+ 이 프로젝트에 할 일 추가 (Enter)" autocomplete="off" style="width:100%;font:inherit;border:1px solid var(--line);border-radius:8px;padding:8px 10px;background:var(--bg);color:var(--ink)"></form>
      <button class="btn ${hasBoard(g.id, D.checks) ? 'pri' : ''}" data-board="${g.id}" style="width:100%">☑ 체크리스트 보드 ${hasBoard(g.id, D.checks) ? '열기' : '만들기'}</button>
      <div class="row">${g.url ? `<a class="btn ghost" href="${esc(g.url)}">노션에서 열기</a>` : ''}<button class="btn ghost danger" data-act="pdel">${UI.del ? '한 번 더 누르면 삭제' : '삭제'}</button></div></div>`;
  }
  const t = tk(UI.sel);
  if (!t) return '';
  const cells = isDaily(t) ? dayCells(t, td, 21) : [];
  const rep = t.repeat || '없음';
  return `<div class="dw"><button class="x" data-act="close" aria-label="닫기">✕</button>
    <input class="title" data-f="title" value="${esc(t.title)}">
    <div class="fld"><span>프로젝트</span><select data-f="goal"><option value="">없음</option>${D.goals.filter((g) => g.status !== '완료' || t.goalIds?.includes(g.id)).map((g) => `<option value="${g.id}" ${t.goalIds?.includes(g.id) ? 'selected' : ''}>${esc(g.title)}</option>`).join('')}</select></div>
    <div class="fld"><span>담당</span><select data-f="assignee">${D.members.map((w) => `<option ${t.assignee === w ? 'selected' : ''}>${esc(w)}</option>`).join('')}</select></div>
    <div class="fld"><span>언제</span><input type="date" data-f="start" value="${t.start || ''}"></div>
    <p class="hint" style="margin:-6px 0 0 88px">비우면 '언젠가'</p>
    <div class="fld"><span>끝나는 날</span><input type="date" data-f="end" value="${t.end || ''}"></div>
    <div class="fld"><span>반복</span><select data-f="repeat">${['없음', '매일', '평일', '매주'].map((x) => `<option ${rep === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
    ${cells.length ? `<div class="fld stk"><span>날마다 체크 · ${cells.filter((c) => c.state === 'done').length}/${cells.length}일</span><div class="dayrow">${cells.map((c) => { const dd = parse(c.d); return `<button class="${c.state}" data-dday="${c.d}" ${c.d > td ? 'disabled' : ''} title="${md(c.d)}">${WD[dd.getDay()]}<b>${dd.getDate()}</b></button>`; }).join('')}</div><p class="hint" style="margin:0">기간·반복 작업은 날마다 '오늘 분량'을 체크해요. 지난 날도 눌러서 채울 수 있어요.</p></div>` : ''}
    <textarea data-f="memo" placeholder="메모">${esc(t.memo)}</textarea>
    <div class="row">${!t.done.includes(td) || !isDaily(t) ? `<button class="btn" data-tmr="${t.id}">→ 내일로</button>` : ''}<button class="btn ghost" data-later="${t.id}">언젠가로</button>${t.url ? `<a class="btn ghost" href="${esc(t.url)}">노션</a>` : ''}<button class="btn ghost danger" data-act="del">${UI.del ? '한 번 더 누르면 삭제' : '삭제'}</button></div>
    <p class="hint"><kbd>Space</kbd> 완료 · <kbd>M</kbd> 내일로 · <kbd>Esc</kbd> 닫기</p></div>`;
}

// ================= 아침 계획 / 저녁 마무리 =================
function planHTML() {
  const td = today(), P = UI.plan;
  const mine = myToday(D.tasks, td, me());
  const carry = mine.filter((i) => i.late > 0 && !i.done);
  const sched = mine.filter((i) => !i.late);
  const sugg = [...(me() ? inboxList(D.tasks, me()) : []), ...(me() ? upcomingList(D.tasks, td, me()) : []).filter((t) => t.start <= shift(td, 3))].slice(0, 8);
  let body = '';
  if (P.step === 0) {
    body = `<h2>좋은 아침이에요${me() ? ', ' + esc(me()) + '님' : ''}</h2><p class="lead">밀린 일부터 정리해요. 어디로 보낼지만 고르면 돼요.</p>
      ${carry.length ? carry.map((i) => { const v = P.carry[i.t.id] || 'today'; return `<div class="pr"><div class="tt"><span class="nm">${esc(i.t.title)}</span><div class="meta"><span class="late">${i.late}일 밀림</span></div></div><div class="seg">${[['today', '오늘'], ['tmr', '내일'], ['later', '언젠가']].map(([k, l]) => `<button data-carry="${i.t.id}" data-v="${k}" class="${v === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>`; }).join('') : '<div class="empty">밀린 일이 없어요 👍</div>'}`;
  } else if (P.step === 1) {
    body = `<h2>오늘 할 일을 정해요</h2><p class="lead">예정된 일은 이미 들어 있어요. 더 할 일이 있으면 골라 담으세요.</p>
      <div class="sec">오늘 예정 · ${sched.length}</div>${sched.map((i) => `<div class="pr">${pdot(projectOf(i.t, D.goals))}<div class="tt"><span class="nm">${esc(i.t.title)}</span></div>${i.done ? '<span class="hint">완료</span>' : ''}</div>`).join('') || '<p class="hint">없어요</p>'}
      ${sugg.length ? `<div class="sec">이것도 오늘 할까요?</div>` + sugg.map((t) => `<div class="sug ${P.picks.has(t.id) ? 'on' : ''}">${pdot(projectOf(t, D.goals))}<div class="tt"><span class="nm">${esc(t.title)}</span><div class="meta">${t.start ? md(t.start) + ' 예정' : '언젠가'}${projectOf(t, D.goals) ? ' · ' + esc(projectOf(t, D.goals).title) : ''}</div></div><button class="add" data-pick="${t.id}">${P.picks.has(t.id) ? '✓ 담음' : '+ 오늘'}</button></div>`).join('') : ''}`;
  } else {
    const n = sched.length + carry.filter((i) => (P.carry[i.t.id] || 'today') === 'today').length + P.picks.size;
    body = `<h2>오늘은 이렇게 갑니다</h2><p class="lead">시작을 누르면 팀에 오늘 계획이 공유돼요.</p>
      <div style="margin:6px 0 16px"><span class="big">${n}<small>개</small></span></div>
      <textarea class="memo" id="planMemo" placeholder="오늘 한 줄 (선택) — 예) 오전엔 QA 집중, 오후 미팅">${esc(P.memo || '')}</textarea>`;
  }
  return `<div class="dlg" role="dialog" aria-label="아침 계획"><div class="in"><div class="steps">${[0, 1, 2].map((i) => `<i class="${i <= P.step ? 'on' : ''}"></i>`).join('')}</div>${body}</div>
    <div class="foot">${P.step ? '<button class="btn ghost" data-act="pback">← 이전</button>' : '<button class="btn ghost" data-act="mclose">나중에</button>'}<span class="sp"></span><button class="btn pri" data-act="pnext">${P.step < 2 ? '다음' : '☀ 오늘 시작'}</button></div></div>`;
}
async function finishPlan() {
  const td = today(), P = UI.plan;
  const memo = $('#planMemo')?.value.trim() || '';
  for (const [id, v] of Object.entries(P.carry)) {
    const t = tk(id); if (!t) continue;
    if (v === 'tmr') patchTask(id, tomorrowPatch(t, td));
    if (v === 'later') patchTask(id, laterPatch());
    if (v === 'today') patchTask(id, todayPatch(t, td));
  }
  for (const id of P.picks) { const t = tk(id); if (t) patchTask(id, todayPatch(t, td)); }
  const total = myToday(D.tasks, td, me()).length;
  closeModal();
  await setAck('morning');
  if (me()) addFeed({ title: `${me()} · 오늘 계획 ${total}개`, who: me(), kind: '계획', date: td, total, memo });
  toast('오늘 계획을 팀에 공유했어요');
  T?.core.invoke('cmd_show_bar');
}
function wrapHTML() {
  const td = today(), all = myToday(D.tasks, td, me()), done = all.filter((i) => i.done), open = all.filter((i) => !i.done);
  const moving = open.filter((i) => canDefer(i));
  const L = (xs) => `<ul class="tl">${xs.map((i) => itemHTML(i, { ...ctx(), acts: false })).join('')}</ul>`;
  return `<div class="dlg" role="dialog" aria-label="저녁 마무리"><div class="in"><h2>오늘 수고했어요</h2><p class="lead">남은 일은 내일로 넘기고 하루를 닫아요.</p>
    <div style="margin-bottom:8px"><span class="big">${done.length}<small>/ ${all.length} 완료</small></span></div>
    <div class="sec">끝낸 일</div>${done.length ? L(done) : '<p class="hint">아직 없어요 — 체크할 게 남았다면 지금 눌러요</p>'}
    ${open.length ? `<div class="sec">남은 일 · ${open.length}</div>${L(open)}<p class="hint">${moving.length ? `하루짜리 ${moving.length}개는 내일로 넘어가요.` : ''} 기간·반복 작업은 그대로 둬요.</p>` : ''}
    <div class="sec">한 줄 남기기 (팀에 공유)</div><textarea class="memo" id="wrapMemo" placeholder="예) QA 70% — 내일 오전 마무리"></textarea></div>
    <div class="foot"><button class="btn ghost" data-act="mclose">닫기</button><span class="sp"></span><button class="btn pri" data-act="wdone">${moving.length ? `${moving.length}개 내일로 넘기고 마무리` : '마무리'}</button></div></div>`;
}
async function finishWrap() {
  const td = today(), all = myToday(D.tasks, td, me()), open = all.filter((i) => !i.done);
  const memo = $('#wrapMemo')?.value.trim() || '';
  open.filter((i) => canDefer(i)).forEach((i) => patchTask(i.t.id, tomorrowPatch(i.t, td)));
  closeModal();
  await setAck('evening');
  if (me()) addFeed({ title: `${me()} · 마무리 ${all.length - open.length}/${all.length}`, who: me(), kind: '마무리', date: td, done: all.length - open.length, total: all.length, memo });
  UI.view = 'team'; render();
  toast('마무리했어요 · 팀 기록에 올라갔어요');
}
function openModal(kind) {
  if (!D.settings?.token) return;
  if (!me()) { UI.view = 'today'; render(); return toast('먼저 이름을 골라 주세요'); }
  UI.modal = kind;
  if (kind === 'plan') UI.plan = { step: 0, carry: {}, picks: new Set(), memo: '' };
  renderModal();
  const ov = $('#ov'); ov.classList.add('enter'); setTimeout(() => ov.classList.remove('enter'), 250);
}
function closeModal() { UI.modal = null; renderModal(); }
function renderModal() {
  const ov = $('#ov');
  ov.classList.toggle('show', !!UI.modal);
  if (UI.modal === 'import') { BD.setImportCtx(UI.board, () => { const ta = $('#impText'), pos = ta?.selectionStart; ov.innerHTML = BD.importHTML(UI.board); const n = $('#impText'); if (n && pos != null) { n.focus(); n.setSelectionRange(pos, pos); } }); }
  ov.innerHTML = UI.modal === 'plan' ? planHTML() : UI.modal === 'wrap' ? wrapHTML() : UI.modal === 'import' ? BD.importHTML(UI.board) : '';
}

// ================= 렌더 =================
function render(force) {
  if (!D.settings) return;
  if (!D.settings.token) {
    document.body.innerHTML = `<div class="onboard"><div><h1>오늘 할 일</h1><p class="hint">노션 연결이 필요해요.</p><button class="btn pri" data-act="settings">설정 열기</button></div></div>`;
    return;
  }
  if (!$('.app')) location.reload();
  const scroll = $('.content')?.scrollTop || 0;
  $('#side').innerHTML = sideHTML();
  const v = { today: vToday, up: vUp, inbox: vInbox, proj: vProj, team: vTeam, board: () => BD.boardHTML(UI.board) }[UI.view];
  const ae = document.activeElement;
  const editing = (box) => box.contains(ae) && ['INPUT', 'TEXTAREA', 'SELECT'].includes(ae?.tagName);
  if (force || !editing($('#content'))) $('#content').innerHTML = `<div class="inner ${UI.view === 'board' ? 'wide' : ''}">${v()}</div>`;
  $('.content').scrollTop = scroll;
  const dr = $('#drawer'), open = !!(UI.sel && tk(UI.sel)) || !!(UI.selProj && D.goals.find((g) => g.id === UI.selProj)) || !!UI.mile;
  dr.classList.toggle('open', open);
  if (!editing(dr) || !open) dr.innerHTML = open ? drawerHTML() : '';
  if (UI.modal === 'wrap' && !editing($('#ov'))) renderModal();
  if (UI.modal === 'import' && !BD.importing()) closeModal();
}

// ================= 이벤트 =================
function openBoard(pid, itemId) {
  UI.view = 'board'; UI.board = pid; UI.sel = UI.selProj = UI.mile = null; UI.del = false;
  BD.resetBoard(); BD.openItem(itemId);
  render(true);
  if (itemId) setTimeout(() => document.querySelector(`[data-cid="${itemId}"]`)?.scrollIntoView({ block: 'center' }), 30);
}
const bctx = { render: (f) => render(f ?? true), openBoard, project: () => UI.board, get view() { return UI.view; },
  openMile: (id) => { UI.mile = id; UI.sel = UI.selProj = null; UI.del = false; render(); setTimeout(() => $('.mform input[name=title]')?.focus(), 30); },
  modal: (k) => { if (k) { UI.modal = k; renderModal(); } else closeModal(); } };
document.addEventListener('click', (e) => {
  const bel = e.target.closest('[data-board],[data-bf],[data-bday],[data-mile],[data-bsec],[data-gedit],[data-gup],[data-gdown],[data-cyc],[data-cset],[data-cok],[data-crej],[data-rejx],[data-copen],[data-crow],[data-ctoadd],[data-cdel],[data-act="bimport"],[data-act="impclose"],[data-act="impgo"],[data-act="bnotion"]');
  if (bel && BD.onClick(e, bel, bctx)) return;
  const el = e.target.closest('[data-me],[data-take],[data-view],[data-ck],[data-open],[data-tmr],[data-later],[data-totoday],[data-act],[data-carry],[data-pick],[data-moff],[data-pj],[data-dday],[data-newp]');
  if (!el) { if (e.target.id === 'ov') closeModal(); return; }
  const d = el.dataset, td = today();
  if (d.me) { setMe(d.me); toast(`${d.me}님, 반가워요 — 이제 내 할 일만 보여요`); return; }
  if (d.take) { const t = tk(d.take); if (t && me()) { patchTask(t.id, { assignee: me() }); toast(`"${t.title}" → 내 할 일`); } return; }
  if (d.view) { UI.view = d.view; UI.sel = UI.selProj = UI.mile = null; return render(true); }
  if (d.ck) { const t = tk(d.ck); if (t) { const p = togglePatch(t, td); patchTask(t.id, p); const left = myToday(D.tasks, td, me()).filter((i) => !i.done).length; if (p.done.includes(td) || p.status === '완료') toast(left ? `완료! 남은 일 ${left}개` : '오늘 할 일을 모두 끝냈어요 🎉'); } return; }
  if (d.tmr) { const t = tk(d.tmr); if (t) { patchTask(t.id, tomorrowPatch(t, td)); toast(`"${t.title}" → 내일`); if (UI.sel === t.id) UI.sel = null; } return; }
  if (d.later) { const t = tk(d.later); if (t) { patchTask(t.id, laterPatch()); toast(`"${t.title}" → 언젠가`); UI.sel = null; } return; }
  if (d.totoday) { const t = tk(d.totoday); if (t) { patchTask(t.id, todayPatch(t, td)); toast(`"${t.title}" → 오늘`); } return; }
  if (d.open) { UI.selProj = null; UI.del = false; UI.sel = UI.sel === d.open ? null : d.open; return render(); }
  if (d.pj) { UI.sel = UI.mile = null; UI.del = false; if (!el.classList.contains('nav')) { UI.selProj = d.pj; } else if (hasBoard(d.pj, D.checks)) { return openBoard(d.pj); } else { UI.view = 'proj'; UI.selProj = d.pj; } return render(); }
  if (d.dday) { const t = tk(UI.sel); if (t) { let done = t.done.slice(); done = done.includes(d.dday) ? done.filter((x) => x !== d.dday) : [...done, d.dday].sort(); patchTask(t.id, { done, ...(t.end && d.dday >= t.end && !t.done.includes(d.dday) ? { status: '완료' } : {}) }); } return; }
  if (d.carry) { UI.plan.carry[d.carry] = d.v; return renderModal(); }
  if (d.pick) { UI.plan.picks.has(d.pick) ? UI.plan.picks.delete(d.pick) : UI.plan.picks.add(d.pick); return renderModal(); }
  if (d.moff) { UI.mOff = d.moff === '0' ? 0 : UI.mOff + +d.moff; return render(); }
  if (d.newp) { UI.newMonth = d.newp; $('.newp input')?.focus(); $('.newp input') && ($('.newp input').placeholder = `${+d.newp.slice(5, 7)}월 목표 이름 (Enter)`); return; }
  const a = d.act;
  if (a === 'quick') quick();
  if (a === 'plan') openModal('plan');
  if (a === 'wrap') openModal('wrap');
  if (a === 'mclose') closeModal();
  if (a === 'pnext') { if (UI.plan.step === 2) return finishPlan(); UI.plan.step++; renderModal(); }
  if (a === 'pback') { UI.plan.step--; renderModal(); }
  if (a === 'wdone') finishWrap();
  if (a === 'fold') { UI.showDone = !UI.showDone; render(); }
  if (a === 'close') { UI.sel = UI.selProj = UI.mile = null; render(); }
  if (a === 'mdel') { if (!UI.del) { UI.del = true; return render(); } UI.del = false; archive('checks', UI.mile); UI.mile = null; render(); }
  if (a === 'refresh') refresh();
  if (a === 'update') window.__checkUpdate?.();
  if (a === 'settings') chrome.runtime.openOptionsPage();
  if (a === 'notion') chrome.tabs.create({ url: `https://www.notion.so/${(D.settings.db || '').replace(/-/g, '')}` });
  if (a === 'del' || a === 'pdel') {
    if (!UI.del) { UI.del = true; return render(); }
    UI.del = false;
    if (a === 'del') { archive('tasks', UI.sel); UI.sel = null; } else { archive('goals', UI.selProj); UI.selProj = null; }
    render();
  }
});
document.addEventListener('input', (e) => { if (e.target.id === 'planMemo' && UI.plan) UI.plan.memo = e.target.value; BD.onInput(e, (f) => render(f)); });
document.addEventListener('change', (e) => {
  if (BD.onChange(e)) return;
  const f = e.target.dataset.f, pf = e.target.dataset.pf, v = e.target.value;
  if (f) {
    const t = tk(UI.sel); if (!t) return;
    const patch = {};
    if (f === 'title') { if (!v.trim()) return; patch.title = v.trim(); }
    if (f === 'goal') patch.goalIds = v ? [v] : [];
    if (f === 'assignee') patch.assignee = v;
    if (f === 'start') { patch.start = v || null; if (!v) patch.end = null; else if (t.end && t.end < v) patch.end = null; }
    if (f === 'end') patch.end = v && t.start && v > t.start ? v : null;
    if (f === 'repeat') { patch.repeat = v; patch.days = v === '매주' ? [WD[parse(t.start || today()).getDay()]] : []; if (v !== '없음' && !t.start) patch.start = today(); }
    if (f === 'memo') patch.memo = v;
    patchTask(t.id, patch);
  }
  if (pf) {
    const g = D.goals.find((x) => x.id === UI.selProj); if (!g) return;
    const patch = {};
    if (pf === 'title') { if (!v.trim()) return; patch.title = v.trim(); }
    if (pf === 'month') { if (v) { const m = monthOf(v + '-01'); patch.start = m.start; patch.end = m.end; } else { patch.start = null; patch.end = null; } }
    if (pf === 'status') patch.status = v;
    if (pf === 'assignee') patch.assignee = v || null;
    if (pf === 'next') patch.next = v.trim();
    patchProject(g.id, patch);
  }
});
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target.dataset.form;
  if (UI.view === 'board' && await BD.onSubmit(e, UI.board, (f) => render(f ?? true))) return;
  if (form === 'mile') {
    const f = e.target, due = f.due.value, title = f.title.value.trim(), ch = f.ch.value.trim();
    if (!due || !title) return;
    if (UI.mile === 'new') { const ms = boardOf(UI.board, D.checks).miles; await BD_create({ kind: '일정', project: UI.board, due, title, ch, order: ms.length + 1 }); toast('일정 추가'); }
    else BD_patch(UI.mile, { due, title, ch });
    UI.mile = null; render(true); return;
  }
  if (form === 'newp') {
    const name = e.target.name.value.trim(); if (!name) return;
    e.target.name.value = '';
    const m = UI.newMonth ? monthOf(UI.newMonth) : null;
    UI.newMonth = null;
    await createProject({ title: name, ...(m ? { start: m.start, end: m.end, status: '예정' } : {}) });
    toast(`프로젝트 "${name}" 추가`);
  }
  if (form === 'ptask') {
    const title = e.target.t.value.trim(); if (!title) return;
    e.target.t.value = '';
    await createTask({ title, assignee: me(), start: null, goalIds: [UI.selProj] });
    toast('추가했어요 · 언젠가에 담겼어요');
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (UI.modal) { if (UI.modal === 'import') BD.onClick(e, { dataset: { act: 'impclose' } }, bctx); return closeModal(); } if (UI.sel || UI.selProj || UI.mile) { UI.sel = UI.selProj = UI.mile = null; return render(); } }
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || UI.modal) return;
  const t = tk(UI.sel);
  if (t && e.key === ' ') { e.preventDefault(); patchTask(t.id, togglePatch(t, today())); }
  if (t && (e.key === 'm' || e.key === 'M')) { patchTask(t.id, tomorrowPatch(t, today())); toast(`"${t.title}" → 내일`); UI.sel = null; }
  if (e.key === 'n' || e.key === 'N') { e.preventDefault(); quick(); }
});

// Tauri 이벤트: 트레이/알림에서 아침 계획·마무리 열기
T?.event.listen('open-plan', () => openModal('plan'));
T?.event.listen('open-wrap', () => openModal('wrap'));
T?.event.listen('open-view', (e) => { UI.view = e.payload || 'today'; render(true); });
T?.event.listen('open-board', (e) => { const p = e.payload || {}; const pid = p.project || D.checks.find((c) => c.id === p.item)?.project; if (pid) openBoard(pid, p.item); });

onChange(() => { setMembers(D.members); setProjects(D.goals); render(); });
T?.app?.getVersion().then((v) => { UI.version = v; render(); }).catch(() => {});
init().then(() => { render(); refresh(); });
let lastDay = todayStr();
setInterval(() => { if (todayStr() !== lastDay) { lastDay = todayStr(); render(); } }, 60_000);
setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 120_000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - D.syncedAt > 60_000) refresh(); });
