import assert from 'node:assert/strict';
import { readFile, lstat } from 'node:fs/promises';
import test from 'node:test';
import activities from '@sharpichka/sdk/activities';
import { Counter, openActivity } from '../dist/activity.js';
import { localCounterProgress, localCounterTarget, localCounterTitle } from '../dist/local-achievements.js';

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
  const activity = activities.openManifest(manifest);
  assert.equal(manifest.schemaVersion, 2);
  assert(!Object.hasOwn(manifest, 'requiresAccount'));
  assert.deepEqual(activity.getEffectiveScopes('guest'), ['activity:launch:guest']);
  assert.deepEqual(activity.getEffectiveScopes('account'), ['activity:launch:account']);
  assert.equal(activity.isAvailable(false), true);
  assert.equal(activity.isAvailable(true), true);
  assert.deepEqual(activity.getAchievements(), []);
  assert.throws(() => activities.openManifest({...manifest, requiresAccount:false}), /invalid_activity_manifest/);
  assert.throws(() => activities.openManifest({...manifest, scopes:['activity:launch:guest','achievements:progress:write:self']}), /invalid_activity_manifest/);
});

test('local-only JSON declaration and TypeScript rule evaluate without awarding durable achievements', () => {
  assert.equal(localCounterTarget,3);
  assert.equal(localCounterTitle,'Three presses');
  assert.deepEqual(localCounterProgress(0),{id:'three-presses',progress:0,completed:false,unlocked:false});
  assert.deepEqual(localCounterProgress(3),{id:'three-presses',progress:3,completed:true,unlocked:true});
  assert.equal(localCounterProgress(1000).progress,3);
  assert.throws(() => localCounterProgress(-1), /invalid_achievement_progress/);
  assert.deepEqual(activities.openManifest(manifest).getAchievements(),[]);
  assert.deepEqual(activities.openManifest(manifest).getScopes(), ['activity:launch:guest','activity:launch:account']);
});

test('npm dependency and lockfile pin published SDK 0.10.0', async () => {
  const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
  const lock=JSON.parse(await readFile(new URL('../package-lock.json',import.meta.url),'utf8'));
  const sdk=lock.packages['node_modules/@sharpichka/sdk'];
  assert.equal(pkg.dependencies['@sharpichka/sdk'],'0.10.0');
  assert.equal(sdk.version,'0.10.0');
  assert.equal(sdk.resolved,'https://registry.npmjs.org/@sharpichka/sdk/-/sdk-0.10.0.tgz');
  const installed = JSON.parse(await readFile(new URL('../node_modules/@sharpichka/sdk/package.json', import.meta.url), 'utf8'));
  assert.equal(installed.version, '0.10.0');
  assert.equal(sdk.integrity,'sha512-D0LMzFXKvVlxxKyNHl2FBB3ydjMLUQ7yYqS6wGE6OqQe8zzcUO1RlQ44VK8jsF30RqzktpCl2zl7gf0PZ4ZTlg==');
});
