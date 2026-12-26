import { useEffect, useState } from 'react'
import { ArrowLeft, ChevronRight, FileCode2, FileMinus, Search } from 'lucide-react'
import type { Client, Pick } from './Studio'

type Path = { name: string; created: number; missing: boolean }
type Copy = { id: number; created: number; label: string } & {
  matches: boolean
  fingerprint: string
}
type Page = { paths?: Path[]; copies?: Copy[]; stamp?: string; missing?: boolean; next?: number }
type Props = {
  api: Client
  initial?: string
  filter: string
  compare: (id: number, name: string) => void
  review: (picks: Pick[]) => void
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
    ...page,
    paths: old.paths?.concat(page.paths?.filter((p) => !seen.has(p.name)) || []),
    copies: old.copies?.concat(page.copies?.filter((c) => !revisions.has(c.fingerprint)) || []),
  }
}

export function FileHistory({ api, initial, filter, compare, review, busy, hasPicks }: Props) {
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
  const paths = (page?.paths || []).filter(
    (p) => (!missing || p.missing) && p.name.toLowerCase().includes(query.trim().toLowerCase()),
  )
  const count = page?.paths?.filter((p) => p.missing).length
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
              <p>
                {page.missing ? 'Missing from disk. ' : ''}Each distinct copy appears once, with its
                latest save. Compare to pick individual changes.
              </p>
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
              {!page.copies.length && (
                <p>
                  {page.next
                    ? 'No copy in these snapshots.'
                    : 'No saved copy here. Check the path or look in Git history.'}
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
                <button aria-pressed={!missing} onClick={() => onlyMissing(false)}>
                  All files · {page.paths.length}
                </button>
                <button aria-pressed={missing} onClick={() => onlyMissing(true)}>
                  Missing · {count}
                </button>
              </nav>
              {missing && (
                <p>
                  These paths are absent from disk. Check for moved or renamed files before
                  restoring.
                </p>
              )}
              {paths.slice(0, limit).map((p) => (
                <button
                  key={p.name}
                  className="option"
                  disabled={loading}
                  onClick={() => select(p.name)}
                >
                  {p.missing ? <FileMinus /> : <FileCode2 />}
                  <span>
                    {p.name}
                    <small>
                      {p.missing ? 'Missing · ' : ''}
                      {date(p.created)}
                    </small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
              {!paths.length && (
                <p>
                  {!page.paths.length
                    ? 'No eligible local copies here. Try Git history or save a checkpoint before your next edit.'
                    : missing
                      ? 'No matching files are missing.'
                      : 'No paths match this search.'}
                </p>
              )}
            </>
          )}
        </>
      )}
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
        <button className="border" disabled={loading} onClick={older}>
          {loading ? 'Checking…' : 'Search older snapshots'}
        </button>
      ) : null}
    </div>
  )
}
