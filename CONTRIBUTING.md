# Contributing to Repick

After `npm ci`, run `npm run build:viewer` and launch `node /absolute/path/to/repick/plugin/cli.mjs` from a disposable fixture. For the web tools, start with the [Roam demo](README.md#try-it).

## Start a contribution

Read the [code of conduct](CODE_OF_CONDUCT.md). Search the [issues](https://github.com/Kazu-Labs/repick/issues) before opening a new one. For a larger feature, describe the workflow you want to improve and agree on scope with a maintainer before writing code.

1. Fork the repository, clone your fork and create a branch from the latest `main`.
2. Make one focused change. Include a regression test for a bug fix.
3. Run the relevant checks below. Open a pull request against `main` with the steps a reviewer can use to verify it.

Looking for a first contribution? Try the keyboard-only restore flow, improve a confusing error message, or add a small synthetic fixture for an unsupported selection.

## Local checks

Use Node 24.11+ on the 24 line, npm and Chromium. Install with `npm ci`. Set `CHROMIUM_PATH` or install the browser with `npx playwright-core install chromium` if needed.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Launch the local demo |
| `node tests/look.mjs` | Check both themes and Cherry at five widths with the demo running on port 3000 |
| `npm run format` | Check formatting with Prettier |
| `npm run check` | Type-check the trip planner and viewer |
| `npm test` | Build the plugin viewer and run the unit and browser tests |
| `npm run build` | Build the production travel planner in dist and the separate plugin viewer in ui |
| `npm pack` | Create a local installable plugin archive |

Browser tests use disposable projects, synthetic data, isolated stores and a temporary local Git repository. Use an environment with symlink support. The Git test creates a local commit only in the disposable project. No tests need a model key.

## Source map

- **plugin/worktree.mjs** handles traversal and checked writes. **history.mjs** stores code versions and the journal. **segments.mjs** selects line changes, functions and cells.
- **plugin/code-server.mjs** serves the code dashboard in **viewer/code.tsx**. **plugin/agent.mjs** handles CLI results and MCP. Keep command execution out of the HTTP server.

- **trip/** contains the React fixture. **viewer/samples/** contains eight example sources, geometry and screenshots at three widths.
- **viewer/** hosts the timeline, inspector, Cherry workspace and offline review exporter. **viewer.config.mjs** packages this interface separately from the app.
- **plugin/launch.mjs** detects projects, starts local servers and validates URL targets. **browser.mjs** captures standalone pages and checks DOM matches. **templates.mjs** handles HTML-like templates and CSS.
- **plugin/source.mjs** identifies JSX elements and replaces one literal at a time. **project.mjs** assembles multi-file proposals and handles branch imports.
- **plugin/index.mjs** owns Vite integration and local API sessions. **render.mjs** builds temporary previews in Chromium. **store.mjs** owns the history and recovery journal.
- **tests/** covers selection, validation, exact undo, offline sharing and integration with another Vite app.

## Changing fixtures

Run `node tests/seed.mjs` only in the original synthetic Roam checkout. It starts a private Vite instance and **overwrites the bundled sample sources, images and geometry**. Review every changed file before sharing. Capture the README sequence with `SHOTS=/absolute/path/to/empty-folder npm test`.

For interface changes, check light and dark modes, keyboard navigation, a narrow viewport and a short laptop display. For a write-path change, check exact file bytes and include a failure test that proves the original survives. Use the [report template](https://github.com/Kazu-Labs/repick/issues/new/choose) for a small reproducible example. Read [SECURITY.md](SECURITY.md) before reporting an unintended write.

## Prompt history and integrations

- `plugin/timeline.mjs` handles captured turns and reversing edits. `plugin/workspaces.mjs` manages experiment copies, Git overlays, hooks, recent projects and the optional background recorder.
- `viewer/Studio.tsx` and `viewer/Replay.tsx` implement search, recovery and offline exports. `site/` contains the standalone practice session. Run `npm run demo` to try it.
- [Contribute an adapter](docs/adapters.md) or add a small [example](examples/README.md). Test fresh and existing databases and make sure stale changes or excluded files cannot be overwritten.
- Use `npm run benchmark -- 5000` to exercise the file cap. Desktop compatibility checks run on Linux, macOS and Windows in CI. Measure changes on comparable hardware.
- `npm run build:editor` creates an installable VSIX in `dist/editor/`. It runs the pinned VS Code packaging tool via npm. `node scripts/walkthrough.mjs` refreshes the walkthrough using the built viewer, Chromium, FFmpeg and a temporary fixture. Check both artifacts before distributing them.

## Release checklist

Verify the production app contains no viewer API or inspector markers. Inspect the tarball contents and install it in a separate project. Keep private stores, captures, test outputs, credentials and local configuration out of the release. Run `npm publish --dry-run --access public --tag latest` to inspect the proposed release. Only a maintainer with npm access to `@kazu-labs` can publish it.

To prepare a GitHub release, create a draft on the tested main commit with a tag matching the package version (for example, `v0.6.0-alpha.1`). Run **Prepare Repick release** from Actions on that commit. It attaches `repick.tgz`, the VSIX, the walkthrough, offline demo, Homebrew formula and `SHA256SUMS` to the draft. Review the checksum and test the archive before publishing. The workflow never publishes to npm.

To publish that same archive to npm, run **Publish Repick to npm** from Actions on `main`. Supply the SHA-256 of the archive you tested. The workflow checks the public release against that digest and the package name and version before publishing with the `latest` tag. It requires a GitHub Actions repository secret named `NPM_TOKEN` with publish access to the npm scope. The workflow downloads the public `latest` package and checks that it matches the tested archive. Use **Check the npm release without publishing again** to retry verification after a registry delay or approval. Revoke temporary tokens after use.


## Good first issues

- Add a synthetic Go receiver or Python decorator case to the adapter fixtures. Verify the unrelated function survives.
- Try the offline demo with keyboard navigation at 200% zoom. Add a Playwright regression for any clipped control.
- Add a small example for another language using a single standard-library test command. Include a deliberate regression and restoration steps.

Check [existing issues](https://github.com/Kazu-Labs/repick/issues) before starting. The [distribution guide](docs/distribution.md) covers optional publication workflows and benchmarks.
