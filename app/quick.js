// 어디서나 입력 (Ctrl+Alt+Space): 적고 Enter → 닫힘. Shift+Enter는 계속 입력.
import { setProjects } from './lib/model.js';
import { D, init, onChange, createTask, createProject, setToast } from './lib/data.js';
import { parseInput } from './lib/quick.js';
import { colorOf } from './lib/model.js';
import { setMembers, $, esc, md, av, toast } from './ui.js';

const T = window.__TAURI__;
setToast(toast);
const inp = $('#qin');
let menu = null, idx = 0, busy = false;
const hide = () => T?.core.invoke('cmd_hide_quick');
const norm = (s) => s.replace(/[\s\[\]·]/g, '').toLowerCase();

function parsed() { return parseInput(inp.value, { members: D.members, me: D.settings?.me || null, goals: D.goals }); }
function chipsHTML(q) {
  if (!inp.value.trim()) return '<span class="hint">아무 앱에서나 Ctrl+Alt+Space → 적고 Enter. 끝.</span>';
  if (q.kind === 'goal') return `<span class="chip a">🎯 ${+q.start.slice(5, 7)}월 목표</span><span class="chip b">${esc(q.assignee || '팀 전체')}</span>`;
  const out = [];
  const td = new Date(); const tds = `${td.getFullYear()}-${String(td.getMonth() + 1).padStart(2, '0')}-${String(td.getDate()).padStart(2, '0')}`;
  if (!q.start) out.push('<span class="chip">언젠가</span>');
  else if (q.start === tds && !q.end) out.push('<span class="chip a">☀ 오늘</span>');
  else out.push(`<span class="chip a">📅 ${q.start === tds ? '오늘' : md(q.start)}${q.end ? ' ~ ' + md(q.end) : ''}</span>`);
  if (q.repeat && q.repeat !== '없음') out.push(`<span class="chip">↻ ${esc(q.repeat)}${q.days?.length ? ' ' + q.days.join('·') : ''}</span>`);
  out.push(`<span class="chip b">👤 ${esc(q.assignee || '미지정')}${q.assignee && !D.members.includes(q.assignee) ? ' (새 팀원)' : ''}</span>`);
  if (q.goalTitle) out.push(`<span class="chip"><span class="pdot" style="background:${colorOf(q.goalTitle)}"></span>${esc(q.goalTitle)}</span>`);
  if (q.goalMiss) out.push(`<span class="chip w">+ 새 프로젝트 "${esc(q.goalMiss)}"</span>`);
  return out.join('');
}
function render() {
  const q = parsed();
  $('#chips').innerHTML = chipsHTML(q);
  const tok = inp.value.slice(0, inp.selectionStart ?? inp.value.length).match(/([@#])([^\s@#]*)$/);
  if (tok) {
    const part = norm(tok[2]);
    const list = tok[1] === '@'
      ? D.members.filter((w) => norm(w).startsWith(part)).map((w) => ({ v: w, html: `${av(w, 'sm')} ${esc(w)}` }))
      : D.goals.filter((g) => g.status !== '완료' && norm(g.title).includes(part)).slice(0, 6).map((g) => ({ v: g.title.replace(/\s/g, ''), html: `<span class="pdot" style="background:${colorOf(g.title)}"></span> ${esc(g.title)}` }));
    menu = { sym: tok[1], list };
    idx = Math.min(idx, Math.max(list.length - 1, 0));
    $('#menu').hidden = !list.length;
    $('#menu').innerHTML = list.map((o, i) => `<button data-i="${i}" class="${i === idx ? 'on' : ''}">${o.html}</button>`).join('');
  } else { menu = null; $('#menu').hidden = true; }
}
function pick(i) {
  const o = menu.list[i]; if (!o) return;
  const pos = inp.selectionStart ?? inp.value.length;
  const before = inp.value.slice(0, pos).replace(/([@#])([^\s@#]*)$/, `$1${o.v} `);
  inp.value = before + inp.value.slice(pos);
  inp.setSelectionRange(before.length, before.length);
  idx = 0; render();
}
async function submit(keep) {
  const q = parsed();
  if (!q.title || busy || !D.settings?.token) return;
  busy = true;
  const text = q.title;
  if (q.kind === 'goal') {
    await createProject({ title: q.title, start: q.start, end: q.end, assignee: q.assignee, status: '예정' });
  } else {
    let goalIds = q.goalIds;
    if (q.goalMiss) { const g = await createProject({ title: q.goalMiss }); goalIds = g ? [g.id] : []; }
    createTask({ title: q.title, assignee: q.assignee, start: q.start, end: q.end, repeat: q.repeat, days: q.days, goalIds });
  }
  busy = false;
  inp.value = ''; render();
  $('#ok').hidden = false; $('#ok').textContent = `✓ 추가했어요 — ${text}`;
  if (!keep) setTimeout(() => { $('#ok').hidden = true; hide(); }, 450);
}
inp.addEventListener('input', () => { idx = 0; $('#ok').hidden = true; render(); });
inp.addEventListener('keydown', (e) => {
  if (menu?.list.length && ['ArrowDown', 'ArrowUp', 'Tab'].includes(e.key)) { e.preventDefault(); idx = (idx + (e.key === 'ArrowUp' ? -1 : 1) + menu.list.length) % menu.list.length; return render(); }
  if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (menu?.list.length) return pick(idx); submit(e.shiftKey); }
  if (e.key === 'Escape') { inp.value = ''; render(); hide(); }
});
$('#menu').addEventListener('mousedown', (e) => { const b = e.target.closest('[data-i]'); if (b) { e.preventDefault(); pick(+b.dataset.i); } });
window.addEventListener('blur', () => { setTimeout(() => { if (!document.hasFocus()) hide(); }, 120); });
T?.event.listen('quick-open', () => { $('#ok').hidden = true; inp.focus(); inp.select(); render(); });
onChange(() => { setMembers(D.members); setProjects(D.goals); render(); });
init().then(() => { inp.focus(); render(); });
