import { useEffect, useState } from 'react'
import {
  ArrowRight,
  Check,
  Search,
  Undo2,
  GitBranch,
  Settings2,
  Clock3,
  History,
  Film,
  FlaskConical,
  Folder,
  SquareTerminal,
} from 'lucide-react'
import { Replay } from './Replay'
export type Version = {
  id: number
  created: number
  label: string
  ref: string
  kind: string
  agent?: string
  session?: string
  before?: number
  summary?: string
  passed?: boolean
  paths?: string[]
  status?: number
  exit?: number
}
export type Settings = { interval: number; keep: number; mb: number; privatePaths: boolean }
export type Pick = {
  name: string
  id: number
  key: string
  stamp: string
  label: string
  ids?: number[]
  deletes?: boolean
}
export type Client = <T>(action: string, data?: unknown) => Promise<T>
type StudioProps = {
  api: Client
  versions: Version[]
  id: number
  settings: Settings
  activePrompt?: { title: string }
  mode: string
  setMode: (m: string) => void
  jump: (id: number, target?: number) => void
  warn: (message: string) => void
  act: (action: string, data?: unknown) => Promise<void>
  review: (p: Pick[]) => void
  busy: boolean
}
export const titles: Record<string, string> = {
  commands: 'Quick actions',
  sessions: 'Prompt history',
  passing: 'Passing tests',
  preferences: 'History settings',
  projects: 'Recent projects',
  git: 'Git commits',
  replay: 'Replay and share',
  forks: 'Experiments',
  begin: 'Start a prompt',
  rewind: 'Undo prompts',
}
const match = (v: Version) =>
  [v.label, v.kind, v.ref, v.summary, v.agent, v.session, ...(v.paths || [])]
    .join(' ')
    .toLowerCase()
