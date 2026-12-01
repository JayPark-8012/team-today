// chrome.* 확장 API → Tauri 매핑 (확장 코드를 그대로 재사용하기 위한 계층)
(() => {
  const T = window.__TAURI__;
  const PRE = 'tt:';
  const listeners = [];
  document.documentElement.classList.add('desktop');
  const read = (k) => { try { const v = localStorage.getItem(PRE + k); return v == null ? undefined : JSON.parse(v); } catch { return undefined; } };
  const fire = (changes) => listeners.forEach((f) => { try { f(changes, 'local'); } catch (e) { console.error(e); } });
  // 다른 창(위젯/설정)에서 바뀐 값
  window.addEventListener('storage', (e) => {
    if (!e.key || !e.key.startsWith(PRE)) return;
    let v; try { v = e.newValue == null ? undefined : JSON.parse(e.newValue); } catch {}
    fire({ [e.key.slice(PRE.length)]: { newValue: v } });
  });
  const emit = (name, payload) => T?.event?.emit(name, payload);

  window.chrome = {
    storage: {
      local: {
        async get(k) {
          const o = {};
          (Array.isArray(k) ? k : [k]).forEach((x) => { const v = read(x); if (v !== undefined) o[x] = v; });
          return o;
        },
        async set(obj) {
          const ch = {};
          for (const [k, v] of Object.entries(obj)) { localStorage.setItem(PRE + k, JSON.stringify(v)); ch[k] = { newValue: v }; }
          fire(ch);
        },
      },
      onChanged: { addListener: (f) => listeners.push(f) },
    },
    runtime: {
      openOptionsPage: () => T.core.invoke('cmd_open_settings'),
      sendMessage: (m) => emit('msg', m),
      onMessage: { addListener: (f) => T.event.listen('msg', (e) => f(e.payload)) },
    },
    tabs: { create: ({ url } = {}) => (url ? T.opener.openUrl(url) : T.core.invoke('cmd_show_main')) },
  };

  // 노션 API는 앱 내부(Rust) HTTP로 호출 → CORS·서버 불필요
  const nativeFetch = window.fetch.bind(window);
  window.fetch = (u, o) => (typeof u === 'string' && u.startsWith('https://api.notion.com') ? T.http.fetch(u, o) : nativeFetch(u, o));

  // 외부 링크는 기본 브라우저로
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href^="http"]');
    if (a) { e.preventDefault(); T.opener.openUrl(a.href); }
  }, true);

})();
