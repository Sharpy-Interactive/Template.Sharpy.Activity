import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import activities from '@sharpichka/sdk/activities';
import { parseActivityWorkerRuntime } from '@sharpichka/sdk/activity-worker';
import { compileAuthorConfig, regularFile, encodeManifest } from './author-config.mjs';

const root = new URL('../', import.meta.url);
const documentPath = 'worker/document.html';
const entrypointPath = 'dist/worker/activity.js';
const maximumSizes = { 'text/javascript': 256 * 1024, 'text/html': 64 * 1024 };


function exactKeys(object, keys) {
  return object && typeof object === 'object' && !Array.isArray(object) &&
    Object.keys(object).length === keys.length && keys.every(key => Object.hasOwn(object, key));
}

export async function verifyArtifact(base = root) {
  const generated = await compileAuthorConfig(base);
  const manifestBytes = await regularFile(base, 'sharpy.activity.json', 64 * 1024);
  if (!manifestBytes.equals(generated.manifestBytes)) throw new Error('author_manifest_drift');
  for (const path of ['src/local-achievements.json', 'dist/local-achievements.json']) {
    const bytes = await regularFile(base, path, 64 * 1024);
    if (!bytes.equals(generated.localGoalBytes)) throw new Error('author_local_goal_drift: ' + path);
  }
  const manifest = JSON.parse(manifestBytes);
  const activity = activities.openManifest(manifest);
  const inventoryBytes = await regularFile(base, 'sharpy.activity.package.json', 64 * 1024);
  const inventory = JSON.parse(inventoryBytes);
  if (!exactKeys(inventory, ['schemaVersion', 'document', 'entrypoint', 'runtime', 'files']) ||
      inventory.schemaVersion !== 1 || inventory.document !== documentPath ||
      inventory.entrypoint !== entrypointPath || activity.getEntrypoint() !== entrypointPath ||
      !parseActivityWorkerRuntime(inventory.runtime) || !Array.isArray(inventory.files) ||
      inventory.files.length !== 2) throw new Error('invalid_artifact_inventory');
  const expected = new Map([[entrypointPath, 'text/javascript'], [documentPath, 'text/html']]);
  const files = new Map();
  for (const file of inventory.files) {
    if (!exactKeys(file, ['path', 'mime', 'size', 'sha256']) || expected.get(file.path) !== file.mime ||
        files.has(file.path) || !Number.isSafeInteger(file.size) || file.size < 1 ||
        typeof file.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(file.sha256)) {
      throw new Error('invalid_artifact_inventory_entry');
    }
    const bytes = await regularFile(base, file.path, maximumSizes[file.mime]);
    if (bytes.length !== file.size || createHash('sha256').update(bytes).digest('hex') !== file.sha256) {
      throw new Error('artifact_digest_mismatch: ' + file.path);
    }
    files.set(file.path, bytes);
  }
  if (!inventoryBytes.equals(encodeManifest(inventory))) throw new Error('noncanonical_artifact_inventory');
  return { activity, manifestBytes, inventoryBytes, files, inventory };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { activity, inventory } = await verifyArtifact();
  console.log('Verified', activity.getId(), inventory.runtime.kind, inventory.files.length + ' files');
  for (const file of inventory.files) console.log(file.sha256, file.path);
}
