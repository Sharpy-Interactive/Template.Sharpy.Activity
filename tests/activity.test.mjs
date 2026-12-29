import assert from 'node:assert/strict';
import { readFile, lstat } from 'node:fs/promises';
import test from 'node:test';
import { sharpy } from '@sharpichka/sdk/activities';
import { Counter, openActivity } from '../dist/activity.js';

const manifest = JSON.parse(await readFile(new URL('../sharpy.activity.json', import.meta.url), 'utf8'));

test('real SDK validates four localized manifest entries and committed JS entrypoint', async () => {
  for (const locale of ['en','ru','uk','be']) {
    const activity = openActivity(manifest, locale);
    assert.equal(activity.name, manifest.name[locale]);
    assert.equal(activity.description, manifest.description[locale]);
    assert.deepEqual(activity.views, ['overview','counter']);
    assert.equal(activity.available, true);
    assert.equal(activity.entrypoint, 'dist/worker/activity.js');
  }
  assert.equal((await lstat(new URL('../dist/worker/activity.js', import.meta.url))).isFile(), true);
});

test('real SDK rejects unsafe or incomplete imported metadata', () => {
  for (const entrypoint of ['../secret.js','https://example.invalid/x.js','dist/../../x.js']) {
    assert.throws(() => openActivity({ ...manifest, entrypoint }), /invalid_activity_manifest/);
  }
  assert.throws(() => openActivity({ ...manifest, name: { en: 'Only English' } }), /invalid_activity_manifest/);
});

test('counter is isolated per instance, limited, and resettable', () => {
  const first = new Counter();
  const another = new Counter();
  for (let i=0; i<1001; i++) first.increment();
  assert.equal(first.value, 1000);
  assert.equal(another.value, 0);
  first.reset();
  assert.equal(first.value, 0);
});

 test('v2 launch scopes authorize either launch mode without requesting privileged operations', () => {
  const activity = sharpy.activities.openManifest(manifest);
  assert.equal(manifest.schemaVersion, 2);
  assert(!Object.hasOwn(manifest, 'requiresAccount'));
  assert.deepEqual(activity.getEffectiveScopes('guest'), ['activity:launch:guest']);
  assert.deepEqual(activity.getEffectiveScopes('account'), ['activity:launch:account']);
  assert.equal(activity.isAvailable(false), true);
  assert.equal(activity.isAvailable(true), true);
  assert.deepEqual(activity.getAchievements(), []);
  assert.throws(() => sharpy.activities.openManifest({...manifest, requiresAccount:false}), /invalid_activity_manifest/);
  assert.throws(() => sharpy.activities.openManifest({...manifest, scopes:['activity:launch:guest','achievements:progress:write:self']}), /invalid_activity_manifest/);
});
