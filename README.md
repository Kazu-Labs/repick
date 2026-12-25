<h1 align="center"><img src="https://raw.githubusercontent.com/Kazu-Labs/repick/main/viewer/icon.svg" width="34" alt=""> Repick</h1>

<p align="center"><strong>Visual history for web apps. Bring back the style you liked and keep the code that works.</strong></p>

<p align="center">
  <a href="https://github.com/Kazu-Labs/repick/actions/workflows/checks.yml?query=branch%3Amain"><img src="https://github.com/Kazu-Labs/repick/actions/workflows/checks.yml/badge.svg?branch=main" alt="Repick checks on main"></a>
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#try-it">Try the demo</a> ·
  <a href="#framework-support">Frameworks</a> ·
  <a href="#mix-two-designs">Mix two designs</a> ·
  <a href="https://github.com/Kazu-Labs/repick/blob/main/CONTRIBUTING.md">Contribute</a>
</p>

Your coding agent fixed checkout but redesigned the button along the way. **Rewind** lets you point at the button, find its old look, and restore just its CSS classes. The new label and click handler stay in place. If recording was on, you can even recover a style you never committed.

![Repick selecting a button, restoring its old styling and testing the new Add stop flow in Roam](https://raw.githubusercontent.com/Kazu-Labs/repick/main/docs/rewind.gif)

**Local alpha · Framework-agnostic capture · MIT**

No account or model key required. Recording is opt-in. Your project starts with an empty timeline. The demo includes eight sample versions.

## Install

From a **trusted app folder** with its dependencies installed, run this with Node.js 24.11+ and npm. [No project handy? Try the demo.](#try-it)

```sh
npx @kazu-labs/repick@latest
```

Repick starts a supported dev server or serves a static `index.html`. If it cannot detect your stack, paste the address of your running local site when prompted. The first run can install headless Chromium. Set `CHROMIUM_PATH` to use an existing browser.

**Already running a server?** Attach to its local HTTP address. This works with server-rendered apps, custom build tools, and plain HTML. With no files, this command records visual history only.

```sh
npx @kazu-labs/repick@latest --url http://localhost:3000
```

1. Open the **Repick** URL printed in the terminal. It ends in `/__repick/`.
2. Click **Record**, check the file list and wait for the first snapshot. Use a page that is safe to reload with test data. History includes screenshots, element labels and full copies of selected files.
3. Edit and save a file. Click **Compare** when the next version appears. For supported styles, use **Inspect**, pick an element, select an earlier version and click **Preview style**.

Press **Ctrl+C** to stop. To pin [Repick](https://www.npmjs.com/package/@kazu-labs/repick) in your app instead, run `npm install -D @kazu-labs/repick && npx --no repick`. The unscoped npm package `repick` belongs to a different project.

## Framework support

| Project | What the launcher does | Example file for editing |
| --- | --- | --- |
| React with Vite 7 or 8 | Starts your Vite server and interactive viewer | `src/App.tsx`, `src/App.jsx` |
| Next.js | Starts Next dev | `app/page.tsx`, `pages/index.js` |
| Vue with Vite, Nuxt | Starts Vite or Nuxt | `src/App.vue`, `app/app.vue` |
| Svelte with Vite, SvelteKit | Starts Vite with your plugins | `src/App.svelte`, `src/routes/+page.svelte` |
| Astro | Starts Astro dev | `src/pages/index.astro` |
| Angular CLI | Starts the Angular dev server | `src/app/app.html` |
| Static HTML, CSS and JavaScript | Serves local files | `index.html`, `styles.css` |
| Django, Laravel, Rails and other local servers | Connect with `--url` for visual history | No backend template edits |

The standalone viewer shows **snapshots**. Open the app link to interact with the site. While recording, Repick reloads the page every few seconds in a fresh browser and skips identical captures. It cannot reuse your login. Third-party assets, WebSockets and requests that change server state may be blocked. React with the Vite plugin keeps its interactive preview and file watcher.

### Enable style restores

Pass project-relative files to override the detected entry or enable edits with `--url`. For example, to work on a Vue checkout running on port 5173, run this from its project root.

```sh
npx @kazu-labs/repick@latest --url http://localhost:5173/checkout src/Checkout.vue
```

For standalone previews, give the element a unique `id` or `data-rewind-id` and a literal class. In JSX use `className`. Record before and after a change. Repick only offers a restore when it can match the element and style on the current page.

```html
<button id="checkout" class="primary">Checkout</button>
```

- **Classes and Tailwind** work with the app’s existing stylesheets. Pass `--tailwind v4` or `--tailwind v3` for default utility previews. Your app must generate the classes after you apply them.
- **CSS and CSS Modules** require an explicit CSS path, for example `npx @kazu-labs/repick@latest index.html styles.css`. A simple top-level class or ID rule must match a single loaded rule and its current declarations. Module names must retain a recognizable local name. Restoring a shared rule affects every use.
- **Inline styles** support literal declarations and simple JSX objects with string values in standalone mode. A literal class takes priority. Dynamic bindings, spreads, nested rules and uncertain matches stay read-only.
- **Custom routes** use `--route /checkout`. For async content, add `--ready "#checkout"` to wait for a visible element.

Standalone previews apply styles to a fresh rendering in memory. They cannot verify framework compilation or interaction behavior. Review the diff before applying and test the result. [See how capture, file access and undo work](https://github.com/Kazu-Labs/repick/blob/main/SECURITY.md).

## Try it

Use Git, Node.js 24.11+ on the 24.x line and npm. The demo runs locally. The Chromium install is for screenshots and checks. Skip it if you have `/usr/bin/chromium` or set `CHROMIUM_PATH` to an existing browser executable.

```sh
git clone https://github.com/Kazu-Labs/repick.git
cd repick
npm ci
npx playwright-core install --only-shell chromium
npm run dev
```

Open the address Vite prints, usually [http://127.0.0.1:3000](http://127.0.0.1:3000). You’ll see **Roam**, a sample travel planner. Your first restore takes four steps.

1. Click **Try a restore** to select **Add stop** and open version **V03**. You can also use **Inspect** to pick an element yourself.
2. Click **Preview style**. The old orange button says *Edit day*. The proposed button keeps *Add stop* and the new handler.
3. Check the one-attribute diff and click **Apply to button**. Add a stop to see the new behavior in action.
4. Click **Undo** to restore the original file. If the file changed again, Repick offers a recovery copy.

> **Applying a style edits real source files.** Roam’s travel data resets on reload. Your source edits persist.

If Chromium reports missing libraries on Linux, run `npx playwright-core install --with-deps --only-shell chromium`. For help with a project of your own, see [troubleshooting](https://github.com/Kazu-Labs/repick/blob/main/docs/plugin.md#troubleshooting).

## Mix two designs

**Cherry** puts two saved designs beside a live result. Try choosing **A** for Add stop and **B** for Cover and Stop card.

![Cherry showing two live design sources and a combined travel planner with picks from both](https://raw.githubusercontent.com/Kazu-Labs/repick/main/docs/cherry.webp)

Click **Review** to compare the result at two widths and see how many places each edit affects. You can download a Git patch, export the selected classes as JSON, or apply the changes together.

For feedback, open **Rewind → Share** beside Pinned. Choose 2–8 screenshots to create an offline HTML file with blind voting and timeline playback. Check the full images before sharing them. Repick never sends the file or votes anywhere.

## Connect your app

**React with Vite** can also use the plugin directly. Run `npm install -D @kazu-labs/repick`, stop the launcher and add Repick to your existing Vite config. Use this setup for [custom checks, routes and Tailwind](https://github.com/Kazu-Labs/repick/blob/main/docs/plugin.md).

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import repick from '@kazu-labs/repick'

export default defineConfig({
  plugins: [react(), repick({ files: ['src/App.tsx'] })],
})
```

Run your usual dev command and open `/__repick/` on the local server. Repick stays out of production builds. The following limits apply to the React plugin.

| Capability | Scope |
| --- | --- |
| Capture and compare | One fixture and route per configuration, at 390, 1200 or 1440 px. Only edits made while recording can be captured automatically. |
| Select and restore | One literal `className` on an intrinsic JSX element in a selected JSX or TSX file. Dynamic expressions and spread props stay read-only. |
| Combine versions | Named elements across files or local branches. Shared definitions affect every use. Current behavior, data and imports stay in place. |
| Verify changes | Failed checks block applying. Missing checks are labeled and require acknowledgment. |
| Recover | One-step undo checks exact file contents. Files are replaced individually. An interrupted multi-file change may require manual recovery. |

The viewer follows your system theme until you choose light or dark. Press **I** to inspect, **← / →** to browse versions and **Esc** to cancel. For keyboard selection use **Inspect → Element list**.

Generation is optional in the Vite plugin. [Connect a generator](https://github.com/Kazu-Labs/repick/blob/main/docs/plugin.md#sources-for-cherry) or [configure the OpenAI adapter](https://github.com/Kazu-Labs/repick/blob/main/docs/plugin.md#optional-openai-adapter) to try up to three alternatives per request. Provider charges may apply.

## Help improve Repick

A small React example that Repick couldn’t safely restore makes a great [bug report](https://github.com/Kazu-Labs/repick/issues/new/choose). Use synthetic data. Recordings contain screenshots and complete copies of the selected files. Read the [security and recovery guide](https://github.com/Kazu-Labs/repick/blob/main/SECURITY.md) before recording or reporting a sensitive issue.

[Contributing](https://github.com/Kazu-Labs/repick/blob/main/CONTRIBUTING.md) · [Code of conduct](https://github.com/Kazu-Labs/repick/blob/main/CODE_OF_CONDUCT.md) · [Changelog](https://github.com/Kazu-Labs/repick/blob/main/CHANGELOG.md) · [MIT license](https://github.com/Kazu-Labs/repick/blob/main/LICENSE) · [Third-party notices](https://github.com/Kazu-Labs/repick/blob/main/THIRD_PARTY.md)
