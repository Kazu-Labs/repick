import { execFileSync, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { resolve, dirname, basename } from 'node:path'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  chmodSync,
  writeFileSync,
  readFileSync,
  renameSync,
  unlinkSync,
  realpathSync,
  readdirSync,
  lstatSync,
  rmSync,
} from 'node:fs'
import { randomUUID, createHash } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { storage, worktree, digest, maxFile, sensitive, check } from './worktree.mjs'

function project(h) {
  return dirname(storage(h.root))
}
export function remember(h) {
  const dest = resolve(project(h), 'recent.json')
  if (h.settings().privatePaths) {
    if (existsSync(dest)) unlinkSync(dest)
    return
  }
  const temp = dest + '-' + randomUUID()
  writeFileSync(temp, JSON.stringify({ root: h.root, updated: Date.now() }), {
    flag: 'wx',
    mode: 0o600,
  })
  renameSync(temp, dest)
}
export function recents(h) {
  if (h.settings().privatePaths) return []
  const base = dirname(project(h))
  const result = []
  for (const key of readdirSync(base)) {
    if (!/^[a-f0-9]{64}$/.test(key)) continue
    try {
      const path = resolve(base, key, 'recent.json')
      if (realpathSync(path) !== path || !lstatSync(path).isFile()) continue
      const { root, updated } = JSON.parse(readFileSync(path, 'utf8'))
      if (digest(root) === key && existsSync(root)) result.push({ root, updated, key })
    } catch {
      /* not a registered project */
    }
  }
  return result.sort((a, b) => b.updated - a.updated).slice(0, 15)
}
export function discover(root) {
  const markers = [
    '.git',
    'package.json',
    'pyproject.toml',
    'Cargo.toml',
    'go.mod',
    'pom.xml',
    'Gemfile',
    'Package.swift',
    'build.gradle',
    'CMakeLists.txt',
  ]
  return readdirSync(root, { withFileTypes: true })
    .filter(
      (d) =>
        d.isDirectory() &&
        !d.name.startsWith('.') &&
        !['node_modules', 'vendor', 'dist', 'build'].includes(d.name) &&
        markers.some((m) => existsSync(resolve(root, d.name, m))),
    )
    .map((d) => resolve(root, d.name))
}
export function materialize(h, source, changes = []) {
  const path = mkdtempSync(resolve(project(h), 'copy-'))
  const edits = new Map(changes.map((c) => [c.name, c.after]))
  try {
    for (const name of new Set([...source.files.keys(), ...edits.keys()])) {
      const file = edits.has(name) ? edits.get(name) : h.get(source, name)
      if (!file) continue
      const dest = resolve(path, name)
      if (!dest.startsWith(path + (process.platform === 'win32' ? '\\' : '/')))
        throw Error('Invalid path.')
      mkdirSync(dirname(dest), { recursive: true })
      writeFileSync(dest, file.text, { flag: 'wx', mode: 0o600 })
      chmodSync(dest, file.mode)
    }
    return path
  } catch (e) {
    rmSync(path, { recursive: true, force: true })
    throw e
  }
}
export function fork(h, label, id) {
  const base = id || h.save('Before · ' + label)
  const path = materialize(h, h.version(base))
  const name = basename(path)
  h.set('fork/' + name, { label, base })
  return { name, path, base }
}
export function collect(h, name) {
  if (!/^copy-[\w-]+$/.test(name)) throw Error('Use the experiment ID printed by fork.')
  const entry = h.setting('fork/' + name)
  const path = resolve(project(h), name)
  if (!entry || realpathSync(path) !== path) throw Error('Experiment unavailable.')
  const snapshot = worktree(path)()
  return h.save(entry.label, 'experiment', null, snapshot, { base: entry.base })
}
export async function validate(h, execute, args) {
  const staged = h.setting('staged')
  if (!staged) throw Error('Use Prepare check in the restore review first.')
  const { stamp, picks } = staged
  const plan = h.review(picks)
  if (stamp !== plan.stamp) throw Error('Review changed. Prepare the check again.')
  const live = h.current()
  if (h.review(picks).stamp !== stamp) throw Error('Inputs changed. Prepare again.')
  const dir = materialize(h, live, plan.changes)
  try {
    const { status } = await execute(args, dir)
    if (h.review(picks).stamp !== stamp) throw Error('Project changed during checks.')
    h.set('validation', { stamp, status, program: basename(args[0]) })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
function git(h, args, maxBuffer = 2 * 1024 * 1024) {
  return execFileSync('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', ...args], {
    cwd: h.root,
    stdio: ['ignore', 'pipe', 'ignore'],
    timeout: 5000,
    maxBuffer,
  })
}
export function commits(h) {
  try {
    return git(h, ['log', '-30', '--format=%H%x09%ct%x09%s', '--', '.'])
      .toString()
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [oid, sec, ...subject] = line.split('\t')
        return { oid, created: Number(sec) * 1000, label: subject.join(' ').slice(0, 150) }
      })
  } catch {
    return []
  }
}
// Status is read-only. Opening a dashboard never imports Git content.
export function gitStatus(h) {
  let prefix
  try {
    prefix = git(h, ['rev-parse', '--show-prefix']).toString().replace(/\n$/, '')
  } catch {
    return null
  }
  const recent = commits(h)
  const live = h.current()
  const changed = new Map()
  const raw = git(
    h,
    [
      'status',
      '--porcelain=v1',
      '-z',
      '--no-renames',
      '--untracked-files=all',
      '--ignore-submodules=all',
      '--',
      '.',
    ],
    8 * 1024 * 1024,
  )
  for (const entry of raw.toString().split('\0')) {
    if (!entry || !entry.slice(3).startsWith(prefix)) continue
    const name = entry.slice(3 + prefix.length)
    if (!name || name.includes('\uFFFD')) continue
    const deleted = !live.files.has(name)
    if (deleted) {
      if (!entry.slice(0, 2).includes('D')) continue
      try {
        check(h.root, name, null)
      } catch {
        continue
      }
    }
    if (changed.has(name)) continue
    changed.set(name, {
      name,
      recoverFrom:
        deleted && !/(^|\/)\.(gitignore|repickignore)$/.test(name)
          ? entry[1] === 'D'
            ? 'index'
            : recent[0]?.oid
          : undefined,
      deleted,
      staged: ![' ', '?'].includes(entry[0]),
      untracked: entry.startsWith('??'),
    })
  }
  const files = [...changed.values()].sort((a, b) => Number(b.deleted) - Number(a.deleted))
  return {
    recent: recent.slice(0, 5),
    changed: files.slice(0, 100),
    count: files.length,
    deleted: files.filter((f) => f.deleted).length,
    staged: files.filter((f) => f.staged).length,
  }
}

