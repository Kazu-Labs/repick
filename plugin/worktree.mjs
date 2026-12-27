import ignore from 'ignore'
import { createHash, randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { resolve, dirname, parse, relative, isAbsolute, sep } from 'node:path'
import {
  readdirSync,
  readFileSync,
  lstatSync,
  realpathSync,
  mkdirSync,
  writeFileSync,
  renameSync,
  unlinkSync,
  chmodSync,
  linkSync,
} from 'node:fs'

export const digest = (data) => createHash('sha256').update(data).digest('hex')
export const maxFile = 1024 * 1024
const omit =
  /^(?:node_modules|vendor|venv|__pycache__|coverage|target|build|dist|out|pods|deriveddata|bin-cache|__pypackages__|bower_components|env)$/i
const hidden = new Set([
  '.github',
  '.gitignore',
  '.repickignore',
  '.gitattributes',
  '.editorconfig',
  '.prettierrc',
  '.dockerignore',
  '.gitlab-ci.yml',
])
const privateName =
  /(?:^|[_.-])(?:secrets?|credentials?|tokens?|passwords?|auth\.(?:json|ini|ya?ml|toml|config)|service[-_]?account|id_dsa|id_rsa|id_ecdsa|id_ed25519|apikey|api_key|passwd|private[-_]?key|kubeconfig|keystore|env)(?:[_.-]|$)|\.(?:pem|key|p12|pfx|cer|crt|jks|kdbx|tfstate|db|sqlite|log|tgz|zip|map)$|\.repick-tmp-/i
export const sensitive =
  /-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:gh[pousr]_|github_pat_|npm_|sk-(?:proj-)?)[a-zA-Z0-9_-]{24,}|AKIA[A-Z0-9]{16}/
const allowed = (name) =>
  name &&
  !/[\\:\x00-\x1f\x7f]/.test(name) &&
  (!name.startsWith('.') || hidden.has(name)) &&
  !omit.test(name) &&
  !/^repick-report( \(\d+\))?\.(html|md)$/i.test(name) &&
  !privateName.test(name)
const stat = (path) => lstatSync(path, { throwIfNoEntry: false })
const regular = (path, info) =>
  info?.isFile() && info.nlink === 1 && info.size <= maxFile && realpathSync(path) === path
