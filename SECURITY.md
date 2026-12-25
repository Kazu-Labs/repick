# Security and recovery

Repick is alpha software for trusted local development. Run the viewer and development servers on loopback only. Do not expose it through a tunnel, public preview, proxy or shared server. Keep backups of important work. Use synthetic test data, a dedicated browser profile and a checkout you trust.

## What runs

The launcher can start locally installed dev tools and load project configuration, plugins and server code with your privileges. Frameworks may generate files as part of normal startup. Use `--url` to attach without launching the project. It invokes the bundled Playwright CLI to install the matching headless Chromium build if needed, unless `CHROMIUM_PATH` is set or `/usr/bin/chromium` is available. Installing the npm package alone does not start a server or record files.

- Standalone mode accepts local HTTP URLs on `localhost`, `127.0.0.1` or `[::1]` without credentials, queries or fragments. The viewer is a separate loopback server. For static sites a local file server serves HTML, JavaScript, CSS, image and font files below your project. Keep sensitive files outside the site root.
- The standalone viewer loads the selected route on open and on refresh. Recording repeats the load every few seconds. These are real requests, including any server-side work they trigger. Use only trusted, repeatable routes. Chromium restricts page requests to same-origin GET and HEAD, blocks service workers and WebSockets, and masks inputs, selects, editable elements, iframes and `[data-rewind-mask]`. This is not a sandbox for malicious pages. Your server can still make outbound requests.
- With `--url` and no files, the viewer has no source edit operations. Selected files enable reviewed edits to matched literal classes, inline styles and simple CSS rules. Standalone previews change the isolated DOM or stylesheet. They do not compile the proposed source. Type and interaction checks are unverified. Verify shared rules on other routes.
- The Vite plugin runs with your filesystem privileges. The viewer and your app share an origin. The local API checks the host, requesting origin and session token. These checks do not isolate untrusted application code, dependencies, plugins or browser extensions.
- Captures run in fresh Chromium contexts. External HTTP assets are blocked there. The Vite live preview still runs your app normally and may use its browser state and network. Do not use production logins, payments or real customer data.
- The plugin accepts explicit relative JSX and TSX filenames. Symlinks, dependency directories and dynamic classes are outside the write path. A reviewed patch changes only static class strings. A configured interaction check or generator is trusted Node code. Audit it as carefully as your Vite configuration.

## What stays on disk

Recording is opt-in and starts paused on server launch. Vite capture waits 750 ms after an edit and keeps the last good snapshot if capture fails. Branch import and generation explicitly create snapshots even with automatic recording paused.

By default Repick stores each history under `../.repick/<hash>/` relative to the project root. Set `REPICK_STORE` to a private absolute directory outside the project to override the parent. Root, file list, route and fixture name determine the history. Snapshots include the **full allowlisted source**, screenshots, element geometry and labels. Never put credentials in selected files. The screenshot mask cannot redact source, logs from your own application or its server responses.

The local SQLite index counts captures, inspections, previews, applies and undos. You can export counts in settings. There is no background upload. The 500 MB capture budget counts logical snapshot payloads and evicts unpinned captures first. Index overhead and recovery copies are separate. Deletion is not secure erasure. Stop Repick before archiving or removing a project store.

## What leaves the machine

Only you decide whether to distribute exported files. Offline reviews contain full-page screenshots and version numbers. A patch may include neighboring source lines. Style exports can include paths, class names and slot names. Recovery downloads include source. Inspect every file before sharing. A configured generator may send prompts or classes to a provider.

## Recovering an edit

Before replacing a file, Repick checks the reviewed inputs and writes a recovery record. It holds a SQLite write lock during replacement. Each replacement is atomic on the local filesystem. A multi-file operation attempts rollback after an error. Independent editors do not honor the SQLite lock. Avoid concurrent writers, especially during apply and undo.

- **Applied** means the latest output matches disk. Undo can restore the exact prior bytes.
- **Pending** means a prepared write did not complete. Repick never reapplies automatically.
- **Conflicted** means the contents diverged, including a possible partial multi-file write after interruption. Download the recovery copy, compare each file and merge manually. Preserve the store until you have verified your work.
- **Undone** records that the prior version was restored. Only the latest operation is offered for undo.

Report suspected unintended writes or leaks privately to the maintainers, using GitHub private vulnerability reporting when available. Do not publish source snapshots, database files or credentials in an issue.
