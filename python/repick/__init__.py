"""Run the packaged Repick dashboard with the wheel's private Node runtime."""

import os
from pathlib import Path
import subprocess
import sys

import nodejs_wheel


def main() -> int:
    """Forward arguments and stdio, preserving the user's working directory."""
    runtime = Path(nodejs_wheel.__file__).parent
    binary = runtime / ("node.exe" if os.name == "nt" else "bin/node")
    entry = Path(__file__).parent / "plugin" / "cli.mjs"
    if not entry.is_file():
        raise SystemExit("Missing Repick bundle. Install the built wheel or run npm run build:python.")
    args = [str(binary), str(entry), *sys.argv[1:]]
    if os.name == "nt":
        try:
            return subprocess.call(args)
        except KeyboardInterrupt:
            return 130
    os.execv(binary, args)
