import { sharpy } from '@sharpichka/sdk/activities';

type Locale = 'en' | 'ru' | 'uk' | 'be';

export function openActivity(manifest: unknown, locale: Locale = 'en') {
  const activity = sharpy.activities.openManifest(manifest);
  return {
    id: activity.getId(),
    name: activity.getName(locale),
    description: activity.getDescription(locale),
    views: activity.getViews(),
    available: activity.isAvailable(false),
    entrypoint: activity.getEntrypoint(),
  };
}

/** Pure, local demo state; no host/user identity, arbitrary network or API token. */
export class Counter {
  #value = 0;
  get value(): number { return this.#value; }
  increment(): number { this.#value = Math.min(1000, this.#value + 1); return this.#value; }
  reset(): void { this.#value = 0; }
}
