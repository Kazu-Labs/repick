import { useEffect, useState } from 'react'
import { ShieldCheck, ChevronRight, ArrowUpCircle, RefreshCw } from 'lucide-react'
import type { Client } from './Studio'

type Profile = {
  recommended: { keep: number; interval: number }
  checkpoint?: { id: number; created: number }
  unsaved: number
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
    installed.channel === 'desktop'
      ? 'GitHub'
      : installed.channel === 'python'
        ? 'PyPI'
        : installed.channel === 'editor'
          ? 'Open VSX'
          : 'npm'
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

type Integration = {
  verified: number | null
  agent: string
  file: string
  command: string
  revision: string
  connected: boolean
  partial: boolean
  detected: boolean
  error?: string
}
type ProtectionInfo = Omit<Profile, 'agents'> & {
  agents: Integration[]
  files: number
  skipped: number
  exclusions: { name: string; reason: string }[]
  canDetach: boolean
  lastError?: string
  storage: number
  auto: boolean
}
export function Protection({
  api,
  act,
  recording,
  background,
  busy,
  scope,
}: {
  api: Client
  act: (action: string, data?: unknown) => Promise<void>
  recording: boolean
  background: boolean
  busy: boolean
  scope: () => void
}) {
  const [refresh, recheck] = useState(0)
  const [info, set] = useState<ProtectionInfo>()
  const [error, warn] = useState('')
  const [agent, choose] = useState<Integration>()
  const [confirm, ask] = useState(false)
  useEffect(() => {
    let active = true
    warn('')
    api<ProtectionInfo>('protection')
      .then((p) => {
        if (active) set(p)
      })
      .catch((e) => {
        if (active) warn(e.message)
      })
    return () => {
      active = false
    }
  }, [api, refresh])
  if (!info) return <p>{error || 'Checking your project…'}</p>
  if (agent)
    return (
      <>
        <h3>
          {agent.connected ? 'Disconnect' : 'Connect'} {agent.agent}
        </h3>
        <p>
          This updates <code>{agent.file}</code> in this project. Other hook entries stay in place.
          Review this file before committing.
        </p>
        {agent.connected ? (
          <p>Remove Repick’s prompt hooks. Existing checkpoints stay on this device.</p>
        ) : (
          <>
            <p>
              At prompt start and stop, the client will use npm to run this command in your project.
              It can download the published adapter. Connect only trusted projects.
            </p>
            <pre>{agent.command}</pre>
            <p>
              Eligible files, including untracked text, are saved locally. Restart the agent after
              setup.
            </p>
          </>
        )}
        <button className="border" onClick={() => choose(undefined)}>
          Back
        </button>
        <button
          className="solid"
          disabled={busy}
          onClick={() =>
            act('integration', {
              agent: agent.agent,
              revision: agent.revision,
              remove: agent.connected,
            })
          }
        >
          {agent.connected ? 'Remove hooks' : 'Install hooks'}
        </button>
      </>
    )
  return (
    <div className="protectionPanel">
      <h3>
        <ShieldCheck />
        {background
          ? 'Recording in the background'
          : recording
            ? 'Recording while open'
            : 'Recording off'}
      </h3>
      <small>
        {info.files} eligible files · {info.skipped} skipped ·{' '}
        {info.encrypted ? 'Encrypted contents' : 'Local plain text'} ·{' '}
        {info.storage < 1048576
          ? Math.ceil(info.storage / 1024) + ' KiB'
          : (info.storage / 1048576).toFixed(1) + ' MiB'}
      </small>
      <p>
        {info.checkpoint
          ? 'Checkpoint #' +
            info.checkpoint.id +
            ' · ' +
            new Date(info.checkpoint.created).toLocaleString()
          : 'No checkpoint yet'}{' '}
        · {info.unsaved ? info.unsaved + ' paths differ' : 'Up to date'}
      </p>
      {error && <p role="alert">{error}</p>}
      {info.lastError && !background && (
        <p className="danger">Last recorder error · {info.lastError}</p>
      )}
      <button className="border" onClick={scope}>
        Review capture scope
      </button>
      {!!info.skipped && (
        <details>
          <summary>Excluded files and folders</summary>
          <p>
            Only saved text in scope is recorded. Add private paths to .repickignore. Excluded
            folders are counted once.
          </p>
          <div className="excluded">
            {info.exclusions.map((e) => (
              <div key={e.name}>
                <code>{e.name}</code>
                <small>{e.reason}</small>
              </div>
            ))}
          </div>
          {info.skipped > info.exclusions.length && (
            <small>Showing the first {info.exclusions.length} entries.</small>
          )}
        </details>
      )}
      {background ? (
        <button
          className="border"
          disabled={busy}
          onClick={() => act('background', { enabled: false })}
        >
          Stop background recording
        </button>
      ) : (
        <>
          {info.canDetach ? (
            <>
              <button
                className="border"
                disabled={!info.files || busy}
                onClick={() => ask(!confirm)}
              >
                Keep recording after closing
              </button>
              {confirm && (
                <>
                  <p>
                    Save eligible text including untracked files now, then record in a separate
                    process until stopped or the computer restarts. This replaces dashboard
                    recording and turns off automatic resume.
                  </p>
                  <button
                    className="solid"
                    disabled={busy}
                    onClick={() => act('background', { enabled: true })}
                  >
                    Start background recording
                  </button>
                </>
              )}
            </>
          ) : (
            <p>Use Repick’s editor command to enable history on save.</p>
          )}
        </>
      )}
      <details>
        <summary>Suggested recording settings</summary>
        <p>
          For {info.files} eligible files, try recording every {info.recommended.interval} seconds
          and keeping {info.recommended.keep} automatic versions. Adjust these in Settings.
        </p>
        {!!info.review.length && (
          <p>Review these paths for private data before recording. {info.review.join(', ')}</p>
        )}
      </details>
      <h3>Agent hooks</h3>
      <p>
        Mark each prompt’s start and finish. Restart the agent after connecting, finish one prompt,
        then check again.
      </p>
      {info.agents.map((a) => (
        <button
          className="option"
          key={a.agent}
          disabled={busy || !!a.error}
          onClick={() => choose(a)}
        >
          <strong>
            {{ claude: 'Claude Code', codex: 'Codex', cursor: 'Cursor' }[a.agent] || a.agent}
          </strong>
          <small>
            {a.error ||
              (a.connected
                ? a.verified
                  ? 'Connected · Observed #' + a.verified
                  : 'Connected · Waiting for prompt'
                : a.partial
                  ? 'Repair hooks'
                  : a.detected
                    ? 'Detected · Connect'
                    : 'Connect')}
          </small>
          <ChevronRight />
        </button>
      ))}
      <button className="border" disabled={busy} onClick={() => recheck((n) => n + 1)}>
        <RefreshCw />
        Check again
      </button>
    </div>
  )
}
