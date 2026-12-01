import { getSettings, saveSettings } from './lib/store.js';
import { Notion } from './lib/notion.js';
const $ = (id) => document.getElementById(id);
const msg = (t, ok = true) => { $('msg').textContent = t; $('msg').style.color = ok ? 'var(--green)' : 'var(--red)'; };
let s;
function fillMembers(list, cur) {
  $('me').innerHTML = '<option value="">(선택)</option>' + list.map((m) => `<option ${m === cur ? 'selected' : ''}>${m}</option>`).join('');
}
async function test() {
  try {
    const n = new Notion($('token').value.trim(), $('db').value.trim());
    const m = await n.members();
    fillMembers(m, $('me').value || s.me);
    msg(`연결 성공 · 팀원 ${m.length}명`);
    return n;
  } catch (e) { msg('연결 실패: ' + e.message + ' (통합이 페이지에 연결됐는지 확인)', false); }
}
(async () => {
  s = await getSettings();
  $('token').value = s.token; $('db').value = s.db; $('goalsDb').value = s.goalsDb; $('morning').value = s.morning; $('evening').value = s.evening; $('notify').value = s.notify ? '1' : '0'; $('nagEvery').value = String(s.nagEvery); $('weekdaysOnly').value = s.weekdaysOnly ? '1' : '0'; $('popWindow').value = s.popWindow ? '1' : '0'; $('autoStart').value = s.autoStart ? '1' : '0'; $('showBar').value = s.showBar === false ? '0' : '1';
  fillMembers(s.me ? [s.me] : [], s.me);
  if (s.token) test();
})();
$('test').onclick = test;
$('addm').onclick = async () => {
  const name = $('newm').value.trim(); if (!name) return;
  const n = await test(); if (!n) return;
  try { await n.addMember(name); $('newm').value = ''; await test(); msg(`${name} 추가됨`); } catch (e) { msg(e.message, false); }
};
$('save').onclick = async () => {
  s = { ...s, token: $('token').value.trim(), db: $('db').value.trim(), goalsDb: $('goalsDb').value.trim(), me: $('me').value, morning: $('morning').value || '09:30', evening: $('evening').value || '18:00', notify: $('notify').value === '1', nagEvery: +$('nagEvery').value, weekdaysOnly: $('weekdaysOnly').value === '1', popWindow: $('popWindow').value === '1', autoStart: $('autoStart').value === '1', showBar: $('showBar').value === '1' };
  await saveSettings(s);
  chrome.runtime.sendMessage({ type: 'reschedule' });
  msg('저장됨');
};
