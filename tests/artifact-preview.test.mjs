import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { compileAuthorConfig } from '../scripts/author-config.mjs';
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
  for (const name of ['activity.config.mjs', 'local-achievements.json', 'locales', 'src', 'sharpy.activity.json', 'sharpy.activity.package.json', 'dist', 'worker']) {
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
  await writeFile(inventoryPath, initial.inventoryBytes);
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


test('author config requires all locale resources and the fixed TypeScript entrypoint', async t => {
  const { directory, url } = await fixture(t);
  const source = join(directory, 'worker/activity.ts');
  const code = await readFile(source);
  await rm(source);
  await assert.rejects(compileAuthorConfig(url), /invalid_artifact_file: worker\/activity\.ts/);
  await symlink(new URL('worker/activity.ts', root), source);
  await assert.rejects(compileAuthorConfig(url), /invalid_artifact_file: worker\/activity\.ts/);
  await rm(source);
  await writeFile(source, code);
  const locale = join(directory, 'locales/be.json');
  const be = JSON.parse(await readFile(locale));
  await rm(locale);
  await assert.rejects(compileAuthorConfig(url), /invalid_artifact_file: locales\/be\.json/);
  await writeFile(locale, JSON.stringify({ ...be, locale: 'uk' }));
  await assert.rejects(compileAuthorConfig(url), /invalid_activity_locales: be/);
  await writeFile(locale, JSON.stringify({ ...be, achievements: {} }));
  await assert.rejects(compileAuthorConfig(url), /invalid_activity_locales: be/);
  await writeFile(locale, JSON.stringify(be));
  const configPath = join(directory, 'activity.config.mjs');
  const config = await readFile(configPath, 'utf8');
  await writeFile(configPath, config.replace("id: 'hello-counter',", "id: 'hello-counter', entrypoint: 'dist/worker/activity.js',"));
  await assert.rejects(compileAuthorConfig(url), /invalid_activity_definition/);
});

test('canonical generated metadata and local goal bytes detect author/source drift', async t => {
  const { directory, url } = await fixture(t);
  const first = await compileAuthorConfig(url);
  const second = await compileAuthorConfig(url);
  assert.deepEqual(first, second);
  assert.deepEqual(first.manifestBytes, await readFile(join(directory, 'sharpy.activity.json')));
  assert.deepEqual(first.localGoalBytes, await readFile(join(directory, 'src/local-achievements.json')));
  assert.deepEqual(first.localGoalBytes, await readFile(join(directory, 'dist/local-achievements.json')));
  const locale = join(directory, 'locales/en.json');
  const originalLocale = await readFile(locale);
  const en = JSON.parse(originalLocale);
  await writeFile(locale, JSON.stringify({ ...en, name: 'Updated counter' }));
  await assert.rejects(verifyArtifact(url), /author_manifest_drift/);
  await writeFile(locale, JSON.stringify({ ...en, achievements: { 'three-presses': { ...en.achievements['three-presses'], title: 'Updated title' } } }));
  await assert.rejects(verifyArtifact(url), /author_local_goal_drift/);
  await writeFile(locale, originalLocale);
  await writeFile(join(directory, 'sharpy.activity.json'), Buffer.concat([first.manifestBytes, Buffer.from('\n')]));
  await assert.rejects(verifyArtifact(url), /author_manifest_drift/);
  await writeFile(join(directory, 'sharpy.activity.json'), first.manifestBytes);
  await writeFile(join(directory, 'dist/local-achievements.json'), Buffer.concat([first.localGoalBytes, Buffer.from('\n')]));
  await assert.rejects(verifyArtifact(url), /author_local_goal_drift: dist/);
});

test('SDK author config accepts Date-based seasonal metadata and rejects strings', async t => {
  const { directory, url } = await fixture(t);
  const path = join(directory, 'activity.config.mjs');
  const original = await readFile(path, 'utf8');
  const permanent = "availability: { kind: 'permanent' }";
  const seasonal = "availability: { kind: 'seasonal', startsAt: new Date(Date.UTC(2026, 11, 1)), endsAt: new Date(Date.UTC(2027, 0, 15)) }";
  await writeFile(path, original.replace(permanent, seasonal));
  const generated = await compileAuthorConfig(url);
  const manifest = JSON.parse(generated.manifestBytes);
  assert.deepEqual(manifest.availability, { kind: 'seasonal', startsAt: '2026-12-01T00:00:00.000Z', endsAt: '2027-01-15T00:00:00.000Z' });
  await writeFile(path, original.replace(permanent, "availability: { kind: 'seasonal', startsAt: '2026-12-01T00:00:00.000Z', endsAt: '2027-01-15T00:00:00.000Z' }"));
  await assert.rejects(compileAuthorConfig(url), /invalid_activity_date/);
});
