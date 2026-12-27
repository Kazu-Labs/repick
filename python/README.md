# Repick

Undo one part of an AI edit and keep the rest. Repick saves local checkpoints, compares working files with earlier versions, and previews a restore before writing changes. Works with or without Git.

The 0.10 source preview adds a desktop launcher, protection settings and multi-prompt recovery plans. [Preview guide](https://github.com/Kazu-Labs/repick/blob/main/docs/preview.md). The install commands below use the public Python release.

## Try it without touching your files

With [uv](https://docs.astral.sh/uv/), run the interactive exercise in a sample project.

```sh
uvx repick demo
```

Or install in a Python 3.10+ virtual environment.

```sh
python -m pip install --upgrade --pre repick
repick demo
```

Open the link from the terminal and choose **Restore 1 change**. Free shipping should start at $75 again while three $20 items still total $60. Press **Ctrl+C** to stop.

## Start a project history

Run `repick` in a trusted project folder, or use `uvx repick` without a permanent install. If another tool owns the command, use `python -m repick` in the environment where you installed it.

1. Check **Capture scope** and exclude private paths with `.repickignore`. Only saved files on disk are captured, including eligible untracked files.
2. Save a checkpoint before editing, or use **Start prompt** and **Finish prompt** around an agent edit.
3. Choose a version, inspect changes and select **Pick parts** or **Undo prompts**. Review the proposed changes before applying them.

## Recover a change

Choose **Protect this project** for automatic local history while the dashboard runs. **Pause** disables automatic resume. Use `repick quick` or press **Ctrl+Alt+R** in the dashboard to review your last change. You can check for a new release with `repick updates`. [See the quick start](https://github.com/Kazu-Labs/repick/blob/main/docs/quickstart.md).

Use **Undo** and **Redo** to step through up to 20 retained restores.

If an agent stopped early, run `repick status` to see changed files. Once editing stops, run `repick end` to save the result for selective undo or `repick close` to keep only existing snapshots. Both leave your project files untouched.

Run `repick recover` to find missing files in local history and Git. Open a file to compare versions or select several to restore together. Git can supply a copy on your first run. Without Git, Repick needs a saved version.

Already committed the deletion? Run `repick recover src/cart.py` with the original path. For a Git copy, check **Capture scope**, then choose **Save and review**. Check the diff before **Apply restore**. Staging and branches stay unchanged.

Once you have recordings, use **Undo session** to review a group of related edits. **Export recovery report** saves HTML or Markdown with file paths and source hidden by default.

You can also work in the terminal.

```sh
repick doctor
repick checkpoint "Before checkout changes"
repick list
```

After editing a file, run `repick diff 1` with the checkpoint number from your list.

## Remember this project

Choose **Record**, review eligible files and enable **Resume when I reopen Repick here**. Press **Pause** to stop and disable resume. You can also run `repick init --auto` to save a checkpoint and enable resume for the next dashboard launch.

Use `repick verify` to check saved contents. Run tests through `repick test -- python -m unittest` to get recovery suggestions when the same test command fails after a pass.

## What gets installed

This alpha includes the Repick code-history CLI, dashboard and offline demo. The Python entry point uses Node 24 supplied by [nodejs-wheel-binaries](https://pypi.org/project/nodejs-wheel-binaries/), an unofficial runtime distribution. No separate Node or npm installation is required for these features. Installation requires a compatible runtime wheel for your platform.

The Python and npm builds share the local history store by default. Project hooks installed by `init --hooks` use npx and require npm on your PATH. Use the [npm edition](https://www.npmjs.com/package/@kazu-labs/repick) for visual web capture, the Vite plugin or optional native language parsers.

History is plaintext by default. Keep backups, inspect the scope before recording, and review exports before sharing. See [security and privacy](https://github.com/Kazu-Labs/repick/blob/main/SECURITY.md) and the [full guide](https://github.com/Kazu-Labs/repick).
