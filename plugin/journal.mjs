import { check, replaceFile } from './worktree.mjs'

// Keep existing single-entry journals readable. Applied entries form the undo
// stack. Undone entries form the redo stack, starting at the lowest id.
export function journal({ query, locked, root, open, seal }) {
  const rows = () => query('SELECT id,state FROM recovery ORDER BY id DESC').all()
  const payload = (id) => {
    const row = query('SELECT payload FROM recovery WHERE id=?').get(id)
    if (!row) throw Error('No matching restore.')
    return JSON.parse(open('journal', row.payload))
  }
  const pending = ({ state }) => !['Applied', 'Undone'].includes(state)
  function top(redo = false) {
    const all = rows()
    const interrupted = all.find(pending)
    if (interrupted) return redo ? null : interrupted
    return redo ? all.findLast((r) => r.state === 'Undone') : all.find((r) => r.state === 'Applied')
  }
  // Journal payloads are immutable. Keep just the two visible path lists between polls.
  const cached = new Map()
  function info(redo = false) {
    const row = top(redo)
    if (!row) return null
    if (cached.get(redo)?.id !== row.id)
      cached.set(redo, { id: row.id, names: payload(row.id).map((c) => c.name) })
    return {
      id: row.id,
      state: pending(row) ? 'Pending' : row.state,
      action: row.state === 'Redoing' ? 'redo' : 'undo',
      depth: rows().filter((r) => r.state === row.state).length,
      names: cached.get(redo).names,
    }
  }
  function begin(changes) {
    if (rows().some(pending)) throw Error('Recover the interrupted restore first.')
    return query("INSERT INTO recovery(state,payload) VALUES('Pending',?)").run(
      seal('journal', JSON.stringify(changes)),
    ).lastInsertRowid
  }
  function trim() {
    // Drop oldest complete restores above 20 entries or 64 MiB of stored payload.
    query(`DELETE FROM recovery WHERE id IN (
      SELECT id FROM (SELECT id,row_number() OVER (ORDER BY id DESC) AS pos,
        sum(length(CAST(payload AS BLOB))) OVER (ORDER BY id DESC) AS bytes FROM recovery)
      WHERE pos>20 OR (pos>1 AND bytes>67108864))`).run()
  }
  function plan(row, forward, allowPartial) {
    const changes = payload(row.id)
    if (!forward) changes.reverse()
    return changes.flatMap(({ name, before, after }) => {
      const [from, to] = forward ? [before, after] : [after, before]
      try {
        check(root, name, from)
      } catch (e) {
        if (!allowPartial) throw e
        check(root, name, to)
        return []
      }
      return [{ name, from, to }]
    })
  }
  // Intent is committed before any write. After a crash retry only those
  // files which are still in the expected source state.
  function finish(id, expected) {
    return locked(() => {
      const row = top()
      if (!row || row.id !== id || row.state !== expected)
        throw Error('Restore history changed. Refresh and try again.')
      const forward = expected === 'Pending' || expected === 'Redoing'
      const changes = plan(row, forward, expected !== 'Pending')
      const written = []
      try {
        for (const c of changes) {
          replaceFile(root, c.name, c.from, c.to)
          written.push(c)
        }
        for (const c of written) check(root, c.name, c.to)
      } catch (e) {
        for (const c of written.reverse()) {
          try {
            replaceFile(root, c.name, c.to, c.from)
          } catch {
            /* keep journal for manual recovery */
          }
        }
        throw e
      }
      if (expected === 'Pending') {
        query("DELETE FROM recovery WHERE state='Undone'").run()
      }
      if (expected === 'Cancelling') query('DELETE FROM recovery WHERE id=?').run(id)
      else query('UPDATE recovery SET state=? WHERE id=?').run(forward ? 'Applied' : 'Undone', id)
      if (expected === 'Pending') trim()
    })
  }
  function move(id, redo = false) {
    const next = locked(() => {
      const row = top(redo)
      if (!row || row.id !== id) throw Error('No matching restore.')
      if (pending(row) && row.state !== 'Pending') return row.state
      if (!pending(row)) plan(row, redo, false)
      const next = row.state === 'Pending' ? 'Cancelling' : redo ? 'Redoing' : 'Undoing'
      query('UPDATE recovery SET state=? WHERE id=?').run(next, id)
      return next
    })
    finish(id, next)
  }
  function retained(id, depth) {
    const all = rows()
    const stack = all.filter((r) => r.state === 'Applied')
    if (!stack.length || all.some(pending) || stack[0]?.id !== id || stack.length !== depth)
      throw Error('Restore history changed. Review again.')
    return stack
  }
  function undoAll(id, depth) {
    // Reject gaps between restores and external edits before starting.
    const stack = locked(() => {
      const stack = retained(id, depth)
      const simulated = new Map()
      for (const row of stack) {
        for (const { name, after, before } of payload(row.id)) {
          if (!simulated.has(name)) check(root, name, after)
          else if (JSON.stringify(simulated.get(name)) !== JSON.stringify(after))
            throw Error('Edits between restores in ' + name + '. Undo one step at a time.')
          simulated.set(name, before)
        }
      }
      return stack
    })
    for (const row of stack) move(row.id)
  }
  return {
    info,
    begin,
    finish,
    move,
    undoAll,
    paths: (id, depth) =>
      locked(() => [
        ...new Set(retained(id, depth).flatMap((row) => payload(row.id).map((c) => c.name))),
      ]),
    revision: rows,
    verify: () => rows().forEach((row) => payload(row.id)),
    backup: (id) => {
      const row = top()
      if (id !== undefined && row?.id !== id) throw Error('Restore history changed. Review again.')
      return row ? payload(row.id) : []
    },
  }
}
