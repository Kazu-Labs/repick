# Get started with Repick 0.9

Using the latest checkout? See [0.10 setup and recovery plans](preview.md).

In a Python 3.10+ virtual environment, run `python -m pip install repick==0.9.0a1`. With uv, you can replace `repick` below with `uvx repick@0.9.0a1` and skip the installation step.

For a checkout, install Node.js 24.11 or later and run `npm ci && npm run build:viewer` in Repick. From your own trusted project, replace `repick` with `node /absolute/path/to/repick/plugin/cli.mjs`. For a downloaded wheel, use `uvx --from /absolute/path/to/repick-0.9.0a1-py3-none-any.whl repick`.

## Save a starting point

1. Run `repick` and open the local link. Repick checks for Git, local tools, editor terminal hints, known agents and test files. Detection does not start agents or install hooks.
2. Open **Capture scope**. Exclude private files with `.repickignore` and rescan. History includes full eligible text, even untracked files. Storage is local and plaintext by default.
3. Choose **Protect this project**. Repick records saved edits while running and resumes when reopened in this project. Identical saves are skipped. Close the server with Ctrl+C to stop for now, or choose **Pause** to disable resume. For a single snapshot, choose **Save a checkpoint**.

Already have history? Choose **Record → Resume when I reopen Repick here**. For coverage after the dashboard closes, enable [editor history on save](../editor/README.md) or [background recording](workflows.md). Keep separate backups.

## Bring back what you need

Use **Ctrl+Alt+R** (Control+Option+R on macOS) in the dashboard or editor, or run `repick quick`. The shortcut previews changes since a saved baseline, then falls back to a recorded interval. A checkpoint comparison keeps new files. Reversing a recorded session can propose removing files it added. Check paths and select the files or individual changes you want. **Apply restore** writes the reviewed changes. **Undo** reverses that restore if the files still match.

For an interrupted agent, inspect the open prompt first. **Recover a file** combines saved copies with eligible Git deletions. Use **Advanced** or Ctrl+K for experiments, replay, Git comparisons and storage controls.

### Search in plain English

Type a request in the dashboard and press Enter. Search uses local patterns and a bounded scan of saved code. It can only find versions that exist in history.

| Try | Result |
| --- | --- |
| `Undo the last Claude change but keep the CSS` | Preview a recorded Claude interval with separate stylesheet files unchecked. Check inline styles yourself. |
| `Bring back my checkout function from yesterday` | Review a matching selectable function or open a saved version. Check the filename when names repeat. |
| `Find the version before my tests started failing` | Inspect the matching recorded pass for an unresolved failure. Record both with the same `repick test -- ...` command. |
| `What changed while I was working on authentication?` | Search changed paths and version descriptions for related edits. |

For optional AI assistance use `repick find "question" -- program [arguments]` with a trusted model CLI that reads standard input and prints one short query. Repick provides the question and a short instruction. The response is used only as search text. The chosen program runs with your permissions. See [privacy and security](../SECURITY.md).

### A file moved after the edit

A single recorded interval can follow a unique unchanged move. For edited moves Repick looks for a unique match in both directions among missing and newly added files with the same extension. It checks shared lines, attempts a three-way merge and shows both paths. These suggestions start unchecked. Brief files, large refactors, ambiguous copies and conflicting changes may need manual comparison.

## Check a proposed restore

In the review, open **Run checks before applying → Prepare check**. Inspect the suggested commands. Only in a trusted project, run the following in another terminal from the same folder.

```sh
repick validate --auto
```

Repick detects npm test scripts, Node tests, Python unittest or pytest, Go, Cargo, Maven and Swift conventions. Detection is best effort. Tests run in a disposable copy with your permissions, environment and network access. The copy omits ignored files and installed dependencies. It does not install dependencies for you. Build tools can download dependencies. For other projects use `repick validate -- program [arguments]`. Return to the review and choose **Refresh check** in 0.9. The [0.10 preview](preview.md#check-the-proposed-changes) updates automatically. A failed check blocks applying that proposal. Check the actual test count and output before relying on a pass.

## Updates

Run `repick updates` or choose **Advanced → Check for updates**. Checks contact the relevant registry only on request or when the per-project daily option is enabled. Updates never install automatically. The source preview can be newer than the registry. Keep a backup of history before upgrading.

| Installation | Upgrade |
| --- | --- |
| npm one-off | `npx --yes @kazu-labs/repick@latest` |
| npm development dependency | `npm install -D @kazu-labs/repick@latest` |
| uv | `uvx --refresh repick@latest` |
| pip in a virtual environment | `python -m pip install --upgrade --pre repick` |
| VS Code or Cursor | Use the editor’s extension manager or install the new VSIX. An Open VSX listing may be unavailable for preview builds. |

Check `repick --version` and `repick doctor` after upgrading. The automatic npx hook installer uses the published adapter. For preview-specific hook behavior use the built CLI as the [hook command](prompts.md) in a trusted checkout.
