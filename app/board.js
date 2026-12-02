// 프로젝트 보드: 일정 띠 · 목표 › 그룹 › 항목 · 컨펌 · 입력 · 붙여넣기 가져오기
import { D, patchCheck, createCheck, archive, bulk, createProject } from './lib/data.js';
import { board, counts, st, isOpen, isLate, confirmQueue, myDue, blocked, dDay, nextId, stamp, planImport, STATES, RISKS } from './lib/checks.js';
import { todayStr, diffDays } from './lib/dates.js';
import { $, esc, md, av, pdot, toast } from './ui.js';

const B = { f: 'all', day: null, q: '', open: new Set(), closed: new Set(), mile: null, rej: null, imp: null, editGoal: null, newGroup: null, cto: new Set() };
const me = () => D.settings?.me || null;
const ck = (id) => D.checks.find((c) => c.id === id);
const SC = { '미확인': 's0', '진행 중': 's1', '컨펌 요청': 's5', '완료': 's2', '막힘': 's3', '보류': 's4' };
const COLORS = { '완료': 'var(--green)', '컨펌 요청': '#8b5cf6', '진행 중': 'var(--blue)', '막힘': 'var(--red)', '보류': 'var(--amber)', '미확인': '#c9cbd0' };
const LBL = { code: 'ID', goal: '목표', group: '그룹', title: '항목', pass: '통과 기준', how: '확인 방법', ch: '담당', due: '마감', status: '상태', memo: '메모', boss: '책임자', risk: '위험', ctoJudge: '판정', ctoWhy: '근거', left: '남은 것', size: '크기', need: '필요한 것', ev: '증거', confirm: '컨펌' };
const RC = { '낮음': 'r0', '중간': 'r1', '높음': 'r2', '매우 높음': 'r3' };
const short = (k) => md(k).replace(/\(.\)/, '');
const isUrl = (s) => /^https?:\/\//.test(s || '');
const evHTML = (s) => esc(s).replace(/https?:\/\/[^\s]+/g, (u) => `<a href="${u}" target="_blank">${u.length > 48 ? u.slice(0, 46) + '…' : u}</a>`);

