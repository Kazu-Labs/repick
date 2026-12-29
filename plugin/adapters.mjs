import { createRequire } from 'node:module'
import { parse } from '@babel/parser'
import { parser } from '@lezer/python'
import { posix } from 'node:path'
const require = createRequire(import.meta.url)
const native = { go: 'go', rs: 'rust', java: 'java', swift: 'swift' }
let grammar
const registry = new Map()
// Adapters run only when registered by a trusted host, never from project configuration.
export function registerAdapter(extension, adapter) {
  if (!/^[a-z0-9]+$/.test(extension) || typeof adapter !== 'function' || registry.has(extension))
    throw Error('Choose an unused file extension and a symbol reader.')
  registry.set(extension, adapter)
  return () => registry.delete(extension)
}
export function readSymbols(name, text, add) {
  const ext = name.split('.').at(-1)
  const adapter = registry.get(ext)
  if (adapter) {
    for (const { name: key, start, end } of adapter(text, name)) {
      if (
        typeof key !== 'string' ||
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        start < 0 ||
        end <= start ||
        end > text.length
      )
        throw Error('Invalid symbol range.')
      add(key, start, end)
    }
    return
  }
  const lang = native[ext]
  if (!lang || import.meta.repickPython) return
  if (!grammar) {
    const sg = require('@ast-grep/napi'),
      languages = {}
    for (const key of Object.values(native)) {
      try {
        const lib = require('@ast-grep/lang-' + key)
        if (lib.libraryPath) languages[key] = lib
      } catch {
        /* optional prebuild */
      }
    }
    sg.registerDynamicLanguage(languages)
    grammar = sg
  }
  const root = grammar.parse(lang, text).root()
  if (root.find({ rule: { kind: 'ERROR' } })) return
  const kinds = {
    go: ['function_declaration', 'method_declaration'],
    swift: ['function_declaration'],
    rust: ['function_item'],
    java: ['method_declaration', 'constructor_declaration'],
  }
  for (const kind of kinds[lang])
    for (const node of root.findAll({ rule: { kind } })) {
      const id = node.field('name')?.text()
      if (!id) continue
      const owner = node
        .ancestors()
        .find((p) =>
          [
            'class_declaration',
            'enum_declaration',
            'struct_declaration',
            'impl_item',
            'interface_declaration',
            'record_declaration',
          ].includes(p.kind()),
        )
      const prefix =
        owner?.field('name')?.text() ||
        owner?.field('type')?.text() ||
        node.field('receiver')?.text()
      const { start, end } = node.range()
      if (text.slice(start.index, end.index) === node.text())
        add(prefix ? prefix + '.' + id : id, start.index, end.index)
    }
}
function imports(name, body) {
  const deps = new Map()
  if (/\.[mc]?[jt]sx?$/.test(name)) {
    const program = parse(body, {
      sourceType: 'unambiguous',
      plugins: ['typescript', ...(/ts$/.test(name) ? [] : ['jsx'])],
    }).program
    for (const n of program.body)
      if (n.type === 'ImportDeclaration')
        deps.set(
          n.source.value,
          n.specifiers.map((s) => s.local.name),
        )
  } else if (name.endsWith('.py')) {
    parser.parse(body).iterate({
      enter(n) {
        if (n.type.isError) throw Error('Incomplete Python')
        if (n.name === 'ImportStatement') {
          const m = body.slice(n.from, n.to).match(/^(?:from\s+([\w.]+)\s+)?import\s+([\w., ]+)/)
          if (m)
            deps.set(
              m[1] || m[2],
              m[2].split(',').map((s) => s.trim().split(' ').at(-1)),
            )
        }
      },
    })
  }
  return deps
}
export function warnings(changes, files) {
  const notes = new Set()
  const paths = new Set(files.keys())
  for (const { name, after } of changes)
    if (after) paths.add(name)
    else paths.delete(name)
  for (const { name, after, before, inputs = [] } of changes) {
    const note = (msg) => notes.add(name + ' — ' + msg)
    if (!after) {
      note('Deletes a file. Check its callers.')
      continue
    }
    if (!before && after.mode & 0o111) note('Creates an executable file.')
    if (
      /(?:package(-lock)?\.json|Cargo\.(toml|lock)|requirements.*txt|go\.(mod|sum)|pyproject\.toml)$/.test(
        name,
      )
    )
      note('Dependency manifest changed. Check the lockfile and installed dependencies.')
    const text = after.text
    if (/^(?:<<<<<<< |>>>>>>> )/m.test(text)) note('Possible unresolved merge markers.')
    try {
      if (/\.(json|ipynb)$/.test(name)) JSON.parse(text)
      const deps = imports(name, text)
      const original = imports(name, before?.text || '')
      for (const [dep] of deps) {
        if (dep.startsWith('.') && !name.endsWith('.py')) {
          const path = posix.join(posix.dirname(name), dep)
          if (
            !['', '.js', '.jsx', '.ts', '.tsx', '.mjs', '.json', '.vue'].some(
              (ext) => paths.has(path + ext) || paths.has(path + '/index' + ext),
            )
          )
            note('Check local import ' + dep + '. The target is outside the recorded file list.')
        } else if (!original.has(dep)) note('New import ' + dep + '. Check availability.')
      }
      for (const source of [original, ...inputs.map((s) => imports(name, s))])
        for (const [dep, ids] of source)
          for (const id of ids)
            if (
              !deps.get(dep)?.includes(id) &&
              /^[a-zA-Z_]\w*$/.test(id) &&
              new RegExp('\\b' + id + '\\b').test(text)
            )
              note(
                'Possible missing import for ' +
                  id +
                  ' from ' +
                  dep +
                  '. Review the import and dependency manifest.',
              )
      if (/\.[mc]?[tj]sx?$|\.py$/.test(name)) {
        const identifiers = new Set(text.match(/[a-zA-Z_]\w*/g))
        const declarations = (s) => [
          ...s.matchAll(
            /(?:^|\n)\s*(?:export\s+)?(?:async\s+)?(class|interface|type|function|def|const|enum)\s+([a-zA-Z_]\w*)/g,
          ),
        ]
        const present = new Set(declarations(text).map((d) => d[2]))
        for (const body of inputs)
          for (const [, kind, id] of declarations(body))
            if (identifiers.has(id) && !present.has(id))
              note('Check related ' + kind + ' ' + id + ' in the source version.')
      }
    } catch {
      note('Could not parse this change. Check the syntax.')
    }
  }
  return [...notes]
}

