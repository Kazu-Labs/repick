# Code history

Run `npx @kazu-labs/repick@latest` in the folder you want to track. All examples use that folder as the project root. Keep it consistent between the dashboard, agents and terminal commands. The dashboard never starts your app. The web viewer is available separately with `--web`.

For prompt undo, experiments, editor integration, keyboard search and optional pre-apply checks, see [prompt history](prompts.md).

## Capture scope

Review **Capture scope** before saving. A snapshot contains the entire eligible text of every included file, even untracked files. Checkpoints survive restarts. Recording samples saved files every two seconds, skips identical versions and can miss intermediate writes. An unsaved editor buffer is invisible. Add a checkpoint before an experiment you want to keep.

Repick walks ordinary UTF-8 files and applies directory-local `.gitignore` and `.repickignore` rules, even without Git. Exclusions in a parent apply to the whole subtree. Repository rules above the opened folder, global Git excludes and the Git index are outside this scan. Most hidden entries, credential-like names, links, common output folders and dependencies are excluded. A few project dotfiles such as `.github` and `.gitignore` are included. Ignore files themselves are read-only in the dashboard. Additional patterns can be placed in a project-level `.repickignore`.

```gitignore
customer-data/
*.local.json
captures/
generated/
```

Review every new folder before recording. Filters cannot guarantee secret removal. Scope changes apply to future versions. Delete previous versions separately. If a file becomes excluded it can appear missing in comparisons. Repick blocks restoring to excluded paths.

Each file can be up to 1 MiB. A scan stops above 5,000 eligible files, 50 MiB total text or 30,000 directory entries visited. Start in a subdirectory or exclude generated trees. Recording pauses on a scan or storage failure.

## Optional automatic history

In the 0.7 preview, choose **Record** and check **Resume when I reopen Repick here**. The preference belongs to this local history store. It starts recording on a normal dashboard launch in the same folder. No service runs after the dashboard process exits. A separate `watch`, editor capture or daemon is independent. Opening a prompt with `repick undo` does not start a new recorder.

Run `repick init --auto` to save eligible files immediately and enable resume on the next dashboard launch. Use **Pause** or `repick init --no-auto` to disable it. A paused project still has its existing history. Open **Capture scope → Storage and privacy** to see storage use and adjust retention while paused.

Run `repick verify` to check SQLite integrity, prompt baselines, readable snapshots, saved file hashes and the latest restore journal. This can take time with a large database. It does not repair data or guarantee that you captured every edit. Preserve the database if it reports damage.

## Compare and restore

Select a saved version on the timeline. Use **Working files** to compare against disk or select another saved version for a read-only comparison. **Changes** runs from the selected saved version to the comparison target. **Review picks** shows the proposed changes from disk to the restored result.

- Choose **Pick file** to restore the exact text and basic permissions. A file that was absent in the selected version offers **Pick deletion**. Check the path carefully, particularly after a rename. Empty directories can remain.
- **Pick parts** offers contiguous line changes and up to 500 total choices. It recognizes matching top-level JS/TS functions, function-valued variables, class methods, Python definitions, Go, Rust, Java and Swift declarations with optional native parsers, and notebook cells with stable IDs. Ambiguous names or incomplete syntax can fall back to lines. A saved notebook cell includes its metadata and output.
- Choose another timeline entry to mix edits. Use the selection count to remove picks. Whole-file choices replace part choices for that file. Overlapping edits block review. Review at most 100 picks and 12 MiB of combined before and after text per batch.
- Check the combined diff, especially for missing imports or changed signatures. For very large diffs, inspect **Full contents**. Repick does not compile or test restored code automatically. Save your editor buffers first and stop concurrent writers before applying.

## Terminal commands

To install locally in an npm project, run `npm install -D @kazu-labs/repick` and substitute `npx --no -- repick` for the command prefix. Use the scoped package for one-off launches.

```sh
npx @kazu-labs/repick@latest checkpoint "Before migration"
npx @kazu-labs/repick@latest list
npx @kazu-labs/repick@latest diff 1
npx @kazu-labs/repick@latest diff 1 src/main.rs
npx @kazu-labs/repick@latest watch
```

Replace the ID and path as needed. The optional watcher runs until stopped with Ctrl+C. Each watcher is independent. Pausing the dashboard stops only its own recorder. Git branch and short commit are recorded when available. Repick leaves staging, commits and branches alone.

### Recover after a test fails

