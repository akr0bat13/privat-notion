// Интерфейс тот же, что и в артефакте Claude: вместо коннектора запросы идут к своему коду.
// В приложении это мост к процессу node без сети, в браузере (npm start) это локальный сервер.
const native = window.webkit?.messageHandlers?.notion;

async function request(tool, input) {
  if (native) return JSON.parse(await native.postMessage({ name: tool, input: JSON.stringify(input) }));
  const r = await fetch('/api/' + tool, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) })
    .catch(() => { throw new Error('локальный сервер не отвечает. Подождите пару секунд и повторите.'); });
  const body = await r.json();
  return r.ok ? { data: body } : { error: body };
}

window.claude = {
  use: async name => name === 'mcp' ? {
    async callTool(_server, tool, input) {
      const { data, error } = await request(tool, input);
      if (error) throw Object.assign(new Error(error.message), { code: error.code });
      return { payload: data };
    },
  } : null,
};
