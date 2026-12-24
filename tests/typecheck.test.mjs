import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { typecheck } from '../plugin/render.mjs'

test('type checks cover proposed files together without editing the project', (t) => {
  const root = mkdtempSync(resolve(tmpdir(), 'repick-types-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const files = ['label.tsx', 'app.tsx']
  const project = { root, files, options: {}, unpack: (source) => source }
  const disk = {
    'label.tsx': 'export const label = 1',
    'app.tsx': "import {label} from './label'; const value: number = label",
  }
  for (const file of files) writeFileSync(resolve(root, file), disk[file])
  assert.equal(typecheck(project, disk), false)
  const config = resolve(root, 'tsconfig.json')
  writeFileSync(
    config,
    JSON.stringify({ compilerOptions: { jsx: 'preserve', types: [], skipLibCheck: true } }),
  )
  const edit = { ...disk, 'label.tsx': "export const label = 'ok'" }
  assert.throws(() => typecheck(project, edit), /Type check failed: .*not assignable/)
  assert.equal(
    typecheck(project, { ...edit, 'app.tsx': disk['app.tsx'].replace('number', 'string') }),
    true,
  )
  for (const file of files) assert.equal(readFileSync(resolve(root, file), 'utf8'), disk[file])
  writeFileSync(config, JSON.stringify({ files: ['label.tsx'] }))
  assert.equal(typecheck(project, disk), false)
})
