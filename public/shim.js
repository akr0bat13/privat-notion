// Интерфейс тот же, что и в артефакте Claude: вместо коннектора запросы идут на свой сервер.
window.claude = {
  use: async name => name === 'mcp' ? {
    async callTool(_server, tool, input) {
      const r = await fetch('/api/' + tool, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) })
        .catch(() => { throw new Error('локальный сервер не отвечает. Подождите пару секунд и повторите.'); });
      const data = await r.json();
      if (!r.ok) throw Object.assign(new Error(data.message), { code: data.code });
      return { payload: data };
    },
  } : null,
};
