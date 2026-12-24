import { parse } from '@babel/parser'
import { createHash } from 'node:crypto'
import {
  unlinkSync,
  readFileSync,
  writeFileSync,
  renameSync,
  lstatSync,
  realpathSync,
} from 'node:fs'
import { resolve } from 'node:path'

export const hash = (data) => createHash('sha256').update(data).digest('hex')
export const modulePath = 'trip/Trip.tsx'
export function file(root, name = modulePath) {
  if (
    !/^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(tsx|jsx)$/.test(name) ||
    name.split('/').includes('node_modules')
  )
    throw Error('Only project-relative JSX and TSX paths are allowed.')
  const path = resolve(root, name)
  if (realpathSync(path) !== path || !lstatSync(path).isFile())
    throw Error('Blocked: invalid source path.')
  return path
}
export function read(root, name) {
  const bytes = readFileSync(file(root, name))
  const source = bytes.toString()
  if (!Buffer.from(source).equals(bytes)) throw Error('Unsupported source encoding.')
  return source
}
export function analyze(source, name = modulePath) {
  const tree = parse(source, { sourceType: 'module', plugins: ['jsx', 'typescript'] })
  const nodes = []
  function visit(node, path, component) {
    if (!node?.type) return
    if (node.type === 'FunctionDeclaration') component = node.id?.name
    if (node.type === 'VariableDeclarator' && node.init?.type === 'ArrowFunctionExpression')
      component = node.id?.name
    if (node.type === 'JSXOpeningElement' && /^[a-z]/.test(node.name.name)) {
      const tag = node.name.name
      const attr = (name) => node.attributes.filter((a) => a.name?.name === name)
      const cls = attr('className'),
        stable = attr('data-rewind-id')[0]?.value
      const value = cls[0]?.value
      if (attr('data-rw').length) throw Error('data-rw is reserved by Repick.')
      const id = stable?.type === 'StringLiteral' ? stable.value : null
      const key = hash(JSON.stringify([name, component, tag, id || path])).slice(0, 24)
      const safe =
        cls.length === 1 &&
        value?.type === 'StringLiteral' &&
        !node.attributes.some((a) => a.type === 'JSXSpreadAttribute') &&
        /^[\w\s.\-:/%[\]#]+$/.test(value.value)
      nodes.push({
        file: name,
        key,
        tag,
        id,
        path,
        component,
        at: node.name.end,
        line: node.loc.start.line,
        start: value?.start,
        end: value?.end,
        classes: safe ? value.value : null,
      })
    }
    for (const [k, v] of Object.entries(node)) {
      if (Array.isArray(v)) v.forEach((child, i) => visit(child, path + '/' + k + i, component))
      else if (v?.type) visit(v, path + '/' + k, component)
    }
  }
  visit(tree, '', '')
  return nodes
}
export function mark(source, name) {
  for (const { key, at } of analyze(source, name).reverse())
    source = source.slice(0, at) + ' data-rw="' + key + '"' + source.slice(at)
  return source
}
function find(source, key, name) {
  const all = analyze(source, name)
  const matches = all.filter((n) => n.key === key)
  if (matches.length !== 1) throw Error('Blocked: target moved or ambiguous.')
  const n = matches[0]
  if (!n.classes) throw Error('Read-only: requires one static className without spread props.')
  if (!n.id && all.some((o) => o !== n && o.component === n.component && o.tag === n.tag))
    throw Error('Ambiguous definition. Add a unique data-rewind-id.')
  return n
}
export function plan(source, old, key, name) {
  const current = find(source, key, name),
    prior = find(old, key, name)
  if (current.classes === prior.classes) throw Error('The styles are already identical.')
  const next = source.slice(0, current.start + 1) + prior.classes + source.slice(current.end - 1)
  if (find(next, key, name).classes !== prior.classes) throw Error('Blocked: invalid replacement.')
  return { current, prior, next, source }
}
export const stale =
  'Stale preview. The file changed while you were reviewing it. Your edits are safe. Refresh the preview to compare again.'
export function replace(root, before, after, name) {
  const path = file(root, name)
  const temp = path + '.rewind-' + crypto.randomUUID()
  writeFileSync(temp, after, { flag: 'wx', mode: lstatSync(path).mode, flush: true })
  try {
    if (read(root, name) !== before) throw Error(stale)
    renameSync(temp, path)
  } catch (error) {
    unlinkSync(temp)
    throw error
  }
}
