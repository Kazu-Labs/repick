# Working with Repick

Run commands from the same trusted project root. These examples use the [0.14 Python release](quickstart.md). Agent hooks need npm and use a pinned release. Before recording, inspect **Capture scope** in the dashboard, add private paths to `.repickignore` and save editor buffers.

## Set up your agent

`repick doctor` reports eligible files, possible exclusions, recognized tools, installed hook entries, background recorder state, recovery and storage. Use `--json` for scripts. Detection checks the executable search path and project directories. An observed prompt number identifies a completed session matching the installed hooks. It cannot prove authorship.

`repick init` saves a starting checkpoint. In an interactive terminal it asks before capture and offers detected hooks separately. Without a terminal it saves the checkpoint without installing hooks. Explicit flags below authorize project config edits. These use version-pinned npx commands that can contact npm. Review the files before committing. Existing unrelated JSON entries are retained, formatting can change, and invalid or linked configurations are rejected. Each update is independent.

| Client | Command | Project file | Expected events |
| --- | --- | --- | --- |
| Claude Code | `repick init --hooks claude` | `.claude/settings.local.json` | UserPromptSubmit, Stop |
| Codex | `repick init --hooks codex` | `.codex/hooks.json` | UserPromptSubmit, Stop |
| Cursor | `repick init --hooks cursor` | `.cursor/hooks.json` | beforeSubmitPrompt, stop |

