<h1 align="center"><img src="https://raw.githubusercontent.com/Kazu-Labs/repick/main/viewer/icon.svg" width="34" alt=""> Repick</h1>

<p align="center"><strong>Keep the fix. Undo the rest.</strong></p>

<p align="center">
  <a href="https://pypi.org/project/repick/"><img src="https://img.shields.io/pypi/v/repick?include_prereleases&label=PyPI" alt="Repick on PyPI"></a>
  <a href="https://github.com/Kazu-Labs/repick/actions/workflows/checks.yml?query=branch%3Amain"><img src="https://github.com/Kazu-Labs/repick/actions/workflows/checks.yml/badge.svg?branch=main" alt="Repick checks on main"></a>
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="https://www.npmjs.com/package/@kazu-labs/repick">npm</a> ·
  <a href="https://pypi.org/project/repick/">PyPI</a> ·
  <a href="#undo-a-prompt">Undo a prompt</a> ·
  <a href="#your-first-restore">First restore</a> ·
  <a href="#compare-results">Compare results</a> ·
  <a href="#coding-agents">Coding agents</a> ·
  <a href="#visual-history">Web apps</a> ·
  <a href="https://github.com/Kazu-Labs/repick/blob/main/CONTRIBUTING.md">Contribute</a>
</p>

Your agent fixed cart quantities and accidentally changed the free shipping threshold. Repick lets you restore just the shipping function and keep the cart fix. It records local checkpoints for any coding project, with or without Git.

## Install

