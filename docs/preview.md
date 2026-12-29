# Repick 0.14 for Python

See [the recovery guide](recovery.md) for the new search, terminal, editor and test workflows.

Run `uvx repick@0.14.0a1` in your project or `uvx repick@0.14.0a1 desktop` for the folder picker. Follow the [quick start](quickstart.md) for pip and upgrade instructions.

## Start from source

Install Node.js 24.11+ for development. From the Repick repository, run one command to build the dashboard and choose a trusted folder.

```sh
npm ci && npm run build:viewer && node plugin/cli.mjs desktop
```

For the terminal, use `node /absolute/path/to/repick/plugin/cli.mjs` in place of `repick` below. The desktop chooser uses Finder, Windows Forms or Zenity. The dashboard runs in your browser on loopback. **Quit Repick** stops this desktop dashboard. Closing a tab alone can leave the server running.

1. Open **Capture scope**. Filter **Included** by path, review potentially private files under **Check**, or search **Skipped** by path or reason. Check is a subset of included files. Skipped lists the first 250 entries and counts each directory once. Snapshots include eligible untracked text and are plaintext by default.
2. Choose **Protect this project** to save a starting point and record whenever this project opens. **Pause** disables automatic resume.
3. For a separate recorder, choose **Keep recording after closing → Start background recording**. This replaces dashboard recording and turns off its automatic resume. Stop with the shield menu or `repick daemon stop`. A reboot stops this process. The [desktop companion](workflows.md#desktop-menu) offers a separate login option on macOS and Windows.
4. Connect an agent from **Protection settings**. Check the project file and command before installing. Restart the agent and verify that a small test prompt produces an interval. Disconnect from the same panel. Connected confirms configuration. Select **Check again** and look for an observed prompt number after a complete prompt. Agent hooks, editor saves and background recording operate independently.

Hooks use the published npm adapter and require npx. The 0.14 CLI can also receive optional Claude Code or Codex `PostToolUse` events for Edit, Write and MultiEdit, or Cursor `afterFileEdit` events. Manually route those events together with start and stop events to the same installed `repick event AGENT`. Only eligible saved paths from a matching active session are accepted. A report records an observed edit, never exclusive authorship. Shared intervals start unchecked.

## Keep private files out of future snapshots

Use the copy icon next to a file to get a project-relative ignore rule such as `/data/customers.csv`. Paste it on a new line in the root `.repickignore`, choose **Rescan**, and confirm the path has left **Included**. For special names containing pattern characters, write the rule manually. Existing snapshots keep their contents.

The dashboard checks the eligible path list again when you save a checkpoint, start recording or begin a prompt. If the list changed, review it again. Saved edits to an existing file are included. Recording continues to pick up newly eligible files automatically. Pause any active recorders before adding sensitive data. Filename and content checks can miss private data.

## Recovery plans

Try these in the search field, or pass one quoted question to `repick plan`.

| Request | What to review |
| --- | --- |
| Undo the last 2 prompts except tests | The two newest recorded prompts, with matching test files unchecked |
| Undo everything Claude changed except the database migration | All matching recorded Claude intervals, up to ten. Repick asks for a smaller selection if there are more. |
| Undo last Codex edit but keep src/cart.py and docs | Matching paths stay unchecked |
| Restore previous API behavior without reverting the UI | The newest different recorded paths containing “api”. Select files or parts manually. |
| Bring back yesterday’s login experience but keep today's security fixes | Matching recorded paths from yesterday in local time. Check the actual security edits yourself. |
| What changed while I was away? | Up to 50 saved versions since the previous dashboard launch |
| What broke my tests? | A stable failure following a passing run of the same `repick test` command |

These local rules use recorded intervals, paths, extensions and dates. They cannot identify every inline style, security fix or dependency. An unknown exception or a shared interval leaves the entire suggestion unchecked. For an optional model, use `repick plan "question" -- program arguments`. Only the question and a short instruction go to the command. Check the rewritten query before choosing changes. Use trusted programs only.

**Undo last change** keeps newly added files when comparing against a checkpoint. If there are only new files, choose a previous version explicitly to undo an older edit. A recorded prompt may still propose deleting files that it added.

Select entire files or expand **Choose functions or lines**. **Keep all files** clears the file selection so you can opt into just the few files you want. Use **Edit selection** in the review to return to the same proposal with your choices intact. For manual picks, this opens your selected changes. If files change before you apply, use **Compare again** to discard the stale picks and start a fresh comparison.

Review shows creates, updates, deletions and possible broken callers. The extra scan looks at direct JavaScript, TypeScript and Python imports, up to about eight million characters and 20 warnings. Dynamic imports and aliases may be missed. Test counts are estimates from recognizable command output. Read the actual results. [Test a copy](quickstart.md#check-a-proposed-restore) before applying. **Export recovery report → Save story card** produces an SVG with counts only.

### Check the proposed changes

Choose **Run checks before applying → Prepare check**. Inspect the commands first. In another terminal in the same trusted folder, run `repick validate --auto` or specify a trusted command with `repick validate -- program [arguments]`. Only eligible files are copied. Tests run with your permissions and can access the network. The review updates automatically.

A failed or interrupted check blocks the exact proposal until a successful rerun. Preparing another proposal does not clear an earlier failure. When Repick recognizes a zero-test summary, it blocks the restore and omits the run from passing baselines. For commands without a recognizable count, Repick relies on the exit status. Check the runner output and test discovery settings yourself.

## Compare a GitHub pull request

Run `repick pr 42` from a trusted Git checkout on the target branch. The command contacts the configured origin, reads `refs/pull/42/head` and downloads Git objects. It needs a shared merge base with HEAD. It saves an overlay of eligible added and modified text against your working files. Ignored paths, deletions, binaries and permission-only or unsupported changes may be absent. Use GitHub for the complete diff. This operation leaves the index, working files and checked-out branch alone. It never merges, pushes, installs dependencies or runs PR code. Treat imported code as untrusted.

## Build downloads

| Target | Build from the repository root |
| --- | --- |
| npm | `npm ci && npm pack` |
| Python | Follow the [wheel build](distribution.md#python-packages) |
| VS Code and Cursor | `npm ci && npm run build:editor && node scripts/test-editor.cjs` |
| Desktop | `npm ci && npm run build:desktop -- linux-x64 linux-arm64 darwin-x64 darwin-arm64 win-x64` on Linux |
| JetBrains | `gradle -p jetbrains buildPlugin` with Java 21 and the IntelliJ SDK available |
| Kazu Labs | `npm run build:kazulabs` prepares the [offline review kit](kazulabs.md) |

The desktop build requires curl, tar, zip, unzip and dpkg-deb for Linux targets. It checks official Node downloads against [pinned SHA-256 values](../desktop/runtime.sha256). Runtime files are cached under dist/runtimes or REPICK_RUNTIME_CACHE. Each desktop bundle contains its own runtime, local CLI, dashboard, demo and licenses. No system Python or Node installation is required. Optional agent hooks need npm. Web capture and native language parsers require the npm edition.

- Linux users can install the appropriate Debian package via the software center and select Repick from Applications. It also installs `/usr/bin/repick`.
- macOS archives contain Repick.app. Windows archives include Repick.cmd and repick-cli.cmd. The manual **Build desktop and JetBrains previews** workflow also builds macOS packages and an Inno Setup installer. Unsigned builds may be blocked by the operating system. Use the source checkout for development.
- Install the JetBrains plugin ZIP through **Settings → Plugins → Install Plugin from Disk**. Use **Tools → Repick** and select the absolute installed CLI executable matching your plugin version on first use. The plugin launches the local dashboard for history, quick undo or file recovery. Use a Python virtual environment's repick executable or the Debian command. It does not download a runtime or run project scripts on startup.

Run `npm run stress -- 100` to exercise two recorders, retained history, edits during review and undo in a temporary project. Use `npm run benchmark -- 5000` for the scan limit. Review these builds on native systems before signing or publishing.
