import { lstat, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { isDeepStrictEqual } from 'node:util';
import activities from '@sharpichka/sdk/activities';
import achievements from '@sharpichka/sdk/achievements';

const root = new URL('../', import.meta.url);
const languages = ['ru', 'en', 'uk', 'be'];
export const authorEntrypoint = 'worker/activity.ts';
export const wireEntrypoint = 'dist/worker/activity.js';
export const encodeManifest = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');

// Local authoring only. The platform receives the generated, reviewed v2
// wire manifest, never executes this config, build script or TypeScript.
function exact(value, required, optional = []) {
  return value && typeof value === 'object' && !Array.isArray(value) &&
    required.every(key => Object.hasOwn(value, key)) &&
    Object.keys(value).every(key => required.includes(key) || optional.includes(key));
}

export async function regularFile(base, file, maximum = 64 * 1024) {
  const parts = file.split('/');
  for (let i = 1; i <= parts.length; i++) {
    const stat = await lstat(new URL(parts.slice(0, i).join('/'), base)).catch(() => null);
    if (!stat || stat.isSymbolicLink() || (i < parts.length ? !stat.isDirectory() : !stat.isFile() || stat.size > maximum)) {
      throw new Error('invalid_artifact_file: ' + file);
    }
  }
  const bytes = await readFile(new URL(file, base));
  if (bytes.length > maximum) throw new Error('invalid_artifact_file: ' + file);
  return bytes;
}

const jsonFile = async (base, file) => JSON.parse(await regularFile(base, file));
async function compile(base) {
  await regularFile(base, authorEntrypoint, 256 * 1024);
  await regularFile(base, 'activity.config.mjs');
  const resources = {};
  for (const locale of languages) resources[locale] = await jsonFile(base, 'locales/' + locale + '.json');
  const { default: config } = await import(new URL('activity.config.mjs', base).href);
  if (!config || !isDeepStrictEqual(config.locales, resources)) throw new Error('invalid_activity_locales: config');
  const localGoals = await jsonFile(base, 'local-achievements.json');
  if (!Array.isArray(localGoals) || localGoals.length !== 1 ||
    !exact(localGoals[0], ['id', 'progress']) || localGoals[0].id !== 'three-presses') {
    throw new Error('invalid_local_achievement_definition');
  }
  const goal = localGoals[0];
  const metadataLocales = {}, titles = {}, goalDescriptions = {};
  for (const locale of languages) {
    const resource = resources[locale];
    if (!exact(resource, ['locale', 'name', 'description', 'achievements']) || resource.locale !== locale ||
      !exact(resource.achievements, [goal.id])) throw new Error('invalid_activity_locales: ' + locale);
    const text = resource.achievements[goal.id];
    if (!exact(text, ['title', 'description'])) throw new Error('invalid_local_achievement_locales: ' + locale);
    metadataLocales[locale] = { locale: resource.locale, name: resource.name, description: resource.description };
    titles[locale] = text.title;
    goalDescriptions[locale] = text.description;
  }
  const definition = { ...goal, title: titles, description: goalDescriptions };
  // Use the SDK author config and local goal validators.
  // A local progress catalog is not part of the reviewed activity manifest.
  if (goal.progress?.kind !== 'counter') throw new Error('invalid_local_achievement_definition');
  achievements.createRuleCatalog([definition], { [goal.id]: () => 0 });
  const manifest = activities.define({ ...config, locales: metadataLocales }).toJSON();
  return {
    manifestBytes: encodeManifest(manifest),
    localGoalBytes: encodeManifest([definition]),
  };
}

/** Fresh module graph for each preflight/build, so edits to imported JSON or
 * Date-based metadata cannot be hidden behind Node's module import cache. */
export function compileAuthorConfig(base = root) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { base: base.href } });
    const timeout = setTimeout(() => { worker.terminate(); reject(new Error('author_config_timeout')); }, 5000);
    function done(callback, value) { clearTimeout(timeout); worker.terminate(); callback(value); }
    worker.once('message', message => {
      if (message.error) return done(reject, new Error(message.error));
      done(resolve, { manifestBytes: Buffer.from(message.manifestBytes), localGoalBytes: Buffer.from(message.localGoalBytes) });
    });
    worker.once('error', error => done(reject, error));
    worker.once('exit', code => { clearTimeout(timeout); reject(new Error('author_config_worker_exit: ' + code)); });
  });
}

if (!isMainThread) {
  try { parentPort.postMessage(await compile(new URL(workerData.base))); }
  catch (error) { parentPort.postMessage({ error: error instanceof Error ? error.message : 'invalid_activity_definition' }); }
} else if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const result = await compileAuthorConfig();
  await writeFile(new URL('../sharpy.activity.json', import.meta.url), result.manifestBytes);
  await writeFile(new URL('../src/local-achievements.json', import.meta.url), result.localGoalBytes);
}
