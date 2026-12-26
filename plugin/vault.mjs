import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { readFileSync, realpathSync, lstatSync } from 'node:fs'
import { relative, isAbsolute, sep } from 'node:path'

// Encrypt source bodies, command output, and restore journals. Filenames and
// timeline metadata stay queryable. A key must never live inside the project.
export function vault(db, root) {
  const keyFile = process.env.REPICK_KEY_FILE
  const marker = db.prepare("SELECT data FROM preferences WHERE name='vault'").get()
  if (!keyFile) {
    if (marker) throw Error('Encrypted history. Set REPICK_KEY_FILE to the original key file.')
    return { enabled: false, seal: (_, s) => s, open: (_, s) => Buffer.from(s).toString('utf8') }
  }
  const path = realpathSync(keyFile)
  const rel = relative(root, path)
  const st = lstatSync(path)
  if (
    !isAbsolute(keyFile) ||
    !st.isFile() ||
    st.nlink !== 1 ||
    st.size > 128 ||
    (!isAbsolute(rel) && !rel.startsWith('..' + sep)) ||
    (process.platform !== 'win32' && st.mode & 0o077)
  )
    throw Error('Choose a private absolute key file outside the project (mode 600).')
  const hex = readFileSync(path, 'utf8').trim()
  if (!/^[a-f0-9]{64}$/i.test(hex)) throw Error('Expected a 32-byte random key encoded as hex.')
  const key = Buffer.from(hex, 'hex')
  function seal(context, text) {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, iv)
    cipher.setAAD(Buffer.from(context))
    const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64')
  }
  function open(context, value) {
    try {
      const data = Buffer.from(Buffer.from(value).toString('utf8'), 'base64')
      const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12))
      decipher.setAAD(Buffer.from(context))
      decipher.setAuthTag(data.subarray(12, 28))
      return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8')
    } catch {
      throw Error('Wrong history key or damaged encrypted content.')
    }
  }
  if (marker) {
    if (open('vault', marker.data) !== 'repick') throw Error('Invalid history key.')
  } else {
    if (
      db
        .prepare("SELECT 1 FROM sqlite_sequence WHERE name IN ('versions','recovery') LIMIT 1")
        .get()
    )
      throw Error('Existing plaintext history. Use a fresh REPICK_STORE for encrypted recordings.')
    db.prepare("INSERT INTO preferences VALUES('vault',?)").run(seal('vault', 'repick'))
  }
  return { enabled: true, seal, open }
}