// Build an overlay with eligible historical text only. Preserve untracked
// additions. Missing files must pass the same scope checks as a restore.
export function importCommit(h, oid, deleted) {
  const index = oid === 'index'
  const commit = index ? { label: 'Staged files' } : commits(h).find((c) => c.oid === oid)
  if (!commit) throw Error('Choose a recent commit.')
  const snapshot = h.current()
  if (deleted !== undefined) check(h.root, deleted, null)
  const rows = new Map(snapshot.rows)
  let changes = 0
  const tree = git(
    h,
    index ? ['ls-files', '--stage', '-z', '--', '.'] : ['ls-tree', '-r', '-z', oid, '--', '.'],
    8 * 1024 * 1024,
  )
    .toString()
    .split('\0')
  for (const entry of tree) {
    const m = index
      ? entry.match(/^(100644|100755) ([a-f0-9]+) 0\t(.+)$/)
      : entry.match(/^(100644|100755) blob ([a-f0-9]+)\t(.+)$/)
    if (!m || m[3].includes('\uFFFD') || /(^|\/)\.(gitignore|repickignore)$/.test(m[3])) continue
    const [, mode, ref, name] = m
    if (deleted !== undefined && name !== deleted) continue
    const existing = rows.get(name)
    if (!existing) {
      try {
        check(h.root, name, null)
      } catch {
        continue
      }
    }
    const raw = Buffer.from(existing?.text ?? '')
    const algorithm = ref.length === 40 ? 'sha1' : 'sha256'
    if (
      existing &&
      createHash(algorithm)
        .update('blob ' + raw.length + '\0')
        .update(raw)
        .digest('hex') === ref
    )
      continue
    if (changes++ >= 500 || (rows.size >= 5000 && !existing))
      throw Error('Use a smaller folder for this Git comparison.')
    let bytes
    try {
      bytes = git(h, ['cat-file', 'blob', ref], maxFile)
    } catch {
      continue
    }
    const text = bytes.toString()
    if (text.includes('\0') || sensitive.test(text) || !Buffer.from(text).equals(bytes)) continue
    const hash = digest(bytes)
    snapshot.bytes += bytes.length - raw.length
    if (snapshot.bytes > 50 * maxFile) throw Error('Commit overlay exceeds 50 MiB.')
    const preserved = existing?.mode ?? (process.platform === 'win32' ? 0o666 : 0o600)
    rows.set(name, {
      text,
      hash,
      mode:
        process.platform === 'win32'
          ? preserved
          : mode === '100755'
            ? preserved | 0o100
            : preserved & 0o666,
    })
  }
  if (deleted !== undefined && !rows.has(deleted))
    throw Error(
      'No eligible text was found at this path. Try another commit or check your exclusions.',
    )
  const files = new Map([...rows].map(([key, row]) => [key, [row.hash, row.mode]]))
  return h.save(
    deleted
      ? 'Git copy · ' + deleted
      : index
        ? commit.label
        : oid.slice(0, 8) + ' · ' + commit.label,
    'git',
    null,
    { files, rows },
    { oid },
  )
}

