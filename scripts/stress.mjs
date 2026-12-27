// Deterministic recovery under retention pressure with independent SQLite clients.
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { history } from '../plugin/history.mjs'
import { spawn } from 'node:child_process'
const rounds = Number(process.argv[2] || 75)
assert(Number.isInteger(rounds) && rounds > 0 && rounds <= 2000)
const dir = realpathSync(mkdtempSync(resolve(tmpdir(), 'repick-load-')))
const root = resolve(dir, 'project')
mkdirSync(root)
process.env.REPICK_STORE = resolve(dir, 'store')
const h = history(root)
const file = resolve(root, '東京.py')
const write = (n) => writeFileSync(file, 'value = ' + n + '\n')
const adapter = new URL('../plugin/history.mjs', import.meta.url).href
const worker = (label) =>
  new Promise((ok, fail) => {
    const child = spawn(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
 import {history} from ${JSON.stringify(adapter)}
 import {setTimeout as wait} from 'node:timers/promises'
 import {writeFileSync} from 'node:fs'
 const h=history()
 for(let i=0;i<${rounds};i++){
  writeFileSync('${label}.txt',String(i))
  h.save('${label}','auto')
  await wait(3)
 }
 h.close()
 `,
      ],
      { cwd: root, stdio: 'inherit' },
    )
    child.on('error', fail)
    child.on('close', (n) => (n ? fail(Error('Recorder exited ' + n)) : ok()))
  })
try {
  write(1)
  h.settings({ ...h.settings(), keep: 8 })
  const point = h.save('baseline')
  h.hookStart('A', 'claude', 'A')
  h.hookStart('B', 'codex', 'B')
  const results = await Promise.allSettled([worker('left'), worker('right')])
  for (const result of results) if (result.status === 'rejected') throw result.reason
  write(2)
  h.hookStop('A')
  h.hookStop('B')
  assert.ok(h.list()[0].shared)
  assert.ok(h.list().filter((v) => v.kind === 'auto').length <= 8)
  const { picks } = h.suggest(null, point)
  const review = h.review(picks)
  write(3)
  assert.throws(() => h.apply(picks, review.stamp), /changed/)
  write(2)
  const op = h.apply(picks, h.review(picks).stamp)
  assert.equal(readFileSync(file, 'utf8'), 'value = 1\n')
  h.undo(op.id)
  assert.equal(readFileSync(file, 'utf8'), 'value = 2\n')
  for (const label of ['left', 'right'])
    assert.equal(readFileSync(resolve(root, label + '.txt'), 'utf8'), String(rounds - 1))
  h.verify()
  console.log(
    'Passed ' + 2 * rounds + ' saves, two concurrent recorders, retention, stale review and undo.',
  )
} finally {
  h.close()
  rmSync(dir, { recursive: true, force: true })
}
