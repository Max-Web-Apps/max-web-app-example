# Working on max-web-app-example

This standalone TypeScript and Vite project demonstrates the browser APIs of
[mwa.js](https://github.com/Max-Web-Apps/mwa.js), the SDK for MAX mini apps.
Open this repository root in OpenCode and select the OpenAI provider through
OpenCode's normal authentication flow. Keep credentials and machine-specific
configuration outside Git.

## Structure and contracts

- `index.html` defines the controls. `src/main.ts` wires them to the SDK and
  manages the session, subscriptions and result log. Keep control IDs in sync
  with the TypeScript and browser tests.
- `src/actions.ts` maps demo actions to SDK helpers and Bridge methods.
  Preserve its typed coverage of client methods when the SDK surface changes.
- `src/mock.ts` provides the in-memory client used only with `?mock=1`.
  Preserve explicit mock opt-in, simulated Back events, and success, cancel and
  error outcomes. Pass the mock to `init({ webApp })`.
- Use the SDK's own Bridge in MAX. Use `isMWA()` and preserve cleanup on reconnect.
  Server-side authorization belongs in the
  [SDK documentation](https://max-web-apps.github.io/mwa.js/platform/authorization.html).
- This repo uses npm and consumes `@mwa.js/sdk` from the public registry.
  Treat `package-lock.json` as the source of truth for the demo's installed
  version. When updating the dependency, commit the regenerated registry lockfile
  and verify it with `npm ci`. SDK fixes belong in the SDK repository.

## Commit messages and pull requests

- Write commit subjects and bodies and pull request titles and descriptions as
  a record of what was done («Что было сделано»). Use completed-action wording
  instead of imperatives or infinitives that read like a to-do list
  («Что сделать»).
- Keep Conventional Commit prefixes where used: `feat(demo): добавлен вывод
  результатов под кнопками`, rather than `feat(demo): добавить вывод
  результатов под кнопками`. In descriptions, state what changed and which
  checks actually passed.

## Development and verification

Use Node.js 24. Run commands from this repository root.

```sh
npm ci
npm run dev
npm run check
```

Open the URL Vite prints and add `?mock=1`. The check command runs the build,
type checking, lint and Vitest. `src/mock.test.ts` covers the simulated client.
For UI or integration changes, also run the Playwright suite on the built app.

```sh
npx playwright install chromium
npm run build
npm run test:browser
```

Playwright serves the preview on port 5183 and covers normal browser startup,
the mock controls, synthetic WebView and iframe transports. Set
`PLAYWRIGHT_CHANNEL=msedge` to use an installed Edge. Keep build artifacts,
test output and credentials out of Git. A real MAX check requires an HTTPS URL
configured in a MAX bot. Report synthetic and real client results separately.

## Deployment

The Pages workflow deploys from `main`. Keep Vite's production base and the
browser test URLs aligned with `/max-web-app-example/`.
[Published demo with mock enabled](https://max-web-apps.github.io/max-web-app-example/?mock=1)
