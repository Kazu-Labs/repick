import { basename, extname } from 'node:path'
import { segments } from './segments.mjs'
import { describe } from './timeline.mjs'

const gap = 15 * 60_000
// Versions are newest first. Keep a prompt and the automatic snapshots taken
// inside it together, without swallowing named checkpoints or test results.
export function groups(versions) {
  const result = []
  const prompts = versions.filter((v) => v.kind === 'prompt' && v.before)
  const boundaries = new Map(prompts.map((p) => [p.before, p]))
  const captured = new Map()
  let turn
  for (const v of versions) {
    if (v.kind === 'prompt') turn = v.before ? v : undefined
    if (turn && (v.kind === 'auto' || v.id === turn.before) && v.id >= turn.before) {
      captured.get(turn.id).ids.push(v.id)
      if (v.id === turn.before) turn = undefined
      continue
    }
    if (v.kind === 'auto') {
      const previous = result.at(-1)
      if (
        previous?.kind === 'auto' &&
        previous.ids.at(-1) === v.id + 1 &&
        previous.start - v.created <= gap &&
        previous.created - v.created <= 4 * gap &&
        previous.ref === v.ref
      ) {
        previous.ids.push(v.id)
        previous.start = v.created
        continue
      }
    }
    const item = {
      id: v.id,
      kind: v.kind,
      label: v.label,
      agent: v.agent,
      created: v.created,
      start: v.created,
      ref: v.ref,
      ids: [v.id],
    }
    if (v.before && v.kind === 'prompt') {
      item.base = v.before
      captured.set(v.id, item)
    }
    result.push(item)
  }
  const byId = new Map(versions.map((v) => [v.id, v]))
  for (const item of result) {
    if (item.kind !== 'auto') continue
    const oldest = item.ids.at(-1)
    const prior = byId.get(oldest - 1)
    if (
      prior &&
      ['auto', 'checkpoint', 'prompt'].includes(prior.kind) &&
      prior.ref === item.ref &&
      !boundaries.has(prior.id)
    )
      item.base = prior.id
    else if (item.ids.length > 1) item.base = oldest
  }
  return result
}

// Cache only short descriptions. Reading every manifest on every poll is costly.
export function recentWork(h) {
  const cache = new Map()
  let lastKey, lastResult
  return (versions) => {
    const key = versions.map((v) => v.id).join(',')
    if (key === lastKey) return lastResult
    const result = groups(versions)
      .slice(0, 20)
      .map((g) => {
        if (!g.base) return g
        const k = g.base + '/' + g.id
        if (cache.has(k)) return { ...g, ...cache.get(k) }
        const start = h.version(g.base),
          end = h.version(g.id)
        const { paths } = describe(start.files, end.files)
        const details = { count: paths.length, paths: paths.slice(0, 3) }
        if (paths.length && (g.kind === 'auto' || g.label === 'Agent edit')) {
          const name = paths[0]
          const stem = basename(name, extname(name)).replace(/[-_]/g, ' ')
          let part
          if (paths.length === 1 && start.files.has(name) && end.files.has(name)) {
            const before = h.get(start, name),
              after = h.get(end, name)
            if (before.text.length + after.text.length < 64000)
              part = segments(name, after, before).find((p) => !/^Line /.test(p.label))?.label
          }
          const verb = !start.files.has(name)
            ? 'Added '
            : !end.files.has(name)
              ? 'Removed '
              : 'Updated '
          details.label =
            verb +
            (part ? part + ' in ' + basename(name) : stem) +
            (paths.length > 1 ? ' and ' + (paths.length - 1) + ' more' : '')
        }
        if (cache.size >= 80) cache.delete(cache.keys().next().value)
        cache.set(k, details)
        return { ...g, ...details }
      })
    lastKey = key
    lastResult = result
    return result
  }
}
