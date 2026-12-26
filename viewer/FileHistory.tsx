import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ChevronRight, FileCode2, FileMinus, GitBranch, Search } from 'lucide-react'
import type { Client, Pick } from './Studio'

export type RecoveryFile = { name: string; id?: number; oid?: string }
type Path = RecoveryFile & { created?: number; missing: boolean }
type GitCopy = { oid: string; created?: number; label: string }
type Copy = { id: number; created: number; label: string } & {
  matches: boolean
  fingerprint: string
}
type Page = {
  sources?: GitCopy[]
  gitPaths?: RecoveryFile[]
  gitLimited?: boolean
  gitError?: boolean
  paths?: Path[]
  copies?: Copy[]
  stamp?: string
  missing?: boolean
  next?: number
}
type Props = {
  api: Client
  initial?: string
  filter: string
  compare: (id: number, name: string) => void
  review: (picks: Pick[]) => void
  recover: (files: RecoveryFile[]) => void
  busy: boolean
  hasPicks: boolean
}
const date = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function mergePages(old: Page, page: Page) {
  if (old.stamp && old.stamp !== page.stamp)
    throw Error('The working file changed. Reopen its history.')
  const seen = new Set(old.paths?.map((p) => p.name))
  const revisions = new Set(old.copies?.map((c) => c.fingerprint))
  return {
    ...old,
    ...page,
    next: page.next,
    paths: old.paths?.concat(page.paths?.filter((p) => !seen.has(p.name)) || []),
    copies: old.copies?.concat(page.copies?.filter((c) => !revisions.has(c.fingerprint)) || []),
  }
}