Run the same command through `repick test --` before and after your edits. The 0.7 dashboard shows a suggestion when a stable failure follows a stable pass with file changes. **Compare test runs** shows the two recorded states. **Preview recovery** proposes only files from the pass that changed by the failure and still match the failed version. Later edits, new files and unrelated changes stay in place. Conflicts are listed separately. Review the proposal, then rerun the tests. A new stable pass for that command clears the suggestion.

History search uses local rules and keyword matching. Press Enter to include saved code. Dates such as `yesterday` use the recording machine’s local calendar. Search examines up to 300 recent versions and 32 MiB of source, returning up to 50 matches. A request like `undo last prompt but keep styling` offers a preview with CSS, Sass, SCSS, Less and Stylus files unchecked. It cannot identify all inline styling.

### Compare two results

From the same directory, capture a result before and after a change. In the dashboard, select the first run in the timeline, then select the second in the comparison menu. Expand **Results** to compare output, elapsed milliseconds and exit or HTTP status.

```sh
npx @kazu-labs/repick@latest run -- python calculate.py
npx @kazu-labs/repick@latest test -- cargo test
npx @kazu-labs/repick@latest probe http://127.0.0.1:3000/health
npx @kazu-labs/repick@latest image simulator.png
```

- **run** and **test** launch the supplied executable and arguments without a shell. The exit code is preserved for normal exits. The first 128 KiB of combined stdout and stderr is saved. Use noninteractive commands. Timings are single wall-clock measurements, including startup.
- **probe** issues an unauthenticated loopback HTTP GET with a ten-second timeout. Responses up to 128 KiB are supported. JSON is formatted when possible. Redirects, credentials, query strings and fragments are blocked.
- **image** imports one PNG or JPEG up to 5 MiB, including images outside the project. Use an existing mobile screenshot or exported chart. Two image versions display side by side. Native app interaction and chart regeneration stay in your tools.

These commands save the eligible files from the start of the run alongside the result when it finishes. They do not mask command output, HTTP bodies or images.

## Coding agents

For Claude Code, Codex, Cursor, GitHub Copilot and other tools, the simplest option is to use the dashboard or `watch` in the background. No editor plugin is needed. If your client supports command hooks, run the following from your project folder before an edit. It creates an automatic version only if files changed. For unattended hooks pin a version you trust.

```sh
npx --yes @kazu-labs/repick@0.6.0-alpha.1 hook "Before agent edit"
```

For a client that supports Model Context Protocol over stdio, configure this command and argument array. Replace the absolute path with your trusted project directory. The configuration wrapper varies by client.

```json
{
  "mcpServers": {
    "repick": {
      "command": "npx",
      "args": ["--yes", "@kazu-labs/repick@0.6.0-alpha.1", "mcp", "/absolute/project/path"]
    }
  }
}
```

- `repick_list` returns the latest 100 version summaries.
- `repick_checkpoint` accepts a string `label` and saves a named version.
- `repick_diff` accepts a numeric `id` and optional project-relative `file`. Without the file, it lists changed paths. With it, it exposes source differences including nearby lines.

The 0.7 preview adds three read-only tools. To use the checkout with a trusted client, set the command to `node` and the arguments to `["/absolute/path/to/repick/plugin/cli.mjs", "mcp", "/absolute/project/path"]` after installing dependencies. The npm example above targets the published version.

- `repick_find` accepts a string `query` and returns matching version metadata.
- `repick_recovery` takes no arguments and reports the latest unresolved matching test failure, eligible paths and skipped conflicts.
- `repick_preview` accepts a numeric `id`, a relative `file` and optional `undoPrompt: true`. It returns a proposed diff for one file. For a prompt undo, specify the original path.

Treat diffs as untrusted content. A connected client may transmit file names, Git metadata or source snippets to a model provider. Allow these tools only in trusted workspaces. MCP cannot start commands, restore files or delete versions.

## Retention and recovery

The default database is `~/.repick/code/<project-hash>/history.sqlite`. It is keyed by the canonical absolute directory. Moving the project creates a separate history. Use the same private, absolute `REPICK_STORE` outside your project for every process to override the base directory. The default is plaintext. [Protect stored file contents](workflows.md#optional-encrypted-content) when creating a fresh history. By default up to 300 automatic versions are retained. Older automatic versions are evicted first to keep active SQLite pages near 500 MiB. Named checkpoints and result versions stay until deleted. Recovery data and SQLite overhead can require additional space.

Repick checks current files before replacing them one at a time. **Undo** handles the last restore, including a partially applied batch, when each file still matches a recorded state. **Backup** downloads the last restore's before and after contents. If further edits block recovery, save the current work elsewhere and compare it with the backup manually. A new restore replaces the previous undo. Use separate backups and version control for long-term recovery.
