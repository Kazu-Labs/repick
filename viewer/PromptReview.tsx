import { useEffect, useState } from 'react'
import { ArrowRight, RefreshCw } from 'lucide-react'
import type { Client } from './Studio'

export type OpenPrompt = {
  title: string
  agent: string
  before: number
  shared?: boolean
  revision: string
}
type Preview = {
  started: number
  stamp: string
  waiting: number
  changes: { name: string; status: string }[]
}

export function PromptReview({
  prompt,
  api,
  act,
  jump,
  busy,
  warn,
}: {
  prompt: OpenPrompt
  api: Client
  act: (action: string, data: unknown) => Promise<void>
  jump: (id: number) => void
  busy: boolean
  warn: (message: string) => void
}) {
  const [before] = useState(prompt.before)
  const [refresh, reload] = useState(0)
  const [closing, confirm] = useState('')
  const [preview, show] = useState<Preview>()
  const [error, fail] = useState('')
  useEffect(() => {
    let closed = false
    show(undefined)
    fail('')
    api<Preview>('promptstatus', { before })
      .then((p) => {
        if (!closed) show(p)
      })
      .catch((e) => {
        if (!closed) fail(e.message)
      })
    return () => {
      closed = true
    }
  }, [before, refresh])
  if (before !== prompt.before)
    return <p role="alert">A different prompt is open. Reopen this dialog to see it.</p>
  if (closing)
    return (
      <>
        <p>
          Close “{prompt.title}” without saving a result? Your files, safety checkpoint #{before}{' '}
          and all other snapshots will stay in place.
        </p>
        <p>This interval won’t appear in Undo prompts. Wait until all writers have stopped.</p>
        <div className="sessionButtons promptActions">
          <button onClick={() => confirm('')} disabled={busy}>
            Go back
          </button>
          <button
            className="solid"
            disabled={busy}
            onClick={() => act('closeprompt', { before, revision: closing })}
          >
            Keep files and close
          </button>
        </div>
      </>
    )
  return (
    <div className="promptReview">
      <h3>{prompt.title}</h3>
      <small>
        {prompt.agent} · Checkpoint #{before}
        {preview &&
          ' · ' +
            new Date(preview.started).toLocaleString(undefined, {
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            })}
      </small>
      {prompt.shared && (
        <p className="promptNotice">These sessions overlapped. Review their edits together.</p>
      )}
      {error ? (
        <p role="alert">{error}</p>
      ) : !preview ? (
        <p role="status">Checking working files…</p>
      ) : null}
      <div className="sessionButtons">
        {preview && (
          <strong>
            {preview.changes.length === 0
              ? 'No file changes'
              : preview.changes.length +
                (preview.changes.length === 1 ? ' changed file' : ' changed files')}
          </strong>
        )}
        <button
          disabled={busy}
          onClick={() => {
            warn('')
            reload(refresh + 1)
          }}
        >
          <RefreshCw />
          Refresh
        </button>
      </div>
      {!!preview?.changes.length && (
        <>
          <ul>
            {preview.changes.map(({ name, status }) => (
              <li key={name}>
                <span>{name}</span>
                <small className={status}>{status}</small>
              </li>
            ))}
          </ul>
          <button className="border" disabled={busy} onClick={() => jump(before)}>
            Compare with start <ArrowRight />
          </button>
        </>
      )}
      <p>
        {!!preview?.waiting &&
          'Waiting for ' +
            preview.waiting +
            (preview.waiting === 1 ? ' session to stop. ' : ' sessions to stop. ')}
        Finishing saves the changes shown here. Neither option edits your files.
      </p>
      <div className="sessionButtons promptActions">
        <button
          disabled={busy}
          onClick={() => {
            warn('')
            confirm(prompt.revision)
          }}
        >
          Close without saving
        </button>
        <button
          disabled={busy || !preview}
          className="solid"
          onClick={() => act('end', { before, stamp: preview?.stamp })}
        >
          Finish prompt
        </button>
      </div>
    </div>
  )
}
