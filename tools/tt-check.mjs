#!/usr/bin/env node
// tt-check — 팀 투데이 체크리스트(노션)에 진행 상황을 올리는 명령. Claude Code·사람 모두 사용.
// 완료(컨펌)는 사람만: 이 명령은 '컨펌 요청'까지만 올립니다.
//
//   node tt-check.mjs list [--status 미확인] [--who tablet] [--mine]
//   node tt-check.mjs show A02
//   node tt-check.mjs start A02 [--note "시작"]
//   node tt-check.mjs request A02 --note "DO 좌석 무음 설치 성공" --evidence "https://… 또는 파일 위치"
//   node tt-check.mjs block A02 --note "서명 키 없음 — 제이 확인 필요"
//   node tt-check.mjs note A02 --note "중간 보고"
//
// 환경 변수: TT_NOTION_TOKEN (필수, 앱 설정의 노션 토큰) · TT_BY (요청자 이름, 예: "Claude Code · tablet")
//           TT_PROJECT (프로젝트 이름 일부, 같은 ID가 여러 프로젝트에 있을 때)
const DB = process.env.TT_CHECK_DB || '42a1cf716a7b811bab57e9dc7d634f1c';
const GOALS_DB = '4261cf716a7b8134822df54b13fb7875';
const TOKEN = process.env.TT_NOTION_TOKEN || process.env.NOTION_TOKEN;
const BY = process.env.TT_BY || 'Claude Code';

const args = process.argv.slice(2);
const cmd = args[0];
const opt = (k) => { const i = args.indexOf('--' + k); return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true) : null; };
const pos = args.filter((a, i) => i > 0 && !a.startsWith('--') && !(args[i - 1] || '').startsWith('--'));
const die = (m) => { console.error('✗ ' + m); process.exit(1); };
if (!cmd || cmd === 'help' || cmd === '-h') { console.log(require_help()); process.exit(0); }
if (!TOKEN) die('TT_NOTION_TOKEN 환경 변수가 없어요 (팀 투데이 설정의 노션 토큰).');
if (['done', 'complete', 'confirm', '완료', '컨펌'].includes(cmd)) die('완료(컨펌)는 책임자가 앱에서 직접 해요. 대신: tt-check request <ID> --note … --evidence …');

