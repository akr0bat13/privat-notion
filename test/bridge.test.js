const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

test('мост отвечает по stdin/stdout: без ключа и на чужой метод это ошибка с тем же id', () => {
  const input = [{ id: 1, name: 'notion-fetch', input: '{}' }, { id: 2, name: 'constructor', input: '{}' }].map(x => JSON.stringify(x)).join('\n');
  const { stdout } = spawnSync(process.execPath, [path.join(__dirname, '../bridge.js')], { input, env: {}, encoding: 'utf8' });
  const replies = stdout.trim().split('\n').map(x => JSON.parse(x));
  assert.deepEqual(replies.map(r => [r.id, r.error.code]), [[1, 'no_token'], [2, 'not_found']]);
});
