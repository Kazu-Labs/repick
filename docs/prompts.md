# Working with coding agents

[Set up the 0.9 preview](quickstart.md) · [Connect an agent and trace regressions](workflows.md)

## Undo a prompt

Use **Start prompt** in the dashboard before sending a request. Give it a short, non-sensitive label. Click **Finish prompt** after the agent stops editing. Repick saves a safety checkpoint at the start and a second version at the end. Both remain until you delete them. Each project tracks one open interval. Wait until all writers stop before finishing it.

1. Open **Undo prompts**. Select one to ten completed prompts. The selected prompt is checked by default when viewing one, otherwise the most recent prompt is checked.
2. Click **Preview undo**. Repick reverses changes in descending version order. For text files with later edits, it attempts a three-way line merge using the end of the turn as the base. Overlapping edits, ambiguous file creation or deletion and large conflicting files are skipped with an explanation.
3. Clear the checkboxes for files you want to keep. Expand **Choose functions or lines** to select parts within a file. Inspect the proposed deletions. Select **Review** to replace your current picks with this selection.
4. Inspect the combined diff. Optionally test a private copy before applying. **Apply restore** changes real files. **Undo** can reverse the latest apply while the files still match.

A prompt records a time interval. It includes edits from any other writer in that interval. Save your buffers first. Work on separate copies for simultaneous agents. Plain recording cannot infer which messages caused earlier edits.

## Interrupted and shared prompts

If an agent stops unexpectedly or Repick says a prompt is still open, save your editor buffers and wait for any writers to stop. Open **Recent work → Review or close** or run `repick status` in the same folder. You’ll see the start time, safety checkpoint and files added, modified or removed on disk. **Compare with start** opens the diff. Use **Refresh** after more edits.

| What you need | Dashboard | CLI |
| --- | --- | --- |
| Inspect the current interval | Review or close | `repick status` |
| Save the current result for selective undo | Finish prompt | `repick end` |
| Release the open prompt without another snapshot | Close without saving → Keep files and close | `repick close` |

Neither choice changes your project files. Closing keeps the safety checkpoint and all other existing versions. It leaves the current work on disk without adding an entry to **Undo prompts**. You can still compare the safety checkpoint with disk. Scripts can use `repick status --json` for metadata and changed paths, or `null` when no prompt is open.

### When agents overlap

