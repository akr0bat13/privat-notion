const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const vault = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-'));
process.env.OBSIDIAN_VAULT = vault;
process.env.NOTION_TOKEN = 'secret';
process.env.CONTEXT_DIR = path.join(vault, '.context');
const { tools } = require('../claude');
const read = p => fs.readFileSync(path.join(vault, p), 'utf8');
const png = { name: 'фото.png', type: 'image/png', data: Buffer.from('x').toString('base64') };

test('действия применяются к заметкам, вложения ложатся в папку Obsidian, отмена всё возвращает', async () => {
  fs.writeFileSync(path.join(vault, 'a.md'), 'раз\n');
  fs.mkdirSync(path.join(vault, '.obsidian'));
  fs.writeFileSync(path.join(vault, '.obsidian/app.json'), '{"attachmentFolderPath":"Images"}');
  const { done } = await tools['claude-apply']({ files: [png], actions: [
    { type: 'obs_append', path: 'a.md', text: '' },
    { type: 'obs_create', path: 'Папка/b.md', text: 'два' },
    { type: 'obs_replace', path: 'a.md', find: 'раз', text: '$& один' },
  ] });
  assert.equal(read('a.md'), '$& один\n\n![[фото.png]]\n');
  assert.equal(read('Папка/b.md'), 'два\n');
  assert.equal(read('Images/фото.png'), 'x');
  await tools['claude-undo']({ done });
  assert.equal(read('a.md'), 'раз\n');
  assert.ok(!fs.existsSync(path.join(vault, 'Папка/b.md')) && !fs.existsSync(path.join(vault, 'Images/фото.png')));
});

test('отмена не затирает правку, сделанную после', async () => {
  const { done } = await tools['claude-apply']({ actions: [{ type: 'obs_append', path: 'a.md', text: 'ещё' }] });
  fs.appendFileSync(path.join(vault, 'a.md'), 'своё');
  await assert.rejects(tools['claude-undo']({ done }), { code: 'conflict' });
  assert.match(read('a.md'), /своё$/);
});

test('чужие действия, пути наружу, занятые имена и странные файлы отклоняются', async () => {
  const apply = (actions, files) => tools['claude-apply']({ actions, files });
  await assert.rejects(apply([{ type: 'obs_delete', path: 'a.md' }]), { code: 'bad_action' });
  await assert.rejects(apply([{ type: 'obs_append', path: '../x.md', text: 'x' }]), { code: 'bad_request' });
  await assert.rejects(apply([{ type: 'obs_append', path: '.obsidian/x.md', text: 'x' }]), { code: 'bad_request' });
  await assert.rejects(apply([{ type: 'obs_create', path: 'a.md', text: 'x' }]), { code: 'conflict' });
  await assert.rejects(apply([{ type: 'obs_append', path: 'a.md', text: 'x' }], [{ name: 'x.sh', data: '' }]), { code: 'bad_file' });
});

test('Claude запускается без инструментов и без ключа Notion', async () => {
  const bin = path.join(vault, 'fake-claude'), seen = path.join(vault, 'seen.json');
  fs.writeFileSync(bin, `#!${process.execPath}
let input='';process.stdin.on('data',d=>input+=d).on('end',()=>{
require('fs').writeFileSync(${JSON.stringify(seen)},JSON.stringify({args:process.argv.slice(2),token:process.env.NOTION_TOKEN||null,input}));
console.log(JSON.stringify({type:'result',structured_output:{reply:'ок',actions:[]}}))})`, { mode: 0o755 });
  process.env.CLAUDE_BIN = bin;
  assert.deepEqual(await tools['claude-ask']({ text: 'привет', space: 'o', open: 'a.md' }), { reply: 'ок', actions: [], agent: 'claude' });
  const s = JSON.parse(fs.readFileSync(seen));
  assert.equal(s.args[s.args.indexOf('--tools') + 1], '');
  assert.ok(s.args.includes('--safe-mode') && s.args.includes('--strict-mcp-config'));
  assert.equal(s.token, null);
  assert.match(s.input, /раз/);
});

test('фразой переключаются на ChatGPT и обратно, Codex запускается без инструментов', async () => {
  const bin = path.join(vault, 'fake-codex'), seen = path.join(vault, 'codex.json');
  fs.writeFileSync(bin, `#!${process.execPath}
const fs=require('fs'),a=process.argv;let input='';process.stdin.on('data',d=>input+=d).on('end',()=>{
fs.writeFileSync(${JSON.stringify(seen)},JSON.stringify({args:a.slice(2),token:process.env.NOTION_TOKEN||null,input,schema:JSON.parse(fs.readFileSync(a[a.indexOf('--output-schema')+1]))}));
fs.writeFileSync(a[a.indexOf('-o')+1],JSON.stringify({reply:'да',actions:[{type:'notion_task',title:'t',date:null,path:null,find:null,text:null,id:null}]}))})`, { mode: 0o755 });
  process.env.CODEX_BIN = bin;
  const ask = text => tools['claude-ask']({ text, space: 'n' });
  assert.equal((await ask('Перехожу на ChatGPT')).agent, 'codex');
  const plan = await ask('создай задачу t');
  assert.deepEqual(plan, { reply: 'да', actions: [{ type: 'notion_task', title: 't' }], agent: 'codex' });
  const s = JSON.parse(fs.readFileSync(seen));
  assert.ok(s.args.includes('read-only') && s.args.includes('shell_tool') && s.args.includes('--ignore-user-config'));
  assert.equal(s.token, null);
  assert.equal(s.schema.properties.actions.items.additionalProperties, false);
  assert.equal((await ask('теперь я хочу пользоваться кладом')).agent, 'claude');
  assert.equal((await tools['claude-agent']()).agent, 'claude');
});
