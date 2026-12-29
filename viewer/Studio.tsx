import { PromptReview, type OpenPrompt } from './PromptReview'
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
  regression?: { changed?: number; candidate: number | null; count: number; passing: number }
  testExit?: number
  ms?: number
  usd?: number
  base?: number
  agent?: string
  session?: string
  before?: number
  summary?: string
  passed?: boolean
  count?: number
  paths?: string[]
  status?: number
  exit?: number
  shared?: boolean
  interrupted?: boolean
}
export type Settings = { interval: number; keep: number; mb: number; privatePaths: boolean }
export type Pick = {
  name: string
  id: number
  key: string
  stamp: string
  label: string
  ids?: number[]
  span?: number[]
  source?: string
  deletes?: boolean
}
export type Client = <T>(action: string, data?: unknown) => Promise<T>
type StudioProps = {
  undoIds?: number[]
  sessionPlan?: { id: number; base?: number; label: string }
  intent?: { id: number; term: string; keep: string }
  keep?: string
  keepStyles?: boolean
  failureId?: number
  api: Client
  versions: Version[]
  id: number
  settings: Settings
  activePrompt?: OpenPrompt
  mode: string
  setMode: (m: string) => void
  jump: (id: number, target?: number) => void
  warn: (message: string) => void
  act: (action: string, data?: unknown) => Promise<void>
  review: (p: Pick[], kept: string[]) => void
  busy: boolean
}
export const titles: Record<string, string> = {
  restoreintent: 'Review matched files',
  quick: 'Undo last change',
  history: 'Project history',
  recover: 'Restore work',
  regression: 'Preview recovery',
  sessionplan: 'Undo session',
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
type Part = { key: string; label: string }
type Proposal = {
  empty?: boolean
  title?: string
  notices?: string[]
  keptPaths?: string[]
  origins?: { id: number; agent: string; label: string; shared?: boolean }[]
  picks: (Pick & { parts: Part[]; related?: string[]; reported?: string[] })[]
  conflicts: { name: string; message: string }[]
}
export function Studio({
  undoIds,
  sessionPlan,
  intent,
  keep,
  keepStyles,
  failureId,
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
    undoIds || (prompts.length ? [prompts.find((v) => v.id === id)?.id || prompts[0].id] : []),
  )
  const [partial, selectParts] = useState<Map<string, Part[]>>(new Map())
  const [point, seek] = useState(id)
  const moment = versions.find((v) => v.id === point) || versions[0]
  const passing = versions.filter((v) => v.passed)
  useEffect(() => {
    if (mode === 'restoreintent' && intent) {
      load(true)
      api<Proposal>('restoreintent', intent)
        .then((plan) => {
          skip(plan.picks.map((p) => p.name))
          offer(plan)
        })
        .catch((e) => warn(e.message))
        .finally(() => load(false))
    }
    if (mode === 'rewind' && undoIds?.length) propose()
    if ((mode === 'sessionplan' && sessionPlan) || mode === 'quick') {
      load(true)
      api<Proposal>(mode === 'quick' ? 'quick' : 'sessionplan', {
        id: sessionPlan?.id,
        base: sessionPlan?.base,
      })
        .then((plan) => {
          if (plan.notices?.length) skip(plan.picks.map((p) => p.name))
          offer(plan)
        })
        .catch((e) => warn(e.message))
        .finally(() => load(false))
    }
    if (mode === 'regression' && failureId) {
      load(true)
      api<Proposal>('recovery', { id: failureId })
        .then(offer)
        .catch((e) => warn(e.message))
        .finally(() => load(false))
    }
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
    selectParts(new Map())
    api<Proposal>('suggest', { ids, restore, keep: keepStyles ? 'css' : keep })
      .then((plan) => {
        if (plan.notices?.length) skip(plan.picks.map((p) => p.name))
        else if (plan.keptPaths?.length) skip(plan.keptPaths)
        else if (keepStyles)
          skip(
            plan.picks
              .filter((p) => /\.(css|scss|less|sass|styl)$/i.test(p.name))
              .map((p) => p.name),
          )
        offer(plan)
      })
      .catch((e) => warn(e.message))
      .finally(() => load(false))
  }
  const actions = [
    ['quick', 'Undo last change · Ctrl + Alt + R', Undo2],
    ['protection', 'Protection and integrations', Settings2],
    ['updates', 'Check for updates', Settings2],
    ['filehistory', 'File history and deleted files', History],
    ['history', 'Explore project history', History],
    ['recover', 'Restore work', Undo2],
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
  if (
    (mode === 'restoreintent' ||
      mode === 'regression' ||
      mode === 'sessionplan' ||
      mode === 'quick') &&
    !proposal
  )
    return (
      <p>{loading ? 'Checking working files…' : 'Close and retry if the history has changed.'}</p>
    )
  if (mode === 'history')
    return moment ? (
      <>
        <small>
          {new Date(moment.created).toLocaleString()} · #{moment.id}
        </small>
        <h2>{moment.label}</h2>
        <p>{moment.summary}</p>
        <input
          type="range"
          className="scrub"
          aria-label="History position"
          min={0}
          max={versions.length - 1}
          value={versions.length - 1 - versions.indexOf(moment)}
          onChange={(e) => seek(versions[versions.length - 1 - Number(e.target.value)].id)}
        />
        <div className="rangeLabels">
          <small>Oldest</small>
          <small>Latest</small>
        </div>
        {moment.paths?.slice(0, 12).map((n) => (
          <div className="pathRow" key={n}>
            {n}
          </div>
        ))}
        <div className="actions">
          <button className="border" onClick={() => jump(moment.id)}>
            Compare with working files
          </button>
          {moment.before && (
            <button className="solid" onClick={() => jump(moment.before!, moment.id)}>
              View prompt diff
            </button>
          )}
        </div>
      </>
    ) : (
      <p>Save a checkpoint or start a prompt to see changes here.</p>
    )
  if (mode === 'recover')
    return (
      <>
        <p>Choose a starting point. Nothing changes until you review and apply.</p>
        <button className="option" onClick={() => setMode('filehistory')}>
          <History />
          File history and deleted files
        </button>
        <button className="option" disabled={!prompts.length} onClick={() => setMode('rewind')}>
          <Undo2 />
          Undo prompts<small>{prompts.length} recorded</small>
        </button>
        <button className="option" disabled={!passing.length} onClick={() => setMode('passing')}>
          <Check />
          Last passing<small>{passing.length} verified</small>
        </button>
        <button className="option" onClick={() => setMode('history')}>
          <History />
          Browse checkpoints
        </button>
        <button className="option" onClick={() => setMode('git')}>
          <GitBranch />
          Import a Git commit
        </button>
        {!passing.length && <p>To mark a passing version, run your tests through Repick.</p>}
        {!passing.length && <pre>npx @kazu-labs/repick@latest test -- npm test</pre>}
      </>
    )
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
      <PromptReview prompt={activePrompt} api={api} act={act} jump={jump} busy={busy} warn={warn} />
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
        <Health api={api} suggest={(suggestion) => set({ ...options, ...suggestion })} />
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
          Select a commit to save a local comparison with eligible files on disk. This includes
          untracked text and recoverable deleted files. Your Git index and working files stay
          untouched.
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
  if (proposal?.empty)
    return (
      <>
        <h3>{proposal.title || 'No changes to undo yet'}</h3>
        <p>
          {proposal.title
            ? 'New files stay on disk. Choose an earlier version in Project history to review older edits.'
            : 'Save a starting point before editing. If you lost a file, look for earlier copies in local history or Git.'}
        </p>
        {proposal.title && (
          <button className="border" onClick={() => setMode('history')}>
            Project history
          </button>
        )}
        <div className="sessionButtons">
          <button className="border" onClick={() => setMode('filehistory')}>
            File history
          </button>
          <button className="border" onClick={() => setMode('save')}>
            Save checkpoint
          </button>
        </div>
      </>
    )
  if (proposal) {
    const picks = proposal.picks
      .filter((p) => !exclude.includes(p.name))
      .flatMap(({ parts, ...p }) =>
        partial.has(p.name) ? partial.get(p.name)!.map((part) => ({ ...p, ...part })) : [p],
      )
    const selectedPaths = new Set(picks.map((p) => p.name))
    const count = selectedPaths.size
    const kept = proposal.picks.map((p) => p.name).filter((name) => !selectedPaths.has(name))
    return (
      <>
        <p>
          {proposal.title && <strong>{proposal.title}. </strong>}
          {mode === 'sessionplan' && <strong>{sessionPlan?.label}. </strong>}
          {mode === 'regression' &&
            'Restore changed files from the matching pass. New files and later edits stay on disk. Run tests again after restoring. '}
          {keepStyles &&
            'Stylesheet files start unchecked. Review inline styles in other files yourself. '}
          Select files or individual changes. Unchecked files stay as they are.
        </p>
        {!!proposal.origins?.length && (
          <details className="origins" open={proposal.origins.length < 4}>
            <summary>Recorded intervals · {proposal.origins.length}</summary>
            {proposal.origins.map((v) => (
              <div key={v.id}>
                #{v.id} · {v.agent} · {v.label}
                {v.shared ? ' · Shared' : ''}
              </div>
            ))}
            <small>Each interval can include edits by other writers.</small>
          </details>
        )}
        {keep && (
          <p>
            Keep “{keep}” · {proposal.keptPaths?.length || 0} matching{' '}
            {proposal.keptPaths?.length === 1 ? 'file' : 'files'}. Review inline changes separately.
          </p>
        )}
        {!!proposal.notices?.length && (
          <p className="promptNotice">
            {proposal.notices.join(' ')} Select the files to restore. All start unchecked.
          </p>
        )}
        {proposal.conflicts.map((c) => (
          <p className="danger" key={c.name}>
            {c.name} · Skipped. {c.message}
          </p>
        ))}
        {!proposal.picks.length && <p>No eligible changes to restore.</p>}
        {proposal.picks.length > 1 && (
          <div className="actions selectFiles">
            <button
              onClick={() => {
                skip([])
                selectParts((old) => new Map([...old].filter(([, parts]) => parts.length)))
              }}
              disabled={count === proposal.picks.length}
            >
              Select all files
            </button>
            <button onClick={() => skip(proposal.picks.map((p) => p.name))} disabled={!count}>
              Keep all files
            </button>
          </div>
        )}
        {proposal.picks.map((p) => {
          const selected = partial.get(p.name) || []
          const enabled = !exclude.includes(p.name)
          const related = p.related?.filter((n) => !selectedPaths.has(n)) || []
          function update(next?: Part[]) {
            const m = new Map(partial)
            if (next) m.set(p.name, next)
            else m.delete(p.name)
            selectParts(m)
          }
          return (
            <section key={p.name} className="choiceRow">
              <label className="option">
                <input
                  type="checkbox"
                  checked={enabled && (!partial.has(p.name) || selected.length > 0)}
                  onChange={(e) => {
                    if (e.target.checked && !selected.length) update()
                    skip(
                      e.target.checked ? exclude.filter((n) => n !== p.name) : [...exclude, p.name],
                    )
                  }}
                />
                {p.deletes ? 'Delete · ' : ''}
                {p.source ? p.source + ' → ' : ''}
                {p.name}
                {!!p.reported?.length && <small>Reported edits · {p.reported.join(', ')}</small>}
                <small>
                  {!enabled
                    ? 'Keep'
                    : !partial.has(p.name)
                      ? 'Whole file'
                      : selected.length
                        ? selected.length + (selected.length === 1 ? ' part' : ' parts')
                        : 'Keep'}
                </small>
              </label>
              {selectedPaths.has(p.name) && !!related.length && (
                <button
                  type="button"
                  onClick={() => {
                    skip(exclude.filter((n) => !related.includes(n)))
                    selectParts(
                      (old) =>
                        new Map(
                          [...old].filter(([n, parts]) => !related.includes(n) || parts.length),
                        ),
                    )
                  }}
                >
                  Include linked files · {related.join(', ')}
                </button>
              )}
              {!!p.parts.length && enabled && (
                <details>
                  <summary>Choose functions or lines</summary>
                  <button onClick={() => update()} disabled={!partial.has(p.name)}>
                    Use whole file
                  </button>
                  {p.parts.map((o) => (
                    <label key={o.key} className="option">
                      <input
                        type="checkbox"
                        checked={selected.some((s) => s.key === o.key)}
                        onChange={(e) =>
                          update(
                            e.target.checked
                              ? [...selected, o]
                              : selected.filter((s) => s.key !== o.key),
                          )
                        }
                      />
                      {o.label}
                    </label>
                  ))}
                </details>
              )}
            </section>
          )
        })}
        <p>
          {count} to review · {proposal.picks.length - count} kept · {proposal.conflicts.length}{' '}
          skipped
        </p>
        {picks.length > 100 && (
          <p role="alert">Choose up to 100 changes at a time. You selected {picks.length}.</p>
        )}
        <div className="actions planActions">
          <button
            onClick={() =>
              mode === 'restoreintent' ||
              mode === 'regression' ||
              mode === 'sessionplan' ||
              mode === 'quick'
                ? setMode('recover')
                : offer(undefined)
            }
          >
            Back
          </button>
          <button
            className="solid"
            disabled={!picks.length || picks.length > 100 || busy}
            onClick={() => review(picks, kept)}
          >
            Review {count} {count === 1 ? 'file' : 'files'}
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
                {v.agent}
                {v.interrupted ? ' · Interrupted' : v.exit ? ' · Exit ' + v.exit : ''} · {v.summary}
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

type Suggested = { keep: number; interval: number }
function Health({ api, suggest }: { api: Client; suggest: (value: Suggested) => void }) {
  const [health, show] = useState<{
    recommended: Suggested
    storage: number
    encrypted: boolean
    versions: number
    agents: { detected: boolean; agent: string; connected: boolean }[]
  }>()
  const [result, report] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    api<NonNullable<typeof health>>('health')
      .then(show)
      .catch((e) => report(e.message))
  }, [api])
  async function verify() {
    setBusy(true)
    try {
      const { versions, contents } = await api<{ versions: number; contents: number }>('verify')
      report('Verified ' + versions + ' versions and ' + contents + ' unique file contents.')
    } catch (e) {
      report((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const agents = health?.agents
    .filter((a) => a.detected)
    .map((a) => a.agent + (a.connected ? ' connected' : ' detected'))
  return (
    <section className="signal">
      {health && (
        <>
          <strong>
            {health.storage < 1048576
              ? Math.ceil(health.storage / 1024) + ' KiB'
              : (health.storage / 1048576).toFixed(1) + ' MiB'}{' '}
            on disk · {health.versions} versions
          </strong>
          <p>
            {health.encrypted
              ? 'Encrypted content. File names and labels remain visible.'
              : 'Stored locally as plain text.'}
          </p>
          {!!agents?.length && <p>{agents.join(' · ')}</p>}
          <button type="button" className="border" onClick={() => suggest(health.recommended)}>
            Use suggested limits · {health.recommended.keep} versions, {health.recommended.interval}
            s
          </button>
        </>
      )}
      <button className="border" type="button" disabled={busy} onClick={verify}>
        {busy ? 'Checking…' : 'Verify history'}
      </button>
      {result && <p role="status">{result}</p>}
    </section>
  )
}
