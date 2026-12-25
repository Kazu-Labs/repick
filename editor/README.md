# Repick for VS Code and Cursor

[Download the extension](https://github.com/Kazu-Labs/repick/releases/download/v0.4.0-alpha.1/repick-0.4.0-alpha.1.vsix) and install it with **Extensions → Install from VSIX**. Open a trusted local folder. Use Node.js 24.11 or newer and set the machine setting `repick.node` to its absolute path if needed.

Open the command palette and type **Repick**. Save a checkpoint, start or finish a prompt, compare the active file with a saved copy in the editor, or open the browser dashboard. Save your buffers first. Only eligible files on disk are captured. Check the scope and exclude private files before recording. The dashboard process stops with the extension host.

The VSIX bundles its own dashboard and shares the CLI's default store. Use the full CLI for optional native language parsers, command output, hooks and the background recorder. [Project and security guidance](https://github.com/Kazu-Labs/repick).
