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
import { storage } from './worktree.mjs'
import { service } from './workspaces.mjs'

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
  const count = events.filter((e) => hooks[e]?.some(owned)).length
  return {
    file,
    connected: count === 2,
    partial: count === 1,
    update(remove) {
      if (remove && !count) return
      const { version } = JSON.parse(
        readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
      )
      if (!/^\d+\.\d+\.\d+[-\w.]*$/.test(version)) throw Error('Invalid Repick version.')
      const command = 'npx --yes @kazu-labs/repick@' + version + ' event ' + agent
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
export function diagnose(h) {
  const snapshot = h.current()
  const names = [...snapshot.files.keys()]
  const agents = Object.keys(specs).map((agent) => {
    const detected =
      existsSync(resolve(h.root, dirname(specs[agent][0]))) ||
      (process.env.PATH || '')
        .split(delimiter)
        .some((dir) =>
          [agent, agent + '.cmd', agent + '.exe'].some((file) => existsSync(resolve(dir, file))),
        )
    try {
      const { file, connected, partial } = config(h.root, agent)
      return { agent, file, detected, connected, partial }
    } catch (e) {
      return { agent, detected, error: e.message }
    }
  })
  return {
    project: h.name,
    files: names.length,
    skipped: snapshot.skipped,
    bytes: snapshot.bytes,
    languages: [
      ...new Set(names.map((n) => n.split('.').at(-1)).filter((n) => /^[a-z0-9]{1,6}$/i.test(n))),
    ].slice(0, 8),
    review: names
      .filter((n) =>
        /(^|\/)(?:data|private|backups?|exports?|dumps?)(\/|$)|\.(?:csv|sql|ndjson)$/i.test(n),
      )
      .slice(0, 12),
    recording: !!service(h),
    active: h.activity()?.title,
    recovery: h.recovery()?.state,
    versions: h.list().length,
    storage: statSync(storage(h.root)).size,
    settings: h.settings(),
    encrypted: h.encrypted,
    lastError: h.setting('daemonError'),
    agents,
  }
}
export async function setup(h, cmd, args) {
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
    'Background recorder ' +
      (d.recording ? 'on' : 'off') +
      ' · ' +
      d.versions +
      ' versions · ' +
      (d.storage / 1048576).toFixed(1) +
      ' MiB database · ' +
      d.settings.mb +
      ' MiB budget · ' +
      (d.encrypted ? 'Encrypted content' : 'Plaintext'),
  )
  console.log(
    'Recovery: ' + (d.recovery || 'no pending changes') + ' · Prompt: ' + (d.active || 'none'),
  )
  if (d.lastError) console.log('Last recorder error: ' + d.lastError)
  for (const a of d.agents)
    console.log(
      a.agent +
        ' · ' +
        (a.error ||
          (a.connected
            ? 'hooks installed'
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
  const remove = args[0] === '--remove-hooks'
  if (args.length && (args.length !== 2 || (!remove && args[0] !== '--hooks')))
    throw Error('Use init [--hooks claude,codex,cursor | --remove-hooks agent].')
  let agents = args[1]?.split(',') || []
  if (!args.length && process.stdin.isTTY && process.stdout.isTTY) {
    const input = createInterface({ input: process.stdin, output: process.stdout })
    try {
      if (!/^y(es)?$/i.test(await input.question('Save eligible files in local history? [y/N] ')))
        return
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
  const configs = [...new Set(agents)].map((agent) => config(h.root, agent))
  if (!remove) {
    if (!d.files) throw Error('No eligible files. Run init from a project folder.')
    console.log('Saved starting point #' + h.save('Starting point'))
  }
  for (const c of configs) {
    c.update(remove)
    console.log((remove ? 'Removed Repick hooks from ' : 'Configured ') + c.file)
  }
  console.log(
    'Open history with ' + (import.meta.repickPython ? 'repick' : 'npx @kazu-labs/repick@latest'),
  )
}
