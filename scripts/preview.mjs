import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

// A private, localhost-only development preview. Explicit file allowlist;
// it does not serve arbitrary files, environment data, or user repositories.
const routes = new Map([
  ['/', ['preview.html', 'text/html; charset=utf-8']],
  ['/preview.css', ['preview.css', 'text/css; charset=utf-8']],
  ['/scripts/preview-client.mjs', ['scripts/preview-client.mjs', 'text/javascript; charset=utf-8']],
  ['/dist/activity.js', ['dist/activity.js', 'text/javascript; charset=utf-8']],
  ['/sharpy.activity.json', ['sharpy.activity.json', 'application/json; charset=utf-8']],
  ['/sdk/activities.js', ['node_modules/@sharpichka/sdk/dist/activities.js', 'text/javascript; charset=utf-8']],
  ['/sdk/activity-scopes.js', ['node_modules/@sharpichka/sdk/dist/activity-scopes.js', 'text/javascript; charset=utf-8']],
  ['/sdk/achievements.js', ['node_modules/@sharpichka/sdk/dist/achievements.js', 'text/javascript; charset=utf-8']],
  ['/sdk/core.js', ['node_modules/@sharpichka/sdk/dist/core.js', 'text/javascript; charset=utf-8']],
  ['/sdk/activity-worker.js', ['node_modules/@sharpichka/sdk/dist/activity-worker.js', 'text/javascript; charset=utf-8']],
  ['/sdk/panel-wire.js', ['node_modules/@sharpichka/sdk/dist/panel-wire.js', 'text/javascript; charset=utf-8']],
  ['/sdk/panel-scopes.js', ['node_modules/@sharpichka/sdk/dist/panel-scopes.js', 'text/javascript; charset=utf-8']],
]);
const server = createServer(async (request, response) => {
  if (!['GET','HEAD'].includes(request.method ?? '') || !routes.has(request.url ?? '')) {
    response.writeHead(404).end(); return;
  }
  const [file, type] = routes.get(request.url);
  try {
    const bytes = await readFile(new URL('../' + file, import.meta.url));
    response.writeHead(200, {
      'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; script-src 'self' 'sha256-uTYcLR0mm4uNz0vYwioGURrcAjfkMH6YrT4WbzpiiG0='; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
    }).end(request.method === 'HEAD' ? undefined : bytes);
  } catch { response.writeHead(404).end(); }
});
server.listen(4173,'127.0.0.1',() => console.log('Local preview: http://127.0.0.1:4173'));
