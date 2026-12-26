import { extname } from 'node:path'

// Only match reciprocal, unique candidates. Bound work for large refactors.
export function editedMoves(end, live, get) {
  const missing = [...end.files.keys()].filter((n) => !live.files.has(n))
  const added = [...live.files.keys()].filter((n) => !end.files.has(n))
  const result = new Map()
  if (
    !missing.length ||
    !added.length ||
    missing.length * added.length > 1600 ||
    missing.length + added.length > 150
  )
    return result
  const features = new Map()
  let budget = 4 * 1024 * 1024
  for (const name of [...missing, ...added]) {
    const { text } = get(end.files.has(name) ? end : live, name)
    budget -= text.length
    if (budget < 0) return result
    if (text.length > 100000) continue
    const lines = new Set(
      text
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.length >= 5),
    )
    if (lines.size >= 4 && lines.size <= 2000) features.set(name, lines)
  }
  const sources = new Map(),
    targets = new Map()
  for (const src of missing) {
    const a = features.get(src)
    if (!a) continue
    for (const dest of added) {
      const b = features.get(dest)
      if (!b || extname(src) !== extname(dest)) continue
      let same = 0
      for (const line of a) if (b.has(line)) same++
      const score = (2 * same) / (a.size + b.size)
      if (score < 0.6) continue
      sources.set(src, sources.has(src) ? null : { dest, score })
      targets.set(dest, targets.has(dest) ? null : src)
    }
  }
  for (const [src, match] of sources)
    if (match && match.score >= 0.75 && targets.get(match.dest) === src) result.set(src, match.dest)
  return result
}
