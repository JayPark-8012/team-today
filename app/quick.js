// 할 일 추가 창 (Ctrl+Alt+Space): 문장 입력 + 클릭으로 고르는 버튼 (날짜·담당·프로젝트·반복)
import { setProjects } from './lib/model.js';
import { D, init, refresh, onChange, createTask, createProject, setToast } from './lib/data.js';
import { parseInput } from './lib/quick.js';
import { colorOf } from './lib/model.js';
import { todayStr, shift, parse, WD } from './lib/dates.js';
import { setMembers, $, esc, md, av, toast } from './ui.js';

const T = window.__TAURI__;
setToast(toast);
const inp = $('#qin');
let over = {};          // 버튼으로 고른 값 (문장보다 우선)
let panel = null;       // 'date' | 'who' | 'proj' | 'rep' | 'ac'(자동완성)
let ac = null, idx = 0, busy = false, keepOpen = false;
const inv = (c, a) => T?.core.invoke(c, a).catch(() => {});
const hide = () => { if (!keepOpen) inv('cmd_hide_quick'); };
const norm = (s) => s.replace(/[\s\[\]·]/g, '').toLowerCase();

// ---------- 최종 값 ----------
function result() {
  const q = parseInput(inp.value, { members: D.members, me: D.settings?.me || null, goals: D.goals });
  if (q.kind === 'goal') return q;
  if (over.date) Object.assign(q, over.date === 'later' ? { start: null, end: null } : over.date);
  if (over.who) q.assignee = over.who;
  if (over.goal === 'none') Object.assign(q, { goalIds: [], goalTitle: null, goalMiss: null });
  else if (over.goal) Object.assign(q, { goalIds: [over.goal.id], goalTitle: over.goal.title, goalMiss: null });
  if (over.rep) Object.assign(q, over.rep);
  return q;
}
const dateLabel = (q) => {
  const td = todayStr();
  if (!q.start) return '언젠가';
  const a = q.start === td ? '오늘' : q.start === shift(td, 1) ? '내일' : md(q.start);
  return q.end ? `${a} ~ ${md(q.end)}` : a;
};
const repLabel = (q) => (!q.repeat || q.repeat === '없음' ? '반복 없음' : q.repeat === '매주' ? `매주 ${q.days?.join('·') || ''}` : q.repeat);

