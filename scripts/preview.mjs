import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { verifyArtifact } from './verify-artifact.mjs';

// A private, localhost-only development preview. Explicit file allowlist;
// it does not serve arbitrary files, environment data, or user repositories.
const routes = new Map([
  ['/', ['preview.html', 'text/html; charset=utf-8']],
  ['/local', ['preview-local.html', 'text/html; charset=utf-8']],
  ['/scripts/worker-preview-client.mjs', ['scripts/worker-preview-client.mjs', 'text/javascript; charset=utf-8']],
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
  ['/sdk/panel-projections.js', ['node_modules/@sharpichka/sdk/dist/panel-projections.js', 'text/javascript; charset=utf-8']],
  ['/sdk/panel-scopes.js', ['node_modules/@sharpichka/sdk/dist/panel-scopes.js', 'text/javascript; charset=utf-8']],
]);
// Snapshot and verify the exact package before binding. Subsequent source
// edits cannot change the JS bytes served by this preview until restart.
export async function createPreviewServer() {
  const artifact = await verifyArtifact();
  const snapshot = new Map([
    ['/sharpy.activity.json', [artifact.manifestBytes, 'application/json; charset=utf-8']],
    ['/sharpy.activity.package.json', [artifact.inventoryBytes, 'application/json; charset=utf-8']],
    ['/' + artifact.inventory.entrypoint, [artifact.files.get(artifact.inventory.entrypoint), 'text/javascript; charset=utf-8']],
  ]);
  const previewCsp = "default-src 'none'; script-src 'self' 'sha256-uTYcLR0mm4uNz0vYwioGURrcAjfkMH6YrT4WbzpiiG0='; style-src 'self'; connect-src 'self'; worker-src 'self'; base-uri 'none'; frame-ancestors 'none'";
  const workerCsp = "default-src 'none'; script-src 'none'; connect-src 'none'; worker-src 'none'; base-uri 'none'";
  return createServer(async (request, response) => {
    if (!['GET','HEAD'].includes(request.method ?? '') || (!routes.has(request.url ?? '') && !snapshot.has(request.url ?? ''))) {
      response.writeHead(404).end(); return;
    }
    try {
      let bytes, type;
      if (snapshot.has(request.url)) [bytes, type] = snapshot.get(request.url);
      else {
        const file = routes.get(request.url);
        [bytes, type] = [await readFile(new URL('../' + file[0], import.meta.url)), file[1]];
      }
      response.writeHead(200, {
        'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
        'content-security-policy': request.url === '/' + artifact.inventory.entrypoint ? workerCsp : previewCsp,
        'referrer-policy': 'no-referrer',
      }).end(request.method === 'HEAD' ? undefined : bytes);
    } catch { response.writeHead(404).end(); }
  });
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const server = await createPreviewServer();
  server.listen(4173, '127.0.0.1', () => console.log('Local preview: http://127.0.0.1:4173'));
}