// Inspect consumers of deleted files and removed declarations, including unedited
// consumers. This is a bounded static hint, not a type checker or a test result.
export function consumers(changes, rows, related) {
  const changed = new Map(changes.map((c) => [c.name, c.after]))
  const targets = new Map()
  const names = (text) =>
    new Set(
      [
        ...text.matchAll(
          /^(?:export\s+(?:default\s+)?)?(?:async\s+)?(?:def|class|function|interface|const|type|enum)\s+([\w$]+)/gm,
        ),
      ].map((m) => m[1]),
    )
  for (const { name, before, after } of changes) {
    if (!before || !/\.(?:[cm]?[jt]sx?|py)$/.test(name)) continue
    const next = names(after?.text || '')
    const lost = [...names(before.text)].filter((n) => !next.has(n))
    if (!related && after && !lost.length) continue
    for (const key of [
      name,
      name.replace(/\.[^.]+$/, ''),
      name.replace(/\/(?:index|__init__)\.[^.]+$/, ''),
    ])
      targets.set(key, { name, lost, removed: !after })
  }
  const notes = new Set()
  if (!targets.size) return []
  let size = 0
  for (const file of new Set([...rows.keys(), ...changed.keys()])) {
    if (related && !changed.has(file)) continue
    if (!/\.(?:[cm]?[jt]sx?|py)$/.test(file)) continue
    const text = (changed.has(file) ? changed.get(file) : rows.get(file))?.text
    if (!text) continue
    if ((size += text.length) > 8 * 1024 * 1024 || notes.size >= 20) {
      notes.add('Partial dependency scan. Check the remaining callers with your test suite.')
      break
    }
    const py = file.endsWith('.py')
    const re = py
      ? /^\s*from[ \t]+([.\w]+)[ \t]+import[ \t]+([^\n]{1,512})/gm
      : /\bimport[ \t]+([^;\n]{1,512}?)[ \t]+from[ \t]+['"](\.[^'"\n]+)['"]/g
    for (const m of text.matchAll(re)) {
      const spec = m[py ? 1 : 2]
      const base = posix.dirname(file)
      const dots = spec.match(/^\.+/)?.[0].length || 0
      const path = py
        ? posix.join(
            dots ? base : '',
            '../'.repeat(Math.max(0, dots - 1)),
            spec.slice(dots).replaceAll('.', '/'),
          )
        : posix.join(base, spec)
      const target = targets.get(path) || targets.get(path.replace(/\.m?js$/, ''))
      if (!target || target.name === file) continue
      if (related) {
        related(file, target.name)
        continue
      }
      const used = new Set(m[py ? 2 : 1].match(/[\w$]+/g))
      const missing = target.lost.filter((n) => used.has(n)).slice(0, 5)
      if (target.removed || missing.length)
        notes.add(
          file +
            ' imports ' +
            (target.removed
              ? 'from a file marked for deletion'
              : missing.join(', ') + ' which may be removed') +
            ' · ' +
            target.name,
        )
      if (notes.size >= 20) break
    }
  }
  return [...notes]
}
