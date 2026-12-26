import { history } from '../plugin/history.mjs'
import { dashboard } from '../plugin/code-server.mjs'
const h = history()
const [op, arg, name] = process.argv.slice(2)
if (op === 'open' || op === 'recover') {
  await dashboard(h, op === 'recover' ? { recoverFile: '' } : {})
  process.stdin.resume()
  process.stdin.once('end', () => process.exit(0))
} else {
  try {
    const action = {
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