async function api(path, method = 'GET', body) {
  const r = await fetch('https://api.notion.com/v1' + path, { method, headers: { Authorization: `Bearer ${TOKEN}`, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json();
  if (!r.ok) die(`노션 ${r.status}: ${j.message}`);
  return j;
}
const txt = (a) => (a || []).map((x) => x.plain_text).join('');
const rt = (s) => (s ? [{ text: { content: String(s).slice(0, 1900) } }] : []);
const sel = (p, k) => p.properties[k]?.select?.name || '';
const rd = (p, k) => txt(p.properties[k]?.rich_text);
const today = () => { const d = new Date(), z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
const view = (p) => ({ page: p.id, id: rd(p, 'ID'), title: txt(p.properties['항목'].title), status: sel(p, '상태') || '미확인', goal: sel(p, '목표'), group: sel(p, '그룹'),
  who: rd(p, '담당'), boss: sel(p, '책임자'), due: p.properties['마감']?.date?.start || '', pass: rd(p, '통과 기준'), how: rd(p, '확인 방법'), memo: rd(p, '메모'),
  report: rd(p, '보고'), evidence: rd(p, '증거'), reject: rd(p, '반려 사유'), left: rd(p, '남은 것'), project: (p.properties['프로젝트']?.relation || [])[0]?.id || '' });

async function query(filter) {
  const out = []; let cursor;
  do { const r = await api(`/databases/${DB}/query`, 'POST', { filter, page_size: 100, start_cursor: cursor }); out.push(...r.results); cursor = r.has_more ? r.next_cursor : undefined; } while (cursor);
  return out;
}
async function projectFilter(pages) {
  const want = process.env.TT_PROJECT || opt('project');
  if (!want || want === true) return pages;
  const ids = new Set();
  for (const pid of new Set(pages.map((p) => view(p).project))) {
    if (!pid) continue;
    const g = await api(`/pages/${pid}`);
    if (txt(g.properties['목표']?.title).includes(want)) ids.add(pid);
  }
  return pages.filter((p) => ids.has(view(p).project));
}
async function find(code) {
  if (!code) die('항목 ID를 적어주세요 (예: A02)');
  let ps = await query({ and: [{ property: 'ID', rich_text: { equals: code.toUpperCase() } }, { property: '종류', select: { equals: '항목' } }] });
  ps = await projectFilter(ps);
  if (!ps.length) die(`${code} 항목이 없어요`);
  if (ps.length > 1) die(`${code} 가 여러 프로젝트에 있어요. TT_PROJECT=프로젝트이름 으로 좁혀주세요.`);
  return ps[0];
}
const stamp = () => { const d = new Date(), z = (n) => String(n).padStart(2, '0'); return `${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`; };
async function patch(p, props, msg) {
  await api(`/pages/${p.id}`, 'PATCH', { properties: props });
  console.log('✓ ' + msg);
}
const note = () => { const n = opt('note'); return n === true ? '' : n || ''; };
const addReport = (p, line) => { const old = rd(p, '보고'); return { rich_text: rt(old ? `${old}\n${line}` : line) }; };

(async () => {
  if (cmd === 'list') {
    const f = [{ property: '종류', select: { equals: '항목' } }];
    const s = opt('status'); if (s && s !== true) f.push({ property: '상태', select: { equals: s } });
    let ps = await projectFilter(await query({ and: f }));
    let xs = ps.map(view);
    const who = opt('who'); if (who && who !== true) xs = xs.filter((x) => x.who.toLowerCase().includes(who.toLowerCase()));
    if (opt('open')) xs = xs.filter((x) => !['완료', '보류'].includes(x.status));
    xs.sort((a, b) => a.id.localeCompare(b.id));
    for (const x of xs) console.log(`${x.id.padEnd(4)} ${x.status.padEnd(5)} ${x.due ? x.due.slice(5) : '     '}  ${x.title}  [${x.who}]`);
    console.log(`— ${xs.length}개`);
  } else if (cmd === 'show') {
    const x = view(await find(pos[0]));
    console.log(Object.entries({ ID: x.id, 항목: x.title, 상태: x.status, 목표: x.goal, 그룹: x.group, 담당: x.who, 책임자: x.boss, 마감: x.due, '통과 기준': x.pass, '확인 방법': x.how, 메모: x.memo, '남은 것': x.left, 보고: x.report, 증거: x.evidence, '반려 사유': x.reject })
      .filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n'));
  } else if (cmd === 'start') {
    const p = await find(pos[0]);
    await patch(p, { '상태': { select: { name: '진행 중' } }, ...(note() ? { '보고': addReport(p, `[${stamp()} ${BY}] ${note()}`) } : {}) }, `${pos[0]} → 진행 중`);
  } else if (cmd === 'request') {
    const p = await find(pos[0]), n = note(), ev = opt('evidence');
    if (!n) die('--note 로 무엇을 했는지 한두 줄 적어주세요 (통과 기준 기준으로)');
    if (!ev || ev === true) console.warn('! --evidence 가 없어요. 증거가 없으면 반려될 수 있어요.');
    await patch(p, {
      '상태': { select: { name: '컨펌 요청' } }, '요청자': { rich_text: rt(BY) }, '요청일': { date: { start: today() } },
      '보고': addReport(p, `[${stamp()} ${BY}] ${n}`), ...(ev && ev !== true ? { '증거': { rich_text: rt(ev) } } : {}), '반려 사유': { rich_text: [] },
    }, `${pos[0]} → 컨펌 요청 (책임자 ${sel(p, '책임자') || '-'}님이 앱에서 확인해요)`);
  } else if (cmd === 'block') {
    const p = await find(pos[0]);
    if (!note()) die('--note 로 무엇 때문에 막혔는지 적어주세요');
    await patch(p, { '상태': { select: { name: '막힘' } }, '보고': addReport(p, `[${stamp()} ${BY}] 막힘: ${note()}`) }, `${pos[0]} → 막힘`);
  } else if (cmd === 'note') {
    const p = await find(pos[0]);
    if (!note()) die('--note 가 필요해요');
    await patch(p, { '보고': addReport(p, `[${stamp()} ${BY}] ${note()}`) }, `${pos[0]} 보고 추가`);
  } else die(`모르는 명령: ${cmd} (list · show · start · request · block · note)`);
})().catch((e) => die(e.message));

function require_help() {
  return `tt-check — 팀 투데이 체크리스트
  list [--status 미확인|진행 중|컨펌 요청|막힘] [--who tablet] [--open]
  show <ID>
  start <ID> [--note "…"]
  request <ID> --note "무엇을 했는지" --evidence "링크/파일 위치"   ← 완료 대신 컨펌 요청
  block <ID> --note "막힌 이유"
  note <ID> --note "중간 보고"
환경 변수: TT_NOTION_TOKEN (필수) · TT_BY="Claude Code · tablet" · TT_PROJECT="스테디아이"`;
}
