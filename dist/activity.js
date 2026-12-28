import { sharpy } from '@sharpichka/sdk/activities';
export function openActivity(manifest, locale = 'en') {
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
    get value() { return this.#value; }
    increment() { this.#value = Math.min(1000, this.#value + 1); return this.#value; }
    reset() { this.#value = 0; }
}
