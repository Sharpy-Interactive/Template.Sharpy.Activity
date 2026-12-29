import { lstat, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import activities from '@sharpichka/sdk/activities';
import achievements from '@sharpichka/sdk/achievements';

const root = new URL('../', import.meta.url);
const languages = ['ru', 'en', 'uk', 'be'];
export const authorEntrypoint = 'worker/activity.ts';
export const wireEntrypoint = 'dist/worker/activity.js';
export const encodeManifest = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');

// A build-time compatibility projector for *published* SDK 0.8. The platform
// receives only the ordinary generated, reviewed v2 wire manifest, never this
// config, the projector, or the author TypeScript. Replace by activities.define
// upon upgrading to the next published SDK.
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
export async function compileAuthorConfig(base = root) {
  await regularFile(base, authorEntrypoint, 256 * 1024);
  const config = await jsonFile(base, 'activity.config.json');
  if (!exact(config, ['id', 'views', 'scopes', 'availability'], ['immersiveViews', 'scopeJustifications', 'network'])) {
    throw new Error('invalid_activity_definition');
  }
  const localGoals = await jsonFile(base, 'local-achievements.json');
  if (!Array.isArray(localGoals) || localGoals.length !== 1 ||
    !exact(localGoals[0], ['id', 'progress']) || localGoals[0].id !== 'three-presses') {
    throw new Error('invalid_local_achievement_definition');
  }
  const goal = localGoals[0];
  const names = {}, descriptions = {}, titles = {}, goalDescriptions = {};
  for (const locale of languages) {
    const resource = await jsonFile(base, 'locales/' + locale + '.json');
    if (!exact(resource, ['locale', 'name', 'description', 'achievements']) || resource.locale !== locale ||
      !exact(resource.achievements, [goal.id])) throw new Error('invalid_activity_locales: ' + locale);
    const text = resource.achievements[goal.id];
    if (!exact(text, ['title', 'description'])) throw new Error('invalid_local_achievement_locales: ' + locale);
    names[locale] = resource.name;
    descriptions[locale] = resource.description;
    titles[locale] = text.title;
    goalDescriptions[locale] = text.description;
  }
  const definition = { ...goal, title: titles, description: goalDescriptions };
  // Use the real published validators for the wire contract and local goal.
  // A local progress catalog is not part of the reviewed activity manifest.
  if (goal.progress?.kind !== 'counter') throw new Error('invalid_local_achievement_definition');
  achievements.createRuleCatalog([definition], { [goal.id]: () => 0 });
  const metadata = { ...config, name: names, description: descriptions, schemaVersion: 2,
    sdkVersion: '1', entrypoint: wireEntrypoint };
  const manifest = activities.openManifest(metadata).toJSON();
  return {
    manifestBytes: encodeManifest(manifest),
    localGoalBytes: encodeManifest([definition]),
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const result = await compileAuthorConfig();
  await writeFile(new URL('../sharpy.activity.json', import.meta.url), result.manifestBytes);
  await writeFile(new URL('../src/local-achievements.json', import.meta.url), result.localGoalBytes);
}
