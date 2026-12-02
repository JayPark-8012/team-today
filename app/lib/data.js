// 모든 창이 공유하는 데이터 계층: 캐시 → 즉시 표시, 변경은 낙관적 반영 후 노션 저장
import { getSettings, saveSettings, getCache, saveCache, client, sync } from './store.js';
import { todayStr } from './dates.js';

export const D = { settings: null, tasks: [], goals: [], members: [], feed: [], checks: [], syncedAt: 0, syncing: false, error: null, ack: {} };
const subs = new Set();
export const onChange = (f) => subs.add(f);
const emit = () => subs.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
const api = () => client(D.settings);
const persist = () => saveCache({ tasks: D.tasks, goals: D.goals, members: D.members, feed: D.feed, checks: D.checks, syncedAt: D.syncedAt });

export async function init() {
  D.settings = await getSettings();
  Object.assign(D, await getCache());
  D.ack = (await chrome.storage.local.get('ack')).ack || {};
  chrome.storage.onChanged.addListener((ch) => {
    if (ch.settings) getSettings().then((s) => { D.settings = s; emit(); });
    if (ch.cache?.newValue && !D.syncing) { Object.assign(D, ch.cache.newValue); emit(); }
    if (ch.ack) { D.ack = ch.ack.newValue || {}; emit(); }
  });
  emit();
}
export async function refresh() {
  if (D.syncing || !D.settings?.token) return;
  D.syncing = true; emit();
  try { Object.assign(D, await sync()); D.error = null; }
  catch (e) { D.error = e.message === 'NO_TOKEN' ? null : e.message; }
  D.syncing = false; emit();
}

let toastFn = () => {};
export const setToast = (f) => (toastFn = f);
const fail = (what, e) => { console.error(e); toastFn(`${what} 실패 — ${e.message}`); };

async function optimistic(list, id, patch, call) {
  const i = D[list].findIndex((x) => x.id === id);
  if (i < 0) return;
  const prev = D[list][i];
  D[list][i] = { ...prev, ...patch };
  emit(); persist();
  try {
    const saved = await call();
    const j = D[list].findIndex((x) => x.id === id);
    if (j >= 0) D[list][j] = saved;
    persist(); emit();
  } catch (e) {
    const j = D[list].findIndex((x) => x.id === id);
    if (j >= 0) D[list][j] = prev;
    emit(); persist(); fail('저장', e);
  }
}
export const patchTask = (id, patch) => optimistic('tasks', id, patch, () => api().update(id, patch));
export const patchCheck = (id, patch) => optimistic('checks', id, { ...patch, updated: new Date().toISOString() }, () => api().updateCheck(id, patch));
export async function createCheck(c) {
  const tmp = { id: 'tmpc' + Date.now() + Math.random(), url: '', kind: '항목', status: '미확인', title: '', order: 9999, due: null, project: null, ...c };
  ['code', 'pass', 'how', 'ch', 'memo', 'ev', 'report', 'by', 'confirm', 'reject', 'ctoJudge', 'ctoWhy', 'left', 'size', 'need', 'goal', 'group', 'boss', 'risk'].forEach((k) => (tmp[k] ??= ''));
  D.checks.push(tmp); emit();
  try {
    const real = await api().createCheck(c);
    D.checks = D.checks.map((x) => (x.id === tmp.id ? real : x));
    persist(); emit();
    return real;
  } catch (e) { D.checks = D.checks.filter((x) => x.id !== tmp.id); emit(); fail('추가', e); return null; }
}
/** 여러 개를 순서대로 (노션 초당 3건 제한) */
export async function bulk(ops, onStep) {
  let i = 0, bad = 0;
  for (const op of ops) {
    try {
      if (op.op === 'create') { const r = await api().createCheck(op.data); D.checks.push(r); }
      if (op.op === 'update') { const r = await api().updateCheck(op.target.id, op.patch); D.checks = D.checks.map((x) => (x.id === r.id ? r : x)); }
    } catch (e) { bad++; console.error(e); }
    onStep?.(++i, ops.length);
    await new Promise((r) => setTimeout(r, 340));
  }
  persist(); emit();
  return bad;
}
export const patchProject = (id, patch) => optimistic('goals', id, { ...patch, updated: new Date().toISOString() }, () => api().updateGoal(id, patch));

async function ensureMember(name) {
  if (name && !D.members.includes(name)) { await api().addMember(name); D.members.push(name); }
}
export async function createTask(t) {
  const tmp = { id: 'tmp' + Date.now() + Math.random(), url: '', status: '진행', done: [], memo: '', goalIds: [], repeat: '없음', days: [], start: null, end: null, ...t };
  D.tasks.push(tmp); emit();
  try {
    await ensureMember(t.assignee);
    const real = await api().create(t);
    D.tasks = D.tasks.map((x) => (x.id === tmp.id ? real : x));
    persist(); emit();
    return real;
  } catch (e) { D.tasks = D.tasks.filter((x) => x.id !== tmp.id); emit(); fail('추가', e); return null; }
}
export async function createProject(p) {
  const tmp = { id: 'tmpg' + Date.now(), url: '', status: '진행', next: '', start: null, end: null, assignee: null, updated: new Date().toISOString(), ...p };
  D.goals.push(tmp); emit();
  try {
    const real = await api().createGoal({ status: '진행', ...p });
    D.goals = D.goals.map((x) => (x.id === tmp.id ? real : x));
    // 임시 id로 연결된 작업이 있으면 실제 id로
    D.tasks.forEach((t) => { if (t.goalIds?.includes(tmp.id)) t.goalIds = t.goalIds.map((g) => (g === tmp.id ? real.id : g)); });
    persist(); emit();
    return real;
  } catch (e) { D.goals = D.goals.filter((x) => x.id !== tmp.id); emit(); fail('프로젝트 추가', e); return null; }
}
export async function archive(list, id) {
  const prev = D[list];
  D[list] = D[list].filter((x) => x.id !== id); emit(); persist();
  try { await api().archive(id); toastFn('삭제했어요 · 노션 휴지통에서 복구할 수 있어요'); }
  catch (e) { D[list] = prev; emit(); fail('삭제', e); }
}
export async function addFeed(f) {
  const tmp = { id: 'tmpf' + Date.now(), created: new Date().toISOString(), ...f };
  D.feed.push(tmp); emit(); persist();
  try {
    const real = await api().createFeed(f);
    D.feed = D.feed.map((x) => (x.id === tmp.id ? real : x)); persist(); emit();
  } catch (e) { fail('팀 기록', e); }
}

// ---- 하루 상태 (아침 계획 / 저녁 마무리) ----
export async function getAck() { return (await chrome.storage.local.get('ack')).ack || {}; }
export async function setAck(phase) {
  const ack = await getAck();
  ack[phase] = todayStr();
  await chrome.storage.local.set({ ack });
}
export const didToday = (kind) =>
  (kind === '계획' ? D.ack.morning : D.ack.evening) === todayStr() ||
  D.feed.some((f) => f.kind === kind && f.who === D.settings?.me && f.date === todayStr());
export async function setMe(name) {
  D.settings = { ...D.settings, me: name };
  await saveSettings(D.settings);
  emit();
}
export { saveSettings };
