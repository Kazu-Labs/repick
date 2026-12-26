import { segments } from './segments.mjs'
import { merge } from 'node-diff3'
import { maxFile } from './worktree.mjs'

export function describe(previous, current) {
  let added = 0,
    removed = 0,
    edited = 0
  const paths = []
  for (const name of new Set([...previous.keys(), ...current.keys()])) {
    if (String(previous.get(name)) === String(current.get(name))) continue
    if (!previous.has(name)) added++
    else if (!current.has(name)) removed++
    else edited++
    paths.push(name)
  }
  const summary = [
    ['Added', added],
    ['Edited', edited],
    ['Removed', removed],
  ]
    .filter(([, n]) => n)
    .map(([label, n]) => label + ' ' + n)
    .join(' · ')
  return {
    summary: summary
      ? summary +
        ' · ' +
        paths.slice(0, 2).join(', ') +
        (paths.length > 2 ? ' +' + (paths.length - 2) : '')
      : 'No file changes',
    paths,
  }
}

function equal(a, b) {
  return a?.text === b?.text && a?.mode === b?.mode
}
function reverse(name, prior, end, live) {
  if (equal(prior, end) || equal(prior, live)) return live
  if (equal(live, end)) return prior
  if (prior && end && live && (prior.mode === end.mode || end.mode === live.mode)) {
    const lines = (s) => s.match(/[^\n]*\n|[^\n]+$/g) || []
    const files = [live.text, end.text, prior.text].map(lines)
    if (files.every((a) => a.length <= 3000)) {
      const result = merge(...files)
      if (!result.conflict && Buffer.byteLength(result.result.join('')) <= maxFile)
        return {
          text: result.result.join(''),
          mode: prior.mode === end.mode ? live.mode : prior.mode,
        }
    }
  }
  throw Error(name + ' has overlapping edits. Compare this file manually.')
}
export function timeline({ query, locked, version, get, current, save, hash, check, root }) {
  function setting(name, fallback = null) {
    const row = query('SELECT data FROM preferences WHERE name=?').get(name)
    return row ? JSON.parse(row.data) : fallback
  }
  const set = (name, data) =>
    query('INSERT OR REPLACE INTO preferences VALUES(?,?)').run(name, JSON.stringify(data))
  function begin(label = 'Agent edit', agent = 'Manual', session = 'local') {
    return locked(() => {
      if (setting('open'))
        throw Error('A prompt is already open. Finish it with repick end before starting another.')
      const turn = {
        agent: String(agent).slice(0, 40),
        session: String(session).slice(0, 80),
        title: String(label || 'Agent edit')
          .trim()
          .slice(0, 120),
      }
      const before = save('Before · ' + turn.title, 'safety', null, current(), turn)
      set('open', { ...turn, before })
      return before
    })
  }
  function end(session, exit) {
    return locked(() => {
      const turn = setting('open')
      if (!turn || (session !== undefined && session !== turn.session))
        throw Error('No matching prompt is open.')
      const snapshot = current()
      const info = describe(version(turn.before).files, snapshot.files)
      const id = save(turn.title, 'prompt', null, snapshot, { ...turn, ...info, exit })
      set('open', null)
      return id
    })
  }
  function pair(id) {
    const row = query(
      "SELECT details.data FROM details JOIN versions USING(id) WHERE id=? AND kind='prompt'",
    ).get(id)
    if (!row) throw Error('Select a completed prompt.')
    const { before } = JSON.parse(row.data)
    return [version(before), version(id)]
  }
  function rewind(name, live, pairs) {
    for (const [start, end] of pairs) live = reverse(name, get(start, name), get(end, name), live)
    return live
  }
  function turns(ids, span) {
    if (span !== undefined) {
      if (
        !Array.isArray(span) ||
        span.length !== 2 ||
        !span.every(Number.isSafeInteger) ||
        span[0] >= span[1] ||
        ids
      )
        throw Error('Choose a saved session.')
      const [start, end] = span
      const baseline = query('SELECT kind FROM versions WHERE id=?').get(start)
      const total = query(
        "SELECT COUNT(*) AS n FROM versions WHERE id>? AND id<=? AND kind='auto'",
      ).get(start, end).n
      if (!['checkpoint', 'auto', 'prompt'].includes(baseline?.kind) || total !== end - start)
        throw Error('Session changed. Refresh history.')
      return [[version(start), version(end)]]
    }
    if (
      !Array.isArray(ids) ||
      ids.length < 1 ||
      ids.length > 10 ||
      ids.some((i) => !Number.isSafeInteger(i)) ||
      new Set(ids).size !== ids.length
    )
      throw Error('Choose up to ten completed prompts.')
    return [...ids].sort((a, b) => b - a).map(pair)
  }
  function destination(source, pairs, snapshot) {
    if (pairs.length !== 1 || snapshot.files.has(source)) return source
    const [[a, b]] = pairs
    if (!a.files.has(source) || !b.files.has(source)) return source
    const [hash] = b.files.get(source)
    const matches = [...snapshot.files].filter(([n, [v]]) => v === hash && !b.files.has(n))
    if (matches.length === 1 && [...b.files.values()].filter(([v]) => v === hash).length === 1)
      return matches[0][0]
    return source
  }
  function suggest(ids, restore, include, span) {
    const snapshot = current()
    const pairs = restore ? null : turns(ids, span)
    const names = pairs
      ? new Set(pairs.flatMap(([a, b]) => describe(a.files, b.files).paths))
      : new Set(version(restore).files.keys())
    const picks = [],
      conflicts = []
    const saved = restore ? version(restore) : null
    const started = performance.now()
    for (const source of names) {
      if (include && !include(source, snapshot.files)) continue
      const name = pairs ? destination(source, pairs, snapshot) : source
      try {
        const now = get(snapshot, name)
        const after = pairs ? rewind(source, now, pairs) : get(saved, name)
        if (equal(now, after)) continue
        if (/(^|\/)\.(gitignore|repickignore)$/.test(name))
          throw Error('Ignore rules are read-only.')
        check(root, name, now)
        picks.push({
          name,
          ...(source === name ? {} : { source }),
          parts:
            picks.length < 100 && performance.now() - started < 1500
              ? segments(name, now, after).map(({ label, start, end, value }) => ({
                  label,
                  key: hash([start, end, value]),
                }))
              : [],
          key: pairs ? 'rewind' : 'file',
          ids: pairs ? ids : undefined,
          ...(span ? { span } : {}),
          id: restore || (span ? span[1] : ids[0]),
          stamp: hash(now),
          label: span ? 'Undo session' : pairs ? 'Undo prompt' : 'Restore file',
          deletes: !after,
        })
      } catch (e) {
        conflicts.push({ name, message: e.message })
      }
    }
    return { picks, conflicts }
  }
  const activity = () => setting('open')
  return { begin, end, activity, suggest, rewind, destination, turns, setting, set }
}
