import { vault } from './vault.mjs'
import { timeline, describe } from './timeline.mjs'
import { warnings } from './adapters.mjs'
import { DatabaseSync } from 'node:sqlite'
import { basename } from 'node:path'
import { realpathSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { check, digest, replaceFile, storage, worktree } from './worktree.mjs'
import { segments, patch, combine } from './segments.mjs'

const stale = 'The file changed. Compare again before restoring.'
const hash = (value) => digest(JSON.stringify(value))
const equal = (a, b) => a?.text === b?.text && a?.mode === b?.mode
function git(root) {
  try {
    const read = (...args) =>
      execFileSync('git', args, {
        cwd: root,
        timeout: 1500,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim()
    const ref = read('rev-parse', '--short', 'HEAD')
    return [read('branch', '--show-current'), ref].filter(Boolean).join(' · ')
  } catch {
    return 'Local'
  }
}
export function history(folder = process.cwd()) {
  const root = realpathSync(folder)
  const scan = worktree(root)
  const db = new DatabaseSync(storage(root))
  db.exec(`PRAGMA busy_timeout=4000;
    CREATE TABLE IF NOT EXISTS blobs(hash TEXT PRIMARY KEY, body BLOB);
    CREATE TABLE IF NOT EXISTS versions(id INTEGER PRIMARY KEY AUTOINCREMENT, created INTEGER,label TEXT,ref TEXT, manifest TEXT,kind TEXT,result TEXT);
    CREATE TABLE IF NOT EXISTS preferences(name TEXT PRIMARY KEY,data TEXT);
    CREATE TABLE IF NOT EXISTS details(id INTEGER PRIMARY KEY,data TEXT);
    CREATE TRIGGER IF NOT EXISTS purge AFTER DELETE ON versions BEGIN DELETE FROM details WHERE id=old.id; END;
    CREATE TABLE IF NOT EXISTS recovery(id INTEGER PRIMARY KEY AUTOINCREMENT, state TEXT, payload TEXT);`)
  const query = (sql) => db.prepare(sql)
  function locked(run) {
    if (db.isTransaction) return run()
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = run()
      db.exec('COMMIT')
      return result
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  let protection
  try {
    protection = locked(() => vault(db, root))
  } catch (e) {
    db.close()
    throw e
  }
  const { seal, open } = protection
  const list = () =>
    query(
      'SELECT id,created,label,ref,kind,data AS meta FROM versions LEFT JOIN details USING(id) ORDER BY id DESC',
    )
      .all()
      .map(({ meta, ...v }) => ({ ...v, ...JSON.parse(meta || '{}') }))
  function version(id) {
    if (!Number.isSafeInteger(id)) throw Error('Choose a saved version.')
    const v = query('SELECT * FROM versions WHERE id=?').get(id)
    if (!v) throw Error('Version unavailable. Refresh the timeline.')
    return { files: new Map(JSON.parse(v.manifest)), result: JSON.parse(open('result', v.result)) }
  }
  const current = () => ({ ...scan(), result: null })
  function get(v, name) {
    const item = v.files.get(name)
    if (!item) return null
    const [key, mode] = item
    const text = v.rows
      ? v.rows.get(name).text
      : open('blob/' + key, query('SELECT body FROM blobs WHERE hash=?').get(key).body)
    if (digest(text) !== key) throw Error('Damaged snapshot.')
    return { text, mode }
  }
  const collect = () =>
    db.exec(
      "DELETE FROM blobs WHERE hash NOT IN (SELECT json_extract(f.value,'$[1][0]') FROM versions v, json_each(v.manifest) f)",
    )
  function remove(id) {
    return locked(() => {
      version(id)
      if (
        activity.activity()?.before === id ||
        query("SELECT id FROM details WHERE json_extract(data,'$.before')=?").get(id)
      )
        throw Error(
          'Keep the safety checkpoint until the prompt is closed and its result is deleted.',
        )
      query('DELETE FROM versions WHERE id=?').run(id)
      collect()
    })
  }
  function save(label = '', kind = 'checkpoint', result = null, snapshot = current(), meta = {}) {
    const manifest = JSON.stringify([...snapshot.files])
    return locked(() => {
      if (!protection.enabled && query("SELECT 1 FROM preferences WHERE name='vault'").get())
        throw Error('Encryption enabled by another session. Restart Repick.')
      const latest = query('SELECT manifest FROM versions ORDER BY id DESC LIMIT 1').get()
      if (kind === 'auto' && manifest === latest?.manifest) return null
      const previous = latest ? new Map(JSON.parse(latest.manifest)) : new Map()
      const info = meta.paths ? meta : describe(previous, snapshot.files)
      const put = query('INSERT OR IGNORE INTO blobs VALUES(?,?)')
      const known = new Set([...previous.values()].map(([key]) => key))
      for (const { hash, text } of snapshot.rows.values())
        if (!known.has(hash)) {
          put.run(hash, Buffer.from(seal('blob/' + hash, text)))
          known.add(hash)
        }
      const id = query(
        'INSERT INTO versions(created,label,ref,manifest,kind,result) VALUES(?,?,?,?,?,?)',
      ).run(
        Date.now(),
        String(label).trim().slice(0, 100) || 'Checkpoint',
        git(root),
        manifest,
        kind,
        seal('result', JSON.stringify(result)),
      ).lastInsertRowid
      query('INSERT INTO details VALUES(?,?)').run(
        id,
        JSON.stringify({ ...meta, summary: info.summary, paths: info.paths.slice(0, 100) }),
      )
      const { keep, mb } = settings()
      if (
        query(
          "DELETE FROM versions WHERE id IN (SELECT id FROM versions WHERE kind='auto' ORDER BY id DESC LIMIT -1 OFFSET ?)",
        ).run(keep).changes
      )
        collect()
      const bytes = () =>
        query(
          'SELECT (page_count-freelist_count)*page_size AS n FROM pragma_page_count,pragma_freelist_count,pragma_page_size',
        ).get().n
      while (bytes() > mb * 1024 * 1024) {
        if (
          !query(
            "DELETE FROM versions WHERE id=(SELECT min(id) FROM versions WHERE kind='auto' AND id!=?)",
          ).run(id).changes
        )
          throw Error('History full. Delete older checkpoints to resume.')
        collect()
      }
      return id
    })
  }
  function compare(id, target = 0, name) {
    const to = target ? version(target) : current()
    const from = id ? version(id) : to
    const names = [...new Set([...from.files.keys(), ...to.files.keys()])].sort()
    const status = (key) =>
      !from.files.has(key)
        ? 'Added'
        : !to.files.has(key)
          ? 'Deleted'
          : String(from.files.get(key)) === String(to.files.get(key))
            ? 'Same'
            : 'Modified'
    if (name === undefined)
      return {
        files: names.map((name) => ({ name, status: status(name) })),
        skipped: to.skipped,
        bytes: to.bytes,
        from: from.result,
        to: target ? to.result : null,
      }
    if (!names.includes(name)) throw Error('File unavailable.')
    const old = get(from, name),
      now = get(to, name)
    const choices = target || !id || status(name) === 'Same' ? [] : segments(name, now, old)
    let offset = 0,
      line = 1
    for (const choice of [...choices].sort((a, b) => a.start - b.start)) {
      while (offset < choice.start) if (now.text[offset++] === '\n') line++
      choice.line = line
    }
    return {
      old,
      now,
      stamp: hash(now),
      diff: patch(name, old?.text || '', now?.text || ''),
      choices: choices.map(({ label, start, end, value, line }) => ({
        label,
        key: hash([start, end, value]),
        line,
      })),
    }
  }
  function plan(picks) {
    if (!Array.isArray(picks) || !picks.length || picks.length > 100)
      throw Error('Choose 1–100 changes.')
    const live = current(),
      groups = new Map(),
      cache = new Map(),
      available = new Map()
    for (const { name, id, key, stamp, ids, source: original } of picks) {
      if (typeof name !== 'string' || /(^|\/)\.(gitignore|repickignore)$/.test(name))
        throw Error('Ignore rules are read-only.')
      if (!cache.has(id)) cache.set(id, version(id))
      const source = cache.get(id)
      const now = get(live, name)
      let old = get(source, name)
      if (key === 'rewind' || ids) {
        const k = 'turns/' + JSON.stringify(ids)
        if (!cache.has(k)) cache.set(k, activity.turns(ids))
        const from = original ?? name
        if (activity.destination(from, cache.get(k), live) !== name) throw Error(stale)
        old = activity.rewind(from, now, cache.get(k))
      }
      if (hash(now) !== stamp) throw Error(stale)
      if (equal(old, now)) throw Error('Nothing to restore.')
      check(root, name, now)
      const ref = JSON.stringify([id, name, ids, original])
      if (key !== 'rewind' && key !== 'file' && !available.has(ref))
        available.set(ref, segments(name, now, old))
      const edit =
        key === 'file' || key === 'rewind'
          ? { whole: true, file: old }
          : available.get(ref).find((e) => hash([e.start, e.end, e.value]) === key)
      if (!edit) throw Error('Unknown selection. Compare again.')
      if (!groups.has(name)) groups.set(name, { now, edits: [], inputs: new Map() })
      if (old && !edit.whole) groups.get(name).inputs.set(id, old.text)
      groups.get(name).edits.push(edit)
    }
    const changes = []
    let size = 0
    for (const [name, { now, edits, inputs }] of groups) {
      const after = combine(name, now, edits)
      size += Buffer.byteLength(now?.text || '') + Buffer.byteLength(after?.text || '')
      if (size > 12 * 1024 * 1024)
        throw Error('Review smaller batches of changes (12 MiB maximum).')
      const change = { name, before: now, after }
      Object.defineProperty(change, 'inputs', { value: [...inputs.values()] })
      changes.push(change)
    }
    return changes
  }
  const last = () => {
    const row = query('SELECT * FROM recovery ORDER BY id DESC LIMIT 1').get()
    if (row) row.payload = open('journal', row.payload)
    return row
  }
  function recovery() {
    const row = last()
    return row
      ? { id: row.id, state: row.state, names: JSON.parse(row.payload).map((p) => p.name) }
      : null
  }
  function review(picks) {
    const changes = plan(picks)
    const snapshot = current()
    const stamp = hash([changes, last()?.id, [...snapshot.files]])
    const validation = activity.setting('validation')
    return {
      stamp,
      warnings: warnings(changes, snapshot.files),
      kept: [...snapshot.files.keys()].filter((n) => !changes.some((c) => c.name === n)).length,
      validation: validation?.stamp === stamp ? validation : null,
      changes: changes.map((c) => ({
        ...c,
        diff: patch(c.name, c.before?.text || '', c.after?.text || ''),
      })),
    }
  }
  // Commit the journal before touching disk. A restart can undo a partially written batch.
  function apply(picks, stamp) {
    const id = locked(() => {
      if (activity.activity()) throw Error('Finish the open prompt before applying a restore.')
      if (last()?.state === 'Pending') throw Error('Recover the interrupted restore first.')
      const changes = plan(picks)
      if (hash([changes, last()?.id, [...current().files]]) !== stamp) throw Error(stale)
      const validation = activity.setting('validation')
      if (validation?.stamp === stamp && validation.status !== 0)
        throw Error('Validation failed. Rerun the checks or change the selection.')
      db.exec('DELETE FROM recovery')
      return query("INSERT INTO recovery(state,payload) VALUES('Pending',?)").run(
        seal('journal', JSON.stringify(changes)),
      ).lastInsertRowid
    })
    locked(() => {
      const row = last()
      if (row?.id !== id || row.state !== 'Pending') throw Error(stale)
      const changes = JSON.parse(row.payload)
      for (const c of changes) check(root, c.name, c.before)
      const written = []
      try {
        for (const c of changes) {
          replaceFile(root, c.name, c.before, c.after)
          written.push(c)
        }
      } catch (e) {
        for (const c of written.reverse()) {
          try {
            replaceFile(root, c.name, c.after, c.before)
          } catch {
            /* Preserve concurrent edits. Recovery stays pending. */
          }
        }
        throw e
      }
      query("UPDATE recovery SET state='Applied' WHERE id=?").run(id)
    })
    return recovery()
  }
  function undo(id) {
    return locked(() => {
      const row = last()
      if (!row || row.id !== id) throw Error('No matching restore.')
      const changes = JSON.parse(row.payload)
      const remaining = changes.filter((c) => {
        try {
          check(root, c.name, c.after)
          return true
        } catch {
          check(root, c.name, c.before)
          return false
        }
      })
      for (const c of remaining.reverse()) replaceFile(root, c.name, c.after, c.before)
      db.exec('DELETE FROM recovery')
    })
  }
  const activity = timeline({ query, locked, version, get, current, save, hash, check, root })
  function verify() {
    // Read a single consistent snapshot, even if a background recorder is running.
    return locked(() => {
      const checks = query('PRAGMA integrity_check').all()
      if (checks.length !== 1 || checks[0].integrity_check !== 'ok')
        throw Error(
          'SQLite integrity check failed. Preserve the history database before continuing.',
        )
      const versions = list()
      const ids = new Set(versions.map((v) => v.id))
      const hashes = new Set()
      for (const { id, before } of versions) {
        if (before && !ids.has(before)) throw Error('Missing baseline for #' + id)
        const snapshot = version(id)
        for (const [name, item] of snapshot.files) {
          const key = item?.[0]
          if (!key || typeof name !== 'string') throw Error('Invalid manifest for #' + id)
          if (hashes.has(key)) continue
          try {
            get(snapshot, name)
          } catch {
            throw Error('Missing or damaged file in version #' + id + '. Preserve your database.')
          }
          hashes.add(key)
        }
      }
      if (activity.activity()) version(activity.activity().before)
      recovery()
      return { versions: versions.length, contents: hashes.size }
    })
  }
  function settings(next) {
    if (next) {
      const { mb, keep, interval, privatePaths } = next
      if (
        !Number.isInteger(mb) ||
        mb < 50 ||
        mb > 4096 ||
        !Number.isInteger(keep) ||
        keep < 1 ||
        keep > 2000 ||
        !Number.isInteger(interval) ||
        interval < 1 ||
        interval > 120 ||
        typeof privatePaths !== 'boolean'
      )
        throw Error('Invalid recording settings.')
      activity.set('settings', { mb, keep, interval, privatePaths })
    }
    return activity.setting('settings', { mb: 500, keep: 300, interval: 2, privatePaths: false })
  }
  return {
    ...activity,
    encrypted: protection.enabled,
    verify,
    settings,
    version,
    get,
    locked,
    name: basename(root),
    root,
    list,
    current,
    compare,
    save,
    remove,
    review,
    apply,
    undo,
    recovery,
    backup: () => JSON.parse(last()?.payload || '[]'),
    close: () => {
      if (db.isOpen) db.close()
    },
  }
}
