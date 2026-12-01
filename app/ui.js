// 공용 렌더 도우미
import { WD, parse, label, diffDays } from './lib/dates.js';
import { isDaily, spanInfo, dayCells, projectOf, colorOf, canDefer } from './lib/model.js';

export const $ = (s, el = document) => el.querySelector(s);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const md = (k) => { const d = parse(k); return `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`; };
const MEMBER_COLORS = ['#2f5bea', '#1f9d63', '#e07a2f', '#8b5cf6', '#0ea5b7', '#e0618f', '#c2410c', '#64748b'];
let memberList = [];
export const setMembers = (list) => (memberList = list || []);
export const memberColor = (who) => { const i = memberList.indexOf(who); return i >= 0 ? MEMBER_COLORS[i % MEMBER_COLORS.length] : colorOf('m' + who); };
export const av = (who, cls = '') => who ? `<span class="av ${cls}" style="background:${memberColor(who)}">${esc(who[0])}</span>` : '';
export const pdot = (p) => `<span class="pdot" style="background:${p ? colorOf(p.title) : 'var(--line)'}"></span>`;

let toastT;
export function toast(msg) {
  let el = $('#toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.append(el); }
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2400);
}

/** 할 일 한 줄. it = {t, done, late} */
export function itemHTML(it, { today, goals, showWho = false, showProj = true, showDate = false, acts = true, sel = null, extra = '' } = {}) {
  const t = it.t, p = projectOf(t, goals);
  const meta = [];
  if (showWho && t.assignee) meta.push(`<span class="m">${av(t.assignee, 'sm')}${esc(t.assignee)}</span>`);
  if (showProj && p) meta.push(`<span class="m">${pdot(p)}${esc(p.title)}</span>`);
  if (it.late > 0 && !it.done) meta.push(`<span class="late">${it.late}일 밀림</span>`);
  const sp = spanInfo(t, today);
  if (sp) {
    const cells = dayCells(t, today, 7).map((c) => `<i class="${c.state}"></i>`).join('');
    meta.push(`<span class="span">${sp.i}/${sp.n}일차</span><span class="dots">${cells}</span><span>~${md(t.end)}</span>`);
  } else if (t.repeat && t.repeat !== '없음') meta.push(`<span>↻ ${esc(t.repeat === '매주' ? '매주 ' + (t.days?.join('·') || WD[parse(t.start || today).getDay()]) : t.repeat)}</span>`);
  if (showDate && t.start) meta.push(`<span>${md(t.start)}</span>`);
  const actions = acts ? `<span class="ha">${extra}${canDefer(it) ? `<button data-tmr="${t.id}" title="내일로 (M)">→ <span class="lab">내일</span></button>` : ''}</span>` : '';
  return `<li class="ti ${it.done ? 'done' : ''} ${sel === t.id ? 'sel' : ''}" data-id="${t.id}">
    <button class="ck" data-ck="${t.id}" aria-label="${it.done ? '완료 취소' : isDaily(t) ? '오늘 분량 완료' : '완료'}"></button>
    <div class="tt" data-open="${t.id}"><span class="nm">${esc(t.title)}</span>${meta.length ? `<div class="meta">${meta.join('')}</div>` : ''}</div>${actions}</li>`;
}
export const ringHTML = (done, total, size = 34) => {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return `<span class="ring" style="--p:${pct};--s:${size}px"><span>${done}/${total}</span></span>`;
};