export function search(versions: Version[], query: string) {
  const q = query.toLowerCase().trim()
  if (!q) return versions
  if (q === 'last passing' || q === 'last working version')
    return versions.filter((v) => v.passed).slice(0, 1)
  const terms = q
    .split(/\s+/)
    .filter(
      (w) =>
        ![
          'before',
          'i',
          'changed',
          'after',
          'the',
          'last',
          'my',
          'change',
          'to',
          'a',
          'in',
          'where',
          'when',
          'edited',
        ].includes(w),
    )
    .map((w) => (w === 'authentication' ? 'auth' : w))
  const matches = versions.filter((v) => terms.every((w) => match(v).includes(w)))
  if (!q.startsWith('before ')) return matches
  const ids = new Set(matches.map((v) => v.before || versions[versions.indexOf(v) + 1]?.id))
  return versions.filter((v) => ids.has(v.id))
}
type Proposal = { picks: Pick[]; conflicts: { name: string; message: string }[] }
export function Studio({
  api,
  versions,
  id,
  settings,
  activePrompt,
  mode,
  setMode,
  jump,
  warn,
  act,
  review,
  busy,
}: StudioProps) {
  const [query, find] = useState('')
  const [session, group] = useState('')
  const [options, set] = useState(settings)
  const [proposal, offer] = useState<Proposal>()
  const [exclude, skip] = useState<string[]>([])
  const [commits, log] = useState<{ label: string; oid: string; created: number }[]>([])
  const [projects, recent] = useState<{ root: string; key: string }[]>([])
  const [loading, load] = useState(false)
  const prompts = versions.filter((v) => v.kind === 'prompt')
  const [ids, choose] = useState<number[]>(
    prompts.length ? [prompts.find((v) => v.id === id)?.id || prompts[0].id] : [],
  )
  const passing = versions.filter((v) => v.passed)
  useEffect(() => {
    if (mode === 'git')
      api<typeof commits>('commits')
        .then(log)
        .catch((e) => warn(e.message))
    if (mode === 'projects')
      api<typeof projects>('projects')
        .then(recent)
        .catch((e) => warn(e.message))
  }, [mode])
  function propose(restore?: number) {
    load(true)
    warn('')
    skip([])
    api<Proposal>('suggest', { ids, restore })
      .then(offer)
      .catch((e) => warn(e.message))
      .finally(() => load(false))
  }
  const actions = [
    ['sessions', 'Browse agent sessions', Clock3],
    ['rewind', 'Undo prompts', Undo2],
    ['begin', activePrompt ? 'Finish prompt' : 'Start prompt', SquareTerminal],
    ['passing', 'Find last passing version', Check],
    ['git', 'Import Git history', GitBranch],
    ['forks', 'Try parallel experiments', FlaskConical],
    ['replay', 'Make a replay or blind vote', Film],
    ['projects', 'Recent projects', Folder],
    ['preferences', 'Storage and privacy', Settings2],
    ['save', 'Save checkpoint', History],
  ] as const
  if (mode === 'commands')
    return (
      <>
        <label className="finder">
          <Search />
          <input
            autoFocus
            placeholder="Search actions or history"
            aria-label="Search actions or history"
            value={query}
            onChange={(e) => find(e.target.value)}
          />
        </label>
        {actions
          .filter(([, s]) => s.toLowerCase().includes(query.toLowerCase()))
          .map(([key, title, Icon]) => (
            <button className="option" key={key} onClick={() => setMode(key)}>
              <Icon />
              {title}
              <ArrowRight />
            </button>
          ))}
        {query &&
          search(versions, query)
            .slice(0, 10)
            .map((v) => (
              <button className="option" key={v.id} onClick={() => jump(v.id)}>
                #{v.id} · {v.label}
                <small>{v.summary}</small>
              </button>
            ))}
      </>
    )
  if (mode === 'begin')
    return activePrompt ? (
      <>
        <p>
          Finish “{activePrompt.title}” after your agent stops editing. Changes from other tools
          during this interval are included too.
        </p>
        <button disabled={busy} className="solid" onClick={() => act('end')}>
          Finish prompt
        </button>
      </>
    ) : (
      <form
        onSubmit={(e) => {
          e.preventDefault()
          act('begin', { label: query })
        }}
      >
        <p>
          Save a safety checkpoint before sending the prompt. Finish it here when the agent stops.
          Use a short label without secrets.
        </p>
        <input
          autoFocus
          maxLength={100}
          aria-label="Prompt label"
          value={query}
          placeholder="Update checkout"
          onChange={(e) => find(e.target.value)}
        />
        <button className="solid" disabled={busy}>
          Save and start
        </button>
      </form>
    )
  if (mode === 'preferences')
    return (
      <form
        className="prefs"
        onSubmit={(e) => {
          e.preventDefault()
          act('preferences', options)
        }}
      >
        <p>
          Limits apply to this project. Older automatic versions expire first on the next capture.
          Named checkpoints and prompt pairs are retained.
        </p>
        {(
          [
            ['keep', 'Automatic versions', 1, 2000],
            ['mb', 'History budget in MiB', 50, 4096],
            ['interval', 'Capture interval in seconds', 1, 120],
          ] as const
        ).map(([key, label, min, max]) => (
          <label key={key}>
            {label}
            <input
              type="number"
              min={min}
              max={max}
              required
              value={options[key] || ''}
              onChange={(e) => set({ ...options, [key]: Number(e.target.value) })}
            />
          </label>
        ))}
        <label>
          <input
            type="checkbox"
            checked={options.privatePaths}
            onChange={(e) => set({ ...options, privatePaths: e.target.checked })}
          />
          Hide this folder from recent projects and hide the recent list here
        </label>
        <p>
          Exclude sensitive files with .repickignore before recording. Earlier copies stay in
          history.
        </p>
        <button className="solid" disabled={busy}>
          Save settings
        </button>
      </form>
    )
  if (mode === 'projects')
    return (
      <>
        <p>
          Choose a project by running its command in a new terminal from this folder. Use{' '}
          <b>projects</b> in the CLI to discover nearby projects.
        </p>
        {!projects.length && <p>No recent projects visible.</p>}
        {projects.map((p) => (
          <section key={p.key}>
            <h3>{p.root}</h3>
            <pre>repick open {p.key}</pre>
          </section>
        ))}
      </>
    )
  if (mode === 'git')
    return (
      <>
        <p>
          Choose a commit to overlay matching tracked files on a snapshot of current files. Missing
          paths stay unchanged. Git and your working folder are untouched.
        </p>
        {commits.length === 0 && <p>No commits available in this folder.</p>}
        {commits.map((c) => (
          <button
            className="option"
            key={c.oid}
            disabled={busy}
            onClick={() => act('import', { oid: c.oid })}
          >
            {c.oid.slice(0, 8)} · {c.label}
            <small>{new Date(c.created).toLocaleDateString()}</small>
          </button>
        ))}
      </>
    )
  if (mode === 'forks')
    return (
      <>
        <p>
          Give each agent its own copy of eligible files. Run these commands in your project folder.
          Point each agent at the printed path and collect its result using the copy ID.
        </p>
        <pre>
          {[
            'fork "Option A" ' + (id || ''),
            'fork "Option B" ' + (id || ''),
            'collect copy-EXAMPLE',
          ]
            .map((s) => 'repick ' + s)
            .join('\n')}
        </pre>
        <p>
          Copies omit dependencies, ignored files and Git history. Compare collected versions in the
          timeline, then pick changes against working files.
        </p>
        {versions
          .filter((v) => v.kind === 'experiment')
          .map((v) => (
            <button key={v.id} className="option" onClick={() => jump(v.id)}>
              #{v.id} · {v.label}
              <small>{v.summary}</small>
            </button>
          ))}
      </>
    )
  if (mode === 'replay') return <Replay api={api} versions={versions} warn={warn} />
  if (proposal) {
    const picks = proposal.picks.filter((p) => !exclude.includes(p.name))
    return (
      <>
        <p>
          Uncheck files to keep their current contents. Skipped files stay untouched. Review
          replaces your previous selection.
        </p>
        {proposal.conflicts.map((c) => (
          <p className="danger" key={c.name}>
            {c.name} · Skipped. {c.message}
          </p>
        ))}
        {!proposal.picks.length && <p>No eligible changes to restore.</p>}
        {proposal.picks.map((p) => (
          <label key={p.name} className="option">
            <input
              type="checkbox"
              checked={!exclude.includes(p.name)}
              onChange={(e) =>
                skip(e.target.checked ? exclude.filter((n) => n !== p.name) : [...exclude, p.name])
              }
            />
            {p.deletes ? 'Delete · ' : ''}
            {p.name}
          </label>
        ))}
        <div className="actions">
          <button onClick={() => offer(undefined)}>Back</button>
          <button className="solid" disabled={!picks.length || busy} onClick={() => review(picks)}>
            Review {picks.length} {picks.length === 1 ? 'file' : 'files'}
          </button>
        </div>
      </>
    )
  }
  if (mode === 'passing')
    return (
      <>
        <p>
          Only successful test runs with unchanged eligible files are listed. The latest result is
          first. A passing run covers only the command you ran. New files are kept.
        </p>
        {!passing.length && <pre>repick test -- npm test</pre>}
        {passing.map((v) => (
          <div className="turn" key={v.id}>
            <button onClick={() => jump(v.id)}>
              <Check />#{v.id} · {v.label}
              <small>{new Date(v.created).toLocaleString()}</small>
            </button>
            <button disabled={loading} className="border" onClick={() => propose(v.id)}>
              Restore files
            </button>
          </div>
        ))}
      </>
    )
  if (!prompts.length)
    return (
      <>
        <p>
          Save the start and end of each turn, or use the CLI and agent hooks. Earlier snapshots
          without prompt boundaries can still be picked manually.
        </p>
        <button className="solid" onClick={() => setMode('begin')}>
          {activePrompt ? 'Finish prompt' : 'Start prompt'}
        </button>
      </>
    )
  return (
    <>
      <p>
        {mode === 'rewind'
          ? 'Select up to ten prompts. Repick reverses them newest first and skips conflicting files.'
          : 'Compare each prompt with its safety checkpoint. These intervals can include other edits made at the same time.'}
      </p>
      <select
        aria-label="Agent session"
        value={session}
        onChange={(e) => {
          group(e.target.value)
          choose([])
        }}
      >
        <option value="">All sessions</option>
        {[...new Set(prompts.map((v) => v.session))].map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
      {prompts
        .filter((v) => !session || v.session === session)
        .map((v) => (
          <div key={v.id} className="turn">
            {mode === 'rewind' && (
              <input
                type="checkbox"
                aria-label={'Select prompt ' + v.id}
                checked={ids.includes(v.id)}
                onChange={(e) =>
                  choose(e.target.checked ? [...ids, v.id] : ids.filter((i) => i !== v.id))
                }
              />
            )}
            <button onClick={() => jump(v.before!, v.id)}>
              #{v.id} · {v.label}
              <small>
                {v.agent} · {v.summary}
              </small>
            </button>
          </div>
        ))}
      {mode === 'rewind' ? (
        <button
          className="solid"
          disabled={!ids.length || ids.length > 10 || loading}
          onClick={() => propose()}
        >
          Preview undo ({ids.length})
        </button>
      ) : (
        <button className="solid" onClick={() => setMode('rewind')}>
          Undo prompts
        </button>
      )}
    </>
  )
}
