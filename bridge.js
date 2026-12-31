// Приложение общается с этим процессом через stdin/stdout: по строке JSON на запрос, сетевого порта нет.
const tools = { ...require('./notion').tools, ...require('./obsidian').tools, ...require('./claude').tools };

require('node:readline').createInterface({ input: process.stdin }).on('line', async line => {
  let id;
  const reply = body => process.stdout.write(JSON.stringify({ id, ...body }) + '\n');
  try {
    const request = JSON.parse(line);
    id = request.id;
    if (!Object.hasOwn(tools, request.name)) throw Object.assign(new Error('нет такого метода'), { code: 'not_found' });
    if (request.name.startsWith('notion-') && !process.env.NOTION_TOKEN) throw Object.assign(new Error('нет ключа. Впишите NOTION_TOKEN=… в файл ~/Library/Application Support/Second Brain/.env и перезапустите приложение.'), { code: 'no_token' });
    reply({ data: await tools[request.name](JSON.parse(request.input)) });
  } catch (e) {
    reply({ error: { code: e.code || 'error', message: e.message } });
  }
});
