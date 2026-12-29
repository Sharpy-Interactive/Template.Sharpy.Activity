import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import activities from '@sharpichka/sdk/activities';
import activityWorker from '@sharpichka/sdk/activity-worker';

const root = fileURLToPath(new URL('../', import.meta.url));
const document = 'worker/document.html';
const entrypoint = 'dist/worker/activity.js';
const manifest = JSON.parse(await readFile(new URL('../sharpy.activity.json', import.meta.url), 'utf8'));
if (activities.openManifest(manifest).getEntrypoint() !== entrypoint) throw Error('worker entrypoint mismatch');

const allowed = new Set([
  'worker/activity.ts', 'src/activity.ts', 'src/local-achievements.ts', 'src/local-achievements.json', 'sharpy.activity.json',
  'node_modules/@sharpichka/sdk/dist/activities.js',
  'node_modules/@sharpichka/sdk/dist/activity-scopes.js',
  'node_modules/@sharpichka/sdk/dist/achievements.js',
  'node_modules/@sharpichka/sdk/dist/activity-worker.js',
  'node_modules/@sharpichka/sdk/dist/core.js',
  'node_modules/@sharpichka/sdk/dist/panel-wire.js',
  'node_modules/@sharpichka/sdk/dist/panel-projections.js',
  'node_modules/@sharpichka/sdk/dist/panel-scopes.js',
]);
const result = await build({
  absWorkingDir: root, entryPoints: ['worker/activity.ts'], outfile: entrypoint,
  bundle: true, format: 'iife', platform: 'browser', target: 'es2022',
  minify: false, sourcemap: false, legalComments: 'inline', preserveSymlinks: true,
  metafile: true, write: false,
});
if (Object.keys(result.metafile.inputs).some(path => !allowed.has(path)) ||
  Object.values(result.metafile.outputs).some(output => output.imports.length) ||
  result.outputFiles.length !== 1) throw Error('unexpected worker dependency or output');
const worker = result.outputFiles[0].contents;
if (worker.byteLength > 256 * 1024) throw Error('worker exceeds 256 KiB');
await mkdir(new URL('../dist/worker/', import.meta.url), { recursive: true });
await writeFile(new URL('../' + entrypoint, import.meta.url), worker);
// tsc can reformat copied JSON. Keep the emitted local-only declaration
// byte-identical to the generated author resource.
await writeFile(new URL('../dist/local-achievements.json', import.meta.url),
  await readFile(new URL('../src/local-achievements.json', import.meta.url)));
const files = [
  { path: entrypoint, mime: 'text/javascript', bytes: worker },
  { path: document, mime: 'text/html', bytes: await readFile(new URL('../' + document, import.meta.url)) },
].map(({ path, mime, bytes }) => ({
  path, mime, size: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex'),
}));
await writeFile(new URL('../sharpy.activity.package.json', import.meta.url),
  JSON.stringify({ schemaVersion: 1, document, entrypoint, runtime: activityWorker.runtime, files }, null, 2) + '\n');
