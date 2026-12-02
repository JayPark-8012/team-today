// 업데이트: 켜질 때 · 30분마다 · 창을 다시 열 때 자동 확인 + 수동 확인(사이드바 / 트레이 메뉴)
const T = window.__TAURI__;
let pending = null, lastCheck = 0, checking = false;

function bar(text, btn, autoHide) {
  let el = document.getElementById('updbar');
  if (!text) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'updbar'; document.body.append(el); }
  el.innerHTML = `<span></span>${btn ? '<button type="button"></button>' : ''}<button type="button" class="x" aria-label="닫기">✕</button>`;
  el.querySelector('span').textContent = text;
  if (btn) { const b = el.querySelector('button'); b.textContent = btn; b.onclick = install; }
  el.querySelector('.x').onclick = () => el.remove();
  clearTimeout(bar.t);
  if (autoHide) bar.t = setTimeout(() => el.remove(), autoHide);
}
async function install() {
  if (!pending) return;
  bar(`v${pending.version} 설치 중… 잠시 후 자동으로 다시 켜져요`);
  try {
    await pending.downloadAndInstall();
    await T.process.relaunch();
  } catch (e) { console.error(e); bar('업데이트 실패 — 잠시 후 다시 시도해 주세요', '다시 시도'); }
}
/** manual: 사용자가 직접 눌렀을 때 (결과를 항상 보여주고, 있으면 바로 설치) */
async function check(mode) {
  if (!T?.updater || checking) return;
  checking = true; lastCheck = Date.now();
  if (mode === 'manual') bar('업데이트 확인 중…');
  try {
    const u = await T.updater.check();
    if (!u) {
      if (mode === 'manual') bar(`최신 버전이에요 (v${await version()})`, null, 2500);
      return;
    }
    pending = u;
    if (mode === 'manual' || mode === 'startup') return install();
    bar(`새 버전 v${u.version}이 있어요`, '지금 업데이트');
  } catch (e) {
    console.warn('update check', e);
    if (mode === 'manual') bar('업데이트 확인 실패 — 인터넷 연결을 확인해 주세요', null, 4000);
  } finally { checking = false; }
}
async function version() { try { return await T.app.getVersion(); } catch { return '?'; } }
window.__checkUpdate = () => check('manual');
window.__appVersion = version;

// 켜진 직후(자동 실행 등 사용자가 보고 있지 않을 때)는 바로 설치, 아니면 배너
check(performance.now() < 60_000 && !document.hasFocus() ? 'startup' : 'auto');
setInterval(() => check('auto'), 30 * 60_000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - lastCheck > 10 * 60_000) check('auto'); });
T?.event.listen('check-update', () => check('manual'));
