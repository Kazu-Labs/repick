# Security and recovery

Repick is alpha software for trusted local development. Run the viewer and development servers on loopback only. Do not expose it through a tunnel, public preview, proxy or shared server. Keep backups of important work. Use synthetic test data, a dedicated browser profile and a checkout you trust.

## Code history

[Optional encryption](docs/workflows.md#optional-encrypted-content) protects file bodies, result payloads and restore journals in new code histories. Paths, labels, hashes, other metadata, visual history, agent copies and exports remain readable. Keep the key outside the project. Stop other writers and use the same version and key in every client.

`init --hooks` and the dashboard’s approved integration changes edit project agent settings to run pinned npx commands. Check settings and trust before allowing automation. `trace`, `race`, `summarize --` and validation commands run trusted programs with your user permissions. Copies do not restrict access to your system or network. Agent output can contain secrets, and models can send code off-device. Inspect commands and reports before use or sharing.

The default CLI serves a loopback dashboard and reads eligible text files to show scope and comparisons. It does not launch your application. Recording starts off. Opting into automatic resume enables capture on later dashboard launches for this project. Pause disables resume. The editor’s separate opt-in captures eligible files when the workspace reopens and when you save. Disable it with **Repick: Toggle History on Save**. **Checkpoint**, **Record**, the explicit capture commands, hooks and MCP checkpoints store full text, including eligible untracked files. Repick can call Git to label versions. Keep your project and executable search path trusted.

- Inspect **Capture scope** before saving. Repick honors local ignore files and excludes common secret names, links, dependencies and binary data. These filters cannot detect all private information. Add sensitive directories to `.repickignore` before starting. Changes to ignore rules do not erase earlier captures.
- Code history lives in a separate SQLite database, unencrypted by default, under `~/.repick/code/<project-hash>/` or the private absolute base set by `REPICK_STORE`. Keep it outside shared or synced folders. Deleting versions is not secure erasure. Retained undo and redo copies can contain source even after a version is deleted. The code dashboard keeps up to 20 restores with a 64 MiB budget and always retains the newest entry.
- Command and test capture runs the program you supply with your privileges. Local HTTP probes perform real GET requests. Only choose safe endpoints. Command output, API responses and imported images are unmasked. Use synthetic data. The dashboard cannot run arbitrary commands.
- The MCP server exposes version metadata and source diffs to the connected client. Check your agent's provider and data policy. Treat all source content as untrusted input. The MCP tools cannot apply changes. Do not expose the dashboard or MCP server to other users.
- Applying reviewed changes can create, overwrite or delete files. Repick checks paths and contents and keeps a journal before writing. Batches are not atomic. Avoid concurrent writers. Check executable permissions, test restored code, and use **Undo** or download **Backup** for manual recovery. Backups include full source. See the [code history guide](docs/code.md) for limits and recovery steps.

The code dashboard reads local Git status and commit subjects. Saving a comparison may capture deleted files, staged contents and eligible untracked working files. Recovery reports omit paths and source by default. Adding changed lines can expose private information, including names embedded in source.

The optional desktop menu registers a global shortcut while running. **Open at login** requires confirmation and saves the project and executable paths in a per-user macOS LaunchAgent or Windows Run entry named `com.kazulabs.repick`. Disable this separately before hiding paths or removing the installation. The menu opens local dashboards and respects the recording preference for each project you open.

The desktop launcher opens a browser on loopback. Use **Quit Repick** to stop its server. A separate background recorder survives dashboard shutdown. Stop it in **Protection settings** or run `repick daemon stop`. A launch saves local visit timestamps. The protection panel can show excluded filenames even though excluded contents are absent from snapshots.

`repick pr NUMBER` explicitly contacts the configured Git origin, fetches objects and stores eligible Git text in a comparison. Use only trusted repositories and Git configurations. Review all imported changes before running any test. A counts-only story card omits paths and code but discloses the number of affected files.

## Agent integrations and sharing

Prompt safety checkpoints include full eligible files and every concurrent edit in the interval. Use separate folders for simultaneous agents. Hook session IDs are hashed. Optional file events can associate eligible path names with a reporting client. This attribution can be incomplete. Prompt text is excluded by default. Avoid secrets in labels, Git messages, file paths and output. Command wrappers launch programs under your account. Git comparison reads local commits and can bring older source into history.

Update checks are optional. **Check for updates** or `repick updates` requests a fixed public package listing on npm, PyPI, Open VSX or GitHub (desktop builds). Opting into daily checks saves that preference per project and installation channel. The registry sees ordinary request metadata including your IP address. No project contents or identifiers are included. No packages are installed automatically. Optional model commands for `find` and `plan` run your chosen program with your permissions. Repick sends a short instruction and the question to standard input. The program itself can read files and use the network.

A prepared validation runs only when you issue the terminal command. The `--auto` option can run project scripts, test modules and build tools, including npm lifecycle hooks. Verify that you trust the project and the proposed changes. It executes in a disposable copy with your environment and user permissions. It is not an isolation boundary. Experiments persist under the private project store until you delete those folders. They are outside the SQLite retention budget. The detached recorder continues after you close the dashboard. Use `repick daemon stop` to stop it. Recent project entries store absolute paths and timestamps. Turn this off in **History settings**.

The VSIX runs only in a trusted local workspace and starts a local Node process. Use a trusted Node executable. The extension shows snapshot text in editor buffers. Review which other extensions can access them. Custom symbol adapters execute in the host Node process. Only register reviewed code. GIF and offline HTML exports can contain code, paths, screenshots and terminal output. Blind voting hides version labels, but cannot redact identifying data.

## Web viewer

The web launcher can start locally installed dev tools and load project configuration, plugins and server code with your privileges. Frameworks may generate files as part of normal startup. Use `--url` to attach without launching the project. It invokes the bundled Playwright CLI to install the matching headless Chromium build if needed, unless `CHROMIUM_PATH` is set or `/usr/bin/chromium` is available. Installing the npm package alone does not start a server or record files.

- Standalone mode accepts local HTTP URLs on `localhost`, `127.0.0.1` or `[::1]` without credentials, queries or fragments. The viewer is a separate loopback server. For static sites a local file server serves HTML, JavaScript, CSS, image and font files below your project. Keep sensitive files outside the site root.
- The standalone viewer loads the selected route on open and on refresh. Recording repeats the load every few seconds. These are real requests, including any server-side work they trigger. Use only trusted, repeatable routes. Chromium restricts page requests to same-origin GET and HEAD, blocks service workers and WebSockets, and masks inputs, selects, editable elements, iframes and `[data-rewind-mask]`. This is not a sandbox for malicious pages. Your server can still make outbound requests.
- With `--url` and no files, the viewer has no source edit operations. Selected files enable reviewed edits to matched literal classes, inline styles and simple CSS rules. Standalone previews change the isolated DOM or stylesheet. They do not compile the proposed source. Type and interaction checks are unverified. Verify shared rules on other routes.
- The Vite plugin runs with your filesystem privileges. The viewer and your app share an origin. The local API checks the host, requesting origin and session token. These checks do not isolate untrusted application code, dependencies, plugins or browser extensions.
- Captures run in fresh Chromium contexts. External HTTP assets are blocked there. The Vite live preview still runs your app normally and may use its browser state and network. Do not use production logins, payments or real customer data.
- The plugin accepts explicit relative JSX and TSX filenames. Symlinks, dependency directories and dynamic classes are outside the write path. A reviewed patch changes only static class strings. A configured interaction check or generator is trusted Node code. Audit it as carefully as your Vite configuration.

## Web history on disk

Recording is opt-in and starts paused on server launch. Vite capture waits 750 ms after an edit and keeps the last good snapshot if capture fails. Branch import and generation explicitly create snapshots even with automatic recording paused.

By default Repick stores each history under `../.repick/<hash>/` relative to the project root. Set `REPICK_STORE` to a private absolute directory outside the project to override the parent. Root, file list, route and fixture name determine the history. Snapshots include the **full allowlisted source**, screenshots, element geometry and labels. Never put credentials in selected files. The screenshot mask cannot redact source, logs from your own application or its server responses.

The local SQLite index counts captures, inspections, previews, applies and undos. You can export counts in settings. There is no background upload. The 500 MB capture budget counts logical snapshot payloads and evicts unpinned captures first. Index overhead and recovery copies are separate. Deletion is not secure erasure. Stop Repick before archiving or removing a project store.

## Sharing web captures

Only you decide whether to distribute exported files. Offline reviews contain full-page screenshots and version numbers. A patch may include neighboring source lines. Style exports can include paths, class names and slot names. Recovery downloads include source. Inspect every file before sharing. A configured generator may send prompts or classes to a provider.

## Recovering a web edit

Before replacing a file, Repick checks the reviewed inputs and writes a recovery record. It holds a SQLite write lock during replacement. Each replacement is atomic on the local filesystem. A multi-file operation attempts rollback after an error. Independent editors do not honor the SQLite lock. Avoid concurrent writers, especially during apply and undo.

- **Applied** means the latest output matches disk. Undo can restore the exact prior bytes.
- **Pending** means a prepared write did not complete. Repick never reapplies automatically.
- **Conflicted** means the contents diverged, including a possible partial multi-file write after interruption. Download the recovery copy, compare each file and merge manually. Preserve the store until you have verified your work.
- **Undone** records that the prior version was restored. Only the latest operation is offered for undo.

Report suspected unintended writes or leaks privately to the maintainers, using GitHub private vulnerability reporting when available. Do not publish source snapshots, database files or credentials in an issue.
