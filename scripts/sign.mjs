// Release operator only. Use credentials already installed on the signing host.
// Build into a new directory so failures cannot replace the unsigned input.
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { basename, resolve } from 'node:path'

const [input, ...extra] = process.argv.slice(2)
if (!input || extra.length || !statSync(input).isFile())
  throw Error('Pass a single Repick installer or Mac app archive.')
const name = basename(input)
if (!/^repick-[0-9][\w.-]*\.(zip|exe|deb)$/.test(name)) throw Error('Choose a Repick distribution.')
const dest = resolve('dist/signed')
mkdirSync(dest, { recursive: true })
const dir = mkdtempSync(resolve(dest, '.sign-'))
const run = (cmd, ...args) => execFileSync(cmd, args, { cwd: dir, stdio: 'inherit' })
function variable(key) {
  if (!process.env[key]) throw Error('Missing ' + key)
  return process.env[key]
}
try {
  let artifact = name
  if (process.platform === 'darwin' && /-darwin-(arm64|x64)\.zip$/.test(name)) {
    artifact = name.replace(/\.zip$/, '.pkg')
    const identity = variable('REPICK_APP_IDENTITY')
    const installer = variable('REPICK_INSTALLER_IDENTITY')
    const profile = variable('REPICK_NOTARY_PROFILE')
    run('ditto', '-x', '-k', resolve(input), '.')
    writeFileSync(
      resolve(dir, 'node.plist'),
      '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>com.apple.security.cs.allow-jit</key><true/></dict></plist>',
    )
    run(
      'codesign',
      '--force',
      '--options',
      'runtime',
      '--timestamp',
      '--sign',
      identity,
      '--entitlements',
      'node.plist',
      'Repick.app/Contents/Resources/node',
    )
    run(
      'codesign',
      '--force',
      '--options',
      'runtime',
      '--timestamp',
      '--sign',
      identity,
      'Repick.app',
    )
    run('codesign', '--verify', '--deep', '--strict', 'Repick.app')
    run(
      'pkgbuild',
      '--component',
      'Repick.app',
      '--install-location',
      '/Applications',
      '--sign',
      installer,
      artifact,
    )
    run('xcrun', 'notarytool', 'submit', artifact, '--keychain-profile', profile, '--wait')
    run('xcrun', 'stapler', 'staple', artifact)
    run('pkgutil', '--check-signature', artifact)
    run('spctl', '--assess', '--type', 'install', artifact)
  } else if (process.platform === 'win32' && name.endsWith('.exe')) {
    copyFileSync(input, resolve(dir, name))
    run(
      'signtool',
      'sign',
      '/sha1',
      variable('REPICK_CERT_THUMBPRINT'),
      '/fd',
      'SHA256',
      '/tr',
      'http://timestamp.digicert.com',
      '/td',
      'SHA256',
      name,
    )
    run('signtool', 'verify', '/pa', '/all', name)
  } else if (process.platform === 'linux' && name.endsWith('.deb')) {
    artifact += '.asc'
    run(
      'gpg',
      '--armor',
      '--local-user',
      variable('REPICK_SIGNING_KEY'),
      '--output',
      artifact,
      '--detach-sign',
      resolve(input),
    )
    run('gpg', '--verify', artifact, resolve(input))
  } else throw Error('Run signing on the matching operating system.')
  const output = resolve(dest, artifact)
  renameSync(resolve(dir, artifact), output)
  console.log('Verified ' + output)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
