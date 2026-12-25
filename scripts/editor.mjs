import { build } from 'esbuild'
import { cpSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
const dir = resolve('dist/editor')
mkdirSync(dir, { recursive: true })
const out = await build({
  entryPoints: ['editor/bridge.mjs'],
  outfile: dir + '/plugin/bridge.mjs',
  bundle: true,
  platform: 'node',
  mainFields: ['module', 'main'],
  format: 'esm',
  target: 'node22',
  metafile: true,
  banner: {
    js: "import {createRequire as bundleRequire} from 'node:module'; const require=bundleRequire(import.meta.url);",
  },
})
for (const file of [
  'LICENSE',
  'SECURITY.md',
  'editor/README.md',
  'editor/package.json',
  'editor/extension.cjs',
])
  copyFileSync(file, dir + '/' + file.split('/').at(-1))
cpSync('ui', dir + '/ui', { recursive: true })
let notices = readFileSync('THIRD_PARTY.md', 'utf8')
const modules = new Set(
  Object.keys(out.metafile.inputs)
    .map((s) => s.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1])
    .filter(Boolean),
)
for (const name of modules) {
  let license
  for (const file of [
    'LICENSE',
    'LICENSE.md',
    'LICENSE.txt',
    'License.txt',
    'LICENSE-MIT',
    'LICENSE-MIT.txt',
  ])
    try {
      license = readFileSync('node_modules/' + name + '/' + file, 'utf8')
      break
    } catch {}
  if (!license) throw Error('License unavailable for ' + name)
  notices += '\n## ' + name + '\n\n' + license + '\n'
}
writeFileSync(dir + '/THIRD_PARTY.md', notices)
execFileSync(
  process.env.VSCE || 'npx',
  process.env.VSCE
    ? ['package', '--no-dependencies']
    : ['--yes', '@vscode/vsce@4.1.1', 'package', '--no-dependencies'],
  { cwd: dir, stdio: 'inherit' },
)