// ---------- 렌더 ----------
function pill(key, icon, label, set) {
  return `<button type="button" class="pill2 ${set ? 'set' : ''} ${panel === key ? 'open' : ''}" data-pill="${key}">${icon}<span>${label}</span><svg class="cv" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8l4 4 4-4"/></svg></button>`;
}
function panelHTML(q) {
  const td = todayStr(), d0 = parse(td), wd = d0.getDay();
  const fri = shift(td, (5 - wd + 7) % 7), mon = shift(td, ((1 - wd + 7) % 7) || 7);
  const opt = (attrs, label, on) => `<button type="button" class="opt ${on ? 'on' : ''}" ${attrs}>${label}</button>`;
  if (panel === 'date') {
    return `<div class="opts">${opt('data-date="0"', '☀ 오늘', q.start === td && !q.end)}${opt('data-date="1"', '내일', q.start === shift(td, 1) && !q.end)}
      ${wd >= 1 && wd <= 4 ? opt(`data-date="${fri}"`, `이번 주 금 ${md(fri).split('(')[0]}`, q.start === fri) : ''}${opt(`data-date="${mon}"`, `다음 주 월 ${md(mon).split('(')[0]}`, q.start === mon)}
      ${opt('data-date="later"', '언젠가 (날짜 없이)', !q.start)}</div>
      <div class="custom"><span>직접</span><input type="date" id="dS" value="${q.start || ''}"><span>~</span><input type="date" id="dE" value="${q.end || ''}" title="끝나는 날 (선택)"><button type="button" class="btn" data-act="dset">적용</button></div>`;
  }
  if (panel === 'who') return `<div class="opts">${D.members.map((w) => opt(`data-who="${esc(w)}"`, `${av(w, 'sm')} ${esc(w)}`, q.assignee === w)).join('')}</div>`;
  if (panel === 'proj') {
    const gs = D.goals.filter((g) => g.status !== '완료');
    return `<div class="opts">${opt('data-proj="none"', '없음', !q.goalTitle && !q.goalMiss)}${gs.map((g) => opt(`data-proj="${g.id}"`, `<span class="pdot" style="background:${colorOf(g.title)}"></span> ${esc(g.title)}`, q.goalTitle === g.title)).join('')}</div>
      <p class="hint" style="margin:8px 2px 0">새 프로젝트는 입력줄에 <b>#이름</b>으로 적으면 만들어져요</p>`;
  }
  if (panel === 'rep') {
    const day = WD[parse(q.start || td).getDay()];
    return `<div class="opts">${opt('data-rep="없음"', '반복 없음', !q.repeat || q.repeat === '없음')}${opt('data-rep="매일"', '매일', q.repeat === '매일')}${opt('data-rep="평일"', '평일', q.repeat === '평일')}${opt(`data-rep="매주"`, `매주 ${day}요일`, q.repeat === '매주')}</div>`;
  }
  if (panel === 'ac' && ac?.list.length) return `<div class="opts col">${ac.list.map((o, i) => `<button type="button" class="opt ${i === idx ? 'on' : ''}" data-ac="${i}">${o.html}</button>`).join('')}</div>`;
  return '';
}
function render() {
  const q = result();
  const has = !!q.title;
  if (q.kind === 'goal') {
    $('#pills').innerHTML = `<span class="pill2 set">🎯 <span>${+q.start.slice(5, 7)}월 목표 만들기</span></span><span class="pill2">👤 <span>${esc(q.assignee || '팀 전체')}</span></span>`;
  } else {
    const p = q.goalTitle ? `<span class="pdot" style="background:${colorOf(q.goalTitle)}"></span>` : q.goalMiss ? '✚' : '<span class="pdot" style="background:var(--line)"></span>';
    $('#pills').innerHTML = pill('date', '📅', dateLabel(q), over.date || inp.value.trim()) + pill('who', av(q.assignee || '?', 'sm'), esc(q.assignee || '담당 없음'), over.who)
      + pill('proj', p, esc(q.goalTitle || (q.goalMiss ? `새 프로젝트 "${q.goalMiss}"` : '프로젝트 없음')), over.goal || q.goalTitle || q.goalMiss)
      + pill('rep', '↻', esc(repLabel(q)), q.repeat && q.repeat !== '없음');
  }
  const html = panelHTML(q);
  $('#panel').hidden = !html;
  $('#panel').innerHTML = html;
  $('#add').disabled = !has || busy;
  fit();
}
function fit() { requestAnimationFrame(() => inv('cmd_quick_height', { h: Math.ceil($('#qa').getBoundingClientRect().height) + 2 })); }

