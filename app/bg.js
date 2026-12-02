// 데스크톱 백그라운드 (메인 창에서만 실행): 동기화 · 트레이 숫자 · 아침 계획/저녁 마무리 알림
import { getSettings, getCache, sync } from './lib/store.js';
import { myToday as todayList, progress, inboxList } from './lib/model.js';
import { todayStr } from './lib/dates.js';

const T = window.__TAURI__;
const get = async (k, d) => (await chrome.storage.local.get(k))[k] ?? d;
const set = (k, v) => chrome.storage.local.set({ [k]: v });
const minutesOf = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const inv = (c, a) => T.core.invoke(c, a).catch((e) => console.error(c, e));

async function state() {
  const [s, c, ack] = await Promise.all([getSettings(), getCache(), get('ack', {})]);
  const t = todayStr();
  const items = todayList(c.tasks, t, s.me || null);
  const p = progress(items);
  const fed = (kind) => (c.feed || []).some((f) => f.kind === kind && f.who === s.me && f.date === t);
  return {
    s, p, t,
    inbox: s.me ? inboxList(c.tasks, s.me).length : 0,
    planned: ack.morning === t || fed('계획'),
    wrapped: ack.evening === t || fed('마무리'),
  };
}

/** 지금 필요한 단계: 'plan' | 'wrap' | null */
function due(st) {
  const { s, p, planned, wrapped, inbox } = st;
  if (!s.token || !s.me || !s.notify) return null;
  const now = new Date(), wd = now.getDay();
  if (s.weekdaysOnly && (wd === 0 || wd === 6)) return null;
  const cur = now.getHours() * 60 + now.getMinutes();
  if (cur >= minutesOf(s.evening) && !wrapped && p.total > 0) return 'wrap';
  if (cur >= minutesOf(s.morning) && cur < minutesOf(s.evening) && !planned && (p.total > 0 || inbox > 0)) return 'plan';
  return null;
}

// ---- 트레이 아이콘 (숫자를 그려서 전달) ----
function trayImage(text, color) {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = color; g.beginPath(); g.roundRect(0, 0, 32, 32, 8); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `bold ${text.length > 1 ? 18 : 22}px "Segoe UI", "Malgun Gothic", sans-serif`;
  g.fillText(text, 16, 17);
  return Array.from(g.getImageData(0, 0, 32, 32).data);
}
let lastTray = '';
async function tray(st) {
  st = st || (await state());
  const { s, p } = st;
  let text, color, tip;
  if (!s.token || !s.me) { text = '!'; color = '#8a919e'; tip = s.token ? '오늘 할 일 — 이름을 골라 주세요' : '오늘 할 일 — 설정 필요'; }
  else {
    const need = due(st);
    text = p.left ? (p.left > 99 ? '99' : String(p.left)) : p.total ? '✓' : '0';
    color = p.late || need ? '#d9434a' : p.left ? '#2f5bea' : '#1f9d63';
    tip = `오늘 ${p.total}개 중 ${p.done}개 완료${p.late ? ` · 밀린 일 ${p.late}` : ''}${need === 'plan' ? ' · 아침 계획 전' : need === 'wrap' ? ' · 마무리 전' : ''}`;
  }
  const key = text + color + tip;
  if (key === lastTray) return;
  lastTray = key;
  inv('cmd_set_tray', { rgba: trayImage(text, color), w: 32, h: 32, tooltip: tip });
}

// ---- 알림: 계획/마무리를 할 때까지 반복 ----
async function notify(title, body) {
  try {
    let ok = await T.notification.isPermissionGranted();
    if (!ok) ok = (await T.notification.requestPermission()) === 'granted';
    if (ok) T.notification.sendNotification({ title, body });
  } catch (e) { console.error(e); }
}
async function nag(st) {
  const phase = due(st);
  if (!phase) return;
  const { s, p, t } = st;
  const sent = await get('sent', {}), key = `${t}-${phase}`, now = Date.now();
  if (now - (sent[key] || 0) < s.nagEvery * 60_000 - 15_000) return;
  const count = (sent[key + '-n'] || 0) + 1;
  if (phase === 'plan') await notify(`☀️ 오늘 계획할 시간이에요${count > 1 ? ` (${count}번째)` : ''}`, `오늘 할 일 ${p.total}개${p.late ? ` · 밀린 일 ${p.late}개` : ''} — 1분이면 끝나요.`);
  else await notify(`🌙 오늘 마무리할 시간이에요${count > 1 ? ` (${count}번째)` : ''}`, `${p.total}개 중 ${p.done}개 완료 — 남은 일은 내일로 넘기고 닫아요.`);
  if (s.popWindow) inv(phase === 'plan' ? 'cmd_open_plan' : 'cmd_open_wrap');
  Object.keys(sent).forEach((k) => { if (!k.startsWith(t)) delete sent[k]; });
  sent[key] = now; sent[key + '-n'] = count;
  await set('sent', sent);
}

async function applyAutostart(s) {
  try {
    const on = await T.autostart.isEnabled();
    if (s.autoStart && !on) await T.autostart.enable();
    if (!s.autoStart && on) await T.autostart.disable();
  } catch (e) { console.error(e); }
}

let lastSync = 0, busy = false;
async function onTick() {
  if (busy) return; busy = true;
  try {
    if (Date.now() - lastSync > 5 * 60_000) { lastSync = Date.now(); try { await sync(); } catch {} }
    const st = await state();
    await nag(st);
    await tray(st);
  } finally { busy = false; }
}

T.event.listen('tick', onTick);
chrome.runtime.onMessage.addListener(async (m) => {
  if (m.type === 'reschedule') { const s = await getSettings(); applyAutostart(s); if (s.showBar) inv('cmd_show_bar'); lastSync = 0; onTick(); }
});
chrome.storage.onChanged.addListener((ch) => { if (ch.cache || ch.settings || ch.ack) tray(); });
(async () => {
  const s = await getSettings();
  applyAutostart(s);
  tray();
  if (!s.token) chrome.runtime.openOptionsPage();
  else if (s.showBar) inv('cmd_show_bar');
})();