export function service(h) {
  const s = h.setting('daemon')
  return s && Date.now() - s.updated < 30000 ? s : null
}
export async function background(h, op, key) {
  if (op === 'status') return console.log(service(h) ? 'Recording' : 'Stopped')
  if (op === 'stop') {
    h.set('daemon', null)
    return console.log('Background recording disabled.')
  }
  if (op === 'worker') {
    if (!key || service(h)?.key !== key) throw Error('Start the recorder with daemon start.')
    const timer = setInterval(() => {
      try {
        h.locked(() => {
          const s = h.setting('daemon')
          if (!s || s.key !== key) {
            clearInterval(timer)
            queueMicrotask(() => h.close())
            return
          }
          h.set('daemon', { key, updated: Date.now(), ready: true })
          if (Date.now() - (s.captured || 0) >= h.settings().interval * 1000) {
            h.save('Background changes', 'auto')
            h.set('daemon', { key, updated: Date.now(), captured: Date.now(), ready: true })
          } else h.set('daemon', { ...s, updated: Date.now() })
        })
      } catch (e) {
        clearInterval(timer)
        if (h.setting('daemon')?.key === key) {
          h.set('daemon', null)
          h.set('daemonError', e.message)
        }
        h.close()
      }
    }, 1000)
    return
  }
  if (op !== 'start') throw Error('Use daemon start, status or stop.')
  key = randomUUID()
  h.locked(() => {
    if (service(h)) throw Error('Background recording is already running.')
    h.save('Background recording started', 'auto')
    h.set('daemonError', null)
    h.set('daemon', { key, updated: Date.now() })
  })
  const child = spawn(
    process.execPath,
    [fileURLToPath(new URL('./cli.mjs', import.meta.url)), 'daemon', 'worker', key],
    { cwd: h.root, stdio: 'ignore', detached: true, windowsHide: true },
  )
  child.unref()
  for (let n = 0; n < 55; n++) {
    await wait(100)
    const s = service(h)
    if (s?.key === key && s.ready)
      return console.log('Recording in the background. Use daemon stop to finish.')
  }
  if (service(h)?.key === key) h.set('daemon', null)
  throw Error(h.setting('daemonError') || 'Could not start the background recorder.')
}

export async function event(h, agent) {
  if (!['claude', 'codex', 'cursor'].includes(agent)) throw Error('Choose claude, codex or cursor.')
  let input = ''
  for await (const line of createInterface({ input: process.stdin })) {
    input += line
    if (input.length > 1024 * 1024) throw Error('Hook input too large.')
  }
  const data = JSON.parse(input)
  if (agent === 'cursor') {
    data.session_id = data.conversation_id
    data.cwd = data.workspace_roots?.[0] || data.cwd
    if (data.hook_event_name === 'beforeSubmitPrompt') {
      data.hook_event_name = 'UserPromptSubmit'
      console.log(JSON.stringify({ continue: true }))
    } else if (data.hook_event_name === 'stop') data.hook_event_name = 'Stop'
  }
  if (data.cwd && realpathSync(data.cwd) !== h.root) throw Error('Hook project does not match.')
  if (!data.session_id) throw Error('Missing session ID.')
  const session = agent + '-' + digest(String(data.session_id)).slice(0, 12)
  if (data.hook_event_name === 'UserPromptSubmit') {
    const label =
      process.env.REPICK_PROMPT_LABELS === '1'
        ? String(data.prompt || '')
            .split('\n')[0]
            .slice(0, 80)
        : agent + ' prompt'
    h.begin(label, agent, session)
  } else if (data.hook_event_name === 'Stop' && h.activity()?.session === session) h.end(session)
}