export function FileHistory({
  api,
  initial,
  filter,
  compare,
  review,
  recover,
  busy,
  hasPicks,
}: Props) {
  const [selected, setSelected] = useState<RecoveryFile[]>([])
  const chosen = new Set(selected.map((p) => p.name))
  const [name, select] = useState(initial || undefined)
  const [missing, onlyMissing] = useState(initial === '')
  const [query, search] = useState(filter)
  const [page, show] = useState<Page>()
  const [limit, more] = useState(30)
  const [error, warn] = useState('')
  const [loading, load] = useState(false)
  const [retry, refresh] = useState(0)
  useEffect(() => {
    let closed = false
    show(undefined)
    setSelected([])
    warn('')
    load(false)
    api<Page>('files', { name })
      .then((p) => {
        if (!closed) show(p)
      })
      .catch((e) => {
        if (!closed) warn(e.message)
      })
    return () => {
      closed = true
    }
  }, [name, retry])
  async function older() {
    if (!page?.next) return
    load(true)
    try {
      const result = await api<Page>('files', { name, before: page.next })
      show(mergePages(page, result))
    } catch (e) {
      warn((e as Error).message)
    } finally {
      load(false)
    }
  }
  const saved = useMemo(() => {
    const all = new Map(page?.paths?.map((p) => [p.name, p]))
    for (const path of page?.gitPaths || [])
      if (!all.has(path.name)) all.set(path.name, { ...path, missing: true })
    return [...all.values()]
  }, [page])
  const paths = saved.filter(
    (p) => (!missing || p.missing) && p.name.toLowerCase().includes(query.trim().toLowerCase()),
  )
  const count = saved.filter((p) => p.missing).length
  const multiple = missing && count > 1
  const selectMissing = (p: Path) => {
    if (chosen.has(p.name)) setSelected(selected.filter((c) => c.name !== p.name))
    else setSelected([...selected, { name: p.name, id: p.id, oid: p.oid }])
  }
  return (
    <div className="fileHistory">
      {name ? (
        <>
          <button disabled={loading} onClick={() => select(undefined)}>
            <ArrowLeft />
            Back to files
          </button>
          <h3>
            <FileCode2 />
            {name}
          </h3>
          {page?.copies && (
            <>
              {!!page.copies.length && (
                <p>
                  {page.missing ? 'Missing from disk. ' : ''}Each distinct copy appears once, with
                  its latest save. Compare to pick individual changes.
                </p>
              )}
              {hasPicks && <p>Reviewing a file will replace your current selection.</p>}
              {page.copies.map((c) => (
                <div key={c.id} className="fileCopy">
                  <div>
                    <strong>{c.label}</strong>
                    <small>
                      #{c.id} · {date(c.created)}
                    </small>
                  </div>
                  <div className="sessionButtons">
                    <button onClick={() => compare(c.id, name)} disabled={busy}>
                      Compare
                    </button>
                    {c.matches ? (
                      <small>Matches disk</small>
                    ) : (
                      <button
                        className="border"
                        disabled={busy}
                        onClick={() =>
                          review([
                            {
                              id: c.id,
                              name,
                              stamp: page.stamp!,
                              key: 'file',
                              label: 'Restore saved file',
                            },
                          ])
                        }
                      >
                        Review restore
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {!!page.sources?.length && (
                <>
                  <h3>
                    <GitBranch />
                    Git copies
                  </h3>
                  <p>Choose a copy to check its contents before restoring.</p>
                  {page.sources.map((c) => (
                    <div className="fileCopy" key={c.oid}>
                      <div>
                        <strong>{c.label}</strong>
                        <small>
                          {c.created ? c.oid.slice(0, 8) + ' · ' + date(c.created) : 'Staged copy'}
                        </small>
                      </div>
                      <button
                        className="border"
                        disabled={busy}
                        onClick={() => recover([{ name, oid: c.oid }])}
                      >
                        Review Git copy
                      </button>
                    </div>
                  ))}
                </>
              )}
              {!page.copies.length && !page.sources?.length && (
                <p>
                  {page.next
                    ? 'No copy in these snapshots.'
                    : 'No saved copy for this path. Check the spelling or browse other files.'}
                </p>
              )}
            </>
          )}
        </>
      ) : (
        <>
          <label className="finder">
            <Search />
            <input
              type="search"
              autoFocus
              aria-label="Search saved paths"
              placeholder="Search by file or folder…"
              value={query}
              onChange={(e) => {
                search(e.target.value)
                more(30)
              }}
            />
          </label>
          {page?.paths && (
            <>
              <nav className="fileTabs" aria-label="Filter saved files">
                <button
                  aria-pressed={!missing}
                  onClick={() => {
                    setSelected([])
                    onlyMissing(false)
                  }}
                >
                  All files · {saved.length}
                </button>
                <button aria-pressed={missing} onClick={() => onlyMissing(true)}>
                  Missing · {count}
                </button>
              </nav>
              {missing && !!count && (
                <p>
                  These paths are absent from disk. Check for moved or renamed files before
                  restoring.
                </p>
              )}
              {multiple && (
                <div className="batchFiles">
                  <small>
                    {selected.length
                      ? selected.length === 100
                        ? '100 selected · limit reached'
                        : selected.length + ' selected'
                      : 'Select files to review the copies shown together.'}
                  </small>
                  {selected.length > 0 && (
                    <>
                      <button disabled={busy} onClick={() => setSelected([])}>
                        Clear
                      </button>
                      <button className="solid" disabled={busy} onClick={() => recover(selected)}>
                        Review {selected.length} {selected.length === 1 ? 'file' : 'files'}
                      </button>
                    </>
                  )}
                </div>
              )}
              {paths.slice(0, limit).map((p) => (
                <div className="savedPath" key={p.name}>
                  {multiple && (
                    <input
                      type="checkbox"
                      aria-label={'Select ' + p.name}
                      checked={chosen.has(p.name)}
                      disabled={busy || loading || (!chosen.has(p.name) && selected.length >= 100)}
                      onChange={() => selectMissing(p)}
                    />
                  )}
                  <button
                    className="option"
                    disabled={busy || loading || (!chosen.has(p.name) && selected.length >= 100)}
                    aria-pressed={selected.length ? chosen.has(p.name) : undefined}
                    onClick={() => (selected.length ? selectMissing(p) : select(p.name))}
                  >
                    {p.oid ? <GitBranch /> : p.missing ? <FileMinus /> : <FileCode2 />}
                    <span>
                      {p.name}
                      <small>
                        {p.missing && !missing ? 'Missing · ' : ''}
                        {p.created
                          ? (missing ? 'Saved · ' : '') + date(p.created)
                          : p.oid === 'index'
                            ? 'Git index'
                            : 'Git commit'}
                      </small>
                    </span>
                    {!selected.length && <ChevronRight />}
                  </button>
                </div>
              ))}
              {page.gitLimited && (
                <p>
                  Showing the first 5,000 Git deletions. Open a smaller folder to narrow the list.
                </p>
              )}
              {!paths.length && (
                <p>
                  {!saved.length
                    ? 'No eligible files found. For a deletion already committed to Git, try repick recover with the original path.'
                    : missing
                      ? 'No matching files are missing.'
                      : 'No paths match this search.'}
                </p>
              )}
            </>
          )}
        </>
      )}
      {page?.gitError && <p>Git history is unavailable. Local copies are still shown.</p>}
      {error ? (
        <>
          <p role="alert">{error}</p>
          <button onClick={() => refresh(retry + 1)}>Refresh</button>
        </>
      ) : !page ? (
        <p role="status">Checking saved files…</p>
      ) : paths.length > limit ? (
        <button onClick={() => more(limit + 30)}>Show more files</button>
      ) : page.next ? (
        <button className="border" disabled={loading || !!selected.length} onClick={older}>
          {loading ? 'Checking…' : 'Search older snapshots'}
        </button>
      ) : null}
    </div>
  )
}
