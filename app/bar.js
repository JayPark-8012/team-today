// 투데이 바: 항상 위, 화면 구석. 체크·내일로·빠른 입력만.
import { setProjects } from './lib/model.js';
import { D, init, refresh, onChange, patchTask, didToday, setToast, setMe } from './lib/data.js';
import { myToday as todayList, progress, togglePatch, tomorrowPatch } from './lib/model.js';
import { todayStr } from './lib/dates.js';
import { setMembers, $, esc, toast, itemHTML, ringHTML, av } from './ui.js';
import { confirmQueue, myDue, isLate } from './lib/checks.js';

const T = window.__TAURI__;
setToast(toast);
let mini = false;
try { mini = localStorage.getItem('ui:barMini') === '1'; } catch {}
const inv = (c, a) => T?.core.invoke(c, a).catch((e) => console.error(e));
const I = {
  plus: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 4v12M4 10h12"/></svg>',
  up: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l5-5 5 5"/></svg>',
  down: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7.5l5 5 5-5"/></svg>',
  x: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>',
};
const minutes = (hhmm) => { const [h, m] = (hhmm || '18:00').split(':').map(Number); return h * 60 + m; };

function render() {
  if (!D.settings) return;
  const el = $('#bar');
  if (!D.settings.token) { el.innerHTML = `<div class="bh" data-tauri-drag-region><div class="ttl" data-tauri-drag-region><b>오늘 할 일</b><span class="nx">설정에서 노션을 연결해 주세요</span></div><div class="btns"><button class="ib" data-act="hide" title="숨기기">${I.x}</button></div></div>`; return; }
  const td = todayStr(), me = D.settings.me;
  if (!me) {
    el.classList.remove('mini');
    el.innerHTML = `<div class="bh" data-tauri-drag-region><div class="ttl" data-tauri-drag-region><b>오늘 할 일</b><span class="nx">누구신가요?</span></div><div class="btns"><button class="ib" data-act="hide" title="숨기기">${I.x}</button></div></div>
      <div class="bpick"><p>이름을 고르면 내 할 일만 보여드려요.</p><div class="row">${D.members.map((w) => `<button class="btn" data-me="${esc(w)}">${av(w, 'sm')} ${esc(w)}</button>`).join('') || '<span class="hint">노션에서 팀원 불러오는 중…</span>'}</div></div>`;
    return;
  }
  const all = todayList(D.tasks, td, me), open = all.filter((i) => !i.done), p = progress(all);
  const now = new Date(), cur = now.getHours() * 60 + now.getMinutes();
  const planned = didToday('계획'), wrapped = didToday('마무리');
  const cta = !planned ? '<button data-act="plan">☀ 오늘 계획하기</button>'
    : cur >= minutes(D.settings.evening) && !wrapped ? '<button data-act="wrap">🌙 오늘 마무리</button>' : '';
  el.classList.toggle('mini', mini);
  el.innerHTML = `<div class="bh" data-tauri-drag-region>${ringHTML(p.done, p.total)}
      <div class="ttl" data-tauri-drag-region><b data-tauri-drag-region>${p.total ? (open.length ? `남은 일 ${open.length}개` : '오늘 끝! 🎉') : '오늘 할 일 없음'}</b><span class="nx" data-tauri-drag-region>${open[0] ? '다음: ' + esc(open[0].t.title) : p.total ? '수고했어요' : '＋로 바로 적어보세요'}</span></div>
      <div class="btns"><button class="ib" data-act="quick" title="할 일 추가 (Ctrl+Alt+Space)">${I.plus}</button>
      <button class="ib" data-act="mini" title="${mini ? '펼치기' : '접기'}">${mini ? I.down : I.up}</button>
      <button class="ib" data-act="hide" title="숨기기 (트레이 아이콘으로 다시 열기)">${I.x}</button></div></div>
    ${chk(td, me)}
    <div class="bl"><ul class="tl">${open.map((i) => itemHTML(i, { today: td, goals: D.goals })).join('')}</ul>
      ${!open.length ? `<p class="hint" style="padding:18px 10px;text-align:center">${p.total ? '모두 끝냈어요 👏' : '오늘 할 일이 없어요'}</p>` : ''}
      ${p.done ? `<p class="hint" style="padding:4px 10px 8px">완료 ${p.done}개</p>` : ''}</div>
    <div class="bf">${cta}<button data-act="main">전체 보기</button></div>`;
}
function chk(td, me) {
  const q = confirmQueue(D.checks || [], me), due = myDue(D.checks || [], me, td);
  if (!q.length && !due.length) return '';
  return `<div class="bchk">${q.length ? `<button class="bq" data-cb="${q[0].id}">✋ 컨펌 대기 <b>${q.length}</b><span>${esc(q[0].code)} ${esc(q[0].title)}</span></button>` : ''}
    ${due.slice(0, 4).map((c) => `<button class="bd" data-cb="${c.id}"><i class="${isLate(c, td) ? 'l' : ''}"></i>${esc(c.code)} <span>${esc(c.title)}</span></button>`).join('')}${due.length > 4 ? `<button class="bd more" data-cb="${due[4].id}">체크 ${due.length - 4}개 더</button>` : ''}</div>`;
}
function setMini(v) {
  mini = v;
  try { localStorage.setItem('ui:barMini', v ? '1' : '0'); } catch {}
  inv('cmd_bar_height', { h: v ? 64 : 520 });
  render();
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-me],[data-ck],[data-tmr],[data-open],[data-act],[data-cb]');
  if (!el) return;
  const d = el.dataset, td = todayStr();
  if (d.me) return setMe(d.me);
  if (d.ck) { const t = D.tasks.find((x) => x.id === d.ck); if (t) patchTask(t.id, togglePatch(t, td)); return; }
  if (d.tmr) { const t = D.tasks.find((x) => x.id === d.tmr); if (t) { patchTask(t.id, tomorrowPatch(t, td)); toast('→ 내일'); } return; }
  if (d.open) return inv('cmd_show_main');
  if (d.cb) { inv('cmd_show_main'); setTimeout(() => T?.event.emit('open-board', { item: d.cb }), 250); return; }
  const a = d.act;
  if (a === 'quick') inv('cmd_show_quick');
  if (a === 'mini') setMini(!mini);
  if (a === 'hide') inv('cmd_hide_bar');
  if (a === 'main') inv('cmd_show_main');
  if (a === 'plan') inv('cmd_open_plan');
  if (a === 'wrap') inv('cmd_open_wrap');
});
onChange(() => { setMembers(D.members); setProjects(D.goals); render(); });
init().then(() => { render(); if (mini) inv('cmd_bar_height', { h: 64 }); if (!D.members.length || !D.syncedAt) refresh(); });
setInterval(render, 60_000);
setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 180_000);
