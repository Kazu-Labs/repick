import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
test('the npm lock, Python wheel and editor share a release series', () => {
  const { version, name } = JSON.parse(read('package.json'))
  const lock = JSON.parse(read('package-lock.json'))
  assert.equal(lock.version, version)
  assert.equal(lock.packages[''].version, version)
  assert.equal(lock.packages[''].name, name)
  const pythonVersion = read('python/pyproject.toml').match(/^version = "([^"]+)"$/m)?.[1]
  assert.equal(pythonVersion, version.replace(/-alpha\.(\d+)$/, 'a$1'))
  const editor = JSON.parse(read('editor/package.json'))
  // The extension can ship a separate patch to the same release.
  assert.equal(
    editor.version.split('.').slice(0, 2).join('.'),
    version.split('.').slice(0, 2).join('.'),
  )
  assert.ok(read('editor/README.md').includes('dist/editor/repick-' + editor.version + '.vsix'))
})
