import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, lstat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createContext, Script, runInContext } from 'node:vm';
import { TextEncoder } from 'node:util';
import activities from '@sharpichka/sdk/activities';
import activityWorker, { parseActivityWorkerMessage } from '@sharpichka/sdk/activity-worker';

const fromRoot = path => new URL('../' + path, import.meta.url);
const inventory = JSON.parse(await readFile(fromRoot('sharpy.activity.package.json'), 'utf8'));
const manifest = JSON.parse(await readFile(fromRoot('sharpy.activity.json'), 'utf8'));

test('reviewable two-file artifact has exact digests, marker and matching entrypoint', async () => {
  assert.deepEqual(inventory.runtime, activityWorker.runtime);
  assert.equal(inventory.entrypoint, activities.openManifest(manifest).getEntrypoint());
  assert.deepEqual(inventory.files.map(file => file.path).sort(), [inventory.document, inventory.entrypoint].sort());
  assert.equal(inventory.files.length, 2);
  for (const file of inventory.files) {
    const stat = await lstat(fromRoot(file.path));
    assert(stat.isFile() && !stat.isSymbolicLink());
    const bytes = await readFile(fromRoot(file.path));
    assert.equal(file.size, bytes.byteLength);
    assert.equal(file.sha256, createHash('sha256').update(bytes).digest('hex'));
    assert.equal(file.mime, file.path === inventory.document ? 'text/html' : 'text/javascript');
  }
  assert(inventory.files.find(file => file.path === inventory.entrypoint).size <= 256 * 1024);
});

test('classic bundled worker runs the neutral counter without external capabilities', async () => {
  const script = new Script(await readFile(fromRoot(inventory.entrypoint), 'utf8'));
  const sent = [];
  const context = createContext({
    TextEncoder,
    capture: data => sent.push(JSON.parse(JSON.stringify(data))),
  });
  runInContext(`
    let receiver;
    const self = {
      addEventListener(name, callback) { if (name !== 'message') throw Error('unexpected'); receiver = callback; },
      postMessage(data) { capture(data); },
    };
    globalThis.receive = data => receiver({ data });
  `, context);
  script.runInContext(context);
  const event = async data => {
    runInContext('receive(' + JSON.stringify(data) + ')', context);
    await Promise.resolve();
  };
  await event({ kind: 'init', context: { activityId: 'hello-counter', view: 'overview' } });
  await event({ kind: 'event', id: 'increment', action: 'press' });
  await event({ kind: 'event', id: 'increment', action: 'press' });
  await event({ kind: 'event', id: 'unknown', action: 'press' });
  await event({ kind: 'event', id: 'reset', action: 'press' });
  assert.equal(sent.length, 4);
  assert(sent.every(parseActivityWorkerMessage));
  assert.deepEqual(sent.map(message => message.view.children[1].text), ['0', '1', '2', '0']);
});
