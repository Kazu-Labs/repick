import {
  existsSync,
  lstatSync,
  mkdirSync,
  realpathSync,
  readFileSync,
  writeFileSync,
  linkSync,
  unlinkSync,
  renameSync,
  statSync,
} from 'node:fs'
import { resolve, delimiter, dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline/promises'
import { describe } from './timeline.mjs'
import { environment } from './assist.mjs'
import { storage, digest } from './worktree.mjs'
import { service } from './workspaces.mjs'

// The hook subprocess must resolve on npm even when the dashboard is a local preview.
const adapter = '@kazu-labs/repick@0.6.0-alpha.1'
const specs = {
  claude: ['.claude/settings.local.json', 'UserPromptSubmit', 'Stop'],
  codex: ['.codex/hooks.json', 'UserPromptSubmit', 'Stop'],
  cursor: ['.cursor/hooks.json', 'beforeSubmitPrompt', 'stop'],
}
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
function config(root, agent) {
  if (!Object.hasOwn(specs, agent)) throw Error('Choose claude, codex or cursor.')
  const [file, ...events] = specs[agent]
  const path = resolve(root, file)
  for (const p of [dirname(path), path]) {
    const st = lstatSync(p, { throwIfNoEntry: false })
    if (
      st &&
      (realpathSync(p) !== p ||
        (p === path ? !st.isFile() || st.nlink !== 1 || st.size > 1048576 : !st.isDirectory()))
    )
      throw Error('Unsafe hook location: ' + file)
  }
  const raw = existsSync(path) ? readFileSync(path, 'utf8') : null
  let data
  try {
    data = JSON.parse(raw ?? '{}')
  } catch {
    throw Error('Cannot safely merge ' + file + '. Use the manual hook guide.')
  }
  if (
    !plain(data) ||
    ('hooks' in data && !plain(data.hooks)) ||
    (agent === 'cursor' && 'version' in data && data.version !== 1)
  )
    throw Error('Unsupported hook configuration: ' + file)
  const cursor = agent === 'cursor'
  const hooks = (data.hooks ??= {})
  const owned = (entry) => {
    const hook = cursor ? entry : entry?.hooks?.[0]
    return (
      (cursor || (entry?.hooks?.length === 1 && hook?.type === 'command')) &&
      /^npx --yes @kazu-labs\/repick@\d+\.\d+\.\d+[-\w.]* event (claude|codex|cursor)$/.test(
        hook?.command,
      ) &&
      hook.command.endsWith(' ' + agent)
    )
  }
  for (const event of events)
    if (event in hooks && !Array.isArray(hooks[event])) throw Error('Invalid event list in ' + file)
  const command = `npx --yes ${adapter} event ${agent}`
  const count = events.filter((e) => hooks[e]?.some(owned)).length
  return {
    file,
    command,
    revision: digest(JSON.stringify([agent, raw])),
    connected: count === 2,
    partial: count === 1,
    update(remove) {
      if (remove && !count) return
      if (cursor) data.version = 1
      for (const e of events) {
        hooks[e] = (hooks[e] || []).filter((entry) => !owned(entry))
        if (!remove) hooks[e].push(cursor ? { command } : { hooks: [{ type: 'command', command }] })
        if (!hooks[e].length) delete hooks[e]
      }
      const out = JSON.stringify(data, null, 2) + '\n'
      if (out === raw) return
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
      const temp = path + '.repick-' + randomUUID()
      if (realpathSync(dirname(path)) !== dirname(path)) throw Error('Hook directory changed.')
      writeFileSync(temp, out, { flag: 'wx', mode: 0o600, flush: true })
      try {
        if (raw === null) linkSync(temp, path)
        else {
          if (realpathSync(path) !== path || readFileSync(path, 'utf8') !== raw)
            throw Error('Hook configuration changed. Retry.')
          renameSync(temp, path)
        }
      } finally {
        if (existsSync(temp)) unlinkSync(temp)
      }
    },
  }
}
// Only permit the built-in integrations. Never accept a command or a path from a page.
export function configureAgent(h, { agent, revision, remove }) {
  if (typeof agent !== 'string' || typeof remove !== 'boolean')
    throw Error('Select an integration.')
  const target = config(h.root, agent)
  if (target.revision !== revision)
    throw Error('Hook settings changed. Reopen protection settings.')
  if (h.activity()) throw Error('Finish the open prompt before changing hooks.')
  target.update(remove)
  h.set(
    'connected/' + agent,
    remove ? null : { revision: config(h.root, agent).revision, after: h.list()[0]?.id || 0 },
  )
}
export const needsReview = (n) =>
  /(^|\/)(?:data|private|backups?|exports?|dumps?)(\/|$)|\.(?:csv|sql|ndjson)$/i.test(n)
export function diagnose(h, snapshot = h.current()) {
  const names = [...snapshot.files.keys()]
  const versions = h.list()
  const last = versions.find((v) => !['git', 'experiment', 'import'].includes(v.kind))
  const unsaved = last
    ? describe(h.version(last.id).files, snapshot.files).paths.length
    : names.length
  const settings = h.settings()
  const bulky = snapshot.bytes > 10 * 1024 * 1024 || names.length >= 2000
  const recommended = bulky ? { keep: 100, interval: 10 } : { keep: 300, interval: 2 }
  const agents = Object.keys(specs).map((agent) => {
    const detected =
      existsSync(resolve(h.root, dirname(specs[agent][0]))) ||
      (process.env.PATH || '')
        .split(delimiter)
        .some((dir) =>
          [agent, agent + '.cmd', agent + '.exe'].some((file) => existsSync(resolve(dir, file))),
        )
    try {
      const { file, connected, partial, revision, command } = config(h.root, agent)
      const installed = h.setting('connected/' + agent)
      // The published adapter records a hashed session and paired interval.
      // A reconfiguration or a shared/interrupted interval cannot verify a connection.
      const modified = connected ? statSync(resolve(h.root, file)).mtimeMs : 0
      const verified =
        connected &&
        versions.find(
          (v) =>
            (installed?.revision === revision
              ? v.before > installed.after
              : v.created >= modified && v.before != null) &&
            v.exit == null &&
            v.kind === 'prompt' &&
            v.agent === agent &&
            !v.shared &&
            !v.interrupted &&
            new RegExp('^' + agent + '-[a-f0-9]{12}$').test(v.session),
        )
      return {
        agent,
        file,
        detected,
        connected,
        partial,
        revision,
        command,
        verified: verified?.id ?? null,
      }
    } catch (e) {
      return { agent, detected, error: e.message }
    }
  })
  return {
    ...environment(h.root, snapshot.rows),
    project: h.name,
    files: names.length,
    skipped: snapshot.skipped,
    bytes: snapshot.bytes,
    languages: [
      ...new Set(names.map((n) => n.split('.').at(-1)).filter((n) => /^[a-z0-9]{1,6}$/i.test(n))),
    ].slice(0, 8),
    review: names.filter(needsReview).slice(0, 12),
    recording: !!service(h),
    auto: h.setting('autoResume') === true,
    active: h.activity()?.title,
    recovery: h.recovery()?.state,
    versions: versions.length,
    checkpoint: last && { id: last.id, created: last.created },
    unsaved,
    recommended,
    storage: statSync(storage(h.root)).size,
    settings,
    encrypted: h.encrypted,
    lastError: h.setting('daemonError'),
    agents,
  }
}
export async function setup(h, cmd, args) {
  if (cmd === 'init' && args.length === 1 && args[0] === '--no-auto') {
    h.set('autoResume', false)
    return console.log(
      'Automatic resume disabled. A separate daemon or watch command is unaffected.',
    )
  }
  const d = diagnose(h)
  if (cmd === 'doctor' && args[0] === '--json') return console.log(JSON.stringify(d, null, 2))
  console.log(
    'Repick · ' +
      d.project +
      ' · ' +
      d.files +
      ' eligible files · ' +
      d.skipped +
      ' skipped · ' +
      d.languages.join(', '),
  )
  console.log(
    [d.git ? 'Git' : 'Local folder', d.editor, ...d.checks.map((c) => c.join(' '))]
      .filter(Boolean)
      .join(' · '),
  )
  if (cmd === 'doctor')
    console.log(
      'Resume on open ' +
        (d.auto ? 'on' : 'off') +
        ' · Background recorder ' +
        (d.recording ? 'on' : 'off') +
        ' · ' +
        d.versions +
        ' versions · ' +
        (d.storage < 1048576
          ? Math.ceil(d.storage / 1024) + ' KiB'
          : (d.storage / 1048576).toFixed(1) + ' MiB') +
        ' database · ' +
        d.settings.mb +
        ' MiB budget · ' +
        (d.encrypted ? 'Encrypted content' : 'Plaintext'),
    )
  if (cmd === 'doctor' || d.recovery || d.active)
    console.log(
      'Recovery: ' + (d.recovery || 'no pending changes') + ' · Prompt: ' + (d.active || 'none'),
    )
  if (cmd === 'doctor') {
    console.log(
      (d.checkpoint
        ? 'Last checkpoint #' +
          d.checkpoint.id +
          ' · ' +
          new Date(d.checkpoint.created).toLocaleString()
        : 'No checkpoint yet') +
        ' · ' +
        d.unsaved +
        ' unsaved paths',
    )
    console.log(
      'Suggested recording · every ' +
        d.recommended.interval +
        's · keep ' +
        d.recommended.keep +
        ' automatic versions',
    )
    if (d.review.length) console.log('Review before recording · ' + d.review.join(', '))
  }
  if (d.lastError) console.log('Last recorder error: ' + d.lastError)
  for (const a of d.agents.filter((a) => cmd === 'doctor' || a.detected || a.error))
    console.log(
      a.agent +
        ' · ' +
        (a.error ||
          (a.connected
            ? 'hooks installed · ' +
              (a.verified ? 'observed prompt #' + a.verified : 'waiting for first complete prompt')
            : a.partial
              ? 'incomplete hooks'
              : a.detected
                ? 'detected'
                : 'not detected')),
    )
  console.log(
    'Review .repickignore before recording.' +
      (d.review.length ? ' Consider excluding: ' + d.review.join(', ') : ''),
  )
  if (cmd === 'doctor') return
  let auto = args.length === 1 && args[0] === '--auto'
  const remove = args[0] === '--remove-hooks'
  if (!auto && args.length && (args.length !== 2 || (!remove && args[0] !== '--hooks')))
    throw Error(
      'Use init [--auto | --no-auto | --hooks claude,codex,cursor | --remove-hooks agent].',
    )
  let agents = args[1]?.split(',') || []
  if (!args.length && process.stdin.isTTY && process.stdout.isTTY) {
    console.log(
      d.encrypted
        ? 'File contents are encrypted.'
        : 'History includes untracked files and is stored locally as plain text.',
    )
    const input = createInterface({ input: process.stdin, output: process.stdout })
    try {
      if (!/^y(es)?$/i.test(await input.question('Save eligible files in local history? [y/N] ')))
        return
      if (!d.auto)
        auto = /^y(es)?$/i.test(
          await input.question('Record saved edits whenever you open Repick here? [y/N] '),
        )
      const detected = d.agents.filter((a) => a.detected && !a.error && !a.connected)
      if (
        detected.length &&
        /^y(es)?$/i.test(
          await input.question(
            'Install project hooks using pinned npx in ' +
              detected.map((a) => a.file).join(', ') +
              '? [y/N] ',
          ),
        )
      )
        agents = detected.map((a) => a.agent)
    } finally {
      input.close()
    }
  }
  const configs = [...new Set(agents)].map((agent) => ({ agent, ...config(h.root, agent) }))
  if (!remove) {
    if (!d.files) throw Error('No eligible files. Run init from a project folder.')
    console.log('Saved starting point #' + h.save('Starting point'))
    if (auto) {
      h.set('autoResume', true)
      console.log(
        'Recording will start when you open Repick here. Pause turns off automatic resume.',
      )
    }
  }
  for (const c of configs) {
    configureAgent(h, { agent: c.agent, revision: c.revision, remove: !!remove })
    console.log((remove ? 'Removed Repick hooks from ' : 'Configured ') + c.file)
  }
  if (!remove) console.log('Open history by running the same command without init or its options.')
}