From a trusted project folder, run one command with [uv](https://docs.astral.sh/uv/) to install and launch the local dashboard.

```sh
uvx repick
```

Open the **Repick** link in your terminal. Review **Capture scope** and exclude private paths with `.repickignore`. Choose **Protect this project** to save a starting point and record saved edits. **Pause** disables automatic resume. Press **Ctrl+C** to stop the dashboard.

**Want to try it first?** Run `uvx repick demo` from any folder. Open the link and choose **Restore 1 change**. Free shipping returns to $75 while the cart total stays at $60. The demo uses sample data. You can also [download the offline demo](https://github.com/Kazu-Labs/repick/releases/download/v0.6.0-alpha.1/repick-demo.html) or [watch the walkthrough](https://github.com/Kazu-Labs/repick/releases/download/v0.6.0-alpha.1/walkthrough.mp4).

### Other ways to start

| Goal | Command |
| --- | --- |
| Choose a project with the desktop folder picker | `uvx repick desktop` |
| Upgrade from an older uv cache | `uvx --refresh repick@latest` |
| Run this exact Python release | `uvx --refresh repick@0.10.0a1` |
| Install or upgrade in a Python 3.10+ virtual environment | `python -m pip install --upgrade --pre repick && repick` |
| Use the npm edition with Node.js 24.11+ | `npx @kazu-labs/repick@latest` |

The [Python 0.10.0a1 alpha](https://pypi.org/project/repick/0.10.0a1/) installs its own Node runtime. Use `repick` after installing with pip, or replace `repick` with `uvx repick` in the examples. No Git, account or API key is required. History is local and plaintext by default, including eligible untracked files.

The [npm package](https://www.npmjs.com/package/@kazu-labs/repick) and downloadable editor extension are on the 0.6 alpha. Use npm for visual web capture, automatic agent hooks and optional native parsers. The unscoped npm package belongs to a different project.

### Editor

**Using VS Code or Cursor?** [Download the pre-release extension](https://github.com/Kazu-Labs/repick/releases/download/v0.6.0-alpha.1/repick-0.6.0.vsix), run **Extensions: Install from VSIX**, then try **Repick: Save Checkpoint** in a trusted local folder. [Editor guide](https://github.com/Kazu-Labs/repick/blob/main/editor/README.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Kazu-Labs/repick/main/docs/code-dark.png">
  <img alt="Repick comparing Python shipping logic and cart quantities with the checkpoint before a prompt" src="https://raw.githubusercontent.com/Kazu-Labs/repick/main/docs/code.png">
</picture>

**Local alpha · MIT · Light and dark modes**

### Try the 0.14 source preview

From this checkout with Node.js 24.11+, run `npm ci && npm run build:viewer && node plugin/cli.mjs desktop`. The published packages above still use their previous versions.

- **Ask Repick** to “undo last three prompts but keep database changes”, or choose **Deleted functions** to review a missing declaration.
- **Stay in the terminal** with `repick restore`. Select a file or function, read the diff, confirm and undo if needed.
- **Find a tested fix** with `repick rescue -- node --test` after recording a passing and failing run of that same command with `repick test -- node --test`. Use trusted projects only. Test copies share your permissions and environment.

[Preview guide and recovery recipes](https://github.com/Kazu-Labs/repick/blob/main/docs/recovery.md)

### New in Repick 0.10 for Python

1. Open **Capture scope** to search paths, inspect skipped files and copy rules for `.repickignore`. Choose **Rescan** after updating the file.
2. Try “undo last 2 prompts except tests”. Review the diff and the files you’re keeping. **Edit selection** returns to your file and function choices.
3. Optionally run tests on a disposable copy. Results appear in the review. Failed checks and recognized zero-test runs block that restore.

The shield opens agent connections and background recording settings.

[Recovery plans](https://github.com/Kazu-Labs/repick/blob/main/docs/preview.md) · [Desktop and editor builds](https://github.com/Kazu-Labs/repick/blob/main/docs/preview.md#build-downloads) · [Compare a GitHub PR](https://github.com/Kazu-Labs/repick/blob/main/docs/preview.md#compare-a-github-pull-request)

<details>
<summary>Run from source with Node.js 24.11+</summary>

Run these commands in a new directory.

```sh
git clone https://github.com/Kazu-Labs/repick.git
cd repick
npm ci && npm run build:viewer
```

From a trusted project, run `node /absolute/path/to/repick/plugin/cli.mjs` in place of `repick` below. Use the path to your clone.

</details>

### Recover your work

| I want to… | Where to start |
| --- | --- |
| Undo my last change | Press **Ctrl+Alt+R** in the dashboard, or run `repick quick`. Review before applying. |
| Bring back a function | Search for `bring back my checkout function from yesterday`. Open a matching diff. |
| Restore a deleted file | Choose **Recover a file** or run `repick recover`. Git can help even on a first run. |
| Stay in VS Code or Cursor | Use **Repick: Save Checkpoint** and open the dashboard to review changes. |
| Test a restore | Choose **Prepare check**, then run `repick validate --auto` in a trusted project. |

[Setup, smart recovery and updates](https://github.com/Kazu-Labs/repick/blob/main/docs/quickstart.md) · [Privacy and storage](https://github.com/Kazu-Labs/repick/blob/main/SECURITY.md)

<details>
<summary>More ways to recover work</summary>

- **Lost files?** Run `repick recover` to find missing files in local history and Git. Select several to review and restore together. This works on your first run if Git has a copy.
- **Already committed the deletion?** Run `repick recover src/cart.py` with the original path. Choose a saved copy or an earlier commit and review the diff. Applying changes leaves Git staging and branches alone.
- **Agent stopped midway?** Run `repick status` or open the prompt on the dashboard to inspect changed files. Use `repick end` to save the result or `repick close` to keep the existing snapshots. Both leave your files untouched. [How shared and interrupted prompts work](https://github.com/Kazu-Labs/repick/blob/main/docs/prompts.md#interrupted-and-shared-prompts)
- **Undo a session.** Open **Recent work** to see nearby saves grouped by time and named after the edits. Choose **Undo session**, keep the parts you want and review the diff. You decide when to apply.
- **Change your mind.** Use **Undo** and **Redo** across restarts. **Details → Undo all** returns affected files to their state before the retained restores when safe. Repick keeps up to 20 restores within a 64 MiB budget.
- **Explain a fix.** Choose **Export recovery report** during review or **Details → Prepare recovery report** after applying. HTML and Markdown stay local. File paths and code are opt-in.
- **Keep Repick nearby.** Run `repick menu` for the experimental macOS menu bar or Windows tray. Press Ctrl+Option+R on macOS or Ctrl+Alt+R on Windows to review the last change. [Desktop setup](https://github.com/Kazu-Labs/repick/blob/main/docs/workflows.md#desktop-menu)
- **Remember this folder.** Choose **Record**, review the included files and check **Resume when I reopen Repick here**. **Pause** turns off automatic resume. From the CLI, `repick init --auto` saves a starting point and enables resume on the next dashboard launch.
- **Recover a failed test.** Run `repick test -- python -m unittest` before and after a change. When a matching test goes from passing to failing, choose **Preview recovery**. Review each file before applying and run your tests again.
- **Find a change.** In history search, try `login yesterday` or `undo the last Claude change but keep the styling` and press Enter. The second query needs a recorded Claude prompt. It keeps stylesheet files unchecked. Check inline styles yourself.
- **Check your history.** Open **Capture scope → Storage and privacy → Verify history** or run `repick verify`.

</details>

## Quick commands

Run these in a trusted project. With pip, replace `uvx repick` with `repick`. Automatic agent hooks need npm.

| Goal | Run in your project |
| --- | --- |
| Save a starting point and optionally connect detected agents | `uvx repick init` |
| Check privacy, hook setup and recorder status | `uvx repick doctor` |
| Review the last prompt or the last three | `uvx repick undo` or append `3` |
| Find code in a passing test snapshot | `uvx repick find "when authentication worked"` |
| Open the macOS menu bar companion | `uvx repick menu` with Xcode Command Line Tools |

Use **History** to browse the timeline, **Compare** to inspect a diff and **Restore** to choose a restore. Use `uvx repick quick` to jump straight to the last change.

[Connect Claude Code, Codex or Cursor](https://github.com/Kazu-Labs/repick/blob/main/docs/workflows.md#set-up-your-agent) · [Homebrew, editor and benchmarks](https://github.com/Kazu-Labs/repick/blob/main/docs/distribution.md) · [Encrypted content](https://github.com/Kazu-Labs/repick/blob/main/docs/workflows.md#optional-encrypted-content)

## Undo a prompt

1. Click **Start prompt** and give it a short label before asking an agent to edit your project.
2. Click **Finish prompt** when the agent stops. Repick records all saved changes during the interval. Work in one agent session at a time per folder.
3. Open **Undo prompts**, select the turns to reverse, and uncheck files you want to keep. Expand **Choose functions or lines** to restore only part of a file. Repick skips conflicts and preserves later edits where it can.
4. Review the diff. Optionally run checks on a private copy before applying. **Undo** remains available afterward.

Press **⌘K** or **Ctrl+K** to search actions and local history. Try `before I changed pricing` or `last passing`. In the timeline search box, press Enter to include saved code. Choose **Make a replay or blind vote** under **Actions** (**Advanced** in 0.10) to create a GIF, an offline review or a two-option blind vote. Inspect every frame for sensitive data.

[Examples](https://github.com/Kazu-Labs/repick/blob/main/examples/README.md) · [Prompt hooks and experiments](https://github.com/Kazu-Labs/repick/blob/main/docs/prompts.md) · [VS Code and Cursor](https://github.com/Kazu-Labs/repick/blob/main/editor/README.md) · [Roadmap](https://github.com/Kazu-Labs/repick/blob/main/ROADMAP.md)

## Your first restore

1. Open **Capture scope** and check the file list. Add private paths to `.repickignore`. Save a checkpoint to name a starting point or record as you work to save changes every two seconds.
2. Edit and save a file. If recording is off, click **Refresh**. Select the earlier version in the timeline to compare it with **Working files**.
3. Select **Pick file** or **Pick parts**. You can pick a function from one version and a change in a different file from another.
4. Click **Review picks**. Read the combined diff, then **Apply restore** to edit the files. Run your tests. **Undo** can reverse the latest restore if the files still match.

| What you work on | What you can recover or compare |
| --- | --- |
| Any eligible UTF-8 source, config or document | Files, deleted files and changed groups of lines |
| Python, JavaScript and TypeScript | Recognized named functions and methods |
| Go, Rust, Java and Swift | Named functions and methods with optional native parsers |
| Jupyter notebooks | Cells with matching unique IDs, including saved outputs |
| Backend, CLI and test projects | Terminal output, local HTTP responses, exit status and elapsed time |
| Mobile apps and charts | Source changes plus side-by-side imported screenshots |
| Web apps | Code history plus [visual snapshots and style restores](#visual-history) |

**Check your scope before recording.** History includes full text and can contain secrets. Repick skips common credential files, binary data, links, dependencies and ignored paths. Detection is best effort. Limits include 1 MiB per file, 5,000 files and 50 MiB per scan. For a monorepo, start in a subfolder. [Scope, retention and recovery](https://github.com/Kazu-Labs/repick/blob/main/docs/code.md).

## Compare results

Run a command in a second terminal from the same project. Each run saves the starting files and attaches its result. Select two saved versions using the timeline and the **Working files** menu. Compare output, status and timing in **Results**.

```sh
npx @kazu-labs/repick@latest run -- python main.py
npx @kazu-labs/repick@latest test -- npm test
npx @kazu-labs/repick@latest probe http://localhost:3000/health
npx @kazu-labs/repick@latest image screenshot.png
```

**Last passing** shows successful test runs where eligible files matched at the start and finish. Check which command passed and rerun your tests after restoring.

**Found a regression?** If the same test command previously passed, Repick flags the interval. Run `npx @kazu-labs/repick@latest trace -- npm test` to reproduce the baseline and find the first failing prompt in disposable copies. They omit ignored dependencies. Commands run with your privileges. [How tracing works](https://github.com/Kazu-Labs/repick/blob/main/docs/workflows.md#find-a-regression).

Only run trusted programs and safe local GET routes. Screenshots and output are stored as supplied. Repick does not start a simulator, run notebook cells or deploy infrastructure.

## Coding agents

Use `npx @kazu-labs/repick@latest init --hooks claude` to install project hooks in a trusted folder. Replace `claude` with `codex` or `cursor` for compatible clients. This edits local configuration. Check the first captured turn in the timeline.

[Run two agents on the same task](https://github.com/Kazu-Labs/repick/blob/main/docs/workflows.md#compare-agents) in separate copies and compare output, timing and tests. [Explain a diff](https://github.com/Kazu-Labs/repick/blob/main/docs/workflows.md#search-replay-and-explain) with a local model of your choice. AI integrations are optional. [Read the setup guide](https://github.com/Kazu-Labs/repick/blob/main/docs/prompts.md). The [adapter SDK](https://github.com/Kazu-Labs/repick/blob/main/docs/adapters.md) lets trusted launchers register more language readers.

Record while using any editor or agent. For explicit checkpoints, ask your agent to run these commands before and after a change. Replace `1` with the checkpoint number.

```sh
npx @kazu-labs/repick@latest checkpoint "Before refactor"
npx @kazu-labs/repick@latest diff 1
```

The optional **MCP server** supports listing versions, creating checkpoints and reading diffs. The Python release also lets agents search history, inspect test failures and preview a restore. Applying changes requires review in the dashboard. [Set up MCP, agent hooks or terminal-only recording](https://github.com/Kazu-Labs/repick/blob/main/docs/code.md#coding-agents).

## Visual history

**Upgrading from 0.2?** The default command now opens code history. Add `--web` to open the previous visual viewer in a trusted web project with dependencies installed. Your visual history stays separate.

```sh
npx @kazu-labs/repick@latest --web
```

![Repick selecting a button, restoring its old styling and testing the new Add stop flow in Roam](https://raw.githubusercontent.com/Kazu-Labs/repick/main/docs/rewind.gif)

Repick starts a supported dev server or serves a static `index.html`. The first web launch can install headless Chromium. Set `CHROMIUM_PATH` to use an existing browser. [Try the included web demo](#try-it).

**Already running a server?** Attach to its local HTTP address. This works with server-rendered apps, custom build tools, and plain HTML. With no files, this command records visual history only.

```sh
npx @kazu-labs/repick@latest --url http://localhost:3000
```

1. Open the **Repick** URL printed in the terminal. It ends in `/__repick/`.
2. Click **Record**, check the file list and wait for the first snapshot. Use a page that is safe to reload with test data. History includes screenshots, element labels and full copies of selected files.
3. Edit and save a file. Click **Compare** when the next version appears. For supported styles, use **Inspect**, pick an element, select an earlier version and click **Preview style**.

Press **Ctrl+C** to stop. To pin [Repick](https://www.npmjs.com/package/@kazu-labs/repick) in your app instead, run `npm install -D @kazu-labs/repick && npx --no -- repick --web`. The unscoped npm package `repick` belongs to a different project.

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

## Configure the React plugin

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

A small example that Repick couldn’t safely restore makes a great [bug report](https://github.com/Kazu-Labs/repick/issues/new/choose). Use synthetic data. Recordings contain screenshots and complete copies of the selected files. Read the [security and recovery guide](https://github.com/Kazu-Labs/repick/blob/main/SECURITY.md) before recording or reporting a sensitive issue.

[Contributing](https://github.com/Kazu-Labs/repick/blob/main/CONTRIBUTING.md) · [Code of conduct](https://github.com/Kazu-Labs/repick/blob/main/CODE_OF_CONDUCT.md) · [Changelog](https://github.com/Kazu-Labs/repick/blob/main/CHANGELOG.md) · [MIT license](https://github.com/Kazu-Labs/repick/blob/main/LICENSE) · [Third-party notices](https://github.com/Kazu-Labs/repick/blob/main/THIRD_PARTY.md)
