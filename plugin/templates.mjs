import { parse } from 'parse5'
import postcss from 'postcss'
import { createHash } from 'node:crypto'

export const webKey = (...parts) =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 24)
const identifier = /^[a-zA-Z_][\w -]{0,79}$/
const literalClass = /^[\w .\-:/%[\]#]+$/

// Deliberately exclude URLs, expressions, custom properties and nested rules.
// Preview and apply use the same literal bytes, never evaluated template code.
export function declarations(text) {
  if (
    !text ||
    text.length > 2048 ||
    !/^[\w\s.,#%:;()/-]+$/.test(text) ||
    /\/\*|url\s*\(|image-set\s*\(|expression\s*\(/i.test(text)
  )
    return false
  try {
    const nodes = postcss.parse(text).nodes
    return (
      nodes.length &&
      nodes.every((n) => n.type === 'decl' && /^[a-z][a-z-]*$/.test(n.prop) && n.value)
    )
  } catch {
    return false
  }
}

export function cssNodes(source, file) {
  const root = postcss.parse(source, { from: undefined })
  const nodes = []
  for (const rule of root.nodes) {
    if (rule.type !== 'rule' || !/^[.#][a-zA-Z_][\w-]*$/.test(rule.selector)) continue
    const start = rule.source.start.offset + rule.selector.length + rule.raws.between.length
    const end = rule.source.end.offset
    if (source[start] !== '{' || source[end - 1] !== '}' || rule.raws.between.trim()) continue
    const text = source.slice(start + 1, end - 1)
    const id = rule.selector
    if (!declarations(text)) continue
    nodes.push({
      file,
      id,
      key: webKey(file, id),
      tag: 'CSS',
      kind: 'rule',
      module: file.endsWith('.module.css'),
      line: rule.source.start.line,
      start,
      end,
      classes: text,
    })
  }
  return nodes.filter((n) => nodes.filter((o) => o.id === n.id).length === 1)
}

// HTML source locations keep the original quotes, whitespace and template directives intact.
// Accept only literal, individually named native elements. Framework expressions stay opaque.
export function templateNodes(source, file) {
  const vue = file.endsWith('.vue')
  const astro = file.endsWith('.astro')
  const prefix = astro ? source.match(/^---[^\n]*\n[\s\S]*?\n---[ \t]*\r?\n/)?.[0] : null
  const input = prefix ? prefix.replace(/[^\n]/g, ' ') + source.slice(prefix.length) : source
  const tree = parse(input, { sourceCodeLocationInfo: true })
  const nodes = []
  function visit(el, inTemplate = false) {
    const tag = el.tagName
    if (
      ['script', 'style', 'textarea', 'noscript', 'title', 'pre', 'code', 'svg', 'math'].includes(
        tag,
      )
    )
      return
    const loc = el.sourceCodeLocation?.startTag
    if (loc && (!vue || inTemplate) && /^[a-z][a-z0-9]*$/.test(tag)) {
      const raw = source.slice(loc.startOffset, loc.endOffset)
      const attr = (name) => {
        const a = loc.attrs?.[name]
        if (!a) return
        const literal = source.slice(a.startOffset, a.endOffset)
        const match = literal.match(/^([\w-]+)\s*=\s*(["'])([^"'&{}<>]*)\2$/)
        if (match?.[1] === name)
          return { value: match[3], start: a.endOffset - match[3].length - 2, end: a.endOffset }
      }
      const marker = loc.attrs?.['data-rewind-id'] ? 'data-rewind-id' : 'id'
      const id = attr(marker)?.value
      const cls = attr('class'),
        style = attr('style')
      const value = cls || style
      const dynamic =
        /[:[(]id\b|[:[(]data-rewind-id\b|\.\.\.|\bv-bind\b|[:[(@*#]class\b|\bclass:|\bclassList\b|\bngClass\b|[:[(]style\b|\bstyle:|\bngStyle\b|\[attr\.|\{[^}]*\b(?:class|style|id)\b|\b(?:class|style|id|data-rewind-id)\s*=\s*\{/.test(
          raw,
        )
      if (
        raw.startsWith('<' + tag) &&
        id &&
        identifier.test(id) &&
        value &&
        !dynamic &&
        (raw.match(/\s(?:class|style|id|data-rewind-id)\s*=/gi) || []).length ===
          Object.keys(loc.attrs || {}).filter((a) =>
            ['class', 'style', 'id', 'data-rewind-id'].includes(a),
          ).length &&
        (cls ? literalClass.test(cls.value) : declarations(style.value))
      ) {
        const kind = cls ? 'class' : 'inline'
        nodes.push({
          file,
          tag,
          id,
          marker,
          kind,
          key: webKey(file, tag, marker, id, kind),
          line: loc.startLine,
          start: value.start,
          end: value.end,
          classes: value.value,
        })
      }
    }
    for (const child of el.childNodes || []) visit(child, inTemplate)
    if (el.content && vue && tag === 'template') visit(el.content, true)
  }
  visit(tree)
  return nodes
}
