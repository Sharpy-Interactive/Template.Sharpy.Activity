import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { verifyArtifact } from '../scripts/verify-artifact.mjs';
import { createPreviewServer } from '../scripts/preview.mjs';

const root = new URL('../', import.meta.url);

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'sharpy-artifact-preview-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  for (const name of ['sharpy.activity.json', 'sharpy.activity.package.json', 'dist', 'worker']) {
    await cp(new URL(name, root), join(directory, name), { recursive: true });
  }
  return { directory, url: pathToFileURL(directory + '/') };
}

test('standalone preflight rejects altered artifact, duplicate entries and symlinks', async t => {
  const { directory, url } = await fixture(t);
  const initial = await verifyArtifact(url);
  assert.equal(initial.activity.getId(), 'hello-counter');
  const path = join(directory, initial.inventory.entrypoint);
  const bytes = await readFile(path);
  await writeFile(path, Buffer.concat([bytes, Buffer.from('\n')]));
  await assert.rejects(verifyArtifact(url), /artifact_digest_mismatch/);
  await writeFile(path, bytes);
  const inventoryPath = join(directory, 'sharpy.activity.package.json');
  await writeFile(inventoryPath, JSON.stringify({
    ...initial.inventory, files: [initial.inventory.files[0], initial.inventory.files[0]],
  }));
  await assert.rejects(verifyArtifact(url), /invalid_artifact_inventory_entry/);
  await writeFile(inventoryPath, JSON.stringify(initial.inventory));
  await rm(path);
  await symlink(new URL(initial.inventory.entrypoint, root), path);
  await assert.rejects(verifyArtifact(url), /invalid_artifact_file/);
});

test('preview HTTP entry serves only reviewed worker bytes; source demo remains separate', async t => {
  const server = await createPreviewServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const html = await fetch(base);
  assert.equal(html.status, 200);
  assert.match(await html.text(), /worker-preview-client/);
  assert.match(html.headers.get('content-security-policy'), /worker-src 'self'/);
  const inventory = await (await fetch(base + '/sharpy.activity.package.json')).json();
  const worker = await fetch(base + '/' + inventory.entrypoint);
  assert.equal(worker.status, 200);
  assert.match(worker.headers.get('content-security-policy'), /connect-src 'none'/);
  const bytes = Buffer.from(await worker.arrayBuffer());
  assert.equal(createHash('sha256').update(bytes).digest('hex'), inventory.files.find(file => file.path === inventory.entrypoint).sha256);
  assert.match(await (await fetch(base + '/local')).text(), /preview-client.mjs/);
  const client = await (await fetch(base + '/scripts/worker-preview-client.mjs')).text();
  assert.match(client, /activityWorker.createViewSession/);
  assert.match(client, /session.press\(id\)/);
  assert.equal((await fetch(base + '/sdk/panel-projections.js')).status, 200);
  for (const forbidden of ['/worker/document.html', '/.env', '/package.json', '/node_modules/@sharpichka/sdk/package.json']) {
    assert.equal((await fetch(base + forbidden)).status, 404);
  }
  assert.equal((await fetch(base + '/' + inventory.entrypoint, { method: 'POST' })).status, 404);
});
