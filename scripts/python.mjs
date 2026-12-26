// Assemble a clean, self-contained Python build tree from the same CLI and viewer as npm.
import { build } from 'esbuild'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { noticesFor } from './licenses.mjs'

mkdirSync('dist', { recursive: true })
const stage = mkdtempSync(resolve('dist', 'pypi-'))
process.on('exit', () => rmSync(stage, { recursive: true, force: true }))
const pkg = resolve(stage, 'repick')
const version = JSON.parse(readFileSync('package.json', 'utf8')).version
const pythonVersion = version.replace(/-alpha\.(\d+)$/, 'a$1')
if (!readFileSync('python/pyproject.toml', 'utf8').includes('version = "' + pythonVersion + '"'))
  throw Error('Python and CLI versions differ.')
for (const file of ['pyproject.toml', 'README.md', 'repick/__init__.py', 'repick/__main__.py'])
  cpSync('python/' + file, resolve(stage, file))
cpSync('LICENSE', resolve(stage, 'LICENSE'))
for (const file of ['site', 'ui', 'plugin/Menu.swift', 'plugin/Tray.cs'])
  cpSync(file, resolve(pkg, file), { recursive: true })
writeFileSync(resolve(pkg, 'package.json'), JSON.stringify({ version, pythonVersion }))
const out = await build({
  entryPoints: ['plugin/cli.mjs'],
  outfile: resolve(pkg, 'plugin/cli.mjs'),
  bundle: true,
  platform: 'node',
  mainFields: ['module', 'main'],
  format: 'esm',
  target: 'node24',
  metafile: true,
  define: { 'import.meta.repickPython': 'true' },
  external: ['./index.mjs'],
  banner: {
    js: "import {createRequire as bundleRequire} from 'node:module'; const require=bundleRequire(import.meta.url);",
  },
})
writeFileSync(resolve(stage, 'THIRD_PARTY.md'), noticesFor(out))
execFileSync(
  process.env.PYTHON || 'python3',
  ['-m', 'build', '--no-isolation', '--outdir', resolve('dist/python'), stage],
  { stdio: 'inherit' },
)
