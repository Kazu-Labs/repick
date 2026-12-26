# Install and verify Repick

The quickest option in a trusted project is `npx @kazu-labs/repick@latest`. Use Node.js 24.11+ and npm. To keep a global CLI, run `npm install --global @kazu-labs/repick@latest`, then `repick doctor`.

## Downloads

The [0.6 alpha release](https://github.com/Kazu-Labs/repick/releases/tag/v0.6.0-alpha.1) includes an npm archive, editor VSIX, Homebrew formula, offline practice page, walkthrough and SHA256SUMS. For an offline demo, download `repick-demo.html` and open it in a browser. It contains sample data and an embedded video. The VSIX installs through **Extensions → Install from VSIX** in VS Code or Cursor. See the [editor guide](../editor/README.md).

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

The static site in `site/` can be served without a build. Run `npm run demo` locally. To publish the sample site, select GitHub Actions under Settings → Pages and run **Deploy interactive demo** on main. Only the static sample directory is uploaded. Never host the live project dashboard.

The optional **Publish verified editor extension** workflow verifies the released VSIX and publishes to the selected registry. First create the kazu-labs publisher in the Visual Studio Marketplace or Open VSX, complete the registry's agreements and configure the corresponding repository secret, `VSCE_PAT` or `OVSX_PAT`. Each registry requires a separate manual dispatch. The npm workflow is independent.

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
