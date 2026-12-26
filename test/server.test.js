const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { flatten, properties, tools } = require('../notion');
const { createServer } = require('../server');

const ID = 'a'.repeat(32);

test('свойства Notion превращаются в плоскую строку и обратно', () => {
  const row = flatten({ id: ID, created_time: 'c', properties: {
    'Имя': { type: 'title', title: [{ plain_text: 'Задача' }] },
    'Выполнено': { type: 'checkbox', checkbox: false },
    'Дата': { type: 'date', date: { start: '2026-01-02', end: null } },
    'Проекты': { type: 'relation', relation: [{ id: ID }] },
    'Статус': { type: 'select', select: null },
  } });
  assert.equal(row['Имя'], 'Задача');
  assert.equal(row['Выполнено'], '__NO__');
  assert.equal(row['date:Дата:start'], '2026-01-02');
  assert.equal(row['Статус'], undefined);

  const back = properties(
    { 'Имя': 'Задача', 'Выполнено': '__YES__', 'date:Дата:start': null, 'Проекты': row['Проекты'] },
    { 'Имя': { type: 'title' }, 'Выполнено': { type: 'checkbox' }, 'Проекты': { type: 'relation' } },
  );
  assert.deepEqual(back, {
    'Имя': { title: [{ text: { content: 'Задача' } }] },
    'Выполнено': { checkbox: true },
    'Дата': { date: null },
    'Проекты': { relation: [{ id: ID }] },
  });
});

test('создание по шаблону с иконкой уходит в формате API', async t => {
  process.env.NOTION_TOKEN = 'test';
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    sent.push([init.method, url, init.body && JSON.parse(init.body)]);
    return Response.json(init.method === 'GET' ? { properties: { 'Имя': { type: 'title' } } } : { id: ID });
  });
  await tools['notion-create-pages']({
    parent: { data_source_id: '1f641d3d-1606-80c4-bda3-000bb46b2d26' },
    pages: [{ properties: { 'Имя': 'x' }, icon: 'icons/checkmark_orange', template_id: 't' }],
  });
  const body = sent.at(-1)[2];
  assert.deepEqual(body.icon, { type: 'icon', icon: { name: 'checkmark', color: 'orange' } });
  assert.deepEqual(body.template, { type: 'template_id', template_id: 't' });
});

test('чужой Host, чужой тип запроса и неверный пароль отклоняются', async () => {
  const get = (server, path, options = {}) => new Promise(resolve => {
    http.request({ port: server.address().port, path, ...options }, res => { res.resume(); resolve(res.statusCode); }).end();
  });
  const open = createServer().listen(0, '127.0.0.1');
  const closed = createServer({ password: 'секрет', local: false }).listen(0, '127.0.0.1');
  await Promise.all([open, closed].map(s => new Promise(r => s.on('listening', r))));
  assert.equal(await get(open, '/'), 200);
  assert.equal(await get(open, '/', { headers: { host: 'evil.example' } }), 403);
  assert.equal(await get(open, '/api/notion-fetch', { method: 'POST', headers: { 'content-type': 'text/plain' } }), 404);
  assert.equal(await get(open, '/..%2Fserver.js'), 404);
  assert.equal(await get(closed, '/'), 401);
  assert.equal(await get(closed, '/', { headers: { authorization: 'Basic ' + Buffer.from('me:секрет').toString('base64') } }), 200);
  open.close(); closed.close();
});
