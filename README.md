# Sharpy Activity starter

[Русский](README.ru.md) · [SDK documentation](https://github.com/Sharpy-Interactive/App.Sharpy.SDK/wiki)

Choose **Use this template** or **Fork** and clone your own copy. The example is a small standalone, local counter with a validated four-language metadata manifest. It uses the official `activities.openManifest()` (default import from `@sharpichka/sdk/activities`) SDK and includes a real declarative hosted worker package.

## Build and preview

Requires Node.js 22+, npm and Git (for cloning). The [public SDK](https://www.npmjs.com/package/@sharpichka/sdk) is pinned to version `0.8.0` in the npm lockfile; no GitHub credentials or SDK source builds are required.

```sh
npm ci
npm test
npm run verify
npm run demo
npm run preview
```

The last command opens a local-only preview at `http://127.0.0.1:4173` with the **actual bundled Worker**, the same SDK messages and bounded declarative UI. Choose a view and language, then exercise the counter buttons. The independent source-only demo remains available at `/local`. Startup verifies SHA-256 and snapshots the files; the Worker response CSP denies network access. Restart the server after changing your code. Stop with Ctrl+C. There are no API tokens, user data or production host permissions.

## Define your activity

- Edit root `sharpy.activity.json`: unique lowercase ID, name and description in all four locales (ru/en/uk/be), SDK version 1, allowed views (must include overview), optional immersive views, manifest schemaVersion 2, launch scopes and permanent or seasonal availability.
- The example declares only `activity:launch:guest` and `activity:launch:account`, so both guests and signed-in accounts may use the local counter. No achievement, identity or network scope is requested. Fresh manifests use `scopes`, not `requiresAccount`; sensitive achievement scopes require exact `scopeJustifications` and separately reviewed host authority. Declaring a scope does not grant access.
- `entrypoint` names a regular built JavaScript file inside this repository; URLs, traversal and symlinks are not allowed.
- Change `src/activity.ts`, `worker/activity.ts` and preview assets. Run the tests and commit the updated source, both manifests, the emitted `dist/activity.js` and `dist/local-achievements.*`, and the bundled `dist/worker/activity.js` so reviewers can verify the exact immutable Git revision. The checked-in build is intentionally small and reproducible; the local preview resolves the installed SDK from the immutable dependency.
- Review the [SDK wiki](https://github.com/Sharpy-Interactive/App.Sharpy.SDK/wiki) before changing the version pin.

### Local achievement rules

The counter's demo goal is declared with ID, four localized titles/descriptions and a counter target of three in `src/local-achievements.json`. Its condition is implemented in TypeScript in `src/local-achievements.ts`, using the SDK rule catalog. The bundled Worker displays local progress; resetting the counter resets the demo. This is a pure progress proposal, **not an award**, never persisted or linked to a Sharpy account. The activity manifest declares no achievement scopes or achievement definitions. For durable achievements a reviewed host must separately authorize the proper scopes and enforce trusted evidence; the client must never award itself achievements.

## Import into Sharpy

`npm run build` creates a single classic worker at `dist/worker/activity.js`, plus `sharpy.activity.package.json` with the exact two-file inventory, SHA-256 digests, MIME types and `hosted-worker-v1` runtime marker. The included HTML descriptor is inert, not served or executed. The worker renders a bounded text/heading/row/button counter through the SDK; it exposes no identity, network or achievement grants. The standalone preview remains independent. Its host uses `activityWorker.createViewSession()` to validate initialization, rendering and enabled button events, and terminates the worker when the protocol fails.

Git import is administrator-controlled: an explicitly permitted repository, full immutable commit SHA, valid manifests and ordinary Git blobs must undergo host review. Hosted worker preview requires administrator admission and is disabled by default; importing metadata or declaring the marker does not execute, publish or approve any package. Public launch is not enabled. Forks are development copies, not automatically eligible. No host credentials or private data are involved.

### Before submitting for review

1. Run `npm ci`, `npm test`, `npm run verify`, then open `npm run preview`. Verification detects digest mismatches, duplicate entries and symlinks; passing it does not constitute host approval.
2. Inspect `git diff` for tokens, secrets, personal information or unintended resources. Commit the source, both manifests and the build, then push the commit to your own repository.
3. Give the reviewer the repository URL and the full result of `git rev-parse HEAD`. Subsequent revisions must be reviewed independently; moving a branch does not overwrite the approved revision.

## Files

- `sharpy.activity.json`: strict metadata contract
- `src/activity.ts` / `dist/activity.js`: independent local counter and metadata demo
- `src/local-achievements.json` + `src/local-achievements.ts`: local declaration/TypeScript rule demonstration using `achievements.createRuleCatalog()`, with no publication or award authority
- `worker/activity.ts` / `dist/worker/activity.js`: reproducible hosted worker
- `worker/document.html`, `sharpy.activity.package.json`: inert descriptor and reviewed inventory
- `preview.html`, `preview-local.html`, `scripts/worker-preview-client.mjs`: actual Worker and independent local demo
- `scripts/verify-artifact.mjs`: local artifact integrity preflight
- `tests/activity.test.mjs`: SDK validation and behavior tests
- `package-lock.json`: exact npm SDK version, registry integrity and compiler version

No automatic deployment, npm publishing or production launch is configured.

## License

This starter is released under the [MIT License](LICENSE).
