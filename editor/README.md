# Repick for VS Code and Cursor

Save a checkpoint before an agent edits your project. Compare the result in your editor, then open local history to restore just the lines you want back.

![Repick code history with a preview of the selected change](https://raw.githubusercontent.com/Kazu-Labs/repick/main/docs/code.png)

## Install

Download [repick-0.6.0.vsix](https://github.com/Kazu-Labs/repick/releases/download/v0.6.0-alpha.1/repick-0.6.0.vsix) for the published alpha. To try all the features below, run `npm ci && npm run build:editor` in the [Repick checkout](https://github.com/Kazu-Labs/repick) and use `dist/editor/repick-0.14.0.vsix`.

In VS Code or Cursor, run **Extensions: Install from VSIX** and choose the file.

## Try it in a minute

In the 0.14 preview, enable `repick.inlineHistory` in user settings to show a shortcut above saved files. Select it to choose a different copy, then preview a whole file, a function or a line change. Save pending edits before restoring.

Open a trusted local folder with Node.js 24.11+ installed. The extension includes the dashboard. If your editor can't find Node, set `repick.node` to the absolute path of the executable in your user settings.

1. Save your files. Exclude private paths in `.repickignore` first. Checkpoints include eligible untracked files on disk.
2. Open the Command Palette with **Cmd+Shift+P** on macOS or **Ctrl+Shift+P** on Windows and Linux. Run **Repick: Save Checkpoint** and name it.
3. Edit a file and save it. Run **Repick: Compare File with Checkpoint** to see the diff.
4. Run **Repick: Open History** to review and restore changes in your browser. Preview the diff before applying.

To track a prompt, run **Repick: Start Prompt** before the agent works and **Repick: Finish Prompt** after it saves. History is shared with the local Repick CLI by default. The dashboard stops when the extension host exits.

## More ways to recover work in the source preview

The Repick status bar shortcut opens local history. **On save** indicates that automatic capture is enabled in at least one workspace folder. Hover for folder names.

If an agent stops early, use **Repick: Open History** and select **Review or close**. Inspect the changed files and choose **Finish prompt** to save the result or **Close without saving** to keep the existing snapshots. Both leave your files untouched.

### Restore a function

1. Right-click a saved file in the editor or Explorer and choose **Repick: Restore File or Function from History**. Choose a different saved copy.
2. Select a function, a line change or the entire file. Changes near the cursor are listed first. Available selections depend on the language and whether the code can be parsed.
3. Inspect the proposed diff beside the original in the editor. **Apply restore** writes to disk. Use **Repick: Undo Last Restore** to reverse the last project restore, including one from the dashboard. Save dirty buffers first.

**Ctrl+Alt+R** (Control+Option+R on macOS) opens a review of the latest change in the dashboard. Reassign it in Keyboard Shortcuts if your desktop already uses the shortcut.

### Recover a deleted file

Run **Repick: Recover Deleted File** in the Command Palette. The dashboard finds missing paths in local history and Git, even on your first run if Git has a copy. Open a filename to compare versions or check several files to recover them together. Check for moves or renames, then review the diff before **Apply restore**. Git staging stays unchanged. Without Git, Repick needs an earlier saved copy.

### Optional history on save

Run **Repick: Toggle History on Save** in a trusted local folder and choose **Enable**. The extension records eligible files across that folder immediately, on workspace reopen and after editor saves. Repeated identical snapshots are skipped. Concurrent saves may be combined. Use the same command to turn it off. The setting is local to the workspace. This is separate from the dashboard recorder. Use **Record** for changes made outside the editor.

[CLI and agent integrations](https://github.com/Kazu-Labs/repick) · [Security and privacy](https://github.com/Kazu-Labs/repick/blob/main/SECURITY.md) · [Report a bug](https://github.com/Kazu-Labs/repick/issues)
