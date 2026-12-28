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

test('синхронизация: commit по шаблону и отправка (временный репозиторий)', async () => {
  const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'vault-'));
  const git = (...a) => require('node:child_process').execFileSync('git', a, { encoding: 'utf8', stdio: 'pipe' });
  const bare = tmp(), dir = process.env.OBSIDIAN_VAULT = tmp();
  git('init', '--bare', '-b', 'main', bare);
  git('clone', bare, dir);
  for (const [k, v] of [['user.name', 't'], ['user.email', 't@example.com'], ['commit.gpgsign', 'false']]) git('-C', dir, 'config', k, v);
  fs.writeFileSync(path.join(dir, 'a.md'), 'a');
  git('-C', dir, 'add', '-A'); git('-C', dir, 'commit', '-m', 'first'); git('-C', dir, 'push', '-u', 'origin', 'main');
  fs.writeFileSync(path.join(dir, 'b.md'), 'b');
  assert.deepStrictEqual(await tools['obs-sync'](), { sent: 1, changed: 0 });
  assert.match(git('-C', bare, 'log', '-1', '--format=%B', 'main'), /^Актуализация контента от \d{2}\.\d{2}\.\d{4}\n\nФайлов: 1/);
});

test('картинки в строке: сохраняется ровно исходный текст', () => {
  const read = f => fs.readFileSync(path.join(__dirname, '../public', f), 'utf8');
  const js = read('obsidian.js'), html = read('index.html');
  const { embedParts, fromBlocksMd } = new Function('V', js.slice(js.indexOf('/* разбор Markdown */'), js.indexOf('/* конец разбора */')) + 'return{embedParts,fromBlocksMd}')({});
  const toMd = new Function(html.slice(html.indexOf('const mdText='), html.indexOf('const LINE=')) + 'return toMd')();
  for (const line of ['до ![[a b_1.png]] после', '![[a.png]] ![[b.jpg|300]]', 'x![[c.webp]]', 'без картинок']) {
    const nodes = embedParts(line).map((s, i) => i % 2 ? { nodeType: 1, dataset: { src: s } } : { nodeType: 3, textContent: s });
    assert.strictEqual(fromBlocksMd(toMd({ childNodes: nodes })), line);
  }
  assert.strictEqual(embedParts('![[a.png]] ![[b.jpg|300]]').length, 5);
});

test('отпечаток меняется от правки, переименования и новой папки', async () => {
  const dir = process.env.OBSIDIAN_VAULT = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-'));
  const stamp = async () => (await tools['obs-stamp']()).stamp;
  fs.writeFileSync(path.join(dir, 'a.md'), 'a');
  const seen = [await stamp()];
  assert.strictEqual(await stamp(), seen[0]);
  fs.utimesSync(path.join(dir, 'a.md'), new Date(), new Date(Date.now() + 5000)); seen.push(await stamp());
  fs.renameSync(path.join(dir, 'a.md'), path.join(dir, 'b.md')); seen.push(await stamp());
  fs.mkdirSync(path.join(dir, 'd')); seen.push(await stamp());
  assert.strictEqual(new Set(seen).size, seen.length);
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