Hooks from different sessions in the same folder share one interval until every participating session sends a stop event. **Shared edits** lists the participating tools. Repick can’t identify which writer made each change. A manual prompt or CLI wrapper still needs its own finish, even if an agent hook stops. Use separate worktrees or [parallel experiments](#parallel-experiments) for independent results.

If a new submission arrives from the only remaining hooked session before its stop, Repick saves the previous interval as **Interrupted** and starts the next one. Finishing a prompt while a stop is missing also flags the interval. A stop event identifies only the session, so a delayed event from that same session can end the new interval. Check the saved times and paths.

For a shared or interrupted interval, or a wrapped command that exited unsuccessfully, **Undo prompts** and **Undo session** start with all files unchecked. Select just the changes you intend to undo. Untracked writers outside these hooks can still edit the same files.

## Terminal and native hooks

These examples use the installed `repick` executable. In an npm project, prefix it with `npx --no --`. From a source checkout use `node /absolute/path/to/repick/plugin/cli.mjs` in place of `repick`.

```sh
repick begin "Change shipping" "Claude Code" checkout
# Work in this folder.
repick end
repick prompt "Update tests" -- codex exec "Add tests for the shipping threshold"
repick prompt "Document shipping" -- claude -p "Document the shipping rules"
```

The wrapper runs the supplied program with your credentials and permissions. External agents may charge for usage or send source to a provider. Repick saves the label, program name, session, exit status and file changes. The prompt wrapper streams command output without attaching it. Set `REPICK_SESSION` to a short session name to group wrapper invocations.

For versions of Claude Code and Codex supporting **UserPromptSubmit** and **Stop** command hooks, use the two commands below. Enable hooks only for a trusted checkout. Configure each hook to run in the same project root. Use a pinned, installed executable and an absolute path. Avoid a network install on every prompt.

| Client | UserPromptSubmit | Stop |
| --- | --- | --- |
| Claude Code | `repick event claude` | `repick event claude` |
| Codex | `repick event codex` | `repick event codex` |

A command-hook configuration for Claude Code is shown below. Merge it into your existing settings, substituting the installed path. For Codex use the same events in a supported hooks configuration with `event codex`. If lifecycle hooks are unavailable use the wrapper above.

```json
{
  "hooks": {
    "UserPromptSubmit": [
      { "hooks": [{ "type": "command", "command": "/absolute/path/to/repick event claude" }] }
    ],
    "Stop": [
      { "hooks": [{ "type": "command", "command": "/absolute/path/to/repick event claude" }] }
    ]
  }
}
```

The adapter reads hook JSON from standard input. It needs `hook_event_name` and `session_id`. If supplied, `cwd` must match the current folder. IDs are hashed before storage. Prompt text stays out of labels unless you set `REPICK_PROMPT_LABELS=1`, which copies up to 80 characters of the first line. Avoid this option on sensitive work. The existing [MCP tools](code.md#coding-agents) remain available to other clients.

## Find a result

Press **Ctrl+K** or **⌘K** for actions. **Browse agent sessions** filters by session and opens the before and after pair. Search history matches labels, Git references, agent and session names, summaries and up to 100 changed paths per entry. Try `before I changed authentication` or `last passing`. Matching uses local keywords and a few phrase rules. Automated summaries count file changes and show representative paths. No model is called.

Run `repick test -- python -m unittest` or your project's equivalent. **Last passing** lists successful test commands where eligible files matched at the beginning and end. `repick passing` prints the newest qualifying record. Check which command passed. Different test commands can cover different behavior. Restoring a passing version keeps new files and excludes ignored paths, so run your tests again. Results from older releases lack the file stability check.

## Validate a proposal

During review Repick checks syntax for supported formats, looks for likely missing imports in Python and JS/TS, and flags selected dependency manifests, merge markers and deletions. These are warnings. Resolution can miss dynamic imports, aliases and dependencies outside the captured files.

Expand **Run checks before applying**, choose **Prepare check** and run a trusted command from the same project in another terminal.

```sh
repick validate -- python -m unittest
```

Repick creates a temporary folder with the eligible project files and proposed changes. The process runs there with your privileges. It can still access your machine and network. Dependencies and ignored assets are absent unless available separately. In the 0.10 preview, results update automatically. In 0.9, choose **Refresh check**. A failed check blocks applying that proposal until you rerun successfully or change the proposal. If the inputs changed, prepare again. Tests are optional. The browser never accepts executable commands.

## Parallel experiments

```sh
repick fork "Option A"
repick fork "Option B" 12
repick collect copy-EXAMPLE
```

The first command takes a fresh checkpoint. The second uses version 12. Both print the new directory and its copy ID. Send each agent to its own directory. In the original project run `collect` once for each ID. Compare the collected versions, then switch the comparison back to working files and mix picks. Copies are private folders outside your repository. They contain eligible files without Git metadata or installed packages. Keep regular backups. Delete the copy directories yourself when finished.

**Advanced → Import Git history** shows up to 30 recent commits for this folder. Selecting one overlays the contents of matching tracked text files on a snapshot. The preview also includes eligible deleted files from Git. Working files added since the commit stay in place. This creates a comparison version without checking out a branch or changing the index.

## Background recording and privacy

```sh
repick daemon start
repick daemon status
repick daemon stop
repick projects
```

The detached recorder is scoped to this folder. It persists after closing your terminal but does not register a login service. Stop it explicitly. Pausing the dashboard does not stop a separate watcher. Use **Advanced → Storage and privacy** while paused to adjust recording intervals (1–120 seconds), automatic retention (1–2,000 versions) and the approximate history budget (50–4,096 MiB). These limits do not include separate experiment directories. The recorder samples saved files, so quick intermediate edits can be missed.

**Recent projects** stores canonical paths and timestamps in private storage. Disable it in settings for a sensitive project. The CLI also lists nearby child folders containing recognized project markers. Run `repick open KEY` from a registered project to open a recent folder. Only the CLI can switch project roots.

## Share safely

Choose **Replay** and select 2–12 versions. Enter a relative path for an excerpt from that file, or leave it blank for summaries. Review every frame. The offline HTML contains up to 6,000 characters of text per frame and full imported images. GIFs show the first 18 lines of up to 84 characters or the image. With two frames, **Blind vote HTML** hides version labels. Voters communicate their choice manually. Neither playback nor voting needs a server. Review source, output, file paths and images for private data first.
