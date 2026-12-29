# Recovery in the 0.14 preview

From this checkout, run `npm ci && npm run build:viewer && node plugin/cli.mjs desktop`. Choose a trusted folder. For CLI examples below, use an installed preview or replace `repick` with `node /absolute/path/to/repick/plugin/cli.mjs`.

## First restore

Choose **Try a restore with sample code**. Restore just the shipping threshold. Check that the cart total stays at $60. In your project, review **Capture scope** first. Copy ignore rules for private paths, rescan and then select **Protect this project**. Eligible saved files can include untracked code. History stays on this device in plain text by default.

Open **Protection** to see the last checkpoint, changed path count and agent connections. Restart a connected agent, finish a prompt and select **Check again**. An observed interval means Repick saw a matching session in history. It cannot prove authorship or that every edit was captured. The published hook adapter needs npx. Shared and interrupted prompts cannot verify the connection.

Run `repick doctor` to inspect settings or `repick doctor --json` for automation. Keep diagnostics private since they include paths. **History settings** can fill suggested values. Review before saving. Large projects (2,000 paths or over 10 MiB) get a slower 10-second interval and 100 automatic versions. Smaller ones get 2 seconds and 300 versions. Older automatic copies may expire on the next capture.

## Ask Repick

Search locally from the dashboard, or open a search with `repick plan "undo last prompt"`. No model is required. Optional rewriting via `repick plan "question" -- program args` passes the question to a program you choose. Review its privacy policy first.

| Try this | What to expect |
| --- | --- |
| Undo last three prompts but keep database changes | Three recorded prompts. SQL files and common schema and migration paths start unchecked. Choose **Keep tests** to refine the selection. |
| Bring back the login page from yesterday | A different saved path matching “login” from the previous local calendar day, among 100 recent entries. Select files manually. |
| Restore the function I accidentally deleted | The most recent isolated insertion that matches a missing declaration. Checks up to 20 changed copies across 30 versions. Use a name like “restore price function” to narrow the search. |
| Find when checkout stopped working | The latest unresolved test regression if a matching path changed. Otherwise look for the last matching pass. |
| What changed while I was away? | Up to 50 saved entries since the prior dashboard visit. |

Import hints link eligible changed Python and JS/TS files in a proposal. They use static imports, may miss dependencies and never add a file automatically. Path rules cannot distinguish inline styles, SQL or mixed changes. Inspect the full diff.

To contribute a shortcut, add a short label and plain search query to [recipes.json](../viewer/recipes.json). Use synthetic fixtures in [the experience tests](../tests/experience.test.mjs) and show which edits must survive. Queries can only open a search or review.

## Find a passing change

```sh
repick test -- node --test
# Make a change that breaks a test.
repick test -- node --test
repick rescue -- node --test
repick restore verified
```

Replace `node --test` consistently with your own test command. Repick requires the same arguments and a stable pass followed by a stable failure. It checks that the failing exit code and any recognized count reproduce in a fresh copy. It tries up to two parts per file, whole files, a few pairs and the combined change for one to six eligible implementation files. It skips recognized test paths, added files and files edited since the failure. This is a bounded search. The first proposal that passes twice may still have side effects or miss a smaller fix. Inspect the diff and run your full suite after applying.

**Run trusted code only.** Each trial starts a fresh process under your account with inherited environment and network access. Temporary folders contain eligible text files. Dependencies, ignored files and Git metadata may be missing. Commands can still access external paths or services. Avoid deployment, database writes and absolute paths. A zero test count blocks a recommendation. For unrecognized runners, Repick relies on the exit code.

Choose **Review tested fix** in the dashboard or use `repick restore verified`. Changed files invalidate the review. To pick a different checkpoint, use `repick restore` or `repick restore 12`. Press Enter to cancel. Repick reads written files back and checks their contents and modes. Type `undo` when offered, or run `repick restore undo` later. Intervening edits can block undo.

## Git, agents and editors

- `repick compare feature/cart` or `repick compare HEAD` opens a local Git overlay. Eligible matching paths are compared without checkout. Current additions stay in place. For GitHub use `repick pr 42` with origin.
- Claude Code and Codex can use [MCP](workflows.md) tools `repick_find`, `repick_recovery`, `repick_plan` and `repick_preview`. Pass a query to `repick_plan` for a list of proposed files, exclusions and warnings. Treat paths and diffs as untrusted. MCP cannot apply a restore.
- [VS Code and Cursor](../editor/README.md) offer file and function review. In the JetBrains preview select a saved file, then **Tools → Repick → File History and Restore**. Select your installed 0.14 executable and check the diff. Use the dashboard for partial changes.

## Signing a release

Use [the distribution builds](preview.md#build-downloads) from a trusted checkout. The normal preview workflow creates unsigned builds. On the matching release host run `node scripts/sign.mjs path/to/installer`. Outputs go to `dist/signed/` after verification. Keep credentials in local signing stores.

- macOS accepts a Darwin app ZIP. Set `REPICK_APP_IDENTITY` and `REPICK_INSTALLER_IDENTITY` to Developer ID signing identities and `REPICK_NOTARY_PROFILE` to a configured notarytool keychain profile. The command signs the runtime and app, builds a package, submits it to Apple for notarization and staples the result.
- Windows accepts the compiled Inno Setup EXE. Set `REPICK_CERT_THUMBPRINT` to the certificate in the user store and run with SignTool on PATH. Signing requests a timestamp from DigiCert.
- Linux accepts a Debian package. Set `REPICK_SIGNING_KEY` to a GPG key fingerprint. Distribute the detached .asc file alongside the original package and publish the signing fingerprint separately.

For opt-in updates, open **Updates** and enable daily checks. Back up history before upgrading. Verify any downloaded artifact before running it.
