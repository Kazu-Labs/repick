// Cross-package the same offline CLI and browser UI with official Node runtimes.
import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  readdirSync,
  rmSync,
  renameSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { resolve, dirname } from 'node:path'
import { noticesFor } from './licenses.mjs'
const version = JSON.parse(readFileSync('package.json')).version
const dir = resolve('dist/desktop')
const cache = resolve(process.env.REPICK_RUNTIME_CACHE || 'dist/runtimes')
for (const d of [dir, cache]) mkdirSync(d, { recursive: true })
const source = mkdtempSync(resolve(dir, 'build-'))
const cleanup = [source]
process.on('exit', () => {
  for (const path of cleanup) rmSync(path, { force: true, recursive: true })
})
function readable(dir) {
  chmodSync(dir, 0o755)
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    const path = resolve(dir, f.name)
    if (f.isDirectory()) readable(path)
    else chmodSync(path, ['node', 'Repick', 'repick'].includes(f.name) ? 0o755 : 0o644)
  }
}
const targets = process.argv.slice(2)
const manifest = readFileSync('desktop/runtime.sha256', 'utf8')
  .trim()
  .split('\n')
  .map((l) => l.split(/\s+/))
const names = manifest.map(([, f]) => f.match(/node-v[\d.]+-(.+?)\.(?:tar.gz|zip)$/)[1])
if (!targets.length) targets.push(process.platform + '-' + process.arch)
if (targets.some((t) => !names.includes(t))) throw Error('Supported targets: ' + names.join(', '))
const run = (app, args, cwd = source) => execFileSync(app, args, { cwd, stdio: 'inherit' })
const out = await build({
  entryPoints: ['plugin/cli.mjs'],
  outfile: resolve(source, 'plugin/cli.mjs'),
  bundle: true,
  platform: 'node',
  mainFields: ['module', 'main'],
  format: 'esm',
  target: 'node24',
  metafile: true,
  define: { 'import.meta.repickPython': 'true', 'import.meta.repickDesktop': 'true' },
  external: ['./index.mjs'],
  banner: {
    js: "import {createRequire as bundleRequire} from 'node:module'; const require=bundleRequire(import.meta.url);",
  },
})
for (const path of ['LICENSE', 'SECURITY.md', 'site', 'ui', 'plugin/Menu.swift', 'plugin/Tray.cs'])
  cpSync(path, resolve(source, path), { recursive: true })
writeFileSync(resolve(source, 'THIRD_PARTY.md'), noticesFor(out))
writeFileSync(resolve(source, 'package.json'), JSON.stringify({ version }))
for (const target of targets) {
  const [sum, file] = manifest[names.indexOf(target)]
  const runtime = resolve(cache, file)
  const root = file.replace(/\.(tar.gz|zip)$/, '')
  if (!existsSync(runtime))
    run('curl', [
      '-fSL',
      '--retry',
      '3',
      'https://nodejs.org/dist/' + root.split('-')[1] + '/' + file,
      '-o',
      runtime,
    ])
  if (createHash('sha256').update(readFileSync(runtime)).digest('hex') !== sum)
    throw Error('Unexpected Node runtime checksum: ' + file)
  const stage = mkdtempSync(resolve(dir, 'stage-'))
  cleanup.push(stage)
  const win = target.startsWith('win')
  const mac = target.startsWith('darwin')
  const app = resolve(stage, win ? 'Repick' : mac ? 'Repick.app/Contents/Resources' : 'opt/repick')
  const write = (file, text, mode = 0o644) => {
    const path = resolve(stage, file)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, text, { mode })
  }
  cpSync(source, app, { recursive: true })
  const release = resolve(dir, 'repick-' + version + '-' + target)
  if (win) {
    run('unzip', ['-jq', runtime, root + '/node.exe', root + '/LICENSE', '-d', stage], stage)
    cpSync(resolve(stage, 'node.exe'), resolve(app, 'node.exe'))
    cpSync(resolve(stage, 'LICENSE'), resolve(app, 'NODE-LICENSE'))
    write('Repick/Repick.cmd', '@echo off\r\n"%~dp0node.exe" "%~dp0plugin\\cli.mjs" desktop\r\n')
    write('Repick/repick-cli.cmd', '@echo off\r\n"%~dp0node.exe" "%~dp0plugin\\cli.mjs" %*\r\n')

    run('zip', ['-qr', 'package.zip', 'Repick'], stage)
    renameSync(resolve(stage, 'package.zip'), release + '.zip')
  } else {
    run('tar', ['xzf', runtime, root + '/bin/node', root + '/LICENSE'], stage)
    cpSync(resolve(stage, root, 'bin/node'), resolve(app, 'node'))
    chmodSync(resolve(app, 'node'), 0o755)
    cpSync(resolve(stage, root, 'LICENSE'), resolve(app, 'NODE-LICENSE'))
    if (mac) {
      write(
        'Repick.app/Contents/MacOS/Repick',
        '#!/bin/sh\nbase="$(dirname "$0")/../Resources"\nexec "$base/node" "$base/plugin/cli.mjs" desktop\n',
        0o755,
      )
      write(
        'Repick.app/Contents/Info.plist',
        `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>
 <key>CFBundleExecutable</key><string>Repick</string><key>CFBundleName</key><string>Repick</string>
 <key>CFBundleIdentifier</key><string>com.kazulabs.repick</string><key>CFBundleVersion</key><string>${version.split('-')[0]}</string><key>CFBundlePackageType</key><string>APPL</string></dict></plist>`,
      )
      readable(resolve(stage, 'Repick.app'))
      run('zip', ['-qr', 'package.zip', 'Repick.app'], stage)
      renameSync(resolve(stage, 'package.zip'), release + '.zip')
      if (process.platform === 'darwin')
        run(
          'pkgbuild',
          ['--component', 'Repick.app', '--install-location', '/Applications', release + '.pkg'],
          stage,
        )
    } else {
      const deb = resolve(stage, 'debian')
      mkdirSync(deb)
      const arch = target.endsWith('x64') ? 'amd64' : 'arm64'
      cpSync(app, resolve(deb, 'opt/repick'), { recursive: true })
      write(
        'debian/usr/bin/repick',
        '#!/bin/sh\nexec /opt/repick/node /opt/repick/plugin/cli.mjs "$@"\n',
        0o755,
      )
      write('debian/usr/share/applications/repick.desktop', readFileSync('desktop/repick.desktop'))
      write(
        'debian/usr/share/icons/hicolor/scalable/apps/repick.svg',
        readFileSync('viewer/icon.svg'),
      )
      write(
        'debian/DEBIAN/control',
        `Package: repick
Version: ${version.replace('-', '~')}
Section: devel
Priority: optional
Architecture: ${arch}
Maintainer: Kazu Labs <Kazu-Labs@users.noreply.github.com>
Depends: libc6 (>= 2.28), libstdc++6, zenity, xdg-utils
Description: Local code history and selective restore for coding projects
`,
      )
      readable(deb)
      run('dpkg-deb', ['--root-owner-group', '-Zgzip', '--build', deb, release + '.deb'], stage)
    }
  }
  console.log('Built ' + target)
}
