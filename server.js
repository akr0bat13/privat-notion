const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const tools = { ...require('./notion').tools, ...require('./obsidian').tools, ...require('./claude').tools };

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const PUBLIC = path.join(__dirname, 'public');
const same = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(a).digest(), crypto.createHash('sha256').update(b).digest());

function createServer({ password = '', local = true } = {}) {
  return http.createServer(async (req, res) => {
    const send = (status, body, type = 'application/json', extra = {}) => {
      res.writeHead(status, { 'content-type': type + '; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', ...extra });
      res.end(body);
    };
    const error = (status, code, message) => send(status, JSON.stringify({ code, message }));
    try {
      // локально принимаем только свой адрес: иначе чужой сайт мог бы достучаться через подмену DNS
      if (local && !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '')) return error(403, 'forbidden', 'чужой Host');
      if (password) {
        const given = Buffer.from((req.headers.authorization || '').split(' ')[1] || '', 'base64').toString();
        if (!same(given.slice(given.indexOf(':') + 1), password)) return send(401, 'Нужен пароль', 'text/plain', { 'www-authenticate': 'Basic realm="Second Brain"' });
      }
      const { pathname } = new URL(req.url, 'http://x');
      if (pathname.startsWith('/api/')) {
        const name = pathname.slice(5);
        // application/json другой сайт без CORS отправить не сможет
        if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json') || !Object.hasOwn(tools, name) || (!local && /^(obs|claude)-/.test(name))) return error(404, 'not_found', 'нет такого метода');
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > (name.startsWith('claude-') ? 15e6 : 1e6)) return error(413, 'too_large', 'слишком большой запрос');
        }
        return send(200, JSON.stringify(await tools[name](JSON.parse(body))));
      }
      const file = path.join(PUBLIC, pathname === '/' ? 'index.html' : path.basename(pathname));
      const type = TYPES[path.extname(file)];
      if (!type || !fs.existsSync(file)) return error(404, 'not_found', 'нет такой страницы');
      send(200, fs.readFileSync(file), type);
    } catch (e) {
      error(e.status || 500, e.code || 'error', e.message);
    }
  });
}

if (require.main === module) {
  const hosted = Boolean(process.env.RAILWAY_ENVIRONMENT);
  const host = process.env.HOST || (hosted ? '0.0.0.0' : '127.0.0.1');
  const port = Number(process.env.PORT) || 3947;
  const password = process.env.APP_PASSWORD || '';
  const local = host === '127.0.0.1' || host === 'localhost';
  if (!local && !password) {
    console.error('Сервер доступен из сети: задайте APP_PASSWORD, иначе ваш Notion увидит кто угодно.');
    process.exit(1);
  }
  createServer({ password, local }).listen(port, host, () => console.log(`Second Brain: http://localhost:${port}`));
}

module.exports = { createServer };
