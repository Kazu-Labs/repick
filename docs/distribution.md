# Install and verify Repick

Run `uvx repick` from a trusted project to launch Repick for Python. For the npm edition, use `npx @kazu-labs/repick@latest` with Node.js 24.11+ and npm. To keep a global CLI, run `npm install --global @kazu-labs/repick@latest`, then `repick doctor`.

For the [0.14 Python alpha](https://pypi.org/project/repick/0.14.0a1/), run `uvx repick@0.14.0a1 demo` or follow the [quick start](quickstart.md). For the current checkout, see the [0.14 guide and installer builds](preview.md).

## Downloads

The [0.14 Python release](https://github.com/Kazu-Labs/repick/releases/tag/v0.14.0-alpha.1) includes the wheel and source archive.

The [0.6 alpha release](https://github.com/Kazu-Labs/repick/releases/tag/v0.6.0-alpha.1) includes an npm archive, Python wheel and source archive, editor VSIX, Homebrew formula, offline practice page, walkthrough and SHA256SUMS. For an offline demo, download `repick-demo.html` and open it in a browser. It contains sample data and an embedded video. For VS Code or Cursor, choose [repick-0.6.0.vsix](https://github.com/Kazu-Labs/repick/releases/download/v0.6.0-alpha.1/repick-0.6.0.vsix) and run **Extensions: Install from VSIX**. This pre-release has a separate `repick-0.6.0.vsix.sha256` checksum. See the [editor guide](../editor/README.md).

To verify a downloaded file with the latest GitHub CLI, run the following in the downloads directory. Use the same command with another filename to check each asset.

```sh
gh attestation verify repick.tgz --repo Kazu-Labs/repick
```

## Homebrew

Use a local tap for the experimental formula. This installs Node 24 and downloads package dependencies. It does not require a public Homebrew tap. Run `brew tap-new` only once.

```sh
brew tap-new local/repick
gh release download v0.6.0-alpha.1 -R Kazu-Labs/repick -p repick.rb
gh attestation verify repick.rb --repo Kazu-Labs/repick
install -m 644 repick.rb "$(brew --repository local/repick)/Formula/repick.rb"
brew install local/repick/repick
repick --version
```

## Maintainers

### Prepare the interactive demo

Run `npm run demo` locally. For Kazu Labs, run `npm run build:kazulabs` and review the [static site handoff](https://github.com/Kazu-Labs/repick/blob/main/docs/kazulabs.md). Only the sample project belongs on the public site. Never host the live project dashboard.

### Publish the editor extension

Use a numeric `major.minor.patch` version in `editor/package.json` and increment it for each new build. The VSIX carries the pre-release flag. The root package version selects the GitHub release tag. To test locally, run `npm ci && npm run build:editor && node scripts/test-editor.cjs` with Node 24.11+ and `unzip`.

The usual release workflow includes the VSIX. To add a new editor version to an existing public release, run **Prepare Repick release** with **editor_only** checked. It tests the package, attests it and adds a separate checksum. Existing files are preserved.

1. For Visual Studio Marketplace, [register or select the publisher](https://marketplace.visualstudio.com/manage) with ID `kazu-labs`. In [Azure DevOps](https://dev.azure.com/), open **User settings → Personal access tokens**. Create a token for **All accessible organizations** with **Marketplace → Manage** and save it as `VSCE_PAT`.
2. For Open VSX, sign in with GitHub, complete the Eclipse publisher agreement and [create a token](https://open-vsx.org/user-settings/tokens). Save it as `OVSX_PAT`. The workflow creates the `kazu-labs` namespace if missing and checks access to an existing one.
3. Save tokens only in [GitHub Actions repository secrets](https://github.com/Kazu-Labs/repick/settings/secrets/actions). Use the following commands to check the artifact and secret presence, then publish. The check does not authenticate to either store.

```sh
gh workflow run editor.yml -R Kazu-Labs/repick --ref main -f registry=Both -f verify_only=true
gh workflow run editor.yml -R Kazu-Labs/repick --ref main -f registry=Both
```

Both jobs verify the release workflow's attestation and exercise the downloaded package before publishing. If one store succeeds, retry only the other with `-f registry="Open VSX"` or `-f registry="Visual Studio Marketplace"`. Check each public listing for the expected version before announcing it.

## Performance

A synthetic 5,000-file project with roughly 2 KiB per file on the Linux x64 development host with Node 24.22.3 produced the following single-run sample. Times depend on disk, CPU and operating system.

| Operation | Time |
| --- | ---: |
| Initial checkpoint | 347 ms |
| Unchanged scan | 66 ms |
| Incremental save | 61 ms |
| Compare | 178 ms |
| Review | 141 ms |
| Apply | 151 ms |
| Undo | 2 ms |

Reproduce from the checkout with `npm ci` and `npm run benchmark -- 5000`. The script uses a temporary folder and verifies apply and undo. [Desktop CI](https://github.com/Kazu-Labs/repick/actions/workflows/platforms.yml) also runs a 1,000-file smoke benchmark on macOS, Linux and Windows.

## Python packages

The Python edition includes the code history CLI, local dashboard and practice site. The build uses the same source as npm and converts the npm alpha suffix to Python’s `a` notation. Use Python 3.10+ and Node 24 on the build machine. End users get the runtime from the Python dependency.

Run these commands in the repository root with a disposable Python virtual environment activated.

```sh
npm ci
python -m pip install build hatchling twine
npm run build:python
python -m twine check --strict dist/python/*
python -m pip install dist/python/*.whl
python scripts/test-python.py
```

Build from the root so the wheel includes the dashboard, bundled CLI and third-party licenses. The smoke test runs the installed entry point in a sample folder without system Node or npm on PATH.

For publication, register the PyPI Trusted Publisher for `repick`, GitHub owner `Kazu-Labs`, repository `repick`, workflow `pypi.yml` and environment `pypi`. In **Build and publish Repick for Python**, run the default verification first. Select **publish** to attach the tested distributions to the matching public GitHub release and publish to PyPI. The publication job receives an identity token and the tested files only. Retry a failed publication job with **Re-run failed jobs** to reuse the verified artifacts.
