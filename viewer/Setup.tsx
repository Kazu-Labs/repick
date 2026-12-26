import { useEffect, useState } from 'react'
import { ShieldCheck, ChevronRight, ArrowUpCircle, RefreshCw } from 'lucide-react'
import type { Client } from './Studio'

type Profile = {
  agents: { detected: boolean; agent: string; connected: boolean }[]
  git: boolean
  editor?: string
  encrypted: boolean
  review: string[]
  checks: string[][]
}
export function Protect({
  api,
  start,
  disabled,
  count,
}: {
  api: Client
  start: () => void
  disabled: boolean
  count: number
}) {
  const [profile, set] = useState<Profile>()
  useEffect(() => {
    let live = true
    api<Profile>('health')
      .then((p) => {
        if (live) set(p)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [api, count])
  const tools =
    profile?.agents
      .filter((a) => a.detected || a.connected)
      .map(
        (a) =>
          (({ claude: 'Claude', cursor: 'Cursor', codex: 'Codex' })[a.agent] || a.agent) +
          (a.connected ? ' connected' : ' detected'),
      ) || []
  return (
    <>
      {profile && (
        <small className="detected">
          {[
            profile.git ? 'Git' : 'Local folder',
            profile.editor,
            ...tools,
            ...profile.checks.map((c) => (c[1] === '-m' ? c[2] : c.slice(0, 2).join(' '))),
          ]
            .filter(Boolean)
            .join(' · ')}
        </small>
      )}
      <div className="protect">
        <button className="solid" onClick={start} disabled={disabled}>
          <ShieldCheck />
          Protect this project
          <ChevronRight />
        </button>
        <p>
          Save eligible files now and record edits whenever Repick is open here. Pause anytime to
          turn this off.
        </p>
        <small>
          {profile?.encrypted ? 'Encrypted contents' : 'Local history · Plain text'} · Includes
          untracked files
        </small>
        {!!profile?.review.length && (
          <p className="caution">Check these paths before recording. {profile.review.join(', ')}</p>
        )}
      </div>
    </>
  )
}

export type Release = {
  version: string
  channel: string
  available?: boolean
  latest?: string
  command?: string
}
export function Updates({
  api,
  installed,
  auto,
  release,
}: {
  api: Client
  installed: Release
  auto: boolean
  release?: Release
}) {
  const [info, show] = useState(release)
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [enabled, toggle] = useState(auto)
  async function check(on?: boolean) {
    warn('')
    wait(true)
    try {
      if (on !== undefined) {
        await api('notify', { enabled: on })
        toggle(on)
        if (!on) return
      }
      show(await api<Release>('updates'))
    } catch (e) {
      warn((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const feed =
    installed.channel === 'python' ? 'PyPI' : installed.channel === 'editor' ? 'Open VSX' : 'npm'
  return (
    <>
      <h3>
        <ArrowUpCircle />
        Repick {installed.version}
      </h3>
      <p>
        Check {feed} for the latest release. Only the public package listing is requested. No
        project data is sent.
      </p>
      <label className="resume">
        <input
          type="checkbox"
          disabled={busy}
          checked={enabled}
          onChange={(e) => check(e.target.checked)}
        />
        Check daily when I open this project
      </label>
      <button className="border" disabled={busy} onClick={() => check()}>
        <RefreshCw />
        {busy ? 'Checking…' : 'Check for updates'}
      </button>
      {error && <p role="alert">{error}</p>}
      {info && (
        <p role="status">
          {info.available ? 'Update available' : 'No newer release found'} · {feed} {info.latest}
        </p>
      )}
      {info?.available && (
        <>
          <p>Back up local history before upgrading. Run the latest release from your project.</p>
          <pre>{info.command}</pre>
          {feed === 'PyPI' && <pre>python -m pip install --upgrade --pre repick</pre>}
          {feed === 'npm' && <pre>npm install -D @kazu-labs/repick@latest</pre>}
        </>
      )}
    </>
  )
}
