import { useState } from 'react'
import { Search, RefreshCw, Copy, Check } from 'lucide-react'

export type Scope = {
  files: { name: string; status: string; review?: boolean }[]
  skipped?: number
  bytes?: number
  exclusions?: { name: string; reason: string }[]
  scopeId?: string
}

export function CaptureScope({
  scope,
  expanded,
  rescan,
  scanning,
}: {
  scope: Scope
  expanded: boolean
  rescan: () => void
  scanning: boolean
}) {
  const flagged = scope.files.filter((f) => f.review)
  const [filter, show] = useState(flagged.length ? 'Check' : 'Included')
  const [query, search] = useState('')
  const [limit, more] = useState(50)
  const [copied, mark] = useState('')
  const [manual, display] = useState('')
  const excluded = scope.exclusions || []
  const term = query.trim().toLowerCase()
  const rows = (
    filter === 'Skipped' ? excluded : filter === 'Check' ? flagged : scope.files
  ).filter(
    (row) =>
      row.name.toLowerCase().includes(term) ||
      ('reason' in row && row.reason.toLowerCase().includes(term)),
  )
  async function copy(path: string) {
    const rule = '/' + path
    mark('')
    display('')
    try {
      await navigator.clipboard.writeText(rule)
      mark(path)
    } catch {
      display(rule)
    }
  }
  return (
    <div className="scope">
      <div className="scopeHeading">
        <span>
          {scope.files.length} eligible · {Math.ceil((scope.bytes || 0) / 1024)} KiB ·{' '}
          {scope.skipped} skipped
        </span>
        <button
          disabled={scanning}
          onClick={() => {
            mark('')
            display('')
            rescan()
          }}
        >
          <RefreshCw />
          {scanning ? 'Scanning…' : 'Rescan'}
        </button>
      </div>
      {!!flagged.length && (
        <p className="caution">
          Check {flagged.length} potentially private {flagged.length === 1 ? 'file' : 'files'}{' '}
          before saving. These files are included.
        </p>
      )}
      <details open={expanded || !!flagged.length}>
        <summary>Files and exclusions</summary>
        <div className="scopeBody">
          <label className="finder">
            <Search />
            <input
              type="search"
              aria-label="Filter capture scope"
              placeholder="Filter by path or reason"
              value={query}
              onChange={(e) => {
                search(e.target.value)
                more(50)
              }}
            />
          </label>
          <div className="scopeFilters" role="group" aria-label="Show paths">
            {['Included', 'Check', 'Skipped'].map((name) => (
              <button
                key={name}
                aria-pressed={name === filter}
                onClick={() => {
                  show(name)
                  more(50)
                }}
              >
                {name}
              </button>
            ))}
          </div>
          {filter === 'Skipped' ? (
            <p>
              Folders count once. Showing {excluded.length} of {scope.skipped} skipped entries.
            </p>
          ) : (
            <p>
              To exclude a file, copy its rule and paste it into <code>.repickignore</code> in the
              project root, then rescan. Existing history stays intact.
            </p>
          )}
          {manual && (
            <pre>
              Copy this rule manually{'\n'}
              {manual}
            </pre>
          )}
          <div className="scopeList" key={filter + '/' + query}>
            {!rows.length && (
              <p>
                {term
                  ? 'No matching paths.'
                  : filter === 'Check'
                    ? 'No paths flagged. Check for private data yourself, too.'
                    : 'No paths in this group.'}
              </p>
            )}
            {rows.slice(0, limit).map((row) => (
              <div key={row.name}>
                <code>{row.name}</code>
                {'reason' in row ? (
                  <small>{row.reason}</small>
                ) : (
                  <>
                    {row.review && filter !== 'Check' && <small className="caution">Check</small>}
                    {!/[?*\[\]]|\s$|(^|\/)\.(gitignore|repickignore)$/.test(row.name) && (
                      <button
                        aria-label={'Copy ignore rule for ' + row.name}
                        title="Copy ignore rule"
                        onClick={() => copy(row.name)}
                      >
                        {copied === row.name ? <Check className="Added" /> : <Copy />}
                      </button>
                    )}
                  </>
                )}
              </div>
            ))}
            {rows.length > limit && (
              <button onClick={() => more(limit + 50)}>
                Show more · {rows.length - limit} remaining
              </button>
            )}
          </div>
          <small role="status">
            {copied && filter !== 'Skipped'
              ? 'Copied /' + copied + ' · Paste into .repickignore and rescan.'
              : rows.length + (rows.length === 1 ? ' matching path' : ' matching paths')}
          </small>
        </div>
      </details>
    </div>
  )
}
