import achievements, { type AchievementDefinition } from '@sharpichka/sdk/achievements';
import metadata from './local-achievements.json' with { type: 'json' };

/** Example-only declarations; not added to the activity manifest and no
 * durable achievement scopes or host reads/writes. */
const definitions: readonly AchievementDefinition<'three-presses'>[] = metadata.map(definition => {
  if (definition.id !== 'three-presses' || definition.progress.kind !== 'counter') {
    throw new TypeError('invalid_local_achievement_definition');
  }
  return {
    id: definition.id, title: definition.title, description: definition.description,
    progress: { kind: definition.progress.kind, target: definition.progress.target },
  };
});
const goal = definitions[0];
if (!goal) throw new Error('local_achievement_missing');
const target = goal.progress.target;

const catalog = achievements.createRuleCatalog<{ presses: number }, 'three-presses'>(definitions, {
  'three-presses': evidence => Math.min(target, evidence.presses),
});

export function localCounterProgress(presses: number) {
  return catalog.evaluateOne('three-presses', { presses });
}
export const localCounterTarget = target;
export const localCounterTitle = achievements.localize(goal.title, 'en');
