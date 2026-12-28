const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { tools } = require('../obsidian');
const { createServer } = require('../server');

test('хранилище: чтение, запись, конфликт и выход за папку', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-'));
  process.env.OBSIDIAN_VAULT = dir;
  const { mtime } = await tools['obs-create']({ path: 'a/b.md', text: 'раз' });
  assert.deepStrictEqual((await tools['obs-load']()).files.map(f => [f.path, f.text]), [['a/b.md', 'раз']]);
  await assert.rejects(tools['obs-create']({ path: 'a/b.md', text: '' }), { code: 'conflict' });
  await assert.rejects(tools['obs-write']({ path: 'a/b.md', text: 'два', mtime: mtime - 1 }), { code: 'conflict' });
  await tools['obs-write']({ path: 'a/b.md', text: 'два', mtime });
  assert.strictEqual(fs.readFileSync(path.join(dir, 'a/b.md'), 'utf8'), 'два');
  for (const bad of ['../x.md', '/etc/x.md', '.git/x.md', '.obsidian/x.md', 'a.txt'])
    await assert.rejects(tools['obs-write']({ path: bad, text: '', mtime: null }), { code: 'bad_request' });
});

test('сервер в сети не отдаёт хранилище', async () => {
  const server = createServer({ password: 'p', local: false }).listen(0);
  const r = await fetch(`http://127.0.0.1:${server.address().port}/api/obs-load`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Basic ' + Buffer.from('a:p').toString('base64') }, body: '{}' });
  assert.strictEqual(r.status, 404);
  server.close();
});

test('разбор заметки: свойства и изменённые строки не портят остальное', () => {
  const src = fs.readFileSync(path.join(__dirname, '../public/obsidian.js'), 'utf8');
  const V = {};
  const { front, pack, items, setList, toBlocksMd, fromBlocksMd, merge } = new Function('V',
    src.slice(src.indexOf('/* разбор Markdown */'), src.indexOf('/* конец разбора */')) + 'return{front,pack,items,setList,toBlocksMd,fromBlocksMd,merge}')(V);
  V.n = '---\ntags:\n  - a\nup: "[[Б|в]]"\n---\nтекст\n';
  const [props, body] = front('n');
  assert.strictEqual(pack(props, body), V.n);
  setList(props[0], [...items(props[0]), 'b']);
  assert.strictEqual(pack(props, body), '---\ntags:\n  - a\n  - b\nup: "[[Б|в]]"\n---\nтекст\n');
  const md = 'см. [[Заметка (1)|тут]] и [[x_y]]\n> [!note] Т\n> a\n>\n> b\n```\n[[код]] \\* \n```';
  assert.strictEqual(fromBlocksMd(toBlocksMd(md).replace(/\n$/, '')), md);
  assert.strictEqual(merge('a\nb\nc', 'a\\*\nb\nc\\*', 'a\nB\nc'), 'a\\*\nB\nc\\*');
});
