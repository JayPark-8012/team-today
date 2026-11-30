const API = 'https://api.notion.com/v1';
const VER = '2022-06-28';
const P = { title: '작업', assignee: '담당자', date: '기간', repeat: '반복', days: '반복요일', status: '상태', done: '완료기록', memo: '메모' };

const text = (arr) => (arr || []).map((x) => x.plain_text).join('');

export function toTask(p) {
  const pr = p.properties;
  const date = pr[P.date]?.date;
  return {
    id: p.id,
    url: p.url,
    title: text(pr[P.title]?.title) || '(제목 없음)',
    assignee: pr[P.assignee]?.select?.name || null,
    start: date?.start?.slice(0, 10) || null,
    end: date?.end?.slice(0, 10) || null,
    repeat: pr[P.repeat]?.select?.name || '없음',
    days: (pr[P.days]?.multi_select || []).map((x) => x.name),
    status: pr[P.status]?.select?.name || '진행',
    done: text(pr[P.done]?.rich_text).split(/[,\s]+/).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)),
    memo: text(pr[P.memo]?.rich_text),
    goalIds: (pr['목표']?.relation || []).map((x) => x.id),
    group: pr['그룹']?.select?.name || null,
  };
}

const G = { title: '목표', date: '기간', assignee: '담당자', status: '상태', next: '다음 할 일' };
export function toGoal(p) {
  const pr = p.properties;
  const date = pr[G.date]?.date;
  return {
    id: p.id,
    url: p.url,
    title: text(pr[G.title]?.title) || '(제목 없음)',
    start: date?.start?.slice(0, 10) || null,
    end: date?.end?.slice(0, 10) || date?.start?.slice(0, 10) || null,
    assignee: pr[G.assignee]?.select?.name || null,
    status: pr[G.status]?.select?.name || '예정',
    next: text(pr[G.next]?.rich_text),
    updated: p.last_edited_time,
  };
}
export function goalProps(g) {
  const o = {};
  const rt = (s) => (s ? [{ text: { content: s } }] : []);
  if ('title' in g) o[G.title] = { title: rt(g.title) };
  if ('start' in g) o[G.date] = { date: g.start ? { start: g.start, end: g.end || null } : null };
  if ('assignee' in g) o[G.assignee] = { select: g.assignee ? { name: g.assignee } : null };
  if ('status' in g) o[G.status] = { select: { name: g.status } };
  if ('next' in g) o[G.next] = { rich_text: rt(g.next) };
  return o;
}

export function toProps(t) {
  const o = {};
  const rt = (s) => (s ? [{ text: { content: s } }] : []);
  if ('title' in t) o[P.title] = { title: rt(t.title) };
  if ('assignee' in t) o[P.assignee] = { select: t.assignee ? { name: t.assignee } : null };
  if ('start' in t) o[P.date] = { date: t.start ? { start: t.start, end: t.end || null } : null };
  if ('repeat' in t) o[P.repeat] = { select: { name: t.repeat || '없음' } };
  if ('days' in t) o[P.days] = { multi_select: (t.days || []).map((name) => ({ name })) };
  if ('status' in t) o[P.status] = { select: { name: t.status } };
  if ('done' in t) o[P.done] = { rich_text: rt(t.done.join(',')) };
  if ('memo' in t) o[P.memo] = { rich_text: rt(t.memo) };
  if ('group' in t) o['그룹'] = { select: t.group ? { name: t.group.replace(/,/g, ' ').trim() } : null };
  if ('goalIds' in t) o['목표'] = { relation: (t.goalIds || []).map((id) => ({ id })) };
  return o;
}

export class Notion {
  constructor(token, db, goalsDb) {
    const clean = (x) => (x || '').replace(/-/g, '').match(/[0-9a-f]{32}/i)?.[0] || x;
    this.token = token;
    this.db = clean(db);
    this.gdb = clean(goalsDb);
  }
  async req(path, method = 'GET', body) {
    const r = await fetch(API + path, {
      method,
      headers: { Authorization: `Bearer ${this.token}`, 'Notion-Version': VER, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) {
      let msg = '';
      try { msg = (await r.json()).message; } catch {}
      throw new Error(`Notion ${r.status}: ${msg}`);
    }
    return r.json();
  }
  async schema() {
    return this.req(`/databases/${this.db}`);
  }
  async members() {
    const d = await this.schema();
    return (d.properties[P.assignee]?.select?.options || []).map((o) => o.name);
  }
  async addMember(name) {
    const d = await this.schema();
    const opts = d.properties[P.assignee].select.options.map(({ name, color }) => ({ name, color }));
    if (!opts.some((o) => o.name === name)) opts.push({ name });
    await this.req(`/databases/${this.db}`, 'PATCH', { properties: { [P.assignee]: { select: { options: opts } } } });
  }
  async tasks(since, today) {
    const filter = {
      or: [
        { property: P.status, select: { does_not_equal: '완료' } },
        { property: P.date, date: { on_or_after: since } },
        { property: P.done, rich_text: { contains: today } },
        { property: '목표', relation: { is_not_empty: true } },
      ],
    };
    return this.queryAll(this.db, filter, toTask);
  }
  async queryAll(db, filter, map) {
    const out = [];
    let cursor;
    do {
      const r = await this.req(`/databases/${db}/query`, 'POST', { filter, page_size: 100, start_cursor: cursor });
      out.push(...r.results.map(map));
      cursor = r.has_more ? r.next_cursor : undefined;
    } while (cursor);
    return out;
  }
  async goals(since) {
    if (!this.gdb) return [];
    const filter = { or: [{ property: G.status, select: { does_not_equal: '완료' } }, { property: G.date, date: { on_or_after: since } }] };
    return this.queryAll(this.gdb, filter, toGoal);
  }
  async createGoal(g) {
    return toGoal(await this.req('/pages', 'POST', { parent: { database_id: this.gdb }, properties: goalProps({ status: '예정', ...g }) }));
  }
  async updateGoal(id, patch) {
    return toGoal(await this.req(`/pages/${id}`, 'PATCH', { properties: goalProps(patch) }));
  }
  async create(t) {
    return toTask(await this.req('/pages', 'POST', { parent: { database_id: this.db }, properties: toProps({ status: '진행', ...t }) }));
  }
  async update(id, patch) {
    return toTask(await this.req(`/pages/${id}`, 'PATCH', { properties: toProps(patch) }));
  }
  async archive(id) {
    await this.req(`/pages/${id}`, 'PATCH', { archived: true });
  }
}
