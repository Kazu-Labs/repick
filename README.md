<p align="center"><img src="viewer/icon.svg" width="50" alt=""></p>
<h1 align="center">Repick</h1>
<p align="center"><strong>Bring back the old design. Keep the new behavior.</strong></p>
<p align="center"><a href="#try-it">Try it</a> · <a href="docs/plugin.md">Connect your app</a> · <a href="CONTRIBUTING.md">Contribute</a></p>

You asked a coding agent to fix checkout. It also redesigned the button. With Repick you can select the button, find its old style, and bring back just the classes you liked. It works between commits.

![Repick selecting a button, restoring its old styling and testing the new Add stop flow in Roam](docs/rewind.gif)

**Local alpha** for React and Vite 7. No account, telemetry service or model key required. Repick only sees history recorded after you start it. The demo comes with eight sample versions.

## Try it

Use Node 24.11 or newer on the Node 24 line, npm, and Chromium.

```sh
git clone https://github.com/Kazu-Labs/repick.git
cd repick
npm ci
npm run dev
```

If you downloaded the source ZIP, start with `npm ci` inside the extracted folder. Repick uses `/usr/bin/chromium` when available. Otherwise run `npx playwright-core install chromium` or set `CHROMIUM_PATH` to your Chromium executable.

Open the local address Vite prints. **Roam** is a fictional trip planner. Its travel data resets on reload. Style changes you apply are real source edits.

### Rewind one change

1. Click **Try a restore**. This selects the Add stop button and opens V03. To pick something yourself, use **Inspect**.
2. Click **Preview style**. The old orange button says *Edit day*. The proposed button says *Add stop* and keeps the new handler.
3. Review the diff and checks, then click **Apply to button**. Add a stop in the trip planner.
4. Click **Undo**. If the file changed again, download the recovery copy instead.

### Cherry-pick a design

![Cherry showing two live design sources and the resulting travel planner, with styles picked from both](docs/cherry.webp)

Open **Cherry**. Choose **A** for Add stop and **B** for Cover and Stop card. The result changes as you pick. **Review** checks the combined source at two widths and lists every affected definition. Export a Git patch, download the chosen classes as JSON, or apply the reviewed changes together.

Want feedback? In Rewind, use the **Share** icon beside Pinned. Select 2–8 screenshots to make a self-contained HTML file with a blind vote and timeline playback. Inspect the full images before sharing. Repick never sends the file or votes anywhere.

## Bring your own project

[Install the local Vite plugin](docs/plugin.md) with `npm pack`. Choose the files, route and checks you trust. The viewer lives at `/__repick/` and your app keeps its normal routes. This alpha has no npm registry release. If you want generated alternatives, [enable the optional OpenAI adapter](docs/plugin.md#optional-openai-adapter) or bring your own callback.

| Works today | Boundary |
| --- | --- |
| Recording, version names, pins and comparison | One local fixture and route per configuration, at 390, 1200 or 1440 px |
| Selecting a React element | Intrinsic JSX elements in allowlisted JSX and TSX modules |
| Restoring or combining styles | One static className per target. Shared definitions affect every use. Dynamic expressions and spread props stay read-only. |
| Local branches and optional generator callbacks | Only named class strings cross into the current implementation. No branch checkout, arbitrary code execution from a variant, or automatic Git writes. |
| Type, interaction and protected-region checks | A failed check blocks applying. Missing checks are shown and require acknowledgment. |
| Recovery | One-step undo checks exact file contents. Each replacement is atomic. Multi-file edits have backups and rollback, with manual recovery possible after an interruption. |

The interface follows your system theme until you choose light or dark. The app preview keeps its own colors. Press **I** to inspect, **← / →** to browse versions and **Esc** to cancel. **Inspect → Element list** offers keyboard selection.

## Trust and contributions

Repick can write to your checkout. Use trusted local projects and synthetic fixtures. Recordings include screenshots and the full contents of selected source files. Review the [privacy and recovery notes](SECURITY.md) before recording.

[Contributing](CONTRIBUTING.md) · [MIT license](LICENSE) · [Third-party notices](THIRD_PARTY.md)
