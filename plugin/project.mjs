import { basename, resolve } from 'node:path'
import { readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createTwoFilesPatch } from 'diff'
import { analyze, modulePath, file, read, replace, stale, hash, plan } from './source.mjs'

export function project(root, options) {
  const web = !!options.web
  const demo = options.demo === true
  const files = demo ? [modulePath] : options.files
  if (!Array.isArray(files) || (!web && !files.length) || files.length !== new Set(files).size)
    throw Error('Repick needs a list of unique project files.')
  for (const name of files) {
    if (!web && !/\.[jt]sx$/.test(name)) throw Error('Vite plugin requires JSX or TSX files.')
    file(root, name)
  }
  const route = demo ? '/trip' : (options.route ?? '/')
  if (!web && (!/^\/(?:[a-zA-Z0-9_-]+\/?)*$/.test(route) || route.startsWith('/__')))
    throw Error('Choose a local route without query parameters.')
  const name = options.name || basename(root)
  const pack = (parts) =>
    demo ? parts[modulePath] : JSON.stringify(Object.fromEntries(files.map((f) => [f, parts[f]])))
  const unpack = (value) => (demo ? { [modulePath]: value } : JSON.parse(value))
  const snapshot = () => pack(Object.fromEntries(files.map((f) => [f, read(root, f)])))
  function nodes(source) {
    const parts = unpack(source)
    return files
      .flatMap((f) => {
        if (!web) return analyze(parts[f], f)
        try {
          return analyze(parts[f], f, true)
        } catch {
          return []
        }
      })
      .filter((n, _, all) => !web || all.filter((other) => other.key === n.key).length === 1)
      .map((n) => {
        const slot = n.id
        return { ...n, slot: slot || null }
      })
  }
  function write(before, after) {
    if (snapshot() !== before) throw Error(stale)
    const a = unpack(before),
      b = unpack(after),
      done = []
    try {
      for (const f of files) {
        if (a[f] === b[f]) continue
        replace(root, a[f], b[f], f)
        done.push(f)
      }
      if (snapshot() !== after) throw Error(stale)
    } catch (e) {
      const failures = []
      for (const f of done.reverse()) {
        try {
          replace(root, b[f], a[f], f)
        } catch {
          failures.push(f)
        }
      }
      if (failures.length)
        throw Error('Recovery required for ' + failures.join(', ') + '. Download the backup.')
      throw e
    }
  }
  function assemble(source, picks) {
    if (!Array.isArray(picks) || !picks.length || picks.length > 50)
      throw Error('Choose 1–50 styles.')
    const parts = unpack(source),
      current = nodes(source),
      seen = new Set()
    const changes = picks.map(({ key, id, version }) => {
      if (seen.has(key)) throw Error('Choose a single style per slot.')
      seen.add(key)
      const n = current.find((n) => n.key === key)
      if (!n || !version.items.some((i) => i.key === key))
        throw Error('Historical target unavailable.')
      const edit = plan(parts[n.file], unpack(version.source)[n.file], key, n.file, web)
      parts[n.file] = edit.next
      return {
        key,
        id,
        slot: n.slot || n.tag,
        file: n.file,
        line: n.line,
        kind: n.kind,
        before: n.classes,
        after: edit.prior.classes,
      }
    })
    const next = pack(parts)
    const patch = files
      .filter((f) => parts[f] !== unpack(source)[f])
      .map((f) => createTwoFilesPatch('a/' + f, 'b/' + f, unpack(source)[f], parts[f]))
      .join('')
    return { source, next, changes, patch }
  }
  function refs() {
    try {
      return execFileSync('git', ['for-each-ref', '--format=%(refname:strip=2)', 'refs/heads'], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      })
        .trim()
        .split('\n')
        .filter(Boolean)
    } catch {
      return []
    }
  }
  function fromBranch(ref) {
    if (!refs().includes(ref)) throw Error('Choose a local branch.')
    return pack(
      Object.fromEntries(
        files.map((f) => [
          f,
          execFileSync('git', ['show', 'refs/heads/' + ref + ':./' + f], {
            cwd: root,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
          }),
        ]),
      ),
    )
  }
  // Only literal class strings cross the variant boundary. Never execute a branch or model output.
  function variant(source, classes) {
    const parts = unpack(source)
    const slots = nodes(source).filter((n) => n.slot && n.classes && (!web || n.kind === 'class'))
    for (const [key, value] of Object.entries(classes)) {
      const n = slots.find((n) => n.key === key)
      if (
        !n ||
        typeof value !== 'string' ||
        value.length > 1024 ||
        !/^[\w .\-:/%[\]#]+$/.test(value)
      )
        throw Error('Incompatible style for ' + key)
      const current = analyze(parts[n.file], n.file, web).find((node) => node.key === key)
      const candidate =
        parts[n.file].slice(0, current.start + 1) + value + parts[n.file].slice(current.end - 1)
      if (current.classes !== value)
        parts[n.file] = plan(parts[n.file], candidate, key, n.file, web).next
    }
    if (pack(parts) === source) throw Error('No compatible style changes found.')
    return pack(parts)
  }
  const dependencies = [
    'index.html',
    'tsconfig.json',
    'package-lock.json',
    'package.json',
    'postcss.config.js',
    'tailwind.config.js',
    ...(demo ? ['trip/style.css', 'trip/main.tsx', 'trip/amalfi.webp', 'trip/stops.webp'] : []),
  ]
  const inputs = () =>
    web
      ? hash(snapshot())
      : hash(
          JSON.stringify(
            dependencies.map((f) =>
              existsSync(resolve(root, f)) ? hash(readFileSync(resolve(root, f))) : null,
            ),
          ),
        )
  return {
    root,
    demo,
    files,
    route,
    name,
    pack,
    unpack,
    snapshot,
    nodes,
    write,
    assemble,
    refs,
    fromBranch,
    variant,
    inputs,
    options,
  }
}
