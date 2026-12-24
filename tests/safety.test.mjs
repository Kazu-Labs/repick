import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { store } from '../plugin/store.mjs'
import { analyze, plan, read, file } from '../plugin/source.mjs'

const source =
  'function Demo(){return <><button onClick={save} className="bg-black">Add stop</button><p>Edited sibling</p></>}'
const old = source
  .replace('bg-black', 'bg-orange-600')
  .replace('Add stop', 'Write')
  .replace('save', 'oldSave')
  .replace('Edited sibling', 'Hello')
const key = analyze(source)[0].key
const patch = plan(source, old, key)

function setup(t) {
  const root = mkdtempSync(resolve(tmpdir(), 'rewind-unit-'))
  const dir = resolve(root, 'history')
  mkdirSync(resolve(root, 'trip'))
  writeFileSync(resolve(root, 'trip/Trip.tsx'), source)
  const db = store(root, dir)
  t.after(() => {
    db.close()
    rmSync(root, { recursive: true, force: true })
  })
  return { root, db, dir }
}
test('dirty sibling, text and handler survive apply and exact undo', (t) => {
  const { db, root } = setup(t)
  db.apply(patch)
  assert.equal(read(root), source.replace('bg-black', 'bg-orange-600'))
  db.undo(db.latest().id)
  assert.equal(read(root), source)
})
test('edit after preview prevents apply and edit after apply prevents undo', (t) => {
  const { db, root } = setup(t)
  const changed = source + ' // concurrent'
  writeFileSync(file(root), changed)
  assert.throws(() => db.apply(patch), /Stale/)
  assert.equal(read(root), changed)
  writeFileSync(file(root), source)
  db.apply(patch)
  writeFileSync(file(root), changed)
  assert.throws(() => db.undo(db.latest().id), /blocked/)
  assert.equal(read(root), changed)
  assert.equal(db.latest().before, source)
  assert.equal(db.reconcile().status, 'Conflicted')
})
test('dynamic, duplicate, spread and mismatched definitions stay read-only', () => {
  for (const candidate of [
    source.replace('"bg-black"', '{classes}'),
    source.replace('<button', '<button {...rest}'),
    source.replace('<p>', '<button className="bg-black"/><p>'),
    source.replaceAll('button', 'div'),
  ])
    assert.throws(() => plan(candidate, old, key))
})
test('source symlinks cannot escape the project', (t) => {
  const { root } = setup(t)
  const path = file(root)
  rmSync(path)
  symlinkSync(import.meta.filename, path)
  assert.throws(() => read(root), /invalid source/)
})
for (const status of ['Pending', 'Applied', 'Conflicted'])
  test('interrupted replacement reconciles as ' + status, (t) => {
    const { root, db, dir } = setup(t)
    const journal = new DatabaseSync(resolve(dir, 'index.sqlite'))
    journal
      .prepare("INSERT INTO journal(before,after,status) VALUES(?,?,'Pending')")
      .run(source, patch.next)
    journal.close()
    const actual = status === 'Pending' ? source : status === 'Applied' ? patch.next : 'other'
    writeFileSync(file(root), actual)
    assert.equal(db.reconcile().status, status)
    assert.equal(read(root), actual)
  })
test('identical frames deduplicate, forced baselines persist, and captures are scoped to width', (t) => {
  const { db } = setup(t)
  const frame = { image: Buffer.from('fixture'), items: [] }
  db.save(390, source, frame)
  db.save(390, source, frame)
  db.save(390, source, frame, true)
  assert.equal(db.list(390).length, 10)
  assert.equal(db.list(1440).length, 8)
  db.edit(9, 390, { pin: true, name: 'Small' })
  db.edit(10, 390, { del: true })
  assert.equal(db.list(390).at(-1).name, 'Small')
  assert.equal(db.get(9, 390).source, source)
})
