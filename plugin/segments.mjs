import { readSymbols } from './adapters.mjs'
import { parse } from '@babel/parser'
import { parser } from '@lezer/python'
import { parseTree, findNodeAtLocation } from 'jsonc-parser'
import { diffLines, createTwoFilesPatch } from 'diff'
import { maxFile } from './worktree.mjs'

const limits = { timeout: 250, maxEditLength: 4000 }
export function patch(name, from, to) {
  if (from === to) return ''
  const value = createTwoFilesPatch('a/' + name, 'b/' + name, from, to, '', '', {
    ...limits,
    context: 3,
  })
  return value ?? 'Large change. Inspect the complete files before restoring.'
}
function symbols(name, text) {
  const found = new Map()
  function add(key, start, end) {
    if (key) found.set(key, found.has(key) ? null : { start, end, text: text.slice(start, end) })
  }
  if (/\.[mc]?[jt]sx?$/.test(name)) {
    const tree = parse(text, {
      sourceType: 'unambiguous',
      plugins: [
        ...(/tsx?$|\.ts$/.test(name) ? ['typescript'] : []),
        ...(!name.endsWith('ts') ? ['jsx'] : []),
      ],
    })
    for (let n of tree.program.body) {
      if (n.type.startsWith('Export')) n = n.declaration
      if (n?.type === 'FunctionDeclaration') add(n.id?.name, n.start, n.end)
      if (n?.type === 'VariableDeclaration')
        for (const d of n.declarations) {
          if (['ArrowFunctionExpression', 'FunctionExpression'].includes(d.init?.type))
            add(d.id.name, d.init.start, d.init.end)
        }
      if (n?.type === 'ClassDeclaration' && n.id)
        for (const m of n.body.body) {
          if (m.type === 'ClassMethod' && !m.computed && m.key.name)
            add(n.id.name + '.' + m.key.name, m.start, m.end)
        }
    }
  } else if (/\.pyi?$/.test(name)) {
    const tree = parser.parse(text)
    tree.iterate({
      enter(n) {
        if (n.type.isError) throw Error('Invalid Python')
        if (n.name !== 'FunctionDefinition') return
        const path = []
        for (let p = n.node; p; p = p.parent) {
          if (['ClassDefinition', 'FunctionDefinition'].includes(p.name)) {
            const id = p.getChild('VariableName')
            if (!id) return
            path.unshift(text.slice(id.from, id.to))
          }
        }
        const node = n.node.parent?.name === 'DecoratedStatement' ? n.node.parent : n.node
        add(path.join('.'), node.from, node.to)
      },
    })
  } else if (name.endsWith('.ipynb')) {
    const notebook = JSON.parse(text)
    const tree = parseTree(text)
    notebook.cells.forEach((cell, i) => {
      if (typeof cell.id !== 'string' || !cell.id) return
      const part = findNodeAtLocation(tree, ['cells', i])
      add('Cell ' + cell.id, part.offset, part.offset + part.length)
    })
  }
  readSymbols(name, text, add)
  return found
}
function parts(name, current, saved, deleted) {
  const a = symbols(name, current),
    b = symbols(name, saved),
    result = []
  for (const [label, n] of b) {
    if (n && !a.has(label)) deleted.set(n.text.trim(), label)
  }
  for (const [key, n] of a) {
    const old = b.get(key)
    if (n && old && old.text !== n.text)
      result.push({ label: key, start: n.start, end: n.end, value: old.text })
  }
  return result
}
// Coordinates always refer to the current file, even when mixing several checkpoints.
export function segments(name, current, saved) {
  if (!current || !saved || current.text === saved.text) return []
  const result = [],
    deleted = new Map()
  try {
    result.push(...parts(name, current.text, saved.text, deleted))
  } catch {
    /* incomplete syntax still has line edits */
  }
  const lines = diffLines(current.text, saved.text, limits)
  let offset = 0,
    line = 1,
    edit
  for (const item of lines || []) {
    if (!item.added && !item.removed) edit = null
    else {
      if (!edit) {
        edit = { label: 'Line ' + line, start: offset, end: offset, value: '' }
        result.push(edit)
      }
      if (item.removed) edit.end += item.value.length
      if (item.added) edit.value += item.value
    }
    if (!item.added) {
      offset += item.value.length
      line += item.count
    }
  }
  const seen = new Set()
  return result
    .filter((e) => {
      // Only label pure insertions containing a single complete missing declaration.
      if (e.start === e.end && e.value) {
        const label = deleted.get(e.value.trim().replace(/^export (?:default )?/, ''))
        if (label) {
          e.label = label
          e.deleted = true
        }
      }
      const pos = e.start + ':' + e.end
      if (seen.has(pos)) return false
      seen.add(pos)
      return true
    })
    .slice(0, 500)
}
export function combine(name, current, edits) {
  if (edits.length === 1 && edits[0].whole) return edits[0].file
  if (!current || edits.some((e) => e.whole))
    throw Error('Choose either the whole file or individual edits for ' + name + '.')
  let end = current.text.length + 1,
    text = current.text
  for (const e of edits.sort((a, b) => b.start - a.start)) {
    if (e.end > end || e.start === end)
      throw Error('Overlapping picks in ' + name + '. Remove one and review again.')
    text = text.slice(0, e.start) + e.value + text.slice(e.end)
    end = e.start
  }
  if (Buffer.byteLength(text) > maxFile) throw Error('Result exceeds the 1 MiB limit.')
  return { ...current, text }
}
