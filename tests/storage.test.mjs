import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import repick from '@kazu-labs/repick'

test('private history cannot be placed in the app directly or through a directory link', (t) => {
  const dir = mkdtempSync(resolve(tmpdir(), 'repick-paths-'))
  const root = resolve(dir, 'app')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(root)
  writeFileSync(resolve(root, 'App.jsx'), 'export default function App() {return null}')
  const link = resolve(dir, 'outside')
  symlinkSync(root, link, 'junction')
  const server = { config: { root, base: '/', server: { host: '127.0.0.1' } } }
  for (const parent of [root, link]) {
    process.env.REPICK_STORE = resolve(parent, 'private')
    assert.throws(
      () => repick({ files: ['App.jsx'] }).configureServer(server),
      /outside the public project root/,
    )
  }
  assert.equal(existsSync(resolve(root, 'private')), false)
})
