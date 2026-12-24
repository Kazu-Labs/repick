import test from 'node:test'
import assert from 'node:assert/strict'
import { openaiStyles } from '@kazu-labs/repick/openai'

test('opt-in generator sends only the brief and slot inputs, refusing unknown targets and incomplete runs', async (t) => {
  const prior = process.env.OPENAI_API_KEY
  t.after(() => {
    if (prior === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = prior
  })
  process.env.OPENAI_API_KEY = 'test-only'
  const slots = [{ key: 'a', slot: 'Title', classes: 'text-sm' }]
  const args = { brief: 'Larger title', slots, index: 0 }
  let key = 'a',
    status = 'completed'
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(url, 'https://api.openai.com/v1/responses')
    const payload = JSON.parse(opts.body)
    assert.equal(payload.store, false)
    assert.deepEqual(JSON.parse(payload.input), { brief: args.brief, slots, alternative: 1 })
    return Response.json({
      status,
      output: [
        {
          type: 'message',
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({ changes: [{ key, classes: 'text-xl' }] }),
            },
          ],
        },
      ],
    })
  })
  const generate = openaiStyles()
  assert.equal((await generate(args)).a, 'text-xl')
  key = 'unknown'
  await assert.rejects(generate(args), /Invalid generated style/)
  status = 'incomplete'
  await assert.rejects(generate(args), /complete design/)
})
