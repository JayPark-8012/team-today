import { Notion } from './notion.js';
import { todayStr, shift } from './dates.js';

export const DEFAULT_DB = '4261cf716a7b81789881d9ef16702159';
export const DEFAULT_GOALS_DB = '4261cf716a7b8134822df54b13fb7875';
export const DEFAULT_FEED_DB = '4291cf716a7b8166bfb0faec4935b0a7';
export const DEFAULT_CHECK_DB = '42a1cf716a7b811bab57e9dc7d634f1c';
export const DEFAULTS = { token: '', db: DEFAULT_DB, goalsDb: DEFAULT_GOALS_DB, feedDb: DEFAULT_FEED_DB, checkDb: DEFAULT_CHECK_DB, showBar: true, me: '', morning: '09:30', evening: '18:00', notify: true, nagEvery: 30, weekdaysOnly: true, popWindow: true, autoStart: true };

export async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return { ...DEFAULTS, ...(settings || {}) };
}
export async function saveSettings(s) {
  await chrome.storage.local.set({ settings: s });
}
export async function getCache() {
  const { cache } = await chrome.storage.local.get('cache');
  return { tasks: [], members: [], goals: [], feed: [], checks: [], syncedAt: 0, ...(cache || {}) };
}
export async function saveCache(c) {
  await chrome.storage.local.set({ cache: { ...c, syncedAt: c.syncedAt || Date.now() } });
}
export function client(s) {
  return s.token ? new Notion(s.token, s.db, s.goalsDb, s.feedDb || DEFAULT_FEED_DB, s.checkDb || DEFAULT_CHECK_DB) : null;
}
export async function sync() {
  const s = await getSettings();
  const n = client(s);
  if (!n) throw new Error('NO_TOKEN');
  const today = todayStr();
  const old = await getCache();
  const [members, tasks, goals, feed, checks] = await Promise.all([
    n.members(), n.tasks(shift(today, -35), today), n.goals(shift(today.slice(0, 8) + '01', -31)),
    n.feed(shift(today, -3)).catch(() => []),
    n.checks().catch(() => old.checks || []),
  ]);
  const c = { tasks, members, goals, feed, checks, syncedAt: Date.now() };
  await saveCache(c);
  return c;
}
