// Пять «инструментов», которые вызывает интерфейс, поверх REST API Notion.
const fs = require('node:fs');
const path = require('node:path');

// id баз и видов уже записаны в интерфейсе, берём их оттуда, чтобы не держать вторую копию
const html = fs.readFileSync(path.join(__dirname, 'public/index.html'), 'utf8');
const literal = name => Function('return ' + html.match(new RegExp(`^const ${name}=(\\{.*\\});`, 'm'))[1])();
const SRC = literal('SRC');
const VIEW = literal('VIEW');

// шаблоны страниц тоже из интерфейса: созданное помощником выглядит как обычное
const template = key => html.match(new RegExp(`^\\s*${key}:\\['[^']*','([0-9a-f-]{36})'\\]`, 'm'))?.[1];
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
const hex = v => {
  const id = String(v || '').replace(/[?#].*/, '').replace(/-/g, '').slice(-32);
  if (!/^[0-9a-f]{32}$/i.test(id)) throw fail(400, 'bad_request', 'неверный id страницы');
  return id;
};
const pageUrl = id => 'https://app.notion.com/p/' + id.replace(/-/g, '');

async function api(method, url, body, tries = 0) {
  const token = process.env.NOTION_TOKEN;
  if (!token) throw fail(401, 'needs_reauth', 'нет NOTION_TOKEN');
  const r = await fetch('https://api.notion.com/v1' + url, {
    method,
    headers: { authorization: 'Bearer ' + token, 'notion-version': '2026-03-11', 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  if (r.status === 429 && tries < 4) {
    await new Promise(done => setTimeout(done, 1000 * (Number(r.headers.get('retry-after')) || 1)));
    return api(method, url, body, tries + 1);
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw fail(r.status, r.status === 401 ? 'needs_reauth' : r.status === 429 ? 'rate_limited' : data.code, data.message || 'HTTP ' + r.status);
  return data;
}

/* свойства: формат Notion <-> плоские строки, которые понимает интерфейс */
const text = a => (a || []).map(t => t.plain_text).join('');

function flatten(page) {
  const row = { url: pageUrl(page.id), createdTime: page.created_time };
  for (const [name, p] of Object.entries(page.properties)) {
    let v = p[p.type];
    if (p.type === 'formula') v = v?.[v.type]; else if (p.type === 'rollup') v = v?.[v.type];
    if (p.type === 'date' || v?.start) {
      if (v) Object.assign(row, { [`date:${name}:start`]: v.start, [`date:${name}:end`]: v.end });
      continue;
    }
    if (p.type === 'title' || p.type === 'rich_text') v = text(v);
    else if (p.type === 'select' || p.type === 'status') v = v?.name;
    else if (p.type === 'multi_select' || p.type === 'people' || p.type === 'files') v = JSON.stringify(v.map(x => x.name));
    else if (p.type === 'relation') v = JSON.stringify(v.map(x => pageUrl(x.id)));
    if (typeof v === 'boolean') v = v ? '__YES__' : '__NO__';
    if (v !== null && v !== undefined && v !== '') row[name] = v;
  }
  return row;
}

const list = v => Array.isArray(v) ? v : String(v ?? '').startsWith('[') ? JSON.parse(v) : v ? [v] : [];
const chunks = s => (String(s ?? '').match(/[\s\S]{1,2000}/g) || []).map(content => ({ text: { content } }));

function properties(flat, schema) {
  const out = {};
  for (const [key, v] of Object.entries(flat)) {
    const date = key.match(/^date:(.+):(start|end|is_datetime)$/);
    if (date) {
      if (date[2] === 'start') out[date[1]] = { date: v ? { start: v, end: flat[`date:${date[1]}:end`] || null } : null };
      continue;
    }
    const type = schema[key]?.type;
    if (type === 'title' || type === 'rich_text') out[key] = { [type]: chunks(v) };
    else if (type === 'number') out[key] = { number: v === '' || v === null ? null : Number(v) };
    else if (type === 'select' || type === 'status') out[key] = { [type]: v ? { name: v } : null };
    else if (type === 'multi_select') out[key] = { multi_select: list(v).map(name => ({ name })) };
    else if (type === 'checkbox') out[key] = { checkbox: v === '__YES__' || v === true };
    else if (type === 'relation') out[key] = { relation: list(v).map(u => ({ id: hex(u) })) };
    else if (type === 'url' || type === 'email' || type === 'phone_number') out[key] = { [type]: v || null };
    else throw fail(400, 'bad_request', `свойство «${key}» нельзя записать`);
  }
  return out;
}

const schemas = new Map();
async function schema(source) {
  if (!schemas.has(source)) schemas.set(source, (await api('GET', '/data_sources/' + source)).properties);
  return schemas.get(source);
}

const icon = v => {
  const m = String(v || '').match(/^icons\/(.+)_([a-z]+)$/);
  return m ? { type: 'icon', icon: { name: m[1], color: m[2] } } : undefined;
};
const source = id => {
  if (!Object.values(SRC).includes(id)) throw fail(400, 'bad_request', 'неизвестная база');
  return id;
};

const tools = {
  async 'notion-query-data-sources'({ data }) {
    const view = String(data?.view_url).split('/p/')[1];
    const key = Object.keys(VIEW).find(k => VIEW[k] === view);
    if (!key) throw fail(400, 'bad_request', 'неизвестная база');
    const r = await api('POST', `/data_sources/${source(SRC[key])}/query`, {
      page_size: 100,
      start_cursor: data.start_cursor,
      sorts: [{ timestamp: 'created_time', direction: 'descending' }],
    });
    return { results: r.results.map(flatten), has_more: r.has_more, next_cursor: r.next_cursor };
  },

  async 'notion-create-pages'({ parent, pages }) {
    const id = source(parent?.data_source_id);
    const cols = await schema(id);
    const created = [];
    for (const p of pages) {
      const page = await api('POST', '/pages', {
        parent: { type: 'data_source_id', data_source_id: id },
        properties: properties(p.properties, cols),
        icon: icon(p.icon),
        ...(p.template_id && { template: { type: 'template_id', template_id: p.template_id } }),
        ...(p.content && { markdown: p.content, markdown_version: 'v2' }),
      });
      created.push({ id: page.id, url: pageUrl(page.id) });
    }
    return { pages: created };
  },

  async 'notion-update-page'(input) {
    const id = hex(input.page_id);
    if (input.command === 'update_properties') {
      const page = await api('GET', '/pages/' + id);
      const cols = await schema(page.parent.data_source_id);
      await api('PATCH', '/pages/' + id, { properties: properties(input.properties, cols) });
    } else if (input.command === 'update_content') {
      await api('PATCH', `/pages/${id}/markdown`, { type: 'update_content', update_content: { content_updates: input.content_updates }, markdown_version: 'v2' });
    } else if (input.command === 'insert_content') {
      await api('PATCH', `/pages/${id}/markdown`, { type: 'insert_content', insert_content: { content: input.content }, markdown_version: 'v2' });
    } else throw fail(400, 'bad_request', 'неизвестная команда');
    return { page_id: id };
  },

  async 'notion-fetch'({ id }) {
    const r = await api('GET', `/pages/${hex(id)}/markdown?markdown_version=v2`);
    const md = r.markdown.replace(/\n+$/, '');
    return { text: md ? `<page>\n<content>\n${md}\n</content>\n</page>` : '<page>\n<blank-page></blank-page>\n</page>', truncated: r.truncated };
  },

  async 'notion-delete-pages'({ page_ids }) {
    for (const id of page_ids) await api('PATCH', '/pages/' + hex(id), { in_trash: true });
    return { deleted: page_ids.length };
  },
};

// файл прикрепляется в два шага: загрузка в Notion, затем блок на странице
async function upload(page, { name, type, data }) {
  const { id } = await api('POST', '/file_uploads', { filename: name, content_type: type });
  const form = new FormData();
  form.append('file', new Blob([data], { type }), name);
  const r = await fetch(`https://api.notion.com/v1/file_uploads/${id}/send`, {
    method: 'POST', body: form,
    headers: { authorization: 'Bearer ' + process.env.NOTION_TOKEN, 'notion-version': '2026-03-11' },
  });
  if (!r.ok) throw fail(r.status, 'upload', (await r.json().catch(() => ({}))).message || 'HTTP ' + r.status);
  const kind = type.startsWith('image/') ? 'image' : type === 'application/pdf' ? 'pdf' : 'file';
  await api('PATCH', `/blocks/${hex(page)}/children`, { children: [{ type: kind, [kind]: { type: 'file_upload', file_upload: { id } } }] });
}

module.exports = { tools, flatten, properties, upload, SRC, template };