function rules(dir) {
  const result = ignore()
  for (const name of ['.gitignore', '.repickignore']) {
    const path = resolve(dir, name),
      info = stat(path)
    if (!info) continue
    if (!regular(path, info))
      throw Error('Cannot safely read ' + path + '. Check ignore files before recording.')
    result.add(readFileSync(path, 'utf8'))
  }
  return result
}
export function storage(root) {
  if (root === parse(root).root || root === realpathSync(homedir()))
    throw Error('Run Repick inside a project folder, away from your home or filesystem root.')
  const base = process.env.REPICK_STORE || resolve(homedir(), '.repick')
  if (!isAbsolute(base)) throw Error('REPICK_STORE must be an absolute path.')
  if (!stat(root)?.isDirectory()) throw Error('Choose a project directory.')
  const dir = resolve(base, 'code', digest(root))
  const rel = relative(root, dir)
  if (!(rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)))
    throw Error('Choose a private REPICK_STORE outside your project.')
  for (let d = dir; ; d = dirname(d)) {
    const info = stat(d)
    if (info) {
      if (!info.isDirectory() || realpathSync(d) !== d)
        throw Error('History must be in a private directory without symlinks.')
      break
    }
  }
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
  } catch {
    throw Error(
      'Cannot create history. Set REPICK_STORE to a writable private absolute directory outside the project.',
    )
  }
  const db = resolve(dir, 'history.sqlite')
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    const info = stat(db + suffix)
    if (info && (!info.isFile() || info.nlink !== 1)) throw Error('Unsafe history file.')
  }
  return db
}
export function worktree(root) {
  let cache = new Map()
  function scan() {
    const exclusions = []
    const skip = (name, reason) => {
      skipped++
      if (exclusions.length < 250) exclusions.push({ name, reason })
    }
    if (realpathSync(root) !== root) throw Error('Project folder moved. Restart Repick.')
    const rows = new Map()
    let bytes = 0,
      visited = 0,
      skipped = 0
    function walk(dir, prefix, parents) {
      const layers = [...parents, { prefix, matcher: rules(dir) }]
      for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
        a.name < b.name ? -1 : 1,
      )) {
        if (++visited > 30000)
          throw Error('Large folder. Narrow the project or add directories to .repickignore.')
        const name = prefix + entry.name
        if (
          !allowed(entry.name) ||
          layers.some((l) =>
            l.matcher.ignores(name.slice(l.prefix.length) + (entry.isDirectory() ? '/' : '')),
          )
        ) {
          skip(name, !allowed(entry.name) ? 'Excluded by default' : 'Ignore rule')
          continue
        }
        const path = resolve(root, name)
        if (entry.isDirectory() && realpathSync(path) === path) {
          walk(path, name + '/', layers)
          continue
        }
        if (!entry.isFile()) {
          skip(name, 'Link or special entry')
          continue
        }
        const info = stat(path)
        if (!regular(path, info)) {
          skip(name, 'Size, links or permissions')
          continue
        }
        const key = [info.dev, info.ino, info.size, info.mtimeMs, info.ctimeMs, info.mode].join('/')
        let row = cache.get(name)
        if (row?.key !== key) {
          const raw = readFileSync(path)
          const text = raw.toString('utf8')
          if (!raw.equals(Buffer.from(text)) || text.includes('\0') || sensitive.test(text)) {
            skip(name, 'Binary, encoding or sensitive contents')
            continue
          }
          row = { key, text, hash: digest(raw), mode: info.mode & 0o777 }
        }
        bytes += info.size
        rows.set(name, row)
        if (bytes > 50 * maxFile || rows.size > 5000)
          throw Error('Over 5,000 files or 50 MiB. Use .repickignore or open a subfolder.')
      }
    }
    walk(root, '', [])
    cache = rows
    return {
      rows,
      skipped,
      exclusions,
      bytes,
      files: new Map([...rows].map(([name, r]) => [name, [r.hash, r.mode]])),
    }
  }
  return scan
}

// Recheck every parent and both ignore files, including for a missing destination.
export function check(root, name, expected, createDirs = false) {
  let dir = root
  const parts = name.split('/')
  if (!parts.every(allowed) || realpathSync(root) !== root) throw Error('Unsafe file path.')
  for (let i = 0; i < parts.length; i++) {
    const policy = rules(dir)
    if (
      policy.ignores(parts.slice(i).join('/')) ||
      (i < parts.length - 1 && policy.ignores(parts[i] + '/'))
    )
      throw Error(name + ' is now ignored.')
    const path = resolve(dir, parts[i])
    const info = stat(path)
    if (i < parts.length - 1) {
      if (!info && createDirs) mkdirSync(path)
      else if (info && (!info.isDirectory() || realpathSync(path) !== path))
        throw Error('Unsafe folder for ' + name)
      dir = path
      continue
    }
    if (
      expected === null
        ? !!info
        : !regular(path, info) ||
          (info.mode & 0o777) !== expected.mode ||
          !readFileSync(path).equals(Buffer.from(expected.text))
    )
      throw Error('File changed or excluded. Review ' + name + ' again.')
    return path
  }
}

export function replaceFile(root, name, before, after) {
  const path = check(root, name, before, true)
  if (!after) return unlinkSync(path)
  const temp = resolve(dirname(path), '.repick-tmp-' + randomUUID())
  writeFileSync(temp, after.text, { mode: 0o600, flag: 'wx', flush: true })
  try {
    chmodSync(temp, after.mode)
    check(root, name, before)
    if (before) renameSync(temp, path)
    else linkSync(temp, path)
  } finally {
    if (stat(temp)) unlinkSync(temp)
  }
}
