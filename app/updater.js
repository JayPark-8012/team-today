// 자동 업데이트: 켜질 때 + 3시간마다 확인 → 새 버전이 있으면 배너, 앱 시작 직후면 바로 설치
const T = window.__TAURI__;
let pending = null;

function bar(text, btn) {
  let el = document.getElementById('updbar');
  if (!text) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'updbar'; document.body.prepend(el); }
  el.innerHTML = `<span></span>${btn ? '<button type="button"></button>' : ''}`;
  el.querySelector('span').textContent = text;
  if (btn) { el.querySelector('button').textContent = btn; el.querySelector('button').onclick = install; }
}
async function install() {
  if (!pending) return;
  bar(`v${pending.version} 업데이트 설치 중… 잠시 후 자동으로 다시 켜져요`);
  try {
    await pending.downloadAndInstall();
    await T.process.relaunch();
  } catch (e) { bar('업데이트 실패 — 나중에 다시 시도해요', '다시 시도'); console.error(e); }
}
async function check(auto) {
  if (!T?.updater) return;
  try {
    const u = await T.updater.check();
    if (!u) return;
    pending = u;
    if (auto) return install(); // 켜진 직후(작업 중 아님)에는 바로 설치
    bar(`새 버전 v${u.version}이 있어요`, '지금 업데이트');
    T.event.emit('msg', { type: 'update', version: u.version });
  } catch (e) { console.warn('update check', e); }
}
check(performance.now() < 60_000 && !document.hasFocus());
setInterval(() => check(false), 3 * 60 * 60_000);
