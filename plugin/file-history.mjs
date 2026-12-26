import { check } from './worktree.mjs'

// Walk only the saved manifests. Search never needs to load past source,
// screenshots or test output. The cursor stays stable while new saves arrive.
export function fileBrowser({ query, root, current, get, hash }) {
  return function browse({ name, before = Number.MAX_SAFE_INTEGER } = {}) {
    if (
      !Number.isSafeInteger(before) ||
      before < 1 ||
      (name !== undefined && (typeof name !== 'string' || !name))
    )
      throw Error('Choose a saved file.')
    const live = current()
    const paths = []
    const copies = []
    const checked = new Set()
    const allowed = (path) => {
      if (/(^|\/)\.(gitignore|repickignore)$/.test(path)) return false
      if (live.files.has(path)) return true
      try {
        check(root, path, null)
        return true
      } catch {
        return false
      }
    }
    if (name && !allowed(name))
      throw Error('This path is excluded or unsafe. Check your capture scope.')
    const now = name ? get(live, name) : null
    const stamp = name ? hash(now) : undefined
    let size = 0,
      next,
      count = 0
    const rows = query(
      'SELECT id,created,label,manifest FROM versions WHERE id < ? ORDER BY id DESC',
    ).iterate(before)
    for (const { manifest, ...row } of rows) {
      if (size >= 32 * 1024 * 1024 || count >= 300 || paths.length >= 10000) {
        next = before
        break
      }
      count++
      before = row.id
      size += Buffer.byteLength(manifest)
      for (const [path, entry] of JSON.parse(manifest)) {
        if (name) {
          if (path !== name) continue
          const fingerprint = entry.join('/')
          if (!checked.has(fingerprint)) {
            checked.add(fingerprint)
            copies.push({
              ...row,
              fingerprint,
              matches: fingerprint === live.files.get(path)?.join('/'),
            })
          }
          break
        }
        if (checked.has(path)) continue
        checked.add(path)
        if (!allowed(path)) continue
        paths.push({ name: path, id: row.id, missing: !live.files.has(path), created: row.created })
      }
    }
    return name ? { copies, stamp, missing: !now, next } : { paths, next }
  }
}
