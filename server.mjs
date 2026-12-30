import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { configuration, createDesk, parseEvent, providers } from './integration.mjs';

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/engine.mjs', ['engine.mjs', 'text/javascript']]
]);

function authorized(value, secret) {
  const provided = Buffer.from(value ?? '');
  const expected = Buffer.from(secret);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

async function body(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 65536) throw new Error('Limite de corpo excedido');
    chunks.push(chunk);
  }
  const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('JSON inválido');
  return data;
}

export function createApp(config, api = config && providers(config)) {
  const desk = config && createDesk(api);
  return createServer(async (req, res) => {
    const reply = (status, data, type = 'application/json') => {
      res.writeHead(status, {
        'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin',
        'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
      });
      res.end(type === 'application/json' ? JSON.stringify(data) : data);
    };
    const reject = status => reply(status, { ok: false });
    try {
      const port = req.socket.localPort;
      const host = req.headers.host;
      if (!['127.0.0.1:' + port, 'localhost:' + port].includes(host)) return reject(403);
      const origin = req.headers.origin;
      if (origin && origin !== 'http://' + host) return reject(403);
      if (req.method === 'GET' && assets.has(req.url)) {
        const [file, type] = assets.get(req.url);
        let value = await readFile(new URL(file, import.meta.url), 'utf8');
        if (config && type === 'text/html') value = value.replace('</head>', '<meta name="fio-server"></head>');
        return reply(200, value, type);
      }
      if (!config) return reject(404);
      if (req.method === 'GET' && req.url === '/api/state') return reply(200, desk.state);
      if (req.method !== 'POST') return reject(404);
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') return reject(415);
      if (req.url === '/webhook') {
        if (!authorized(req.headers['x-fio-token'], config.secret)) return reject(401);
        const event = parseEvent(await body(req), config);
        return reply(202, { accepted: Boolean(event && desk.receive(event)) });
      }
      if (!['/api/identity', '/api/message', '/api/handoff'].includes(req.url)) return reject(404);
      if (origin !== 'http://' + host) return reject(403);
      const data = await body(req);
      try {
        if (!await desk.act(req.url.slice(5), data)) return reject(409);
        return reply(200, desk.state);
      } catch {
        return reject(502);
      }
    } catch {
      return reject(400);
    }
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const config = configuration(process.env);
  createApp(config).listen(4332, '127.0.0.1', () => {
    console.log('Fio em http://127.0.0.1:4332/ · ' + (config ? 'Integração de teste' : 'Demonstração'));
  });
}