Restart the client, grant trust only to known projects and check client-specific hook support. Send a small test request. In **History**, verify a safety checkpoint and completed turn. A missing Stop event can leave an open interval. Review the folder and use `repick end` to finish it. [Inspect or close an unfinished prompt](prompts.md#interrupted-and-shared-prompts) with `repick status` and `repick close`. Run `repick init --remove-hooks claude` to remove generated entries. Multiple clients may be comma-separated. Keep one active writer per folder. Use [manual prompt boundaries or a wrapper](prompts.md) if a client lacks hook support.

## Restore only part of a prompt

1. Run `repick undo` or `repick undo 3` and open the terminal link. The count selects the latest completed turns, up to ten.
2. Uncheck a file to keep it. Expand **Choose functions or lines** and tick the pieces to restore. The first tick replaces the whole-file selection. Avoid overlapping functions and lines.
3. Review the diff and dependency warnings. For a single prompt, Repick can follow a unique unchanged move. If the file also changed, [review both paths](quickstart.md#a-file-moved-after-the-edit) before selecting the suggested match. Edited moves start unchecked.
4. Use **Prepare check** and `repick validate -- python -m unittest` for a disposable copy, then refresh the check. **Apply restore** writes the reviewed changes. **Undo** reverses the last apply if files still match. An open prompt blocks applying.

If a file changes during a batch, Repick attempts to roll back completed writes without overwriting new work. An interrupted operation leaves a journal. Download a **Backup** and use **Undo** to reconcile matching files. Resolve conflicts manually. See [safety and recovery](../SECURITY.md).

## Find a regression

Run the same trusted command before and after changes. A pass qualifies when recorded files match at both ends. The command and argument order must match. The environment is not part of this comparison.

```sh
repick test -- python -m unittest
repick begin "Update shipping"
# Edit and save code, then finish the turn.
repick end
repick test -- python -m unittest
repick trace -- python -m unittest
```

A stable failure links to the last stable pass. A single prompt spanning the exact file transition is flagged as a candidate. **Trace** explicitly reruns the baseline and up to 25 subsequent recorded prompts in separate disposable copies. It checks intervening edits, stops at the first failure and propagates a failing exit code. A failing baseline means the copies cannot reproduce the pass. Check dependencies and flaky tests. A failure identifies an observed boundary, not proof of causality.

The copies contain eligible files, without ignored dependencies, Git metadata or external state. They are **not a sandbox**. Commands can access your machine, credentials and network. Run only trusted programs and projects.

## Search, replay and explain

- Drag the **History** slider, inspect changed paths and compare a moment with disk. **Compare** offers unified and split views. **Restore** gathers prompt undo, stable passes, checkpoints and Git history.
- Type a label in the timeline to filter instantly. Press Enter to search saved code. Try `repick find "when authentication worked"`, `repick find "before pricing"` or a symbol name. Local keyword matching understands a few time and test terms. It scans at most 300 recent entries and about 32 MiB of unique content per query, returning up to 50 matches.
- `repick summarize 12` prints file changes. For optional AI explanations use `repick summarize 12 -- ollama run YOUR_LOCAL_MODEL` with a model already installed. This passes up to 32,000 characters from the first 30 changed files to the supplied command on stdin. Check the command's privacy settings. Avoid sending sensitive diffs to external providers.
- Use **Replay** for a shareable GIF, offline comparison or blind vote. Inspect every frame and export before sharing.

## Compare agents

The following example sends a task to two installed coding agents. Each receives a separate copy of the same base. Review their permissions first. Agents can contact providers and incur charges. Some clients require a Git repository or additional setup in a copy. Use manual forks for those clients.

```sh
repick race "Add a unit test for checkout" \
  --agent '{"name":"Claude","cmd":["claude","-p","{task}"]}' \
  --agent '{"name":"Codex","cmd":["codex","exec","--skip-git-repo-check","{task}"]}' \
  --test '["python","-m","unittest"]'
```

Supply two to four argument arrays or objects, each with a separate `{task}` argument. Optional `"usd":0.25` in an agent object is your estimate. Repick does not infer billing. The timeline shows duration, exit status, test result and any estimate. Compare sibling results, then switch to working files to select changes. Snapshots are taken before the optional check. Agent output is stored with the result. Experiment directories persist under the project history directory. Remove them manually after checking the results. Do not remove the history database.

## Desktop menu

Run `repick menu` in a trusted project. macOS requires Xcode Command Line Tools. The Windows tray uses the 64-bit .NET Framework 4.8 compiler and builds a temporary helper locally. On Linux use the dashboard or the background recorder below.

- Press **Ctrl+Option+R** on macOS or **Ctrl+Alt+R** on Windows to review the last change while the Repick menu runs. If the shortcut is occupied, use **Review last change**.
- Choose **Review last change** to open a review. The shortcut and menu never apply changes directly. You can also save a checkpoint, start or finish a prompt or open a recent project. Menu controls stay attached to the original folder.
- **Start background recording** requires confirmation. It continues after quitting the menu. **Pause recording** stops the menu dashboard recorder and project daemon and disables automatic resume. Other watchers and editor integrations operate independently.
- **Open at login** is off by default and prompts for confirmation. Use a persistent installation. It saves one project and the installed executable paths in your user login settings. Opening the menu follows your dashboard recording preference. Choose **Disable open at login** before moving or uninstalling Repick. Custom stores, encrypted histories and hidden recent paths disable new login setup.

## Background and privacy

- All platforms support `repick daemon start`, `repick daemon status`, and `repick daemon stop`. The process persists after the terminal closes. It does not register itself for login.
- On a large project, open a package folder and exclude generated trees. In **Advanced → Storage and privacy**, adjust the recording interval, automatic retention and database budget. Automatic versions are pruned first. Manual checkpoints and agent turns require explicit deletion.

### Optional encrypted content

For a new history, create a private random key outside any project. Use the same environment in every CLI, agent and editor process. Example for macOS or Linux follows. Key creation fails if the file exists, protecting existing keys.

```sh
export REPICK_STORE="$HOME/.repick-protected"
export REPICK_KEY_FILE="$HOME/.repick-history.key"
node -e 'require("node:fs").writeFileSync(process.env.REPICK_KEY_FILE,require("node:crypto").randomBytes(32).toString("hex"),{mode:0o600,flag:"wx"})'
repick init
```

Back up the key separately. A lost key cannot be recovered. AES-256-GCM protects stored file bodies, result payloads and recovery journals. Paths, labels, hashes, history metadata, visual web recordings, exports and working copies remain readable. A key file on the same machine does not protect against programs with your account privileges. Existing plaintext stores are not migrated or erased. Use a fresh store and keep older history separately. Avoid older Repick versions against an encrypted store.