// ---------- 자동완성 (@ #) ----------
function updateAC() {
  const tok = inp.value.slice(0, inp.selectionStart ?? inp.value.length).match(/([@#])([^\s@#]*)$/);
  if (!tok) { if (panel === 'ac') panel = null; ac = null; return; }
  const part = norm(tok[2]);
  const list = tok[1] === '@'
    ? D.members.filter((w) => norm(w).startsWith(part)).map((w) => ({ v: w, html: `${av(w, 'sm')} ${esc(w)}` }))
    : D.goals.filter((g) => g.status !== '완료' && norm(g.title).includes(part)).slice(0, 6).map((g) => ({ v: g.title.replace(/\s/g, ''), html: `<span class="pdot" style="background:${colorOf(g.title)}"></span> ${esc(g.title)}` }));
  ac = { list }; idx = Math.min(idx, Math.max(list.length - 1, 0));
  panel = list.length ? 'ac' : panel === 'ac' ? null : panel;
}
function pickAC(i) {
  const o = ac?.list[i]; if (!o) return;
  const pos = inp.selectionStart ?? inp.value.length;
  const before = inp.value.slice(0, pos).replace(/([@#])([^\s@#]*)$/, `$1${o.v} `);
  inp.value = before + inp.value.slice(pos);
  inp.focus(); inp.setSelectionRange(before.length, before.length);
  idx = 0; ac = null; panel = null; render();
}

// ---------- 추가 ----------
async function submit(keep) {
  const q = result();
  if (!q.title || busy || !D.settings?.token) return;
  busy = true; render();
  const text = q.title;
  if (q.kind === 'goal') await createProject({ title: q.title, start: q.start, end: q.end, assignee: q.assignee, status: '예정' });
  else {
    let goalIds = q.goalIds;
    if (q.goalMiss) { const g = await createProject({ title: q.goalMiss }); goalIds = g ? [g.id] : []; }
    createTask({ title: q.title, assignee: q.assignee, start: q.start, end: q.end, repeat: q.repeat, days: q.days, goalIds });
  }
  busy = false;
  inp.value = ''; over = {}; panel = null;
  $('#ok').hidden = false; $('#ok').textContent = `✓ 추가했어요 — ${text} · ${dateLabel(q)}${q.assignee && q.assignee !== D.settings.me ? ' · ' + q.assignee : ''}`;
  render(); inp.focus();
  if (!keep) setTimeout(() => { $('#ok').hidden = true; render(); hide(); }, 500);
}

// ---------- 이벤트 ----------
inp.addEventListener('input', () => { idx = 0; $('#ok').hidden = true; updateAC(); render(); });
inp.addEventListener('keydown', (e) => {
  if (panel === 'ac' && ac?.list.length && ['ArrowDown', 'ArrowUp', 'Tab'].includes(e.key)) { e.preventDefault(); idx = (idx + (e.key === 'ArrowUp' ? -1 : 1) + ac.list.length) % ac.list.length; return render(); }
  if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (panel === 'ac' && ac?.list.length) return pickAC(idx); submit(e.shiftKey); }
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (panel) { panel = null; render(); inp.focus(); return; }
  inp.value = ''; over = {}; render(); hide();
});
document.addEventListener('mousedown', (e) => {
  // 입력 포커스를 뺏지 않도록 (날짜 칸은 예외)
  if (e.target.closest('button') && !e.target.closest('.custom')) e.preventDefault();
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-pill],[data-date],[data-who],[data-proj],[data-rep],[data-ac],[data-act],#add');
  if (!b) return;
  const d = b.dataset, td = todayStr();
  if (b.id === 'add') return submit(false);
  if (d.pill) { panel = panel === d.pill ? null : d.pill; render(); if (panel !== 'date') inp.focus(); return; }
  if (d.ac) return pickAC(+d.ac);
  if (d.date) {
    over.date = d.date === 'later' ? 'later' : { start: d.date === '0' ? td : d.date === '1' ? shift(td, 1) : d.date, end: null };
    panel = null;
  }
  if (d.act === 'dset') {
    const s = $('#dS').value, en = $('#dE').value;
    if (s) over.date = { start: s, end: en && en > s ? en : null };
    panel = null;
  }
  if (d.who) { over.who = d.who; panel = null; }
  if (d.proj) { over.goal = d.proj === 'none' ? 'none' : D.goals.find((g) => g.id === d.proj); panel = null; }
  if (d.rep) {
    const q = result();
    over.rep = d.rep === '매주' ? { repeat: '매주', days: [WD[parse(q.start || td).getDay()]] } : { repeat: d.rep, days: [] };
    if (d.rep !== '없음' && !q.start) over.date = { start: td, end: null };
    panel = null;
  }
  render(); inp.focus();
});
window.addEventListener('blur', () => {
  setTimeout(() => { if (!document.hasFocus() && panel !== 'date') { panel = null; hide(); } }, 150);
});
T?.event.listen('quick-open', () => { $('#ok').hidden = true; panel = null; render(); inp.focus(); inp.select(); });
onChange(() => { setMembers(D.members); setProjects(D.goals); render(); });
init().then(() => { setMembers(D.members); setProjects(D.goals); inp.focus(); render(); if (!D.members?.length || !D.goals?.length) refresh(); });
