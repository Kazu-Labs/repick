// These rules only select recorded intervals and paths. No query can apply a change.
const aliases = [
  [
    /^(?:database|db)(?: changes?)?$/,
    /(?:^|\/)(?:db|database|migrations?|prisma|schemas?)(?:\/|\.)|\.(?:sql|prisma)$/i,
  ],
  [/^(?:css|styles?|styling|stylesheets?)$/, /\.(?:css|scss|sass|less|styl)$/i],
  [/^(?:(?:database|db) )?migrations?$/, /(?:^|\/)migrations?(?:\/|\.)|\.sql$/i],
  [/^(?:unit )?tests?$/, /(?:^|\/)(?:tests?\/|__tests__\/|test_)|(?:[._](?:test|spec))\./i],
  [/^(?:docs?|documentation)$/, /(?:^|\/)docs\/|\.(?:mdx?|rst)$/i],
  [
    /^(?:ui|frontend)$/,
    /(?:^|\/)(?:ui|components|views|frontend)\/|\.(?:jsx|tsx|vue|svelte|css|scss)$/i,
  ],
  [
    /^(?:security|security fixes)$/,
    /(?:^|[./_-])(?:auth|permissions?|security|csrf|oauth|access)(?:[./_-]|$)/i,
  ],
]
export function exceptions(picks, phrase) {
  if (!phrase) return {}
  if (typeof phrase !== 'string' || phrase.length > 160)
    throw Error('Shorten the list of paths to keep.')
  const rules = phrase
    .toLowerCase()
    .split(/,\s*| and /)
    .map((s) => s.trim().replace(/^(?:the |my |today’s |today's )/, ''))
  const kept = new Set(),
    unknown = []
  for (const term of rules) {
    const pattern = aliases.find(([re]) => re.test(term))?.[1]
    let found = false
    for (const p of picks) {
      if (
        [p.name, p.source].some(
          (n) =>
            n &&
            (pattern
              ? pattern.test(n)
              : term &&
                (n.toLowerCase() === term ||
                  n.toLowerCase().endsWith('/' + term) ||
                  n.toLowerCase().startsWith(term.replace(/\/$/, '') + '/'))),
        )
      ) {
        kept.add(p.name)
        found = true
      }
    }
    if (!found) unknown.push(term)
  }
  return { keptPaths: [...kept], unknown }
}
export function plannedUndo(q, versions) {
  const parts = q.match(/^undo (.+?) (?:except|but keep|without changing) (.+)$/)
  const scope = (parts?.[1] || q.slice(5)).replace(
    /^(the )?last (one|two|three|four|five|six|seven|eight|nine|ten) /,
    (_, prefix, word) =>
      'last ' +
      'zero one two three four five six seven eight nine ten'.split(' ').indexOf(word) +
      ' ',
  )
  if (!q.startsWith('undo ')) return
  const all = scope.match(
    /^(?:everything|all changes) (?:by |from )?(claude(?: code)?|cursor|codex|gemini)(?: (?:changed|made|did))?$/,
  )
  const last = scope.match(
    /^(?:the )?last (?:(\d+) )?(?:(claude(?: code)?|cursor|codex|gemini) )?(?:changes?|edits?|prompts?)$/,
  )
  if (!all && !last) return
  const agent = (all?.[1] || last?.[2])?.replace(' code', '')
  const selected = versions.filter(
    (v) =>
      v.kind === 'prompt' &&
      (!agent ||
        String(v.agent)
          .toLowerCase()
          .split(' + ')
          .some((a) => a === agent || a === agent + ' code')),
  )
  const count = all ? selected.length : Number(last[1] || 1)
  if (count > 10 || count < 1 || count > selected.length)
    return {
      results: [],
      limited: false,
      explanation:
        count > 10
          ? 'Choose up to ten prompts at a time. Try “undo last 3 prompts”.'
          : 'Not enough matching recorded prompts. Browse recent work instead.',
    }
  const hits = selected.slice(0, count)
  const ids = hits.map((v) => v.id)
  const phrase = parts?.[2]
  const keepStyles = /^(?:the )?(?:css|styling|styles)$/.test(phrase || '')
  return {
    results: hits.map(({ id, label }) => ({ id, label })),
    limited: false,
    undo: {
      id: ids[0],
      keepStyles,
      ...(ids.length > 1 ? { ids } : {}),
      ...(phrase && !keepStyles ? { keep: phrase } : {}),
    },
  }
}
export function explain(plan, versions, keep) {
  const { keptPaths = [], unknown = [] } = exceptions(plan.picks, keep)
  const notices = [...(plan.notices || [])]
  if (unknown.length)
    notices.push('No matching file for “' + unknown.join('”, “') + '”. Check individual changes.')
  if (keep && /security|\bui\b|frontend|auth/.test(keep))
    notices.push('Path names alone cannot identify changes inside files.')
  return {
    ...plan,
    notices,
    keptPaths,
    picks: plan.picks.map((p) => ({
      ...p,
      reported: [
        ...new Set(
          versions.flatMap((v) =>
            (v.reports || []).filter((r) => r.name === (p.source || p.name)).map((r) => r.agent),
          ),
        ),
      ],
    })),
    origins: versions.map(({ id, agent, label, shared }) => ({ id, agent, label, shared })),
  }
}

// Scope a historical comparison to recorded filenames. Never infer which
// individual inline changes are safe to revert from natural language alone.
export function restoreIntent(q, h, versions) {
  const match = q
    .replace(/^(bring back|restore) (?:the )?(.+?) from yesterday$/, "$1 yesterday's $2")
    .match(
      /^(?:bring back|restore) (?:the )?(?:(yesterday['’]s|previous) )?(.+?)(?: (?:but keep|without reverting|except) (.+))?$/,
    )
  if (
    !match ||
    (!match[3] && !match[1]?.startsWith('yesterday')) ||
    / (function|method)$/.test(match[2])
  )
    return
  const term = match[2]
    .replace(/ (?:behavior|experience|page|files?)$/, '')
    .replace(/^my /, '')
    .trim()
  if (!term) return
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  const live = h.current().files
  for (const v of versions.slice(0, 100)) {
    if (
      match[1]?.startsWith('yesterday') &&
      new Date(v.created).toDateString() !== yesterday.toDateString()
    )
      continue
    const paths = []
    for (const [name, entry] of h.version(v.id).files) {
      if (name.toLowerCase().includes(term) && String(live.get(name)) !== String(entry))
        paths.push(name)
    }
    if (paths.length)
      return {
        results: [{ id: v.id, label: v.label }],
        limited: false,
        restore: { id: v.id, term, keep: match[3] || '' },
      }
  }
  return {
    results: [],
    limited: versions.length > 100,
    explanation:
      'No different saved file with “' +
      term +
      '” in its path. Try a filename or a recorded function.',
  }
}
