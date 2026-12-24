import { DatabaseSync } from 'node:sqlite'
import { statSync, mkdirSync, writeFileSync, readFileSync, unlinkSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { execFileSync } from 'node:child_process'
import { hash, read, replace, stale } from './source.mjs'

export function branch(root) {
  try {
    return (
      execFileSync('git', ['branch', '--show-current'], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim() || 'detached'
    )
  } catch {
    return 'local'
  }
}

export function store(
  root,
  dir = resolve(dirname(root), '.rewind', hash(root)),
  limit = 500 * 1024 * 1024,
  project,
) {
  const snapshot = project?.snapshot || (() => read(root))
  const write = project?.write || ((a, b) => replace(root, a, b))
  const offset = project && !project.demo ? 0 : 8
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(resolve(dir, 'index.sqlite'))
  db.exec(`CREATE TABLE IF NOT EXISTS counters(event TEXT PRIMARY KEY,total INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS history(
    id INTEGER PRIMARY KEY AUTOINCREMENT,width INTEGER,created INTEGER,branch TEXT,src TEXT,img TEXT,items TEXT,name TEXT DEFAULT '',pin INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS journal(id INTEGER PRIMARY KEY,before TEXT,after TEXT,status TEXT,created INTEGER);
    CREATE TABLE IF NOT EXISTS sample(id INTEGER PRIMARY KEY,name TEXT DEFAULT '',pin INTEGER DEFAULT 0,hidden INTEGER DEFAULT 0);`)
  const query = (sql) => db.prepare(sql)
  function tick(event) {
    query(
      'INSERT INTO counters(event,total) VALUES(?,1) ON CONFLICT(event) DO UPDATE SET total=total+1',
    ).run(event)
  }
  const summary = () =>
    Object.fromEntries(
      query('SELECT event,total FROM counters')
        .all()
        .map((row) => [row.event, row.total]),
    )
  function matching(width, key) {
    const captures = query(
      "SELECT h.id FROM history h WHERE width=? AND EXISTS (SELECT 1 FROM json_each(h.items) i WHERE json_extract(i.value,'$.key')=?)",
    )
      .all(width, key)
      .map((row) => row.id + offset)
    const examples = list(width).filter(
      (v) =>
        v.id <= offset &&
        JSON.parse(readFileSync(asset(v.id, width, 'json'))).some((item) => item.key === key),
    )
    return [...examples.map((v) => v.id), ...captures]
  }
  const asset = (id, w, ext) =>
    resolve(root, 'viewer/samples/' + id + (w ? '-' + w : '') + '.' + ext)
  const getBlob = (key) => readFileSync(resolve(dir, key))
  const putBlob = (data) => {
    const key = hash(data)
    if (!existsSync(resolve(dir, key))) writeFileSync(resolve(dir, key), data, { mode: 0o600 })
    return key
  }
  function list(width) {
    const samples = Array.from({ length: offset }, (_, i) => {
      const id = i + 1
      const meta = query('SELECT * FROM sample WHERE id=?').get(id)
      return {
        id,
        width,
        branch: 'sample',
        created: [
          '9:12 AM',
          '9:27 AM',
          '9:45 AM',
          '10:08 AM',
          '10:32 AM',
          '10:56 AM',
          '11:15 AM',
          '11:42 AM',
        ][i],
        name: '',
        pin: 0,
        ...meta,
      }
    }).filter((v) => !v.hidden)
    return samples.concat(
      query(
        `SELECT id+${offset} id,width,created,branch,name,pin FROM history WHERE width=? ORDER BY id`,
      ).all(width),
    )
  }
  function get(id, width) {
    const meta = list(width).find((v) => v.id === id)
    if (!meta) throw Error('Version unavailable.')
    if (id <= offset)
      return {
        source: readFileSync(asset(id, null, 'txt'), 'utf8'),
        items: JSON.parse(readFileSync(asset(id, width, 'json'))),
        image: () => readFileSync(asset(id, width, 'jpg')),
      }
    const row = query('SELECT * FROM history WHERE id=?').get(id - offset)
    return {
      source: getBlob(row.src).toString(),
      items: JSON.parse(row.items),
      image: () => getBlob(row.img),
    }
  }
  function remove(id) {
    if (id <= offset)
      return query(
        'INSERT INTO sample(id,hidden) VALUES(?,1) ON CONFLICT(id) DO UPDATE SET hidden=1',
      ).run(id)
    const row = query('DELETE FROM history WHERE id=? RETURNING *').get(id - offset)
    for (const key of [row.src, row.img]) {
      if (!query('SELECT id FROM history WHERE src=? OR img=?').get(key, key))
        unlinkSync(resolve(dir, key))
    }
  }
  function save(width, source, { image, items }, force) {
    const last = query('SELECT * FROM history WHERE width=? ORDER BY id DESC LIMIT 1').get(width)
    const ref = branch(root)
    if (!force && last?.src === hash(source) && last.img === hash(image) && last.branch === ref)
      return
    const size = Buffer.byteLength(source) + image.length + Buffer.byteLength(JSON.stringify(items))
    while (
      query('SELECT coalesce(sum(length(items)),0) n FROM history').get().n +
        query('SELECT src,img FROM history')
          .all()
          .reduce(
            (sum, row) =>
              sum + statSync(resolve(dir, row.src)).size + statSync(resolve(dir, row.img)).size,
            0,
          ) +
        size >
      limit
    ) {
      const first = query('SELECT id FROM history WHERE pin=0 ORDER BY id LIMIT 1').get()
      if (!first) throw Error('Storage full. Unpin or delete a capture to resume.')
      remove(first.id + offset)
    }
    return (
      query('INSERT INTO history(width,created,branch,src,img,items) VALUES(?,?,?,?,?,?)').run(
        width,
        Date.now(),
        ref,
        putBlob(source),
        putBlob(image),
        JSON.stringify(items),
      ).lastInsertRowid + offset
    )
  }
  function edit(id, width, { pin, name, del }) {
    const v = list(width).find((v) => v.id === id)
    if (!v) throw Error('Version unavailable.')
    if (del) return remove(id)
    if (id <= offset) query('INSERT OR IGNORE INTO sample(id) VALUES(?)').run(id)
    query('UPDATE ' + (id <= offset ? 'sample' : 'history') + ' SET pin=?, name=? WHERE id=?').run(
      Number(pin ?? v.pin),
      String(name ?? v.name)
        .trim()
        .slice(0, 48),
      id <= offset ? id : id - offset,
    )
  }
  function locked(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  const latest = () => query('SELECT * FROM journal ORDER BY id DESC LIMIT 1').get()
  function reconcile() {
    const j = latest()
    if (!j) return null
    const actual = snapshot()
    if (j.status === 'Undone') return { id: j.id, status: j.status }
    const state =
      actual === j.after
        ? 'Applied'
        : actual === j.before
          ? j.status === 'Pending'
            ? 'Pending'
            : 'Undone'
          : 'Conflicted'
    if (j.status !== 'Undone' && j.status !== state)
      query('UPDATE journal SET status=? WHERE id=?').run(state, j.id)
    const result = { id: j.id, status: state }
    if (state === 'Conflicted' && project) {
      const current = project.unpack(actual),
        expected = project.unpack(j.after)
      result.changed = project.files
        .filter((f) => current[f] !== expected[f])
        .map((f) => {
          const lines = current[f].split('\n'),
            before = expected[f].split('\n')
          const index = Array.from(
            { length: Math.max(lines.length, before.length) },
            (_, i) => i,
          ).find((i) => lines[i] !== before[i])
          return f + ':' + (index + 1)
        })
    }
    return result
  }
  function apply({ source, next }) {
    const id = locked(() => {
      if (snapshot() !== source) throw Error(stale)
      return query("INSERT INTO journal(before,after,status,created) VALUES(?,?,'Pending',?)").run(
        source,
        next,
        Date.now(),
      ).lastInsertRowid
    })
    locked(() => {
      if (id !== latest().id) throw Error(stale)
      write(source, next)
      reconcile()
    })
  }
  function undo(id) {
    locked(() => {
      const j = latest()
      if (!j || j.id !== id || reconcile().status !== 'Applied')
        throw Error('Undo blocked. The file changed. Download the recovery copy instead.')
      write(j.after, j.before)
      reconcile()
    })
  }
  return {
    tick,
    summary,
    matching,
    list,
    get,
    save,
    edit,
    apply,
    undo,
    reconcile,
    latest,
    close: () => db.close(),
  }
}
