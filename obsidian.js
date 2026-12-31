// Хранилище Obsidian: обычная папка с .md. Путь задаётся OBSIDIAN_VAULT в .env.
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');

const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
const SKIP = new Set(['node_modules']);
const IMAGES = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', gif: 'gif', webp: 'webp', svg: 'svg+xml' };

function root() {
  const dir = process.env.OBSIDIAN_VAULT;
  if (!dir) throw fail(400, 'no_vault', 'Не указана папка хранилища: добавьте OBSIDIAN_VAULT=/путь/к/папке в .env и перезапустите приложение.');
  return path.resolve(dir);
}
// только внутри хранилища и не в служебных папках (.git, .obsidian)
function inside(rel) {
  const parts = String(rel || '').split('/');
  if (parts.some(p => !p || p.startsWith('.') || p.includes('\\'))) throw fail(400, 'bad_request', 'недопустимый путь');
  return path.join(root(), ...parts);
}
const note = rel => { if (!String(rel).endsWith('.md')) throw fail(400, 'bad_request', 'это не заметка'); return inside(rel); };
const mtime = async file => (await fs.stat(file)).mtimeMs;

async function walk(dir, rel, out) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || SKIP.has(e.name)) continue;
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) { out.dirs.push(r); await walk(path.join(dir, e.name), r, out); }
    else if (e.isFile()) (e.name.endsWith('.md') ? out.notes : out.other).push(r);
  }
  return out;
}
const scan = () => walk(root(), '', { dirs: [], notes: [], other: [] });

const git = (...args) => new Promise((done, no) => execFile('git', ['-C', root(), '-c', 'core.quotepath=false', ...args],
  { timeout: 120000, maxBuffer: 1e7, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } },
  (e, stdout, stderr) => e ? no(fail(500, 'git', (stderr || stdout || e.message).trim().slice(-400))) : done(stdout)));
// настройки самого Obsidian приложение не коммитит
const NOTES = ['--', '.', ':(exclude).obsidian'];
const changed = async () => (await git('status', '--porcelain', '-uall', ...NOTES)).split('\n').filter(Boolean).length;

let images;
const tools = {
  async 'obs-load'() {
    const found = await scan();
    images = null;
    const files = await Promise.all(found.notes.map(async p => ({ path: p, text: await fs.readFile(inside(p), 'utf8'), mtime: await mtime(inside(p)) })));
    let groups = [];
    try { groups = JSON.parse(await fs.readFile(path.join(root(), '.obsidian/graph.json'), 'utf8')).colorGroups || []; } catch { /* графа могли не настраивать */ }
    return { files, dirs: found.dirs, groups, changed: await changed().catch(() => null) };
  },
  async 'obs-write'({ path: rel, text, mtime: base }) {
    const file = note(rel);
    if (await mtime(file).catch(() => null) !== base) throw fail(409, 'conflict', 'файл изменён вне приложения');
    await fs.writeFile(file, String(text));
    return { mtime: await mtime(file) };
  },
  async 'obs-create'({ path: rel, text }) {
    const file = note(rel);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, String(text), { flag: 'wx' }).catch(e => { throw e.code === 'EEXIST' ? fail(409, 'conflict', 'такая заметка уже есть') : e; });
    return { mtime: await mtime(file) };
  },
  async 'obs-mkdir'({ path: rel }) { await fs.mkdir(inside(rel), { recursive: true }); return {}; },
  async 'obs-rename'({ from, to }) {
    const target = note(to);
    if (await mtime(target).catch(() => null) !== null) throw fail(409, 'conflict', 'такая заметка уже есть');
    await fs.rename(note(from), target);
    return { mtime: await mtime(target) };
  },
  async 'obs-image'({ name }) {
    const base = String(name).split('/').pop().toLowerCase();
    images ??= new Map((await scan()).other.map(p => [p.split('/').pop().toLowerCase(), p]));
    const rel = images.get(base);
    const type = IMAGES[base.split('.').pop()];
    if (!rel || !type) throw fail(404, 'not_found', 'нет такого вложения');
    return { url: `data:image/${type};base64,` + (await fs.readFile(inside(rel))).toString('base64') };
  },
  // отпечаток хранилища без чтения файлов: имена, времена изменения заметок и папки
  async 'obs-stamp'() {
    const found = await scan();
    const notes = await Promise.all(found.notes.map(async p => p + ':' + await mtime(inside(p)).catch(() => 0)));
    return { stamp: require('node:crypto').createHash('sha1').update([...notes.sort(), ...found.dirs.sort()].join('\n')).digest('hex') };
  },
  async 'obs-status'() { return { changed: await changed() }; },
  async 'obs-sync'() {
    const n = await changed();
    if (n) { await git('add', '-A', ...NOTES); await git('commit', '-m', `Актуализация контента от ${new Date().toLocaleDateString('ru-RU')}`, '-m', `Файлов: ${n}`, ...NOTES); }
    try {
      await git('pull', '--rebase', '--autostash');
    } catch (e) {
      await git('rebase', '--abort').catch(() => {});
      throw fail(409, 'git', 'не удалось объединить с GitHub, откройте хранилище и разрешите конфликт: ' + e.message);
    }
    await git('push');
    return { sent: n, changed: await changed() };
  },
};
module.exports = { tools, root, inside, note, scan };
