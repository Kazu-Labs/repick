import test from 'node:test'
import assert from 'node:assert/strict'
import { utilities } from '../plugin/render.mjs'

test('preview utilities respect the chosen Tailwind version and stay opt-in', async () => {
  assert.equal(await utilities('bg-blue-500'), '')
  const legacy = await utilities('bg-brand', {
    theme: { extend: { colors: { brand: '#123456' } } },
  })
  assert.match(legacy, /\.bg-brand/)
  const current = await utilities('bg-blue-500 px-2', 'v4')
  assert.match(current, /\.bg-blue-500/)
  assert.match(current, /\.px-2/)
  assert.match(current, /--color-blue-500:/)
  assert.doesNotMatch(current, /\.bg-red-500|box-sizing:\s*border-box/)
  assert.doesNotMatch(await utilities('p-4', 'v4'), /\.bg-blue-500/)
})
