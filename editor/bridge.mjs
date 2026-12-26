import { history } from '../plugin/history.mjs'
import { dashboard } from '../plugin/code-server.mjs'
const h = history()
const [op, arg, name] = process.argv.slice(2)
if (['open', 'recover', 'quick'].includes(op)) {
  await dashboard(h, op === 'recover' ? { recoverFile: '' } : { quick: op === 'quick' })
  process.stdin.resume()
  process.stdin.once('end', () => process.exit(0))
} else {
  try {
    function selected() {
      const { id, key, stamp } = JSON.parse(arg)
      if (key !== 'file' && !/^[0-9a-f]{64}$/.test(key))
        throw Error('Choose a saved file or change.')
      return [{ id, key, name, stamp }]
    }
    const action = {
      copies: () => h.browse({ name }).copies.filter((c) => !c.matches),
      parts: () => {
        const { stamp, choices } = h.compare(+arg, 0, name)
        return { stamp, choices }
      },
      preview: () => {
        const { stamp, changes, warnings } = h.review(selected())
        return { stamp, warnings, after: changes[0].after.text }
      },
      restore: () => h.apply(selected(), JSON.parse(arg).review),
      last: () => h.recovery() || null,
      undo: () => {
        if (h.activity()) throw Error('Finish or close the open prompt first.')
        h.undo(+arg)
        return true
      },
      checkpoint: () => h.save(arg),
      capture: () => {
        if (h.recovery()?.state === 'Pending') throw Error('Recover the interrupted restore first.')
        const live = h.current()
        if (!live.files.size) throw Error('No eligible files. Review your capture scope.')
        return h.save('Editor save', 'auto', null, live)
      },
      begin: () => h.begin(arg, 'Editor', 'editor'),
      end: () => h.end(),
      list: () => h.list().map(({ id, label }) => ({ id, label })),
      diff: () => h.compare(+arg, 0, name).old?.text || '',
    }
    console.log(JSON.stringify(action[op]()))
  } finally {
    h.close()
  }
}
