# Changelog

## 0.14.0a1 · Python

- Check recording health, identify completed prompt intervals and review suggested recording limits.
- Find deleted functions, refine a selective undo, inspect linked files and compare local Git revisions.
- Reproduce a test failure and try smaller restores in disposable copies. Review the first repeatable pass on the dashboard or in a terminal.
- Verify written files before marking restores complete. Offer immediate terminal undo.
- Add agent proposals. The source checkout also includes an optional VS Code and Cursor shortcut, JetBrains file review and release signing commands.

See [the recovery guide](docs/recovery.md) for commands and limitations.

## 0.10.0a1 · Python

- Search the capture scope, copy ignore rules and recheck the included paths before saving.
- Edit a restore without losing selected parts. Keep new files during quick undo without suggesting an unrelated earlier session.
- Show check results automatically. Keep failed checks tied to their restore and reject recognized zero-test runs.

- Manage background capture and approved hook changes from the dashboard. Inspect exclusions and see editor capture status.
- Plan multi-prompt restores with exceptions, inspect recorded intervals and review possible broken imports.
- Compare eligible pull request files, open a project from the desktop and export a counts-only recovery card.
- Add desktop package builds, a JetBrains launcher and concurrent recorder stress tests.

## 0.9.0a1 · Python

- Add one-step project protection, local tool detection, a shorter home screen and keyboard review of the latest change.
- Search for a function by name or the passing version before a failure. Optionally rephrase a question through an explicit model command.
- Match moved files with later edits conservatively and require selection before undo.
- Restore a file, function or line change inside VS Code or Cursor with a diff and journaled undo.
- Detect test commands for prepared restores and offer opt-in release notifications.

### Earlier preview changes

- Inspect unfinished prompts with `repick status` or the dashboard. Close without another snapshot using `repick close`.
- Group overlapping agent hooks, flag missing stops and require explicit file selection when previewing undo for shared, interrupted or unsuccessful runs.
- Review and restore multiple missing files from local snapshots, the Git index and commits in one undoable operation. Use `repick recover`, File history or the editor command.
- Look up a committed deletion by its original path with `repick recover src/cart.py`, even on the first run.
- Group automatic saves into named sessions with a search-first dashboard and selective undo.
- Review eligible deleted files, staged content and recent commits from Git before recording.
- Keep undo and redo across restarts with safety checks, bounded retention and an undo-all review.
- Export recovery proposals and applied changes as offline HTML or Markdown. Paths and source are opt-in.
- Add a Windows tray and update the macOS menu with recent projects, a global shortcut and optional launch at login.

- Add optional per-project recording on dashboard launch and workspace history on save for VS Code and Cursor.
- Search by local date and agent, preview selective prompt undo, and review a failed test against the matching pass.
- Add history integrity checks, capture warnings and storage information. Extend MCP with history search, recovery suggestions and single-file previews.
- Practice a restore with Python, CSS or a JavaScript API example.

- Simplify the first checkpoint, review capture scope and rescan empty projects. Practice a selective restore without recording personal files.
- Add a Python distribution for local code history with a managed runtime, tested wheel and source archive.
- Refresh the standalone demo, including keyboard navigation, light and dark themes, and an offline walkthrough.

## 0.6.0-alpha.1

This alpha combines the 0.5 setup work with the 0.6 recovery tools.

- Run `init`, `doctor`, `undo [count]` and `find`. Install optional project hooks for Claude Code, Codex and Cursor.
- Explore history, recover individual functions inside a prompt and follow unique, unchanged file moves. Review dependency hints and the unchanged file count.
- Match stable test runs by command, trace failures across prompts, compare agents in separate copies and explain selected diffs with an optional model command.
- Add optional encrypted content in new histories, rollback attempts on interrupted writes and an experimental macOS menu companion.
- Include an offline practice page, Homebrew formula and release provenance. Older histories remain readable in plaintext mode.

## 0.4.0-alpha.1

- Capture agent turns with manual controls, a CLI wrapper or local hooks. Review a multi-prompt undo, retain unrelated edits and inspect conflicts.
- Find stable passing tests, check dependency warnings, test proposals on private copies and compare experiments or recent Git commits.
- Add local search, change summaries, split views, GIF and offline HTML exports, recent projects, background recording and project retention settings.
- Add a VS Code and Cursor extension, an adapter SDK, optional native parsers for Go, Java, Swift and Rust, a practice site and walkthrough.
- Existing 0.3 history remains readable. New prompt and stable test metadata applies only to new versions.

## 0.3.0-alpha.1

- **Launcher change**. The default command opens code history in any project folder. Use `--web` for the existing visual viewer. Component paths and `--url` still work.
- Save named checkpoints and record eligible UTF-8 file changes with or without Git. Compare versions and review a combined restore of files, changed regions, recognized functions and notebook cells.
- Attach terminal runs, test results, local HTTP responses and screenshots. Keep a recovery copy for the latest restore.
- Add a terminal watcher, quiet agent hook and optional MCP tools for listing, checkpointing and comparing versions.

## 0.2.0-alpha.1

- Start a supported app with `npx @kazu-labs/repick@latest` or attach to a running local HTTP page with `--url`. Vite is now optional for standalone capture.
- Record, compare, inspect and share snapshots without granting source access. The standalone viewer loads pages in isolated browser contexts.
- Launch Next.js, Nuxt, Astro, Angular CLI, Vue and Svelte on Vite, SvelteKit and static HTML projects. Keep the existing React/Vite plugin for interactive previews.
- Preview, combine, apply and undo supported static classes, inline styles and simple CSS rules in selected files. Standalone previews require review and acknowledgment of unverified checks.

## 0.1.0-alpha.2

- Install and launch from npm with `npm install -D @kazu-labs/repick && npx --no repick`, or try it once with `npx --yes @kazu-labs/repick@latest`.
- Show how to choose a component and route when the launcher cannot find a default app component.
- Use the same README on npm and GitHub, with links to the demo images, setup guide and project documentation.

This release updates packaging and documentation. The plugin, launcher and viewer are unchanged from alpha.1.

## 0.1.0-alpha.1

- Start Repick inside an existing React app with `npx --no repick` after installation.
- Build the demo with Vite 8 and the React plugin 6. The packaged plugin supports Vite 7 and 8.
- Check proposed source edits in memory using TypeScript 7.
- Preview default Tailwind 4 utilities with `tailwind: 'v4'`. Existing Tailwind 3 configurations still work.
- Handle native file paths consistently and keep private history outside the project even through directory links.
- **Rewind** records local visual history and restores a single static class string with a reviewed diff and undo.
- **Cherry** combines styles from named elements across versions or local branches. It checks the result at two widths and exports a patch or a JSON style list.
- **Roam** provides eight example versions for trying both workflows without recording a project.
- **Offline reviews** let you share selected screenshots for voting and timeline playback.
- **Optional generation** supports a project callback or the OpenAI adapter.

See the [support boundaries](README.md#framework-support) and [recovery instructions](SECURITY.md) before editing a project.
