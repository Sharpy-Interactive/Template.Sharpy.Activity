# Sharpy Activity starter

[Русский](README.ru.md) · [SDK documentation](https://github.com/Sharpy-Interactive/App.Sharpy.SDK/wiki)

Choose **Use this template** or **Fork** and clone your own copy. The example is a small standalone, local counter with a validated four-language metadata manifest. It uses the official `sharpy.activities.openManifest()` SDK.

## Build and preview

Requires Node.js 22+, npm and Git (for cloning). The [public SDK](https://www.npmjs.com/package/@sharpichka/sdk) is pinned to version `0.1.0` in the npm lockfile; no GitHub credentials or SDK source builds are required.

```sh
npm ci
npm test
npm run demo
npm run preview
```

The last command serves a local-only preview at `http://127.0.0.1:4173`. Open it, choose a language, increment and reset the counter. Stop the local server with Ctrl+C. There are no API tokens, external requests or privileged host calls in the preview.

## Define your activity

- Edit root `sharpy.activity.json`: unique lowercase ID, name and description in all four locales (ru/en/uk/be), SDK version 1, allowed views (must include overview), optional immersive views, account requirement and permanent or seasonal availability.
- `entrypoint` names a regular built JavaScript file inside this repository; URLs, traversal and symlinks are not allowed.
- Change `src/activity.ts` and preview assets. Run the tests and commit the updated source, manifest, and generated `dist/activity.js` so reviewers can verify the exact Git revision. The checked-in build is intentionally small and reproducible; the local preview resolves the installed SDK from the immutable dependency.
- Review the [SDK wiki](https://github.com/Sharpy-Interactive/App.Sharpy.SDK/wiki) before changing the version pin.

## Import into Sharpy

Git import is an administrator-controlled **metadata-only** workflow: a repository in the Sharpy-Interactive organization must be explicitly permitted, an immutable full commit SHA selected, a valid manifest and ordinary entrypoint blob present, and moderation completed. A fork in another account is a development copy, not automatically eligible for import. It is not automatic execution, publication, or approval of third-party JavaScript. External activity runtime admission and trusted artifact assembly are not available in this version. The local sample does not expose host identity, host data, arbitrary network access, or a token.

## Files

- `sharpy.activity.json`: strict metadata contract
- `src/activity.ts` and `dist/activity.js`: reproducible example entrypoint
- `preview.html`, `preview.css`, `scripts/preview*.mjs`: private loopback browser demo
- `tests/activity.test.mjs`: SDK validation and behavior tests
- `package-lock.json`: exact npm SDK version, registry integrity and compiler version

No automatic deployment, npm publishing or production launch is configured.

## License

This starter is released under the [MIT License](LICENSE).
