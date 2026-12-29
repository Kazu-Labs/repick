import { randomUUID } from 'node:crypto'
import { rmSync } from 'node:fs'
import { basename } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { stripVTControlCharacters } from 'node:util'
import { failure, recoveryPlan } from './insights.mjs'
import { digest } from './worktree.mjs'
import { materialize } from './workspaces.mjs'

const safe = (text) =>
  stripVTControlCharacters(String(text)).replace(
    /[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,
    '',
  )
const print = (text) => console.log(safe(text))

// Only try implementation files. Never roll back a recognized test or runner
// configuration to earn a passing result.
const implementation = (name) =>
  /\.(?:[cm]?[jt]sx?|py|go|rs|rb|swift|kt|java|c|cpp|cs|php|vue|svelte|dart)$/i.test(name) &&
  !/(?:^|[._/-])(?:tests?|specs?|__tests__|fixtures?|mock[s]?|config|conftest|setup|scripts?|vendor|build|gradle|jest|vitest|e2e)(?=[._/-]|$)|(?:Test|Spec)s?\./i.test(
    name,
  )
function* candidates(files) {
  for (const p of files) {
    for (const part of p.parts.slice(0, 2)) yield [{ ...p, ...part }]
  }
  for (const p of files) yield [p]
  if (files.length > 2) {
    let tried = 0
    for (let i = 0; i < files.length; i++)
      for (const other of files.slice(i + 1)) {
        if (++tried > 3) break
        yield [files[i], other]
      }
  }
  if (files.length > 1) yield files
}
function show(plan) {
  for (const warning of plan.warnings) print('Check · ' + warning)
  for (const c of plan.changes) print(c.diff || c.name + ' · metadata only')
  print(plan.changes.length + ' paths to restore · ' + plan.kept + ' unchanged')
}
export function recommended(h, id) {
  const saved = h.setting('rescue')
  if (!saved || saved.id !== id || failure(h.list())?.id !== id)
    throw Error('Run repick rescue again for this test failure.')
  const review = h.review(saved.picks)
  if (review.stamp !== saved.stamp || review.validation?.status !== 0)
    throw Error('Project or checks changed. Run repick rescue again.')
  return { picks: saved.picks, review }
}
export async function rescue(h, args, execute) {
  const failed = failure(h.list())
  if (!failed) throw Error('Record a pass and a failure with repick test -- program [args] first.')
  if (!args.length || digest(JSON.stringify(args)) !== failed.commandId)
    throw Error('Repeat the exact test command from #' + failed.id + ' after rescue --.')
  const { picks } = recoveryPlan(h, failed.id)
  const files = picks.filter(
    (p) =>
      implementation(p.name) && !args.some((arg) => arg === p.name || arg.endsWith('/' + p.name)),
  )
  if (!files.length || files.length > 6)
    throw Error('Automatic checks need 1–6 eligible implementation files. Review changes manually.')
  const source = h.current()
  const run = randomUUID()
  h.locked(() => {
    h.set('rescueRun', run)
    h.set('rescue', null)
  })
  const unchanged = () => {
    if (h.setting('rescueRun') !== run) throw Error('A newer rescue replaced this run.')
    if (
      failure(h.list())?.id !== failed.id ||
      JSON.stringify([...source.files]) !== JSON.stringify([...h.current().files])
    )
      throw Error('Project or test history changed. Run rescue again.')
  }
  async function trial(changes) {
    unchanged()
    const dir = materialize(h, source, changes)
    try {
      const result = await execute(args, dir, true)
      unchanged()
      if (result.count === 0) throw Error('No tests ran in the copy. Check dependencies.')
      return result
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
  print(
    'Running your command in disposable copies. These share your user permissions and environment.',
  )
  const baseline = await trial([])
  if (
    !baseline.status ||
    baseline.status !== failed.status ||
    (failed.count != null && failed.count !== baseline.count)
  )
    throw Error(
      'Could not reproduce the recorded failure in a copy. Check dependencies and rerun repick test.',
    )
  const seen = new Set()
  for (const selection of candidates(files)) {
    const picks = selection.map(({ parts, ...p }) => p)
    const review = h.review(picks)
    if (seen.has(review.stamp) || (review.validation?.status && !review.validation.fromRescue))
      continue
    seen.add(review.stamp)
    print('Checking ' + picks.map((p) => p.name + ' · ' + p.label).join(', '))
    const passes = (r) => r.status === 0 && (baseline.count == null || r.count >= baseline.count)
    const key = 'validation/' + review.stamp
    const program = basename(args[0])
    const writeCheck = (status, pending = false, count) =>
      h.locked(() => {
        unchanged()
        const check = h.validation(review.stamp)
        if (pending ? check?.status && !check.fromRescue : check?.run !== run)
          throw Error('A newer check replaced this run.')
        h.set(key, {
          stamp: review.stamp,
          run,
          program,
          status,
          pending,
          runs: pending ? [] : [{ program, status, count }],
        })
      })
    writeCheck(1, true)
    let passed = false
    try {
      if (!passes(await trial(review.changes))) continue
      const repeat = await trial(review.changes)
      if (!passes(repeat)) continue
      h.locked(() => {
        if (h.review(picks).stamp !== review.stamp) throw Error('Review changed. Check again.')
        writeCheck(0, false, repeat.count)
        h.set('rescue', { id: failed.id, stamp: review.stamp, picks })
      })
      passed = true
    } finally {
      if (!passed)
        h.locked(() => {
          if (h.validation(review.stamp)?.run === run)
            h.set(key, { stamp: review.stamp, status: 1, program, fromRescue: true })
        })
    }
    print(
      'Passed twice against the failure in #' +
        failed.id +
        ' · source #' +
        failed.regression.passing,
    )
    show(review)
    print('Working files untouched. Use repick restore verified or open Repick to review.')
    return
  }
  throw Error('No candidate passed twice. Working files are unchanged.')
}

export async function terminal(h, args, ask) {
  if (!ask) {
    if (!process.stdin.isTTY || !process.stdout.isTTY)
      throw Error('Open an interactive terminal to use repick restore.')
    const input = createInterface({ input: process.stdin, output: process.stdout })
    try {
      return await terminal(h, args, (q) => input.question(q))
    } finally {
      input.close()
    }
  }
  async function choose(items, label) {
    if (!items.length) throw Error('Nothing to choose from.')
    items.forEach((v, i) => print(i + 1 + '. ' + label(v)))
    const n = await ask('Number (Enter to cancel) › ')
    if (!n) return
    if (!/^[1-9]\d*$/.test(n) || !items[n - 1]) throw Error('Choose a listed number.')
    return items[n - 1]
  }
  if (args.length > 1) throw Error('Use repick restore [version|verified|undo].')
  const [action] = args
  const undo = async (journal) => {
    if (!journal || journal.state !== 'Applied') throw Error('No completed restore to undo.')
    print(journal.names.join('\n'))
    if ((await ask('Type undo to reverse this restore › ')) === 'undo') {
      h.undo(journal.id)
      print('Restore undone.')
    }
  }
  if (action === 'undo') return undo(h.recovery())
  let picks, review
  if (action === 'verified') ({ picks, review } = recommended(h, failure(h.list())?.id))
  else {
    if (action && !/^[1-9]\d*$/.test(action))
      throw Error('Use repick restore [version|verified|undo].')
    const v = action
      ? { id: Number(action) }
      : await choose(
          h.list().slice(0, 30),
          (v) => '#' + v.id + ' · ' + new Date(v.created).toLocaleString() + ' · ' + v.label,
        )
    if (!v) return
    const plan = h.suggest(null, v.id)
    for (const c of plan.conflicts) print(c.name + ' · ' + c.message)
    const p = await choose(plan.picks, (p) => p.name)
    if (!p) return
    const part = p.parts.length
      ? await choose([p, ...p.parts], (item) => (item === p ? 'Whole file' : item.label))
      : p
    if (!part) return
    picks = [{ ...p, ...part }]
    review = h.review(picks)
  }
  if (review.changes.some((c) => c.diff.startsWith('Large change.')))
    throw Error('Open the dashboard to review large changes.')
  show(review)
  if (review.validation?.status) throw Error('Validation failed or is still running.')
  if ((await ask('Type restore to apply these changes › ')) !== 'restore') return
  const journal = h.apply(picks, review.stamp)
  print('Restored and checked on disk. Run repick restore undo to reverse later.')
  return undo(journal)
}
