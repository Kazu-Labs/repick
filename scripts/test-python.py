"""Smoke test a wheel installation with no Node/npm on PATH, outside the checkout."""

import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from importlib.metadata import version
from urllib.request import urlopen

with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp).resolve()
    root = base / "sample project"
    root.mkdir()
    binary = shutil.which("repick")
    assert binary
    env = dict(os.environ, REPICK_STORE=str(base / "store"), PATH=str(base))
    options = dict(cwd=root, env=env, text=True)

    def run(*args):
        return subprocess.check_output([binary, *args], **options)

    def serve(args, path, expected):
        with subprocess.Popen([binary, *args], stdout=subprocess.PIPE, **options) as process:
            try:
                for line in process.stdout:
                    match = re.search(r"http://127\.0\.0\.1:\d+", line)
                    if match:
                        break
                else:
                    raise AssertionError("Missing local URL")
                with urlopen(match[0] + path, timeout=5) as response:
                    assert expected in response.read().decode()
            finally:
                process.terminate()
                process.wait(timeout=10)

    assert run("--version").strip() == version("repick")
    assert "Usage:" in run("--help")
    serve(["demo"], "/", "Try a restore")
    assert not (base / "store").exists()
    source = root / "price.py"
    source.write_text("print(12)\n")
    assert "1 eligible" in run("doctor")
    assert "#1" in run("checkpoint", "Before edit")
    source.write_text("print(15)\n")
    assert "+print(15)" in run("diff", "1", "price.py")
    assert "Before edit" in run("list")
    serve([], "/__repick/", "Code history")
    serve([], "/practice/", "Shipping threshold")
    assert "Safety checkpoint" in run("begin", "Check prices")
    source.write_text("print(18)\n")
    assert "Modified  price.py" in run("status")
    assert "Kept safety checkpoint" in run("close")
    assert source.read_text() == "print(18)\n"
    assert run("status", "--json").strip() == "null"
    source.unlink()
    serve(["quick"], "/__repick/", "Code history")
    serve(["recover", "price.py"], "/__repick/", "Code history")
    assert not source.exists()
    print("Installed Repick passed demo, history, checkpoint, diff, recovery and dashboard checks.")