// ================= 보드 =================
export function boardHTML(projectId) {
  const td = todayStr(), p = D.goals.find((g) => g.id === projectId);
  if (!p) return '<div class="empty">프로젝트를 찾을 수 없어요</div>';
  const bd = board(projectId, D.checks), items = bd.items, c = counts(items), n = items.length;
  const left = dDay(bd.launch, td), lateN = items.filter((i) => isLate(i, td)).length;
  const conf = items.filter((i) => st(i) === '컨펌 요청'), blk = c['막힘'], risky = items.filter((i) => isOpen(i) && ['높음', '매우 높음'].includes(i.risk)).length;
  const mine = items.filter((i) => i.boss === me() && isOpen(i)).length;
  const bar = ['완료', '컨펌 요청', '진행 중', '막힘', '보류'].map((k) => `<i style="width:${n ? (c[k] / n) * 100 : 0}%;background:${COLORS[k]}"></i>`).join('');
  const lg = ['완료', '컨펌 요청', '진행 중', '막힘', '보류', '미확인'].map((k) => `<button data-bf="s:${k}" class="${B.f === 's:' + k ? 'on' : ''}"><span class="sw" style="background:${COLORS[k]}"></span>${k} <b>${c[k]}</b></button>`).join('');
  const days = bd.miles.map((m) => {
    const ni = items.filter((i) => i.due === m.due), done = ni.filter((i) => st(i) === '완료').length;
    return `<div class="day ${m.due === td ? 'today' : ''} ${m.due && m.due < td ? 'past' : ''} ${B.f === 'day' && B.day === m.due ? 'sel' : ''} ${m.due === bd.launch ? 'launch' : ''}" data-bday="${m.due || ''}">
      <span class="d">${m.due ? md(m.due) : '날짜 없음'}${m.due === td ? '<em>오늘</em>' : m.due === bd.launch ? '<em>🚀</em>' : ''}<button class="ed" data-mile="${m.id}" title="일정 고치기">✎</button></span>
      <span class="t">${esc(m.title)}</span><span class="c">${ni.length ? `마감 ${ni.length} · 완료 ${done}` : esc(m.ch)}</span></div>`;
  }).join('') + `<button class="day add" data-mile="new" title="일정 추가">＋<span>일정 추가</span></button>`;
  const F = [['all', '전체', n], ['todo', '남은 것', n - c['완료']], ['confirm', '컨펌 대기', conf.length], ['late', '지연', lateN], ['block', '막힘', blk], ['risk', '위험 높음', risky], ['mine', '내 책임', mine]];
  if (B.f === 'day' && B.day) F.splice(1, 0, ['day', `${md(B.day)} 마감`, items.filter((i) => i.due === B.day).length]);
  const fl = F.map(([k, l, x]) => `<button class="chip ${B.f === k ? 'on' : ''} ${k === 'confirm' && x ? 'pu' : ''}" data-bf="${k}">${l}<span class="k">${x}</span></button>`).join('');
  const match = (i) => {
    if (B.q && !(i.code + ' ' + i.title + ' ' + i.ch + ' ' + i.group).toLowerCase().includes(B.q.toLowerCase())) return false;
    const s = st(i);
    if (B.f === 'todo') return s !== '완료';
    if (B.f === 'confirm') return s === '컨펌 요청';
    if (B.f === 'late') return isLate(i, td);
    if (B.f === 'block') return s === '막힘';
    if (B.f === 'risk') return isOpen(i) && ['높음', '매우 높음'].includes(i.risk);
    if (B.f === 'mine') return i.boss === me() && isOpen(i);
    if (B.f === 'day') return i.due === B.day;
    if (B.f.startsWith('s:')) return s === B.f.slice(2);
    return true;
  };
  const filtered = B.f !== 'all' || B.q;
  const secs = bd.sections.map((S, si) => {
    const vis = S.items.filter(match);
    if (filtered && !vis.length) return '';
    const dn = S.items.filter((i) => st(i) === '완료').length, cl = B.closed.has(S.name) && !filtered;
    const gkey = esc(S.name);
    const headTitle = B.editGoal === S.name
      ? `<form data-form="goalname" data-goal="${gkey}" class="gname"><input name="v" value="${gkey}" autocomplete="off"><input name="crit" value="${esc(S.head?.pass || '')}" placeholder="통과 기준 (선택)"><button class="btn">저장</button></form>`
      : `<span class="btt">${gkey}</span><span class="cr">${esc(S.head?.pass || '')}</span>`;
    const groups = S.groups.map((G) => {
      const gv = G.items.filter(match);
      if (filtered && !gv.length) return '';
      return `${G.name ? `<div class="gsub">${esc(G.name)} <span>${G.items.filter((i) => st(i) === '완료').length}/${G.items.length}</span></div>` : ''}${gv.map(rowHTML).join('')}
        ${filtered ? '' : `<form class="addrow" data-form="additem" data-goal="${gkey}" data-group="${esc(G.name)}"><span class="pl">＋</span><input name="t" placeholder="${G.name ? esc(G.name) + '에 ' : ''}항목 추가 — 적고 Enter" autocomplete="off"></form>`}`;
    }).join('') + (B.newGroup?.goal === S.name && !filtered ? `<div class="gsub new">${esc(B.newGroup.name)} <span>새 그룹</span></div><form class="addrow" data-form="additem" data-goal="${gkey}" data-group="${esc(B.newGroup.name)}"><span class="pl">＋</span><input name="t" placeholder="${esc(B.newGroup.name)}의 첫 항목 — 적고 Enter" autocomplete="off"></form>` : '');
    return `<div class="bsec ${cl ? 'closed' : ''}"><div class="bsh"><button class="fold" data-bsec="${gkey}" aria-label="접기"><svg class="cv" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 8l4 4 4-4"/></svg></button>${headTitle}
        <span class="bmini"><i style="width:${S.items.length ? (dn / S.items.length) * 100 : 0}%"></i></span><span class="cnt">${dn}/${S.items.length}</span>
        <span class="tools">${S.head ? `<button data-gup="${S.head.id}" title="위로" ${si === 0 ? 'disabled' : ''}>▲</button><button data-gdown="${S.head.id}" title="아래로">▼</button>` : ''}<button data-gedit="${gkey}" title="이름·기준 고치기">✎</button></span></div>
      <div class="rows">${groups}${!S.items.length && !filtered ? `<form class="addrow" data-form="additem" data-goal="${gkey}" data-group=""><span class="pl">＋</span><input name="t" placeholder="항목 추가 — 적고 Enter" autocomplete="off"></form>` : ''}
        ${filtered ? '' : `<form class="addrow grp" data-form="addgroup" data-goal="${gkey}"><span class="pl">＋</span><input name="t" placeholder="새 그룹 이름 — Enter 후 항목을 적어요" autocomplete="off"></form>`}</div></div>`;
  }).join('');
  return `<div class="bwrap">
  <div class="ph"><div><div class="crumb"><a data-view="proj">프로젝트</a> ›</div><h1>${pdot(p)} ${esc(p.title)}</h1>
    <div class="meta">${bd.start ? `${short(bd.start)} – ${short(bd.end)} · ` : ''}목표 ${bd.sections.length} · 항목 ${n}</div></div>
    ${left != null ? `<div class="dday"><b>${left > 0 ? 'D-' + left : left === 0 ? 'D-DAY' : 'D+' + -left}</b><span>${md(bd.launch)} ${esc(bd.miles[bd.miles.length - 1]?.title.split('·')[0].trim() || '')}</span></div>` : ''}</div>
  <div class="bact"><button class="btn" data-act="bimport">📋 표 붙여넣기로 가져오기</button><button class="btn ghost" data-act="bnotion">노션에서 열기</button></div>
  ${conf.length ? `<div class="confirm-box"><div class="cbh">✋ 컨펌 대기 ${conf.length} <span>완료 보고가 올라왔어요 — 증거를 보고 컨펌하거나 반려하세요</span></div>${conf.map(confirmCard).join('')}</div>` : ''}
  <div class="prog2"><div class="bar">${bar}</div><div class="legend">${lg}<span class="lt ${lateN ? 'red' : ''}">${lateN ? `지연 ${lateN}개` : '지연 없음'}</span></div></div>
  <div class="days">${days}</div>
  <div class="filters">${fl}<span class="sp"></span><input id="bq" placeholder="검색 (ID·항목·담당)" value="${esc(B.q)}" autocomplete="off"></div>
  ${secs || (filtered ? '<div class="empty">조건에 맞는 항목이 없어요</div>' : '<div class="empty">아직 비어 있어요.<br>아래에 목표를 추가하거나, 위의 <b>표 붙여넣기</b>로 시트 내용을 한 번에 넣으세요.</div>')}
  ${filtered ? '' : `<form class="addrow goal" data-form="addgoal"><span class="pl">＋</span><input name="t" placeholder="새 목표 추가 (예: ⑥ 보안 점검) — Enter" autocomplete="off"></form>`}
  <p class="hint" style="margin-top:18px">상태 칩을 누르면 미확인 → 진행 중 → 완료(컨펌)로 바뀌어요. 책임자가 아닌 사람이 완료하면 '컨펌 요청'으로 올라가요. Claude·Claude Code도 컨펌 요청까지 올릴 수 있어요.</p>
  </div>`;
}
function rowHTML(i) {
  const td = todayStr(), s = st(i), L = isLate(i, td), T = i.due === td, open = B.open.has(i.id);
  return `<div class="it ${open ? 'open' : ''} ${s === '완료' ? 'done' : ''}" data-cid="${i.id}">
    <div class="ir" data-crow="${i.id}"><span class="id">${esc(i.code)}</span><span class="tx">${i.risk && isOpen(i) ? `<i class="rk ${RC[i.risk] || ''}" title="위험 ${esc(i.risk)}"></i>` : ''}${esc(i.title)}</span>
      <span class="own" title="${esc(i.ch)}">${esc(i.ch)}</span>${i.boss ? av(i.boss, 'sm') : '<span></span>'}<span class="due ${L ? 'late' : T ? 'td' : ''}">${i.due ? (L ? '지연 ' : '') + short(i.due) : ''}</span>
      <button class="st ${SC[s]}" data-cyc="${i.id}" title="눌러서 다음 상태로">${s}</button></div>
    ${open ? detailHTML(i) : ''}</div>`;
}
function detailHTML(i) {
  const s = st(i), bossOk = !i.boss || i.boss === me();
  const f = (k, label, ph = '', area = false) => `<label class="fl"><span>${label}</span>${area ? `<textarea data-cf="${k}" data-c="${i.id}" rows="2" placeholder="${ph}">${esc(i[k])}</textarea>` : `<input data-cf="${k}" data-c="${i.id}" value="${esc(i[k])}" placeholder="${ph}" autocomplete="off">`}</label>`;
  const groups = [...new Set(D.checks.filter((c) => c.project === i.project && c.group).map((c) => c.group))];
  const goals = board(i.project, D.checks).sections.map((S) => S.name);
  return `<div class="det">
    ${s === '컨펌 요청' ? `<div class="req">${reqHTML(i)}${bossOk ? confirmBtns(i) : `<p class="hint">책임자 ${esc(i.boss)}님의 컨펌을 기다리는 중</p>`}</div>` : ''}
    ${i.reject && s !== '완료' ? `<div class="rej">↩ 반려됨: ${esc(i.reject)}</div>` : ''}
    ${s === '완료' && i.confirm ? `<div class="okd">✓ 컨펌 ${esc(i.confirm)}${i.ev ? ` · 증거 ${evHTML(i.ev)}` : ''}</div>` : ''}
    <div class="grid">
      <label class="fl wide"><span>항목</span><textarea data-cf="title" data-c="${i.id}" rows="1">${esc(i.title)}</textarea></label>
      ${f('pass', '통과 기준', '무엇이 되면 통과인가')}${f('how', '확인 방법', '영상 · 로그 · 캡처 …')}
      ${f('ch', '담당', 'tablet · server · 디렉터 …')}
      <label class="fl"><span>책임자</span><select data-cf="boss" data-c="${i.id}"><option value="">없음</option>${D.members.map((w) => `<option ${i.boss === w ? 'selected' : ''}>${esc(w)}</option>`).join('')}</select></label>
      <label class="fl"><span>마감</span><input type="date" data-cf="due" data-c="${i.id}" value="${i.due || ''}"></label>
      <label class="fl"><span>목표</span><select data-cf="goal" data-c="${i.id}">${goals.map((g) => `<option ${i.goal === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></label>
      <label class="fl"><span>그룹</span><input data-cf="group" data-c="${i.id}" value="${esc(i.group)}" list="dl-${i.id}" autocomplete="off"><datalist id="dl-${i.id}">${groups.map((g) => `<option value="${esc(g)}">`).join('')}</datalist></label>
      <label class="fl"><span>위험</span><select data-cf="risk" data-c="${i.id}"><option value="">-</option>${RISKS.map((r) => `<option ${i.risk === r ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
      ${f('memo', '메모', '', true)}${f('ev', '증거', '링크 · 파일 위치 · 설명', true)}
    </div>
    ${i.ctoJudge || i.ctoWhy || i.left || i.need || B.cto.has(i.id) ? `<div class="cto"><div class="ch">CTO 점검</div><div class="grid">${f('ctoJudge', '판정')}${f('size', '크기')}${f('ctoWhy', '근거', '', true)}${f('left', '남은 것', '', true)}${f('need', '필요한 것')}</div></div>` : `<button class="lnk" data-ctoadd="${i.id}">+ CTO 점검 칸 보이기</button>`}
    <div class="stpick">${STATES.map((x) => `<button class="st ${SC[x]} ${x === s ? 'cur' : ''}" data-cset="${i.id}" data-v="${x}">${x}</button>`).join('')}
      <span class="sp"></span>${i.url ? `<a class="btn ghost sm" href="${esc(i.url)}" target="_blank">노션</a>` : ''}<button class="btn ghost sm danger" data-cdel="${i.id}">${B.del === i.id ? '한 번 더 누르면 삭제' : '삭제'}</button></div>
  </div>`;
}
const reqHTML = (i) => `<div class="rq"><b>${esc(i.by || '누군가')}</b>${i.reqDate ? ` · ${md(i.reqDate)}` : ''} 완료 보고${i.status === '완료' && !i.confirm ? ' <span class="hint">(노션에서 완료로 바뀜 · 컨펌 없음)</span>' : ''}</div>
  ${i.report ? `<div class="rp">${evHTML(i.report)}</div>` : ''}${i.ev ? `<div class="evd">증거: ${evHTML(i.ev)}</div>` : '<div class="evd hint">증거 없음</div>'}`;
const confirmBtns = (i) => B.rej === i.id
  ? `<form class="rjf" data-form="reject" data-c="${i.id}"><input name="r" placeholder="반려 사유 (무엇이 부족한지)" autocomplete="off" autofocus><button class="btn">반려</button><button type="button" class="btn ghost" data-rejx="1">취소</button></form>`
  : `<div class="cbtn"><button class="btn pri ok" data-cok="${i.id}">✓ 컨펌</button><button class="btn" data-crej="${i.id}">반려</button></div>`;
function confirmCard(i) {
  const bossOk = !i.boss || i.boss === me();
  return `<div class="cc"><div class="c1"><span class="id">${esc(i.code)}</span><span class="tx" data-copen="${i.id}">${esc(i.title)}</span></div>${reqHTML(i)}
    ${bossOk ? confirmBtns(i) : `<p class="hint">책임자 ${esc(i.boss)}님 컨펌 대기</p>`}</div>`;
}

// ================= 오늘 화면용 =================
export function todayChecksHTML() {
  const td = todayStr(), m = me();
  if (!m || !D.checks.length) return '';
  const q = confirmQueue(D.checks, m), due = myDue(D.checks, m, td), blk = blocked(D.checks, m);
  const projs = [...new Set([...q, ...due, ...blk].map((c) => c.project))];
  const miles = D.checks.filter((c) => c.kind === '일정' && c.due === td);
  if (!q.length && !due.length && !blk.length && !miles.length) return '';
  const pj = (id) => D.goals.find((g) => g.id === id);
  const row = (i, extra = '') => `<div class="trow" data-copen="${i.id}"><span class="id">${esc(i.code)}</span><span class="tx">${esc(i.title)}</span><span class="tag">${esc(i.ch)}</span>${extra}<span class="due ${isLate(i, td) ? 'late' : i.due === td ? 'td' : ''}">${isLate(i, td) ? `${diffDays(i.due, td)}일 지연` : i.due === td ? '오늘' : i.due ? short(i.due) : ''}</span><button class="st ${SC[st(i)]}" data-cyc="${i.id}">${st(i)}</button></div>`;
  let h = '';
  if (q.length) h += `<div class="grp"><div class="gh pu">✋ 컨펌 대기 <span class="c">${q.length}</span><span class="hint take">눌러서 확인하고 컨펌</span></div><div class="card">${q.map((i) => `<div class="trow" data-copen="${i.id}"><span class="id">${esc(i.code)}</span><span class="tx">${esc(i.title)}</span><span class="tag">${esc(i.by || '')}</span><button class="btn pri sm" data-cok="${i.id}">✓ 컨펌</button></div>`).join('')}</div></div>`;
  for (const pid of projs.length ? projs : [...new Set(miles.map((x) => x.project))]) {
    const p = pj(pid); if (!p) continue;
    const bd = board(pid, D.checks), left = dDay(bd.launch, td), ms = miles.find((x) => x.project === pid);
    const d = due.filter((i) => i.project === pid), b = blk.filter((i) => i.project === pid);
    if (!d.length && !b.length && !ms) continue;
    h += `<div class="grp"><div class="gh">${pdot(p)}${esc(p.title)}${left != null ? ` <span class="c">D-${left}</span>` : ''}<a class="take" data-board="${pid}">보드 열기 →</a></div><div class="card">
      ${ms ? `<div class="pch">📍 오늘 일정 <span>${esc(ms.title)}${ms.ch ? ' · ' + esc(ms.ch) : ''}</span></div>` : ''}
      ${b.length ? `<div class="pch red">⛔ 막힘 ${b.length}</div>${b.map((i) => row(i)).join('')}` : ''}
      ${d.length ? `<div class="pch">오늘 마감·지연 (내 책임) <span>${d.length}</span></div>${d.slice(0, 12).map((i) => row(i)).join('')}${d.length > 12 ? `<div class="trow hint" data-board="${pid}">+ ${d.length - 12}개 더 — 보드에서 보기</div>` : ''}` : ''}
    </div></div>`;
  }
  return h;
}

// ================= 붙여넣기 가져오기 =================
export function importHTML(projectId) {
  const P = B.imp;
  const plan = P.plan;
  let body;
  if (P.running) body = `<h2>가져오는 중…</h2><p class="lead">${P.done} / ${P.total}</p><div class="bar"><i style="width:${(P.done / P.total) * 100}%"></i></div>`;
  else {
    const cr = plan?.ops?.filter((o) => o.op === 'create') || [], up = plan?.ops?.filter((o) => o.op === 'update') || [], same = plan?.ops?.filter((o) => o.op === 'same') || [];
    body = `<h2>표 붙여넣기로 가져오기</h2><p class="lead">구글 시트·엑셀에서 <b>칸 이름이 있는 첫 줄부터</b> 범위를 복사해 아래에 붙여넣으세요. 같은 ID가 있으면 새로 만들지 않고 바뀐 칸만 고쳐요.</p>
      <textarea id="impText" class="imp" placeholder="ID	목표	그룹	항목	통과 기준	담당	마감	상태 …\nA01	① 서비스 안정	1 자동 업데이트	자동 업데이트 경로 확정	경로 1장 확정	CTO	12/3	미확인">${esc(P.text || '')}</textarea>
      <p class="hint">알아보는 칸: ID · 목표 · 그룹 · 항목(할 일) · 통과 기준 · 확인 방법 · 담당 · 책임자 · 마감(날짜) · 상태 · 메모 · 증거 · 위험 · 판정 · 근거 · 남은 것 · 크기 · 필요한 것<br>일정표(날짜 · 할 일 · 누가)를 붙이면 일정으로 들어가요.</p>
      ${plan?.error ? `<div class="rej">${esc(plan.error)}</div>` : ''}
      ${plan && !plan.error ? `<div class="impsum"><b>${plan.kind}</b> — 새로 ${cr.length} · 고침 ${up.length} · 그대로 ${same.length}${plan.ignored.length ? `<br><span class="hint">무시하는 칸: ${plan.ignored.map(esc).join(', ')}</span>` : ''}</div>
        <ul class="impl">${[...cr.slice(0, 6).map((o) => `<li><span class="ok">새로</span> ${esc(o.data.code || '')} ${esc(o.data.title)}</li>`), ...up.slice(0, 6).map((o) => `<li><span class="up">고침</span> ${esc(o.target.code || o.target.title)} — ${Object.keys(o.patch).map((k) => LBL[k] || k).join(', ')}</li>`)].join('')}${cr.length + up.length > 12 ? `<li class="hint">…</li>` : ''}</ul>` : ''}`;
  }
  const n = plan && !plan.error ? plan.ops.filter((o) => o.op !== 'same').length : 0;
  return `<div class="dlg wide" role="dialog" aria-label="가져오기"><div class="in">${body}</div>
    <div class="foot"><button class="btn ghost" data-act="impclose" ${P.running ? 'disabled' : ''}>닫기</button><span class="sp"></span>
    ${P.running ? '' : `<button class="btn pri" data-act="impgo" ${n ? '' : 'disabled'}>${n ? `${n}개 가져오기` : '붙여넣으면 미리보기가 떠요'}</button>`}</div></div>`;
}
async function runImport(projectId, render) {
  const P = B.imp, ops = P.plan.ops.filter((o) => o.op !== 'same');
  const bd = board(projectId, D.checks);
  let order = Math.max(0, ...bd.items.map((i) => i.order === 9999 ? 0 : i.order));
  ops.forEach((o) => { if (o.op === 'create') { o.data.project = projectId; o.data.order = ++order; if (o.data.kind === '항목' && !o.data.boss) o.data.boss = me() || ''; } });
  // 새 목표 이름이 있으면 목표 행도 만든다
  const goalNames = new Set(bd.sections.map((s) => s.name));
  const newGoals = [...new Set(ops.filter((o) => o.op === 'create' && o.data.goal && !goalNames.has(o.data.goal)).map((o) => o.data.goal))];
  newGoals.forEach((g, k) => ops.unshift({ op: 'create', data: { kind: '목표', title: g, goal: g, project: projectId, order: bd.goals.length + k + 1 } }));
  P.running = true; P.done = 0; P.total = ops.length; render();
  const bad = await bulk(ops, (i, n) => { P.done = i; render(); });
  B.imp = null; render();
  toast(bad ? `가져오기 끝 — ${bad}개 실패 (다시 붙여넣으면 남은 것만 들어가요)` : `${ops.length}개 가져왔어요`);
}

// ================= 이벤트 =================
const cycle = (i) => {
  const s = st(i), m = me();
  if (s === '미확인' || s === '막힘' || s === '보류') return setState(i, '진행 중');
  if (s === '진행 중') return setState(i, '완료');
  if (s === '컨펌 요청') { B.open.add(i.id); return 'open'; }
  if (s === '완료') return setState(i, '미확인');
};
function setState(i, v) {
  const m = me(), bossOk = !i.boss || i.boss === m;
  if (v === '완료') {
    if (bossOk) { patchCheck(i.id, { status: '완료', confirm: stamp(m || '?'), reject: '' }); toast(`${i.code} 완료 ✓`); }
    else { patchCheck(i.id, { status: '컨펌 요청', by: m || '', reqDate: todayStr() }); toast(`${i.code} → ${i.boss}님께 컨펌 요청`); }
    return;
  }
  if (v === '컨펌 요청') { patchCheck(i.id, { status: '컨펌 요청', by: i.by || m || '', reqDate: todayStr() }); toast(`${i.code} → 컨펌 요청`); return; }
  patchCheck(i.id, { status: v, ...(i.status === '완료' ? { confirm: '' } : {}) });
  toast(`${i.code} → ${v}`);
}
/** true면 처리함 */
export function onClick(e, el, ctx) {
  const d = el.dataset, render = ctx.render;
  if (d.board) { ctx.openBoard(d.board); return true; }
  if (d.bf) { B.f = B.f === d.bf ? 'all' : d.bf; if (d.bf !== 'day') B.day = null; render(); return true; }
  if (d.bday !== undefined && !e.target.closest('[data-mile]')) { if (!d.bday) return true; if (B.f === 'day' && B.day === d.bday) { B.f = 'all'; B.day = null; } else { B.f = 'day'; B.day = d.bday; } render(); return true; }
  if (d.mile) { ctx.openMile(d.mile); return true; }
  if (d.bsec) { B.closed.has(d.bsec) ? B.closed.delete(d.bsec) : B.closed.add(d.bsec); render(); return true; }
  if (d.gedit) { B.editGoal = B.editGoal === d.gedit ? null : d.gedit; render(); setTimeout(() => $('.gname input')?.focus(), 0); return true; }
  if (d.gup || d.gdown) { moveGoal(d.gup || d.gdown, d.gup ? -1 : 1); return true; }
  if (d.cyc) { e.stopPropagation(); const i = ck(d.cyc); if (i && cycle(i) === 'open') { if (ctx.view !== 'board') ctx.openBoard(i.project, i.id); else render(); } return true; }
  if (d.cset) { const i = ck(d.cset); if (i) setState(i, d.v); return true; }
  if (d.cok) { e.stopPropagation(); const i = ck(d.cok); if (i) { patchCheck(i.id, { status: '완료', confirm: stamp(me() || '?'), reject: '' }); B.rej = null; toast(`${i.code} 컨펌 완료 ✓`); } return true; }
  if (d.crej) { B.rej = d.crej; render(); setTimeout(() => $('.rjf input')?.focus(), 0); return true; }
  if (d.rejx) { B.rej = null; render(); return true; }
  if (d.copen) { const i = ck(d.copen); if (i) ctx.openBoard(i.project, i.id); return true; }
  if (d.crow && !e.target.closest('button,a,input,select,textarea')) { B.open.has(d.crow) ? B.open.delete(d.crow) : B.open.add(d.crow); B.del = null; render(); return true; }
  if (d.ctoadd) { B.cto.add(d.ctoadd); render(); return true; }
  if (d.cdel) { if (B.del !== d.cdel) { B.del = d.cdel; render(); return true; } B.del = null; B.open.delete(d.cdel); archive('checks', d.cdel); return true; }
  const a = d.act;
  if (a === 'bimport') { B.imp = { text: '', plan: null }; ctx.modal('import'); setTimeout(() => $('#impText')?.focus(), 30); return true; }
  if (a === 'impclose') { B.imp = null; ctx.modal(null); return true; }
  if (a === 'impgo') { runImport(ctx.project(), () => ctx.modal(B.imp ? 'import' : null)); return true; }
  if (a === 'bnotion') { const p = D.goals.find((g) => g.id === ctx.project()); chrome.tabs.create({ url: p?.url || `https://www.notion.so/${(D.settings.checkDb || '').replace(/-/g, '')}` }); return true; }
  return false;
}
function moveGoal(id, dir) {
  const g = ck(id); if (!g) return;
  const gs = board(g.project, D.checks).goals;
  const k = gs.findIndex((x) => x.id === id), j = k + dir;
  if (j < 0 || j >= gs.length) return;
  [gs[k], gs[j]] = [gs[j], gs[k]];
  gs.forEach((x, n) => { if (x.order !== n + 1) patchCheck(x.id, { order: n + 1 }); });
}
export function onChange(e) {
  const t = e.target, k = t.dataset.cf, i = k && ck(t.dataset.c);
  if (!i) return false;
  let v = t.value;
  if (k === 'title') { v = v.trim(); if (!v) return true; }
  if (k === 'due') v = v || null;
  
  if ((i[k] ?? '') === (v ?? '')) return true;
  patchCheck(i.id, { [k]: v });
  return true;
}
export function onInput(e, render) {
  if (e.target.id === 'bq') { B.q = e.target.value; const p = e.target.selectionStart; render(true); const n = $('#bq'); if (n) { n.focus(); n.setSelectionRange(p, p); } return true; }
  if (e.target.id === 'impText' && B.imp) {
    B.imp.text = e.target.value;
    clearTimeout(B.imp.t);
    B.imp.t = setTimeout(() => { const pid = B.imp.pid; B.imp.plan = e.target.value.trim() ? planImport(e.target.value, D.checks.filter((c) => c.project === pid), todayStr()) : null; B.imp.redraw(); }, 250);
    return true;
  }
  return false;
}
export function setImportCtx(pid, redraw) { if (B.imp) { B.imp.pid = pid; B.imp.redraw = redraw; } }
export async function onSubmit(e, projectId, render) {
  const f = e.target, form = f.dataset.form, v = f.t?.value?.trim();
  if (form === 'additem') {
    if (!v) return true;
    f.t.value = '';
    const items = board(projectId, D.checks).items;
    const goal = f.dataset.goal === '목표 없음' ? '' : f.dataset.goal, group = f.dataset.group || '';
    const sameGroup = items.filter((x) => (x.goal || '목표 없음') === f.dataset.goal && (x.group || '') === group);
    const order = sameGroup.length ? Math.max(...sameGroup.map((x) => x.order)) + 0.01 : 9000;
    if (B.newGroup?.name === group) B.newGroup = null;
    const c = await createCheck({ kind: '항목', project: projectId, title: v, goal, group, code: nextId(items, goal), boss: me() || '', status: '미확인', order });
    if (c) { B.open.add(c.id); toast(`${c.code} 추가 — 아래에서 마감·담당을 정해요`); render(); setTimeout(() => document.querySelector(`.addrow[data-goal="${CSS.escape(f.dataset.goal)}"][data-group="${CSS.escape(group)}"] input`)?.focus(), 50); }
    return true;
  }
  if (form === 'addgroup') {
    if (!v) return true;
    f.t.value = '';
    // 그룹은 항목이 있어야 생기므로, 빈 그룹 자리를 보여주고 첫 항목을 받는다
    B.newGroup = { goal: f.dataset.goal, name: v };
    render();
    setTimeout(() => document.querySelector(`.addrow[data-goal="${CSS.escape(f.dataset.goal)}"][data-group="${CSS.escape(v)}"] input`)?.focus(), 30);
    return true;
  }
  if (form === 'addgoal') {
    if (!v) return true;
    f.t.value = '';
    const gs = board(projectId, D.checks).goals;
    await createCheck({ kind: '목표', project: projectId, title: v, goal: v, order: gs.length + 1 });
    toast(`목표 "${v}" 추가 — 바로 항목을 적어요`);
    render();
    setTimeout(() => document.querySelector(`.addrow[data-form="additem"][data-goal="${CSS.escape(v)}"] input`)?.focus(), 30);
    return true;
  }
  if (form === 'goalname') {
    const old = f.dataset.goal, nv = f.v.value.trim(), crit = f.crit.value.trim();
    B.editGoal = null;
    if (!nv) { render(); return true; }
    const bd = board(projectId, D.checks), S = bd.sections.find((s) => s.name === old);
    if (S?.head) patchCheck(S.head.id, { title: nv, goal: nv, pass: crit });
    else await createCheck({ kind: '목표', project: projectId, title: nv, goal: nv, pass: crit, order: bd.goals.length + 1 });
    if (nv !== old) S?.items.forEach((i) => patchCheck(i.id, { goal: nv }));
    render();
    return true;
  }
  if (form === 'reject') {
    const i = ck(f.dataset.c), r = f.r.value.trim();
    if (!i) return true;
    if (!r) { f.r.focus(); toast('반려 사유를 적어주세요'); return true; }
    patchCheck(i.id, { status: '진행 중', reject: `${r} (${stamp(me() || '?')})`, confirm: '' });
    B.rej = null; toast(`${i.code} 반려 — 진행 중으로 돌렸어요`); render();
    return true;
  }
  return false;
}
export const openItem = (id) => { if (id) { B.open.add(id); B.f = 'all'; B.q = ''; } };
export const resetBoard = () => { B.f = 'all'; B.day = null; B.q = ''; B.editGoal = null; };
export const importing = () => !!B.imp;
export { B as boardState };
