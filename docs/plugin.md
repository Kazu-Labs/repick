# Connect Repick to a React and Vite project

For Next.js, Vue, Svelte, Astro, Angular, static sites or an existing server, see [framework support](../README.md#framework-support).

Use an existing React app with Vite 7 or 8, a root base path, and a repeatable fixture that works without a sign-in. Start with a disposable project or keep a backup. Keep the Vite server on loopback.

## Quick start

From your React app’s root directory, install Repick from npm and start your app with the plugin enabled.

```sh
npm install -D @kazu-labs/repick && npx --no -- repick --web
```

Open the **Repick** URL printed in the terminal. The launcher runs on loopback and detects `tsconfig.app.json` when present. See [Visual history](../README.md#visual-history) for your first recording.

To record a specific route, stop the launcher with **Ctrl+C** and pass the component paths and route.

```sh
npx --no -- repick src/App.tsx src/Cart.tsx --route /cart
```

Use forward slashes and list only files you want recorded. For React with Vite, Repick looks for `src/App.tsx` first, then `src/App.jsx`. Without either file, pass a path for plugin mode or use the standalone snapshot viewer. If the plugin is already in your Vite config, start your normal dev server instead. The launcher and plugin share the same local history when the file list, fixture, project and route match.

## Install from source

Skip this section if you used the [packaged version](../README.md#install).

Use Node 24.11+ on the 24.x line. From the Repick checkout, build the viewer and create the plugin archive.

```sh
npm ci
npm pack
```

In your app directory, install the archive as a dev dependency. These commands assume your app and `repick` are sibling directories. Adjust the path if needed.

```sh
npm install -D ../repick/kazu-labs-repick-0.3.0-alpha.1.tgz
```

Run `npx playwright-core install --only-shell chromium` in the app if you haven’t installed the matching browser yet. You can also use `/usr/bin/chromium` or set `CHROMIUM_PATH` to your browser executable.

The local archive path is saved in your app’s package files. For a team project, make the same archive available to every developer and CI before committing that dependency.

## Configure the plugin

Add the plugin to your existing Vite configuration. Replace the filenames and route with ones in your project. Keep the rest of your app's plugins.

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import repick from '@kazu-labs/repick'

export default defineConfig({
  plugins: [
    react(),
    repick({
      name: 'Storefront',
      files: ['src/App.tsx'],
      route: '/',
      fixture: 'sample-cart-v1',
      mask: ['[data-private]'],
    }),
  ],
})
```

The paths are relative to the Vite project root. Use explicit files, with no globs, symlinks, dependency directories or secrets. The route is a plain local pathname. If your app already serves all the needed CSS, leave `tailwind` unset. For Tailwind 3, add `tailwind: {}` for default utilities or pass your own theme configuration. Repick generates preview utilities in memory. Your app must still build them normally from its source after applying.

For default Tailwind 4 utilities, set `tailwind: 'v4'`. This generates preview rules without a second reset. Your app still needs its own Tailwind 4 build. For custom v4 utilities or themes, omit the option and supply the needed CSS in the app. The demo and config objects continue to use Tailwind 3.

Give each style you want to combine a stable name.

```tsx
<button data-rewind-id="Checkout" className="rounded-lg bg-blue-600 px-4 py-2 text-white">
  Checkout
</button>
```

Restart Vite and open the **Repick** URL it prints. Choose **Record**, check the source list, confirm, and wait for a baseline. Change a literal class in your editor. After the new version appears, inspect the button and choose the earlier version. Pause when you finish.

## Checks and boundaries

Add these options inside `repick({ ... })` as appropriate for your fixture.

```ts
ready: '[data-fixture-ready]',
tsconfig: 'tsconfig.app.json',
protect: ['[data-site-header]'],
async check(page) {
  await page.getByRole('button', { name: 'Checkout' }).click()
  await page.getByRole('heading', { name: 'Review order' }).waitFor()
},
```

- **ready** waits for the first match to become visible. Recordings have an eight-second settle budget. Serve assets locally, use deterministic fixture data and avoid animation. Use a fresh fixture name after incompatible data changes.
- **check** receives a fresh Playwright page. Throw on failure. Use a test-only interaction without real purchases, writes or emails. Each reviewed width runs separately.
- **protect** requires a unique selector for each protected region. Repick compares its bounds and screenshot bytes with the baseline. A change blocks the edit. Use stable regions without clocks or random data.
- **mask** hides matching regions in saved screenshots. Text fields are masked by default. Masking never redacts source code. Avoid sensitive fixtures entirely.
- **tsconfig** defaults to the project root's tsconfig.json. If your Vite template uses project references, set `tsconfig` to the file that includes the component, typically `tsconfig.app.json`. Repick uses TypeScript 7 for preview checks. Missing coverage and unchecked JSX are labeled unverified.
- **data-rewind-id** identifies a style slot. Use a unique stable string per definition. Keep names consistent between branches. Rewind can match unambiguous unnamed nodes by syntax path. Cherry requires names. The `data-rw` attribute is reserved.

## Sources for Cherry

Use two recorded versions, or choose **Add source** to import styles from a local branch. Branch import reads the allowlisted files with Git and matches literal classes by slot. Both candidates run with the current application code, data and event handlers. A branch with different dependencies or routes cannot replace them. The three canvases are interactive iframes. Review rebuilds the selected changes from source in isolated browser contexts.

A project can supply a trusted `generate` callback. The example below exercises the adapter locally, without an AI provider. Replace the body with your own authorized generator to use a model. Each run receives a brief, a zero-based index and named slot keys with their existing classes. Return only the changed keys. Unrecognized slots and unsupported strings are rejected.

```ts
async generate({ slots, index }) {
  const button = slots.find(s => s.slot === 'Checkout')
  if (!button) throw Error('Add the Checkout slot first')
  const shape = ['rounded-full', 'rounded-none', 'rounded-xl'][index]
  return { [button.key]: shape + ' bg-blue-600 px-4 py-2 text-white' }
},
```

The UI allows 1–3 runs per request. Runs may execute concurrently. A failed run leaves successful alternatives available. Repick does not enforce a dollar budget. Set spending limits with your provider. No brief is stored by Repick. Callbacks run as trusted server code and can transmit data.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| **Choose a component** | Run the launcher from the folder containing your app’s `package.json`. If you want a different file, pass a path explicitly, e.g. `npx --no -- repick src/Cart.tsx --route /cart`. |
| Empty timeline | Confirm recording, the selected width, route, and fixture. No Git history is automatically imported. |
| No selectable targets | The module must render a visible intrinsic element on the configured route. Select the right file and restart Vite. |
| Read-only target | Use one literal className and a stable ID. Pick the definition, never one runtime occurrence. |
| Missing style rule | Check the app stylesheet, Tailwind 3 config or `tailwind: 'v4'` for default Tailwind 4 utilities. Older classes may no longer exist in your theme. |
| Stale review | Keep your edits, return to the selection and review again. A previously reviewed patch can still be downloaded in Cherry. |
| Browser unavailable | Install Chromium for the project's Playwright version or set CHROMIUM_PATH, then restart Vite. |

See [the typed option contract](../plugin/index.d.mts) and [the multi-file integration test](../tests/plugin.test.mjs).

## Optional OpenAI adapter

To enable the built-in Responses API adapter, add this import in your Vite configuration.

```ts
import { openaiStyles } from '@kazu-labs/repick/openai'
```

Add `generate: openaiStyles()` inside your existing Repick options. Set `OPENAI_API_KEY` in the **server process environment** and restart Vite. Never put a key in the source or in a variable prefixed with `VITE_`. The default model is `gpt-4.1-mini`. Use `openaiStyles({ model: 'your-model-id' })` for a Responses API model with structured output support.

Choose **Cherry → Add source**. Review the brief and run count before clicking Generate. Each run makes one request with the design instructions, your brief, the alternative number and slot keys, names and class strings. The adapter requests `store: false`, uses a 60-second timeout and limits output to 1,600 tokens per request. Provider billing and data policies still apply. It sends no screenshot or project file. Remove the adapter to disable generation. Standard Rewind and manual Cherry remain available offline.
