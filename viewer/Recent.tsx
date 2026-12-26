import { useEffect, useState } from 'react'
import { ArrowRight, ChevronRight, GitBranch, History, Undo2, RefreshCw } from 'lucide-react'
import type { Client, Version } from './Studio'

export type Session = Pick<Version, 'id' | 'kind' | 'agent' | 'created' | 'label'> & {
  base?: number
  ids: number[]
  count?: number
  paths?: string[]
}
const when = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
function day(ms: number) {
  const now = new Date()
  const date = new Date(ms)
  if (now.toDateString() === date.toDateString()) return 'Today'
  now.setDate(now.getDate() - 1)
  if (now.toDateString() === date.toDateString()) return 'Yesterday'
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export function Recent({
  versions,
  groups,
  compare,
  undo,
  all,
}: {
  versions: Version[]
  groups: Session[]
  compare: (id: number, target?: number) => void
  undo: (s: Session) => void
  all: () => void
}) {
  const [more, expand] = useState(false)
  const latest = groups.find((s) => s.base && s.count)
  const byId = new Map(versions.map((v) => [v.id, v]))
  const rows = groups.slice(0, more ? 20 : 5)
  return (
    <section className="recent">
      {rows.map((s, i) => {
        const isLast = s === latest
        const version = byId.get(s.id)
        const title = s.label
        return (
          <div key={s.id}>
            {(!i || day(rows[i - 1].created) !== day(s.created)) && <h2>{day(s.created)}</h2>}
            <article className={isLast ? 'focusSession' : ''}>
              <button
                className="moment"
                onClick={() => (s.base ? compare(s.base, s.id) : compare(s.id))}
              >
                <span>
                  <strong>{title}</strong>
                  <small>
                    {s.agent ||
                      (
                        {
                          auto: 'Recorded edits',
                          test: 'Test run',
                          git: 'Git',
                          safety: 'Safety copy',
                        } as Record<string, string>
                      )[s.kind] ||
                      'Checkpoint'}
                    {version?.interrupted
                      ? ' · Interrupted'
                      : version?.exit
                        ? ' · Exit ' + version.exit
                        : ''}
                    {s.count !== undefined &&
                      ' · ' + s.count + (s.count === 1 ? ' file' : ' files')}
                  </small>
                </span>
                <time>{when(s.created)}</time>
                <ChevronRight />
              </button>
              {isLast && (
                <div className="sessionButtons">
                  <button className="solid" onClick={() => undo(s)}>
                    <Undo2 />
                    Undo session
                  </button>
                  <button className="border" onClick={() => compare(s.base!, s.id)}>
                    Review changes
                  </button>
                </div>
              )}
              {s.ids.length > 1 && (
                <details>
                  <summary>{s.ids.length} snapshots</summary>
                  {s.ids.map((id) => {
                    const v = byId.get(id)
                    return (
                      v && (
                        <button className="option" key={id} onClick={() => compare(id)}>
                          #{id} · {v.label}
                          <small>{when(v.created)}</small>
                        </button>
                      )
                    )
                  })}
                </details>
              )}
              {!isLast && !!s.count && (
                <button className="earlier" onClick={() => undo(s)}>
                  Undo this session <ArrowRight />
                </button>
              )}
            </article>
          </div>
        )
      })}
      <div className="sessionButtons">
        {groups.length > 5 && !more && <button onClick={() => expand(true)}>Show more</button>}
        <button onClick={all}>
          <History />
          View all history <ArrowRight />
        </button>
      </div>
    </section>
  )
}

type GitState = {
  recent: { oid: string; label: string }[]
  changed: {
    name: string
    deleted: boolean
    recoverFrom?: string
    staged: boolean
    untracked: boolean
  }[]
  count: number
  deleted: number
  staged: number
}

export function GitEntry({
  api,
  choose,
  open,
  busy,
}: {
  api: Client
  choose: (oid: string, deleted?: string) => void
  open: () => void
  busy: boolean
}) {
  const [git, set] = useState<GitState | null>()
  const [refresh, bump] = useState(0)
  const [error, warn] = useState(false)
  useEffect(() => {
    let done = false
    warn(false)
    api<GitState | null>('gitstatus')
      .then((g) => {
        if (!done) set(g)
      })
      .catch(() => {
        if (!done) warn(true)
      })
    return () => {
      done = true
    }
  }, [api, refresh])
  if (error) return <button onClick={() => bump(refresh + 1)}>Retry Git scan</button>
  if (!git) return null
  return (
    <section className="gitEntry">
      <div>
        <GitBranch />
        <strong>Git history</strong>
        <button aria-label="Refresh Git" onClick={() => bump(refresh + 1)}>
          <RefreshCw />
        </button>
      </div>
      <details open={git.deleted > 0}>
        <summary>
          {git.count
            ? git.count +
              ' uncommitted ' +
              (git.count === 1 ? 'file' : 'files') +
              (git.deleted ? ' · ' + git.deleted + ' deleted' : '')
            : 'No eligible changes on disk'}
        </summary>
        <ul>
          {git.changed.map((f) => (
            <li key={f.name}>
              <span>{f.name}</span>
              {f.recoverFrom ? (
                <button
                  className="border"
                  disabled={busy}
                  aria-label={'Recover ' + f.name}
                  onClick={() => choose(f.recoverFrom!, f.name)}
                >
                  Recover…
                </button>
              ) : (
                <small>
                  {f.deleted
                    ? 'Deleted'
                    : f.untracked
                      ? 'Untracked'
                      : f.staged
                        ? 'Staged'
                        : 'Edited'}
                </small>
              )}
            </li>
          ))}
        </ul>
        {git.count > git.changed.length && <small>Showing the first 100 files.</small>}
      </details>
      {git.recent.length > 0 && <small>Latest commit · {git.recent[0].label}</small>}
      <div className="sessionButtons">
        {!!git.recent.length && (
          <button className="border" disabled={busy} onClick={() => choose(git.recent[0].oid)}>
            Compare last commit
          </button>
        )}
        {!!git.staged && (
          <button className="border" disabled={busy} onClick={() => choose('index')}>
            Compare staged files
          </button>
        )}
        {!!git.recent.length && (
          <button onClick={open}>
            Recent commits <ChevronRight />
          </button>
        )}
      </div>
      {!git.recent.length && !git.staged && (
        <small>Save a checkpoint now to start a history.</small>
      )}
    </section>
  )
}
