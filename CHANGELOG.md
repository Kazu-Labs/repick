# Changelog

## 0.1.0-alpha.2

- Install and launch from npm with `npm install -D @kazu-labs/repick && npx --no repick`, or try it once with `npx --yes @kazu-labs/repick@latest`.
- Show how to choose a component and route when the launcher cannot find a default app component.
- Use the same README on npm and GitHub, with links to the demo images, setup guide and project documentation.

This release updates packaging and documentation. The plugin, launcher and viewer are unchanged from alpha.1.

## 0.1.0-alpha.1

- Start Repick inside an existing React app with `npx --no repick` after installation.
- Build the demo with Vite 8 and the React plugin 6. The packaged plugin supports Vite 7 and 8.
- Check proposed source edits in memory using TypeScript 7.
- Preview default Tailwind 4 utilities with `tailwind: 'v4'`. Existing Tailwind 3 configurations still work.
- Handle native file paths consistently and keep private history outside the project even through directory links.
- **Rewind** records local visual history and restores a single static class string with a reviewed diff and undo.
- **Cherry** combines styles from named elements across versions or local branches. It checks the result at two widths and exports a patch or a JSON style list.
- **Roam** provides eight example versions for trying both workflows without recording a project.
- **Offline reviews** let you share selected screenshots for voting and timeline playback.
- **Optional generation** supports a project callback or the OpenAI adapter.

See the [support boundaries](README.md#connect-your-app) and [recovery instructions](SECURITY.md) before editing a project.
