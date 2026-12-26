import { noticesFor } from './licenses.mjs'
import { build } from 'esbuild'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
} from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
const output = resolve('dist/editor')
mkdirSync(output, { recursive: true })
const dir = mkdtempSync(resolve('dist', 'vsix-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
const { version } = JSON.parse(readFileSync('editor/package.json', 'utf8'))
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Use a numeric major.minor.patch editor version')
const out = await build({
  entryPoints: ['editor/bridge.mjs'],
  outfile: dir + '/plugin/bridge.mjs',
  bundle: true,
  platform: 'node',
  mainFields: ['module', 'main'],
  format: 'esm',
  target: 'node22',
  define: { 'import.meta.repickEditor': 'true' },
  metafile: true,
  banner: {
    js: "import {createRequire as bundleRequire} from 'node:module'; const require=bundleRequire(import.meta.url);",
  },
})
for (const file of [
  'LICENSE',
  'SECURITY.md',
  'editor/README.md',
  'editor/icon.png',
  'editor/package.json',
  'editor/extension.cjs',
])
  copyFileSync(file, dir + '/' + file.split('/').at(-1))
cpSync('ui', dir + '/ui', { recursive: true })
cpSync('site', dir + '/site', { recursive: true })
writeFileSync(dir + '/THIRD_PARTY.md', noticesFor(out))
const args = [
  'package',
  '--no-dependencies',
  '--pre-release',
  '--out',
  resolve(output, 'repick-' + version + '.vsix'),
]
execFileSync(
  process.env.VSCE || 'npx',
  process.env.VSCE ? args : ['--yes', '@vscode/vsce@4.1.1', ...args],
  { cwd: dir, stdio: 'inherit' },
)
