// Проверяет разбор разметки Notion функциями прямо из public/index.html.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const code = html.slice(html.indexOf('/* редактор страницы'), html.indexOf('const kind=pre=>'));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const { parse, joined, patch, setCell, inline, level } = Function('esc', 'pid', 'I', code + 'return{parse,joined,patch,setCell,inline,level}')(esc, x => x, () => '');

const MD = [
  '- <b>Цель:</b> по <mention url="https://app.notion.com/p/abc">Программа</mention> <span color="yellow">ДА</span> <code>3×12</code>',
  '- Расписание:',
  '  - 9:30 подъём',
  '',
  '| Привычка | План |',
  '| --- | --- |',
  '| Спорт | 30 мин |',
  '<table header-row="true">', '<tr>', '<td color="red_bg"></td>', '<td>', 'b', '</td>', '</tr>', '</table>',
].join('\n');

test('таблица с colgroup остаётся одной таблицей', () => {
  const md = '<table>\n<colgroup>\n<col width="82" />\n</colgroup>\n<tr>\n<td>a</td>\n</tr>\n</table>';
  assert.deepEqual(parse(md).map(b => b.raw), ['table']);
});

test('упоминания, вложенность и таблицы редактируются и не меняются без правок', () => {
  const blocks = parse(MD);
  assert.equal(joined(blocks), MD);
  assert.deepEqual(blocks.filter(b => b.raw === 'tag'), []);
  assert.deepEqual([blocks[2].ind, blocks[2].pre, level(blocks[2].ind)], ['  ', '- ', 1]);
  assert.match(inline(blocks[0].text), /class="mention"[^>]*data-src="&lt;mention url=/);
  assert.match(inline(blocks[0].text), /class="c-yellow"/);
  assert.equal(blocks.filter(b => b.raw === 'table').length, 2);
});

test('правка ячейки или пункта переписывает только свою строку', () => {
  const blocks = parse(MD);
  const [pipe, htmlTable] = blocks.filter(b => b.raw === 'table');
  pipe.src = setCell(pipe.src, 3, '45 мин');
  assert.deepEqual(patch(MD, joined(blocks)).content_updates, [{ old_str: '| --- | --- |\n| Спорт | 30 мин |\n<table header-row="true">', new_str: '| --- | --- |\n| Спорт | 45 мин |\n<table header-row="true">' }]);
  htmlTable.src = setCell(htmlTable.src, 0, 'a');
  assert.match(htmlTable.src, /<td color="red_bg">a<\/td>\n<td>\nb\n<\/td>/);

  const next = parse(MD);
  Object.assign(next[2], { text: '10:00 подъём', dirty: true });
  assert.deepEqual(patch(MD, joined(next)).content_updates, [{ old_str: '- Расписание:\n  - 9:30 подъём\n', new_str: '- Расписание:\n  - 10:00 подъём\n' }]);
});

test('две далёкие правки не переписывают строки между ними', () => {
  const a = ['1', '2', '3', '4', '5', '6', '7'].join('\n');
  const b = ['1', 'x', '3', '4', '5', 'y', '7'].join('\n');
  assert.deepEqual(patch(a, b).content_updates, [{ old_str: '1\n2\n3', new_str: '1\nx\n3' }, { old_str: '5\n6\n7', new_str: '5\ny\n7' }]);
});
