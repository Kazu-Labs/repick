import { history } from '../plugin/history.mjs'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const count = Number(process.argv[2] || 1000)
assert.ok(Number.isInteger(count) && count > 0 && count <= 5000)
const base = realpathSync(mkdtempSync(resolve(tmpdir(), 'repick-bench-')))
const folder = resolve(base, 'project')
mkdirSync(folder)
process.env.REPICK_STORE = resolve(base, 'history')
const h = history(folder)
function measure(action, fn) {
  const start = performance.now()
  const result = fn()
  console.log(action, Math.round(performance.now() - start) + ' ms')
  return result
}
try {
  console.log(count + ' files, ~2 KiB each', process.version, process.platform, process.arch)
  for (let i = 0; i < count; i++)
    writeFileSync(
      resolve(folder, i + '.ts'),
      'export const item = ' + i + '\n' + '// sample source line\n'.repeat(96),
    )
  const id = measure('Initial checkpoint', () => h.save('Initial'))
  measure('Unchanged scan', () => h.current())
  writeFileSync(resolve(folder, '0.ts'), 'export const item = -1')
  measure('Incremental save', () => h.save('Changed', 'auto'))
  const picks = measure('Compare', () => h.suggest([], id).picks)
  assert.equal(picks.length, 1)
  const review = measure('Review', () => h.review(picks))
  const op = measure('Apply', () => h.apply(picks, review.stamp))
  measure('Undo', () => h.undo(op.id))
} finally {
  h.close()
  rmSync(base, { recursive: true, force: true })
}
