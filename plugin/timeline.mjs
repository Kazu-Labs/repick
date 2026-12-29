import { consumers } from './adapters.mjs'
import { editedMoves } from './moves.mjs'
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
  function begin(label = 'Agent edit', agent = 'Manual', session = 'local', snapshot) {
    return locked(() => {
      if (setting('open'))
        throw Error(
          'A prompt is already open. Run repick status to review it, then repick end or repick close.',
        )
      const turn = {
        agent: String(agent).slice(0, 40),
        session: String(session).slice(0, 80),
        title: String(label || 'Agent edit')
          .trim()
          .slice(0, 120),
      }
      const before = save('Before · ' + turn.title, 'safety', null, snapshot ?? current(), turn)
      set('open', { ...turn, before })
      return before
    })
  }
  function active(before) {
    const turn = setting('open')
    if (!turn || (before !== undefined && before !== turn.before))
      throw Error('The open prompt changed. Run repick status or reopen the prompt.')
    return turn
  }

  function promptInfo() {
    const turn = setting('open')
    if (!turn) return null
    const { before, title, agent, shared } = turn
    return { before, title, agent, shared, revision: hash(turn) }
  }

  function preview(turn, snapshot) {
    const { before, title, agent, shared, pending } = turn
    const started = query('SELECT created FROM versions WHERE id=?').get(before).created
    const baseline = version(before).files
    const changes = describe(baseline, snapshot.files).paths.map((name) => ({
      name,
      status: !baseline.has(name) ? 'Added' : snapshot.files.has(name) ? 'Modified' : 'Deleted',
    }))
    return {
      before,
      title,
      agent,
      started,
      shared,
      waiting: pending?.length || 0,
      changes,
      stamp: hash([turn, [...snapshot.files]]),
    }
  }

  function promptStatus(before) {
    return locked(() => {
      if (before === undefined && !setting('open')) return null
      return preview(active(before), current())
    })
  }

  function closePrompt(before, revision) {
    return locked(() => {
      const turn = active(before)
      if (revision !== undefined && revision !== hash(turn))
        throw Error('The open prompt changed. Reopen it before closing.')
      // Do not scan or save here. A full store or broken scan must not trap an open prompt.
      set('open', null)
      return turn.before
    })
  }

  function end(session, exit, { before, stamp } = {}) {
    return locked(() => {
      const turn = active(before)
      if (session !== undefined && session !== turn.session)
        throw Error('No matching prompt is open.')
      const snapshot = current()
      if (stamp !== undefined && stamp !== hash([turn, [...snapshot.files]]))
        throw Error('Prompt or files changed. Refresh the preview before finishing.')
      const info = describe(version(turn.before).files, snapshot.files)
      const { pending, hook, ...details } = turn
      if (details.reports)
        details.reports = details.reports.filter((r) => info.paths.includes(r.name))
      if (details.shared) details.session = 'shared'
      if (pending?.length) details.interrupted = true
      const id = save(turn.title, 'prompt', null, snapshot, { ...details, ...info, exit })
      set('open', null)
      return id
    })
  }

  // Hooks identify intervals, never the author of an individual edit. Keep
  // overlapping sessions in a single undo unit so changes cannot be reversed twice.
  function hookStart(label, agent, session) {
    return locked(() => {
      let turn = setting('open')
      if (turn?.hook && turn.pending.length === 1 && turn.pending[0] === session) {
        // The same conversation continued without a Stop. Seal the old interval
        // and start a new one atomically, retaining the original safety copy.
        end()
        turn = null
      }
      if (!turn) {
        begin(label, agent, session)
        set('open', { ...active(), hook: true, pending: [session] })
        return
      }
      const pending = new Set(turn.pending)
      pending.add(session)
      if (pending.size > 32) throw Error('Too many open sessions. Run repick status.')
      const agents = [...new Set([...(turn.agents || [turn.agent]), agent])]
      set('open', {
        ...turn,
        pending: [...pending],
        agents,
        shared: true,
        title: 'Shared edits',
        agent: agents.join(' + '),
      })
    })
  }

  // A client-reported edit is evidence of activity, never exclusive authorship.
  function hookEdit(session, agent, name) {
    locked(() => {
      const turn = setting('open')
      if (!turn?.pending?.includes(session) || !current().files.has(name)) return
      const reports = turn.reports || []
      if (reports.length >= 100 || reports.some((r) => r.agent === agent && r.name === name)) return
      set('open', { ...turn, reports: [...reports, { agent, name }] })
    })
  }
  function hookStop(session) {
    return locked(() => {
      const turn = setting('open')
      // Baselines from earlier releases only stored the hashed hook session.
      if (turn && !turn.pending && turn.session === session) return end(session)
      if (!turn?.pending?.includes(session)) return
      turn.pending = turn.pending.filter((s) => s !== session)
      set('open', turn)
      if (turn.hook && !turn.pending.length) return end()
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
  const moved = new WeakMap()
  function destination(source, pairs, snapshot) {
    if (pairs.length !== 1 || snapshot.files.has(source)) return source
    const [[a, b]] = pairs
    if (!a.files.has(source) || !b.files.has(source)) return source
    const [hash] = b.files.get(source)
    const matches = [...snapshot.files].filter(([n, [v]]) => v === hash && !b.files.has(n))
    if (matches.length === 1 && [...b.files.values()].filter(([v]) => v === hash).length === 1)
      return matches[0][0]
    if (matches.length) return source
    let cache = moved.get(snapshot)
    if (!cache) {
      cache = new Map()
      moved.set(snapshot, cache)
    }
    if (!cache.has(b)) cache.set(b, editedMoves(b, snapshot, get))
    return cache.get(b).get(source) || source
  }
  function notices(ids) {
    const messages = new Set()
    for (const id of new Set(ids)) {
      const row = query('SELECT data FROM details WHERE id=?').get(id)
      if (!row) continue
      const { shared, interrupted, exit } = JSON.parse(row.data)
      if (shared) messages.add('Overlapping sessions include edits from multiple writers.')
      if (interrupted)
        messages.add('A stop event was missing. This interval may include later edits.')
      if (exit)
        messages.add('A command exited with status ' + exit + '. Its edits may be incomplete.')
    }
    return [...messages]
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
      const editedMove =
        source !== name && snapshot.files.get(name)[0] !== pairs[0][1].files.get(source)[0]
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
          ...(editedMove ? { editedMove: true } : {}),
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
        conflicts.push({
          name,
          message:
            pairs && !snapshot.files.has(source) && source === name && pairs[0][1].files.has(source)
              ? 'No unique destination found. Open File history to compare saved copies.'
              : e.message,
        })
      }
    }
    if (picks.length > 1 && picks.length <= 100) {
      const byName = new Map(picks.map((p) => [p.name, p]))
      const changes = picks.map(({ name }) => ({
        name,
        before: snapshot.rows.get(name),
        after: snapshot.rows.get(name),
      }))
      consumers(changes, new Map(), (a, b) => {
        for (const [name, other] of [
          [a, b],
          [b, a],
        ]) {
          const p = byName.get(name)
          p.related ??= []
          if (!p.related.includes(other)) p.related.push(other)
        }
      })
    }
    const notes = pairs && ids ? notices(ids) : []
    if (picks.some((p) => p.editedMove))
      notes.push(
        'A moved file was matched by similar contents. Check its new path and the merged changes.',
      )
    return { picks, conflicts, ...(notes.length ? { notices: notes } : {}) }
  }
  const activity = () => setting('open')
  return {
    begin,
    end,
    activity,
    promptStatus,
    promptInfo,
    closePrompt,
    hookStart,
    hookStop,
    hookEdit,
    notices,
    suggest,
    rewind,
    destination,
    turns,
    setting,
    set,
  }
}
