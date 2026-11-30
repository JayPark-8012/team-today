// 데스크톱 백그라운드: 동기화 · 트레이 숫자 · 확인할 때까지 반복 (메인 창에서만 실행)
import { getSettings, getCache, sync } from './lib/store.js';
import { listFor, progress } from './lib/logic.js';
import { todayStr } from './lib/dates.js';
import { checksFor } from './lib/goals.js';

const T = window.__TAURI__;
const get = async (k, d) => (await chrome.storage.local.get(k))[k] ?? d;
const set = (k, v) => chrome.storage.local.set({ [k]: v });
const minutesOf = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

async function duePhases(s) {
  const now = new Date(), wd = now.getDay();
  if (s.weekdaysOnly && (wd === 0 || wd === 6)) return [];
  const cur = now.getHours() * 60 + now.getMinutes(), t = todayStr(), ack = await get('ack', {});
  const out = [];
  if (cur >= minutesOf(s.morning) && ack.morning !== t) out.push('morning');
  if (cur >= minutesOf(s.evening) && ack.evening !== t) out.push('evening');
  return out;
}
async function acknowledge(phases) {
  if (!phases.length) return;
  const ack = await get('ack', {}), t = todayStr();
  phases.forEach((p) => (ack[p] = t));
  await set('ack', ack);
  await set('nag', null);
}
async function mine() {
  const [s, c] = await Promise.all([getSettings(), getCache()]);
  const t = todayStr();
  return { s, p: progress(listFor(c.tasks, t, t, s.me || null)), checks: checksFor(c.goals || [], c.tasks, t, s.me || null).length };
}

// ---- 트레이 아이콘 (숫자 그려서 전달) ----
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
async function tray() {
  const { s, p, checks } = await mine();
  let text, color, tip;
  if (!s.token) { text = '!'; color = '#8a919e'; tip = '오늘 할 일 — 설정 필요'; }
  else {
    const due = (await duePhases(s)).length > 0 && (p.total > 0 || checks > 0);
    text = p.left ? (p.left > 99 ? '99' : String(p.left)) : p.total ? '✓' : '0';
    color = p.overdue || due ? '#e5484d' : p.left ? '#4865e8' : '#2f9e66';
    tip = `오늘 할 일 ${p.total}개 중 ${p.done}개 완료${checks ? ` · 목표 점검 ${checks}` : ''}${due ? ' · 확인 필요' : ''}`;
  }
  const key = text + color + tip;
  if (key === lastTray) return;
  lastTray = key;
  try { await T.core.invoke('cmd_set_tray', { rgba: trayImage(text, color), w: 32, h: 32, tooltip: tip }); } catch (e) { console.error(e); }
}

// ---- 확인할 때까지 반복 ----
async function notify(title, body) {
  try {
    let ok = await T.notification.isPermissionGranted();
    if (!ok) ok = (await T.notification.requestPermission()) === 'granted';
    if (ok) T.notification.sendNotification({ title, body });
  } catch (e) { console.error(e); }
}
async function nagTick() {
  const { s, p, checks } = await mine();
  if (!s.token || !s.notify) return;
  let phases = await duePhases(s);
  const auto = phases.filter((ph) => (ph === 'morning' && p.total === 0 && !checks) || (ph === 'evening' && p.left === 0));
  await acknowledge(auto);
  phases = phases.filter((ph) => !auto.includes(ph));
  if (!phases.length) return;

  const t = todayStr(), now = Date.now();
  const ph = phases.includes('evening') ? 'evening' : 'morning';
  const sent = await get('sent', {}), key = `${t}-${ph}`;
  if (now - (sent[key] || 0) < s.nagEvery * 60_000 - 15_000) return;
  const count = (sent[key + '-n'] || 0) + 1;

  const body = ph === 'morning'
    ? `오늘 할 일 ${p.total}개${p.overdue ? ' (지연 포함)' : ''}${checks ? ` · 목표 점검 ${checks}건` : ''} — 확인해 주세요.`
    : `남은 할 일 ${p.left}개 — 완료한 건 체크하고 마감해 주세요.`;
  const title = (ph === 'morning' ? '☀️ 오늘 할 일 확인' : '🌙 오늘 마감 체크') + (count > 1 ? ` (${count}번째)` : '');
  await notify(title, body);
  await set('nag', { phase: ph, date: t });
  if (s.popWindow) T.core.invoke('cmd_nag_window');

  Object.keys(sent).forEach((k) => { if (!k.startsWith(t)) delete sent[k]; });
  sent[key] = now; sent[key + '-n'] = count;
  await set('sent', sent);
}

// ---- 자동 실행 ----
async function applyAutostart() {
  const s = await getSettings();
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
    await nagTick();
    await tray();
  } finally { busy = false; }
}

T.event.listen('tick', onTick);
chrome.runtime.onMessage.addListener(async (m) => {
  if (m.type === 'interact' || m.type === 'ack') {
    const s = await getSettings();
    await acknowledge(await duePhases(s));
    tray();
  }
  if (m.type === 'reschedule') { applyAutostart(); lastSync = 0; onTick(); }
});
chrome.storage.onChanged.addListener((ch) => { if (ch.cache || ch.settings || ch.ack) tray(); });
applyAutostart();
tray();
(async () => { if (!(await getSettings()).token) chrome.runtime.openOptionsPage(); })();
