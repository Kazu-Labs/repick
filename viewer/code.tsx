import recipes from './recipes.json'
import { CaptureScope, type Scope } from './CaptureScope'
import { Protection, Protect, Updates, type Release } from './Setup'
import type { OpenPrompt } from './PromptReview'
import { FileHistory, type RecoveryFile } from './FileHistory'
import { Recent, GitEntry, type Session } from './Recent'
import { Report } from './Report'
import { Studio, titles, search as lookup, type Version, type Pick, type Settings } from './Studio'
import { Command, Undo, ShieldCheck } from 'lucide-react'
import { useState, useEffect, useRef, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Archive,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  CodeXml,
  FileCode2,
  Files,
  Folder,
  GitBranch,
  History,
  Image,
  Layers,
  Monitor,
  Moon,
  Pause,
  Plus,
  RefreshCw,
  Search,
  Sun,
  Terminal,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import { diffLines } from 'diff'
import '@fontsource-variable/inter'
import logo from './icon.svg'
import './code.css'

type Journal = { id: number; names: string[]; state: string; depth: number; action: string }
type State = {
  quick: boolean
  desktop?: boolean
  compareId?: number
  query?: string
  installed: Release
  release?: Release
  autoUpdates: boolean
  sessions: Session[]
  recoverFile?: string
  redo?: Journal
  undoIds?: number[]
  name: string
  versions: Version[]
  activePrompt?: OpenPrompt
  backgroundError?: string
  background: boolean
  auto: boolean
  rescued?: number
  failure?: Version
  settings: Settings
  recording: boolean
  notice: string
  recovery?: Journal
}
type Evidence = { text?: string; status?: number; image?: string; ms: number }
type Summary = Scope & { from?: Evidence; to?: Evidence }
type Source = { text: string; mode: number } | null
type Detail = {
  old: Source
  now: Source
  diff: string
  stamp: string
  choices: { key: string; label: string; line: number }[]
}
type Review = {
  mode?: string
  keptPaths?: string[]
  stale?: boolean
  kept: number
  warnings: string[]
  validation?: {
    stamp: string
    pending?: boolean
    status: number
    program: string
    runs?: { program: string; status: number; count?: number }[]
  }
  stamp: string
  changes: { name: string; before: Source; after: Source; diff: string }[]
}
let token = 'viewer'
async function api<T>(action: string, data: unknown = {}): Promise<T> {
  const response = await fetch('/api/' + action, {
    method: 'POST',
    headers: {
      'X-Repick': action === 'session' ? 'viewer' : token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  })
  if (response.status === 403) throw Error('Session expired. Reload this page.')
  const result = await response.json()
  if (result?.error) throw Error(result.error)
  if (action === 'session') token = result.token
  return result
}
const label = (v: Version) => '#' + v.id + ' · ' + v.label
const time = (date: number) =>
  new Date(date).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
const Icon = ({ kind }: { kind: string }) =>
  kind === 'auto' ? (
    <Clock3 />
  ) : kind === 'checkpoint' ? (
    <Archive />
  ) : kind === 'image' ? (
    <Image />
  ) : (
    <Terminal />
  )
function Dialog({
  children,
  title,
  busy,
  close,
}: {
  children: ReactNode
  title: string
  busy: boolean
  close: () => void
}) {
  const el = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    el.current?.showModal()
    if (el.current && !el.current.contains(document.activeElement))
      el.current.querySelector('button')?.focus()
    el.current?.scrollTo(0, 0)
  }, [title])
  return (
    <dialog
      ref={el}
      aria-label={title}
      aria-busy={busy}
      onCancel={(e) => (busy ? e.preventDefault() : close())}
    >
      <header>
        <h2>{title}</h2>
        <button disabled={busy} onClick={close} aria-label="Close">
          <X />
        </button>
      </header>
      {children}
    </dialog>
  )
}
function Diff({ text }: { text: string }) {
  const lines = text.replace(/^=+\n--- [^\n]*\n\+\+\+ [^\n]*\n/, '').split('\n')
  if (lines.length > 4000) return <pre>{text}</pre>
  return (
    <pre className="patch">
      {lines.map((s, i) => (
        <span
          key={i}
          className={
            s.startsWith('@@') ? 'chunk' : s[0] === '+' ? 'plus' : s[0] === '-' ? 'minus' : ''
          }
        >
          {s + '\n'}
        </span>
      ))}
    </pre>
  )
}
function SourceView({ file }: { file: Source }) {
  return file ? (
    <>
      <small>Mode {file.mode.toString(8)}</small>
      <pre>{file.text || '(empty file)'}</pre>
    </>
  ) : (
    <p>File absent</p>
  )
}
function Output({ a, b, from, to }: { a?: Evidence; b?: Evidence; from: string; to: string }) {
  const parts =
    a?.text !== undefined && b?.text !== undefined
      ? diffLines(a.text, b.text, { timeout: 150, maxEditLength: 3000 })
      : null
  return (
    <div className="output">
      <div className="pair">
        {[a, b].map(
          (value, i) =>
            value && (
              <section key={i}>
                <strong>{i ? to : from}</strong>
                {value.image ? (
                  <img src={value.image} alt={'Screenshot for ' + (i ? to : from)} />
                ) : (
                  <>
                    <p>
                      Status {value.status} · {value.ms} ms
                    </p>
                    <pre>{value.text || '(no output)'}</pre>
                  </>
                )}
              </section>
            ),
        )}
      </div>
      {parts && (
        <>
          <h3>
            Output changes · {b!.ms - a!.ms > 0 ? '+' : ''}
            {b!.ms - a!.ms} ms
          </h3>
          <pre>
            {parts.map((p, i) => (
              <span key={i} className={p.added ? 'plus' : p.removed ? 'minus' : ''}>
                {p.value}
              </span>
            ))}
          </pre>
        </>
      )}
    </div>
  )
}
function RestoreSummary({ review }: { review: Review }) {
  const { changes, warnings, validation } = review
  const counts = [
    [changes.filter((c) => c.before && c.after).length, 'updated'],
    [changes.filter((c) => !c.before).length, 'created'],
    [changes.filter((c) => !c.after).length, 'deleted'],
  ]
    .filter(([n]) => n)
    .map((pair) => pair.join(' '))
  counts.push(
    warnings.length
      ? warnings.length + (warnings.length === 1 ? ' warning' : ' warnings')
      : 'No local warnings',
  )
  function outcome() {
    if (!validation) return 'Tests not run'
    if (validation.pending) return 'Waiting for results. Rerun interrupted checks.'
    if (validation.runs?.some((r) => r.count === 0 && r.status))
      return 'No tests ran. Choose another test command.'
    if (validation.status) return 'Check failed. Rerun it or edit the selection.'
    return 'Check passed'
  }
  const tone = !validation || validation.pending ? '' : validation.status ? 'caution' : 'Added'
  return (
    <div className="impact">
      <div>{counts.join(' · ')}</div>
      <div role="status" className={tone}>
        {outcome()}
        {validation?.runs?.map((r, i) => (
          <small key={i}>
            {r.program} ·{' '}
            {r.count === undefined
              ? 'Count unknown'
              : r.count + (r.count === 1 ? ' test reported' : ' tests reported')}
          </small>
        ))}
      </div>
    </div>
  )
}

function AppliedReport({ id }: { id: number }) {
  const [changes, show] = useState<Review['changes']>()
  const [error, fail] = useState('')
  if (error) return <p role="alert">{error}</p>
  if (!changes)
    return (
      <button
        className="option"
        onClick={() =>
          api<Review['changes']>('backup', { id })
            .then(show)
            .catch((e) => fail(e.message))
        }
      >
        Prepare recovery report
      </button>
    )
  return <Report changes={changes} applied />
}

function App() {
  const [filePath, focusFile] = useState<string>()
  const [stack, setStack] = useState<Journal>()
  const [overview, overviewMode] = useState(true)
  const [session, chooseSession] = useState<Session>()
  const [missingFiles, chooseDeleted] = useState<RecoveryFile[]>()
  const [gitRef, chooseGit] = useState('')
  const [state, setState] = useState<State>()
  const [id, select] = useState(0),
    [target, setTarget] = useState(0)
  const [summary, setSummary] = useState<Summary>()
  const [name, open] = useState('')
  const [detail, show] = useState<Detail>()
  const [refresh, bump] = useState(0)
  const [filter, search] = useState('')
  const [all, setAll] = useState(false)
  const [tab, view] = useState('Changes')
  const [picks, setPicks] = useState<Pick[]>([])
  const [review, setReview] = useState<Review>()
  const reviewing = useRef<string | undefined>(undefined)
  useEffect(() => {
    reviewing.current = review?.stamp
  }, [review?.stamp])
  const [undoIds, undoSelection] = useState<number[]>()
  const [modal, setModal] = useState('')
  const [keep, preserve] = useState<string>()
  const [keepStyles, preserveStyles] = useState(false)
  const [auto, resume] = useState(false)
  const [failureId, setFailureId] = useState<number>()
  const [dismissed, dismiss] = useState<number>()
  const [query, findVersion] = useState('')
  const [matches, setMatches] = useState<{
    results: { id: number; match?: string }[]
    recovery?: number
    part?: Pick
    limited: boolean
    restore?: { id: number; term: string; keep: string }
    explanation?: string
    undo?: { id: number; ids?: number[]; keep?: string; keepStyles: boolean }
  }>()
  const [finding, setFinding] = useState(false)
  const [staged, stage] = useState(false)
  const [checks, detect] = useState<string[][]>([])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.code === 'KeyR' && e.ctrlKey && e.altKey && !document.querySelector('dialog')) {
        e.preventDefault()
        setModal('quick')
      }
      if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        if (!document.querySelector('dialog')) setModal('commands')
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const [scope, setScope] = useState<Summary>()
  useEffect(() => {
    setScope(undefined)
    resume(modal === 'protect')
  }, [modal])
  const [scan, scanAgain] = useState(0)
  const [scanning, setScanning] = useState(false)
  useEffect(() => {
    let cancelled = false
    if (
      ['save', 'record', 'protect', 'scope'].includes(modal) ||
      (modal === 'begin' && !state?.activePrompt)
    ) {
      setScanning(true)
      api<Summary>('compare', { id: 0 })
        .then((value) => {
          if (cancelled) return
          setScope(value)
          if (!id) setSummary(value)
          setScanning(false)
        })
        .catch((e) => {
          if (!cancelled) {
            setScope(undefined)
            setScanning(false)
            failed(e)
          }
        })
    }
    return () => {
      cancelled = true
    }
  }, [modal, state?.activePrompt?.before, scan])
  const [error, warn] = useState('')
  const [busy, setBusy] = useState(false)
  const [dark, theme] = useState(() =>
    localStorage.theme
      ? localStorage.theme === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches,
  )
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  }, [dark])
  const failed = (e: Error) => warn(e.message || 'Connection lost. Check the terminal and reload.')
  useEffect(() => {
    let done = false
    let first = true
    let loading = false
    async function poll() {
      if (loading) return
      loading = true
      try {
        const next = await api<State & { validation?: Review['validation'] }>(
          first ? 'session' : 'state',
          { review: reviewing.current },
        )
        if (done) return
        const validation = next.validation
        if (validation)
          setReview((old) => (old?.stamp === validation.stamp ? { ...old, validation } : old))
        if (first && next.compareId) {
          overviewMode(false)
          select(next.compareId)
          setTarget(0)
        }
        if (first && next.query) {
          findVersion(next.query)
          overviewMode(true)
          initialSearch.current = true
        }
        if (first && next.recoverFile !== undefined) {
          focusFile(next.recoverFile)
          setModal('filehistory')
        }
        if (first && (next.quick || location.hash === '#undo-session'))
          setModal(next.activePrompt ? 'begin' : 'quick')
        if (first && location.hash === '#projects') setModal('projects')
        if (first && next.undoIds?.length) {
          overviewMode(false)
          undoSelection(next.undoIds)
          setModal('rewind')
        }
        first = false
        setState(next)
        select((i) => (next.versions.some((v) => v.id === i) ? i : next.versions[0]?.id || 0))
        setTarget((t) => (next.versions.some((v) => v.id === t) ? t : 0))
      } catch (e) {
        if (!done) failed(e as Error)
      } finally {
        loading = false
      }
    }
    poll()
    const timer = setInterval(poll, 2200)
    return () => {
      done = true
      clearInterval(timer)
    }
  }, [])
  const versions = state?.versions || []
  const latest = versions[0]?.id
  const active = versions.find((v) => v.id === id)
  const other = versions.find((v) => v.id === target)
  const matchingFile = useRef<string | undefined>(undefined)
  const [selection, setSelection] = useState('')
  const hasSession = !!state
  const context = [id, target, refresh, latest].join('/')
  useEffect(() => {
    if (!hasSession) return
    let done = false
    api<Summary>('compare', { id, target })
      .then((s) => {
        if (done) return
        setSummary(s)
        setSelection(context)
        const preferred = matchingFile.current
        matchingFile.current = undefined
        if (preferred && s.files.some((f) => f.name === preferred)) {
          open(preferred)
          setAll(true)
          return
        }
        open(
          (old) =>
            s.files.find((f) => f.name === old && f.status !== 'Same')?.name ||
            s.files.find((f) => f.status !== 'Same')?.name ||
            s.files[0]?.name ||
            '',
        )
      })
      .catch(failed)
    return () => {
      done = true
    }
  }, [hasSession, context])
  useEffect(() => {
    let done = false
    show(undefined)
    if (id && selection === context && name)
      api<Detail>('compare', { id, target, name })
        .then((d) => {
          if (!done) show(d)
        })
        .catch(failed)
    return () => {
      done = true
    }
  }, [selection, context, name])
  function reset() {
    matchingFile.current = undefined
    view('Changes')
    search('')
    setAll(false)
    open('')
    setSummary(undefined)
    setSelection('')
    show(undefined)
    bump((r) => r + 1)
  }
  function close() {
    focusFile(undefined)
    chooseSession(undefined)
    undoSelection(undefined)
    preserve(undefined)
    preserveStyles(false)
    setFailureId(undefined)
    setModal('')
    setReview(undefined)
    stage(false)
    warn('')
  }
  async function act(action: string, data: unknown = {}) {
    if (busy) return
    setBusy(true)
    warn('')
    try {
      if (action === 'verified') {
        const result = await api<{ picks: Pick[]; review: Review }>(action, data)
        setPicks(result.picks)
        setReview(result.review)
        setFailureId((data as { id: number }).id)
        stage(false)
        setModal('review')
      } else if (action === 'reviewdeleted') {
        const result = await api<{ picks: Pick[]; review: Review; state: State }>(action, data)
        setState(result.state)
        select(result.picks[0].id)
        setTarget(0)
        reset()
        setPicks(result.picks)
        setReview(result.review)
        setModal('review')
      } else if (action === 'review') {
        const selection = data as { picks: Pick[]; kept?: string[] }
        const result = await api<Review>('review', { picks: selection.picks })
        setPicks(selection.picks)
        setReview({ ...result, mode: titles[modal] ? modal : undefined, keptPaths: selection.kept })
        stage(false)
        setModal('review')
      } else if (action === 'stage') {
        detect((await api<{ checks: string[][] }>('stage', { picks, stamp: review?.stamp })).checks)
        stage(true)
      } else if (action === 'backup') {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(
          new Blob([JSON.stringify(await api(action, data), null, 2)], {
            type: 'application/json',
          }),
        )
        a.download = 'repick-recovery.json'
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 1000)
      } else {
        const next = await api<State>(
          action,
          ['start', 'begin', 'checkpoint'].includes(action)
            ? { ...(data as object), scopeId: (modal ? scope : summary)?.scopeId }
            : data,
        )
        setState(next)
        if (
          [
            'checkpoint',
            'background',
            'start',
            'remove',
            'import',
            'begin',
            'end',
            'closeprompt',
          ].includes(action)
        ) {
          overviewMode(
            action === 'end' ||
              action === 'closeprompt' ||
              (['start', 'background'].includes(action) && !versions.length),
          )
          if (action === 'end' || action === 'closeprompt') findVersion('')
          select(next.versions[0]?.id || 0)
          setTarget(0)
          reset()
        }
        if (['apply', 'undo', 'redo', 'undoall'].includes(action)) {
          setPicks([])
          if (action === 'apply' && failureId) dismiss(failureId)
          if (action === 'undo') dismiss(undefined)
          findVersion('')
          reset()
        }
        close()
      }
    } catch (e) {
      if (
        ['apply', 'stage'].includes(action) &&
        /changed|excluded|ignored|unavailable/i.test((e as Error).message)
      )
        setReview((old) => old && { ...old, stale: true })
      if ((e as Error).message.startsWith('Capture scope changed') && !modal) setModal('protect')
      failed(e as Error)
    } finally {
      setBusy(false)
    }
  }
  function pick(key: string, title: string) {
    if (!detail) return
    const exists = picks.some((p) => p.name === name && p.key === key && p.id === id)
    const keep = picks.filter(
      (p) =>
        p.name !== name ||
        (!exists
          ? key !== 'file' && p.key !== 'file' && p.key !== 'rewind'
          : p.key !== key || p.id !== id),
    )
    setPicks(exists ? keep : [...keep, { name, id, key, stamp: detail.stamp, label: title }])
  }
  const selected = (key: string) =>
    picks.some((p) => p.name === name && p.key === key && p.id === id)
  const stacks = new Set<string>()
  const languages: Record<string, string> = {
    py: 'Python',
    js: 'JavaScript',
    mjs: 'JavaScript',
    ts: 'TypeScript',
    tsx: 'TypeScript',
    jsx: 'JavaScript',
    rs: 'Rust',
    go: 'Go',
    swift: 'Swift',
    kt: 'Kotlin',
    dart: 'Dart',
    java: 'Java',
    rb: 'Ruby',
    cs: 'C#',
    php: 'PHP',
    sql: 'SQL',
    c: 'C',
    cpp: 'C++',
    html: 'HTML',
    ipynb: 'Jupyter',
    sh: 'Shell',
    tf: 'Terraform',
    vue: 'Vue',
    svelte: 'Svelte',
  }
  for (const f of summary?.files || []) {
    const lang = languages[f.name.split('.').pop()!.toLowerCase()]
    if (typeof lang === 'string') stacks.add(lang)
  }
  const initialSearch = useRef(false)
  const searchRef = useRef(0)
  useEffect(() => {
    setMatches(undefined)
    setFinding(false)
    searchRef.current++
    if (initialSearch.current && query) {
      initialSearch.current = false
      void searchSource()
    }
  }, [query, latest])
  async function searchSource() {
    if (!query.trim() || finding) return
    if (/^undo (?:the )?(?:last|latest) (?:change|edit)[.!?]?$/i.test(query.trim())) {
      setModal(state?.activePrompt ? 'begin' : 'quick')
      return
    }
    setFinding(true)
    const n = ++searchRef.current
    try {
      const result = await api<NonNullable<typeof matches>>('find', { query })
      if (searchRef.current === n) setMatches(result)
    } catch (e) {
      failed(e as Error)
    } finally {
      if (searchRef.current === n) setFinding(false)
    }
  }
  const visibleVersions = matches
    ? versions.filter((v) => matches.results.some((r) => r.id === v.id))
    : lookup(versions, query)
  const issue = error || state?.notice
  const alertRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (modal && error) alertRef.current?.scrollIntoView({ block: 'nearest' })
  }, [error, modal])
  const alert = issue && (
    <div role="alert" ref={alertRef}>
      {issue}
      {error && (
        <button aria-label="Dismiss" onClick={() => warn('')}>
          <X />
        </button>
      )}
    </div>
  )
  if (!state) return <div className="waiting">{alert || 'Opening Repick…'}</div>
  const studioMode = modal === 'review' ? review?.mode || '' : modal
  const files = summary?.files || []
  const changed = files.filter((f) => f.status !== 'Same')
  const visible = (!changed.length || all || filter ? files : changed).filter((f) =>
    f.name.toLowerCase().includes(filter.toLowerCase()),
  )
  const status = files.find((f) => f.name === name)?.status
  const canPick = !!(
    id &&
    !target &&
    status &&
    status !== 'Same' &&
    detail &&
    selection === context &&
    !/(^|\/)\.(gitignore|repickignore)$/.test(name)
  )
  const result = summary?.from || summary?.to
  const recovery = state.recovery
  const stop = () => act(state.recording ? 'pause' : 'start', { auto })
  const failure = state.failure
  const regression = failure?.regression
  const enabled = summary && selection === context
  const empty = enabled && !versions.length && !files.length
  const home = overview && !!active
  const git = (
    <GitEntry
      key={refresh}
      api={api}
      busy={busy}
      open={() => setModal('git')}
      choose={(oid, deleted) => {
        chooseDeleted(deleted ? [{ name: deleted, oid }] : undefined)
        chooseGit(oid)
        setModal('gitconfirm')
      }}
    />
  )
  const first = !versions.length && !state.recording && !state.background
  function jump(i: number, t = 0) {
    overviewMode(false)
    select(i)
    setTarget(t)
    findVersion('')
    reset()
    close()
  }
  function askRecovery(text: string) {
    initialSearch.current = true
    findVersion(text)
  }
  const finder = (
    <>
      {!!versions.length && (
        <label className="finder timelineSearch">
          <Search />
          <input
            type="search"
            aria-label="Search history"
            aria-description="Press Enter to search saved code, dates or prompt history."
            placeholder="Ask Repick or search history…"
            onKeyDown={(e) => {
              if (e.key === 'Enter') searchSource()
            }}
            value={query}
            onChange={(e) => findVersion(e.target.value)}
          />
        </label>
      )}
      {!query && home && (
        <div className="recipes" aria-label="Recovery ideas">
          {recipes.map(({ label, query }) => (
            <button key={label} onClick={() => askRecovery(query)}>
              {label}
            </button>
          ))}
        </div>
      )}
      {!query && !home && (
        <small className="searchHint">
          Try “undo last 2 prompts except tests” or “last passing”.
        </small>
      )}
      {query.trim() && (
        <button className="searchMore" disabled={finding} onClick={searchSource}>
          {finding
            ? 'Searching…'
            : matches
              ? matches.results.length + ' results' + (matches.limited ? ' · recent only' : '')
              : 'Search saved code ↵'}
        </button>
      )}

      {matches?.undo && (
        <div className="recipes">
          {['tests', 'styles', 'database changes', 'docs']
            .filter((word) => !query.toLowerCase().includes(word))
            .map((word) => (
              <button
                key={word}
                onClick={() =>
                  askRecovery(
                    query.trim().replace(/[?!.]+$/, '') +
                      (matches.undo!.keepStyles || matches.undo!.keep ? ' and ' : ' but keep ') +
                      word,
                  )
                }
              >
                Keep {word}
              </button>
            ))}
        </div>
      )}
      {matches?.part && (
        <button
          className="border undoMatch"
          onClick={() => {
            const next = [matches.part!]
            act('review', { picks: next })
          }}
        >
          Review {matches.part.label} in {matches.part.name}
        </button>
      )}
      {matches?.recovery && (
        <button
          className="border undoMatch"
          onClick={() => {
            setFailureId(matches.recovery)
            setModal('regression')
          }}
        >
          Review changes since tests passed
        </button>
      )}
      {matches?.restore && (
        <button
          className="border undoMatch"
          onClick={() => {
            preserve(matches.restore!.keep)
            setModal('restoreintent')
          }}
        >
          Review matching files from #{matches.restore.id}
        </button>
      )}
      {matches?.undo && (
        <button
          className="border undoMatch"
          onClick={() => {
            undoSelection(matches.undo!.ids || [matches.undo!.id])
            preserve(matches.undo!.keep)
            preserveStyles(matches.undo!.keepStyles)
            setModal('rewind')
          }}
        >
          Preview undo{' '}
          {matches.undo.ids ? matches.undo.ids.length + ' prompts' : '#' + matches.undo.id}
        </button>
      )}
      {matches?.explanation && <p className="noMatch">{matches.explanation}</p>}
      {matches && !matches.explanation && !matches.results.length && (
        <small className="noMatch">Try a file name, “yesterday” or “last passing”.</small>
      )}
      {(!home || query.trim()) && (
        <div className="timeline">
          {visibleVersions.map((v) => (
            <button
              key={v.id}
              className={v.id === id ? 'active' : ''}
              aria-pressed={v.id === id}
              onClick={() => {
                if (home) overviewMode(false)
                const matched = matches?.results.find((r) => r.id === v.id)?.match
                if (id !== v.id || matched) {
                  select(v.id)
                  if (target === v.id) setTarget(0)
                  reset()
                  matchingFile.current = matched
                }
              }}
            >
              {v.passed ? (
                <ShieldCheck className="Added" />
              ) : v.kind === 'prompt' ? (
                <Undo />
              ) : (
                <Icon kind={v.kind} />
              )}
              <div>
                <strong>{v.label}</strong>
                <small>
                  {v.agent ? v.agent + ' · ' : ''}
                  {time(v.created)}
                  {v.kind === 'test' && v.count === 0
                    ? ' · No tests ran'
                    : v.passed
                      ? ' · Passed'
                      : v.regression
                        ? ' · Failed'
                        : v.status
                          ? ' · Failed'
                          : ''}
                  {matches?.results.find((r) => r.id === v.id)?.match &&
                    ' · ' + matches.results.find((r) => r.id === v.id)?.match}
                </small>
              </div>
            </button>
          ))}
        </div>
      )}
    </>
  )
  const actions = (
    <>
      <button
        aria-label={state.recording ? 'Pause' : state.background ? 'Background on' : 'Record'}
        className={'border ' + (state.recording ? 'rec' : '')}
        disabled={busy || (!state.recording && (!enabled || state.background))}
        onClick={() => (state.recording ? stop() : setModal('record'))}
      >
        {state.recording ? <Pause /> : <i />}
        <span className="recordLabel">
          {state.recording ? 'Pause' : state.background ? 'Background on' : 'Record'}
        </span>
      </button>
      <button
        className="solid"
        aria-label="Checkpoint"
        title="Save checkpoint"
        disabled={busy || !enabled}
        onClick={() => setModal('save')}
      >
        <Plus />
        <span>Checkpoint</span>
      </button>
    </>
  )
  return (
    <>
      <header className="top">
        <div className="brand">
          <img src={logo} alt="" />
          <span>Repick</span>
        </div>
        <div className="project">
          <Folder />
          <strong>{state.name}</strong>
          <small>{[...stacks].slice(0, 3).join(' · ')}</small>
        </div>
        <button
          className={'protectionBadge ' + (state.background || state.recording ? 'live' : '')}
          aria-label="Protection settings"
          title="Protection and integrations"
          onClick={() => setModal('protection')}
        >
          <ShieldCheck />
          <span>
            {state.background ? 'Background' : state.recording ? 'Recording' : 'Protection'}
          </span>
        </button>
        <button
          aria-label="Advanced"
          title="Quick actions (Ctrl or ⌘ K)"
          className="quick border"
          onClick={() => setModal('commands')}
        >
          <Command />
          <span>Advanced</span>
        </button>
        <button
          aria-label="Guide"
          title="Commands and integrations"
          onClick={() => setModal('guide')}
        >
          <Terminal />
          <span>Guide</span>
        </button>
        <button
          aria-label={dark ? 'Light mode' : 'Dark mode'}
          onClick={() => {
            localStorage.theme = dark ? 'light' : 'dark'
            theme(!dark)
          }}
        >
          {dark ? <Sun /> : <Moon />}
        </button>
        {!first && actions}
        {state.desktop && (
          <button
            aria-label="Quit Repick"
            title="Stop this dashboard"
            onClick={async () => {
              if (
                !confirm('Stop this dashboard? A separate background recorder will keep running.')
              )
                return
              try {
                await api('quit')
                document.body.textContent = 'Repick closed. You can close this tab.'
              } catch (e) {
                failed(e as Error)
              }
            }}
          >
            <X />
          </button>
        )}
      </header>
      {!modal && alert}
      {!modal && state.backgroundError && !state.recording && !state.background && (
        <button className="updateNotice" onClick={() => setModal('protection')}>
          Recorder stopped · Review settings
        </button>
      )}
      {state.release?.available && (
        <button className="updateNotice" onClick={() => setModal('updates')}>
          Repick {state.release.latest} available <ArrowRight />
        </button>
      )}
      <div className={first ? 'layout first' : home ? 'layout overview' : 'layout'}>
        {!first && !home && (
          <aside>
            <h3>
              <History />
              History <small>{versions.length}</small>
            </h3>
            {finder}
            <div className="foot">
              <span className={state.recording ? 'live' : ''}>
                <i />
                {state.recording
                  ? (state.auto ? 'Auto · ' : 'Recording · ') + state.settings.interval + 's'
                  : state.background
                    ? 'Background active'
                    : 'Recording off'}
              </span>
              <button onClick={() => setModal('scope')}>
                <Files />
                Capture scope
              </button>
            </div>
          </aside>
        )}
        <main key={home ? 'overview' : 'detail'}>
          {home && (
            <section className="welcomeBack">
              <small>
                {state.recording || state.background ? (
                  <>
                    <ShieldCheck className="Added" />
                    Recording
                  </>
                ) : (
                  'Recording off'
                )}{' '}
                · On this device · {versions.length}{' '}
                {versions.length === 1 ? 'snapshot' : 'snapshots'}
              </small>
              <h1>What would you like to recover?</h1>
              {finder}
              {!query.trim() && (
                <div className="homePrimary">
                  <button
                    className="solid"
                    onClick={() => setModal(state.activePrompt ? 'begin' : 'quick')}
                    title="Ctrl + Alt + R"
                  >
                    <Undo2 />
                    {state.activePrompt ? 'Review open prompt' : 'Undo last change'}
                  </button>
                  <button
                    className="border"
                    onClick={() => {
                      focusFile('')
                      setModal('filehistory')
                    }}
                  >
                    <Files />
                    Recover a file
                  </button>
                </div>
              )}
            </section>
          )}
          {!!active && !home && (
            <div className="workspaceTools">
              {versions.length > 0 && (
                <button
                  className="backRecent"
                  onClick={() => {
                    findVersion('')
                    overviewMode(true)
                  }}
                >
                  ← Recent work
                </button>
              )}
              <nav className="modes" aria-label="Workspace">
                <button onClick={() => setModal('history')}>
                  <History />
                  History
                </button>
                <button
                  aria-current="page"
                  onClick={() => {
                    reset()
                    document
                      .querySelector<HTMLSelectElement>('[aria-label="Compare with"]')
                      ?.focus()
                  }}
                >
                  <Layers />
                  Compare
                </button>
                <button onClick={() => setModal('recover')}>
                  <Undo2 />
                  Restore
                </button>
              </nav>
              <div className="shortcuts">
                <button
                  className={state.activePrompt ? 'rec' : ''}
                  onClick={() => setModal('begin')}
                >
                  {state.activePrompt ? 'Finish prompt' : 'Start prompt'}
                </button>
                {versions.some((v) => v.kind === 'prompt') && (
                  <button onClick={() => setModal('rewind')}>
                    <Undo />
                    Undo prompts
                  </button>
                )}
              </div>
            </div>
          )}
          {failure && regression && failure.id !== dismissed && (
            <section className="signal suggestion">
              <button
                className="dismiss"
                aria-label="Dismiss test suggestion"
                onClick={() => dismiss(failure.id)}
              >
                <X />
              </button>
              <strong>Test failed after a passing run</strong>
              <p>
                #{failure.id} · {failure.label} · {time(failure.created)}.{' '}
                {regression.changed !== undefined &&
                  (regression.changed === 1
                    ? 'One file changed'
                    : regression.changed + ' files changed') +
                    ' since #' +
                    regression.passing +
                    '.'}
              </p>
              <div className="shortcuts">
                <button
                  className="solid"
                  onClick={() => {
                    setFailureId(failure.id)
                    setModal('regression')
                  }}
                >
                  Preview recovery
                </button>
                {state.rescued === failure.id && (
                  <button disabled={busy} onClick={() => act('verified', { id: failure.id })}>
                    Review tested fix
                  </button>
                )}
                <button onClick={() => jump(regression.passing, failure.id)}>
                  Compare test runs
                </button>
              </div>
              <details>
                <summary>Find a smaller fix</summary>
                <p>
                  Run <code>repick rescue --</code> followed by the same trusted test command.
                  Repick tries changes in temporary copies with your user permissions. Return here
                  to review a passing fix.
                </p>
              </details>
            </section>
          )}
          {(recovery || state.redo) && (
            <div className="undo" role="status">
              <span>
                {recovery
                  ? (recovery.state === 'Pending' ? 'Interrupted restore' : 'Last restore') +
                    ' · ' +
                    recovery.names.length +
                    (recovery.names.length === 1 ? ' file' : ' files')
                  : 'Restore undone'}
              </span>
              {recovery && (
                <>
                  <button onClick={() => setModal('journal')}>Details</button>
                  <button
                    disabled={busy}
                    onClick={() => {
                      setStack(recovery)
                      setModal('undo')
                    }}
                  >
                    <Undo2 />
                    {recovery.state === 'Pending' ? 'Recover' : 'Undo'}
                  </button>
                </>
              )}
              {state.redo && (
                <button
                  disabled={busy}
                  onClick={() => {
                    setStack(state.redo)
                    setModal('redo')
                  }}
                >
                  Redo
                </button>
              )}
            </div>
          )}
          {home && !query.trim() && (
            <>
              {state.activePrompt && (
                <button className="openPrompt" onClick={() => setModal('begin')}>
                  <Clock3 />
                  <span>
                    {state.activePrompt.title}
                    <small>Open prompt · {state.activePrompt.agent} · Review or close</small>
                  </span>
                  <ChevronRight />
                </button>
              )}
              <Recent
                groups={state.sessions}
                versions={versions}
                compare={jump}
                undo={(s) => {
                  chooseSession(s)
                  setModal('sessionplan')
                }}
                all={() => overviewMode(false)}
              />
              {git}
            </>
          )}
          {home && (
            <div className="homeActions">
              <button
                onClick={() => {
                  focusFile(undefined)
                  setModal('filehistory')
                }}
              >
                File history
              </button>
              <button onClick={() => setModal('begin')}>
                {state.activePrompt ? 'Finish prompt' : 'Start prompt'}
              </button>
              {versions.some((v) => v.kind === 'prompt') && (
                <button onClick={() => setModal('rewind')}>Undo prompts</button>
              )}
              <button onClick={() => setModal('scope')}>Capture scope</button>
              <button onClick={() => setModal('updates')}>Updates</button>
            </div>
          )}
          {!active ? (
            <section className="welcome">
              <div className="heroIcon">
                <History size={31} />
              </div>
              <small className="where">
                <Folder />
                {state.name}
              </small>
              <h1>{empty ? 'No files to save yet' : 'Give your code an undo button'}</h1>
              <p>
                {empty
                  ? 'Save a text file in this folder, then scan again. Check .gitignore and .repickignore if you expected to see files here.'
                  : 'Bring back a file, a function or a single line while keeping the rest of your work.'}
              </p>
              {empty ? (
                <button className="solid" onClick={reset}>
                  <RefreshCw />
                  Scan again
                </button>
              ) : (
                <>
                  <button className="border" disabled={!enabled} onClick={() => setModal('scope')}>
                    <Files />
                    {enabled
                      ? 'Capture scope · ' +
                        files.length +
                        (files.length === 1 ? ' file' : ' files')
                      : 'Scanning files…'}
                    <ChevronRight />
                  </button>
                  <Protect
                    key={summary?.scopeId}
                    api={api}
                    disabled={!enabled || busy}
                    count={files.length}
                    start={() =>
                      files.some((f) => f.review)
                        ? setModal('protect')
                        : act('start', { auto: true })
                    }
                  />
                  <div className="manualSetup">
                    <button
                      aria-label="Checkpoint"
                      disabled={!enabled || busy}
                      onClick={() => setModal('save')}
                    >
                      <Archive />
                      Checkpoint
                    </button>
                    <button disabled={!enabled || busy} onClick={() => setModal('begin')}>
                      <Command />
                      Start prompt
                    </button>
                    <button
                      aria-label="Record"
                      disabled={!enabled || busy}
                      onClick={() => setModal('record')}
                    >
                      <Clock3 />
                      Record
                    </button>
                  </div>
                </>
              )}
              {git}
              <a className="practice" target="_blank" rel="noopener noreferrer" href="/practice/">
                Try a restore with sample code <ArrowRight />
              </a>
              <small>Local history · No account or Git required</small>
            </section>
          ) : home ? null : (
            <>
              <div className="heading">
                <div>
                  <small>
                    <GitBranch />
                    {active.ref} · #{id}
                  </small>
                  <h1>{active.label}</h1>
                </div>
                <ArrowRight />
                <label>
                  <select
                    aria-label="Compare with"
                    value={target}
                    onChange={(e) => {
                      setTarget(+e.target.value)
                      reset()
                    }}
                  >
                    <option value={0}>Working files</option>
                    {versions
                      .filter((v) => v.id !== id)
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {label(v)}
                        </option>
                      ))}
                  </select>
                  <ChevronDown />
                </label>
                <button aria-label="Refresh" title="Refresh working files" onClick={reset}>
                  <RefreshCw />
                </button>
                <button aria-label="Delete version" onClick={() => setModal('delete')}>
                  <Trash2 />
                </button>
              </div>
              {versions.length === 1 &&
                !target &&
                !state.recording &&
                !state.background &&
                enabled &&
                !changed.length && (
                  <div className="summary firstTip">
                    <span>
                      {state.activePrompt
                        ? 'Ask your agent to edit now. Save the files, then choose Finish prompt.'
                        : 'Checkpoint saved. Edit and save a file, then compare it with this version.'}
                    </span>
                    {!state.activePrompt && (
                      <button className="border" onClick={reset}>
                        <RefreshCw />
                        Check for changes
                      </button>
                    )}
                  </div>
                )}
              {active.summary && (
                <div className="summary">
                  <span>
                    {active.kind === 'safety'
                      ? 'Safety checkpoint before this prompt'
                      : 'At capture · ' + active.summary}
                  </span>
                  {active.before && (
                    <button className="border" onClick={() => jump(active.before!, id)}>
                      View prompt diff
                    </button>
                  )}
                  {active.kind === 'test' && (
                    <b>
                      {active.count === 0
                        ? 'No tests ran'
                        : active.passed
                          ? 'Passed'
                          : active.status === 0
                            ? 'Files changed during test'
                            : 'Failed'}
                    </b>
                  )}
                </div>
              )}
              {active.kind === 'experiment' && active.ms !== undefined && (
                <div className="signal">
                  <strong>
                    {active.agent} · {(active.ms / 1000).toFixed(1)} s ·{' '}
                    {active.exit
                      ? 'Agent failed'
                      : active.testExit === undefined
                        ? 'Untested'
                        : active.testExit
                          ? 'Tests failed'
                          : 'Tests passed'}
                    {active.usd !== undefined ? ' · Est. $' + active.usd : ''}
                  </strong>
                  <div className="shortcuts">
                    {versions
                      .filter(
                        (v) => v.base === active.base && v.id !== id && v.kind === 'experiment',
                      )
                      .map((v) => (
                        <button key={v.id} onClick={() => jump(id, v.id)}>
                          Compare with {v.label}
                        </button>
                      ))}
                  </div>
                </div>
              )}
              {result && (
                <details open className="results">
                  <summary>
                    <Terminal />
                    Results
                  </summary>
                  <Output
                    a={summary?.from}
                    b={summary?.to}
                    from={label(active)}
                    to={other ? label(other) : 'Working files'}
                  />
                </details>
              )}
              <div className="panel">
                <section className="explorer">
                  <button className="count" disabled={!changed.length} onClick={() => setAll(!all)}>
                    {changed.length && !all ? changed.length + ' changed' : files.length + ' files'}
                    {changed.length > 0 && <small>{all ? 'Changed' : 'Show all'}</small>}
                  </button>
                  <label>
                    <Search />
                    <input
                      aria-label="Find file"
                      placeholder="Find file"
                      value={filter}
                      onChange={(e) => search(e.target.value)}
                    />
                  </label>
                  <div className="filelist">
                    {visible.map((f) => (
                      <button
                        className={f.name === name ? 'active' : ''}
                        key={f.name}
                        title={f.name}
                        onClick={() => {
                          if (f.name !== name) show(undefined)
                          open(f.name)
                          view('Changes')
                        }}
                      >
                        <FileCode2 />
                        <span dir="rtl">
                          <bdi>{f.name}</bdi>
                        </span>
                        {picks.some((p) => p.name === f.name) ? (
                          <Check />
                        ) : f.status !== 'Same' ? (
                          <small className={f.status}>{f.status[0]}</small>
                        ) : null}
                      </button>
                    ))}
                  </div>
                </section>
                <section className="viewer">
                  {!name ? (
                    <p>
                      {enabled
                        ? 'No eligible files yet. Add a text file and refresh.'
                        : 'Comparing…'}
                    </p>
                  ) : (
                    <>
                      <h3>
                        <CodeXml />
                        <span>{name}</span>
                        <button
                          className="fileVersions"
                          onClick={() => {
                            focusFile(name)
                            setModal('filehistory')
                          }}
                        >
                          File history
                        </button>
                      </h3>
                      <small className="direction">
                        #{id} → {target ? '#' + target : 'Working files'} · {status}
                      </small>
                      <nav>
                        {['Changes', 'Split', 'Saved', target ? 'Compared' : 'Working'].map((t) => (
                          <button
                            className={tab === t ? 'active' : ''}
                            key={t}
                            onClick={() => view(t)}
                          >
                            {t}
                          </button>
                        ))}
                      </nav>
                      {detail && (
                        <>
                          {canPick && (
                            <div className="actions">
                              <button
                                className={selected('file') ? 'solid' : 'border'}
                                onClick={() => pick('file', 'Whole file')}
                              >
                                {selected('file') ? <Check /> : <Plus />}
                                {!detail.old ? 'Pick deletion' : 'Pick file'}
                              </button>
                              {!!detail.choices.length && (
                                <button className="border" onClick={() => setModal('choose')}>
                                  <Layers />
                                  Pick parts
                                </button>
                              )}
                            </div>
                          )}
                          {tab === 'Split' ? (
                            <div className="pair">
                              <section>
                                <strong>Saved</strong>
                                <SourceView file={detail.old} />
                              </section>
                              <section>
                                <strong>{target ? 'Compared' : 'Working'}</strong>
                                <SourceView file={detail.now} />
                              </section>
                            </div>
                          ) : tab === 'Changes' ? (
                            detail.diff ? (
                              <Diff text={detail.diff} />
                            ) : (
                              <p>
                                {status === 'Same'
                                  ? 'No changes here. Save an edit, then refresh or start recording.'
                                  : 'File created, removed or permissions changed. Inspect both versions.'}
                              </p>
                            )
                          ) : (
                            <SourceView file={tab === 'Saved' ? detail.old : detail.now} />
                          )}
                        </>
                      )}
                    </>
                  )}
                </section>
              </div>
            </>
          )}
        </main>
      </div>
      {!!picks.length && (
        <footer>
          <button onClick={() => setModal('basket')}>
            <Layers />
            {picks.length} selected
          </button>
          <button className="solid" disabled={busy} onClick={() => act('review', { picks })}>
            Review picks
            <ArrowRight />
          </button>
        </footer>
      )}
      {modal && (
        <Dialog
          title={
            {
              begin: state.activePrompt ? 'Review open prompt' : 'Start a prompt',
              protection: 'Protection and integrations',
              updates: 'Updates',
              filehistory: 'File history',
              save: 'New checkpoint',
              record: 'Start recording',
              protect: 'Review before recording',
              scope: 'Capture scope',
              guide: 'Quick guide',
              basket: 'Selected changes',
              choose: 'Pick parts',
              review: 'Review restore',
              undo:
                stack?.state === 'Pending' ? 'Finish interrupted recovery' : 'Undo last restore',
              redo: 'Redo restore',
              undoall: 'Return to the starting point',
              journal: 'Restore history',
              gitconfirm: missingFiles
                ? missingFiles.length === 1
                  ? 'Recover deleted file'
                  : 'Recover missing files'
                : 'Compare with Git',
              delete: 'Delete version',
            }[modal] ||
            titles[modal] ||
            'Repick'
          }
          busy={busy}
          close={close}
        >
          {alert}
          {(['save', 'record', 'protect', 'scope'].includes(modal) ||
            (modal === 'begin' && !state.activePrompt)) &&
            (scope ? (
              <CaptureScope
                key={modal}
                scope={scope}
                expanded={modal === 'scope' || modal === 'protect'}
                rescan={() => {
                  warn('')
                  scanAgain((i) => i + 1)
                }}
                scanning={scanning}
              />
            ) : scanning ? (
              <p>Checking files…</p>
            ) : (
              <button
                className="border"
                onClick={() => {
                  warn('')
                  scanAgain((i) => i + 1)
                }}
              >
                Retry scan
              </button>
            ))}
          {modal === 'filehistory' && (
            <FileHistory
              api={api}
              initial={filePath}
              recover={(files) => {
                if (files.some((f) => f.oid) || picks.length) {
                  chooseDeleted(files)
                  setModal('gitconfirm')
                } else act('reviewdeleted', { files })
              }}
              filter={filePath === undefined ? query : ''}
              busy={busy}
              hasPicks={!!picks.length}
              compare={(id, name) => {
                jump(id)
                matchingFile.current = name
              }}
              review={(next) => {
                act('review', { picks: next })
              }}
            />
          )}
          {modal === 'protection' && (
            <Protection
              api={api}
              act={act}
              busy={busy}
              recording={state.recording}
              background={state.background}
              scope={() => setModal('scope')}
            />
          )}
          {titles[studioMode] && (
            <div hidden={modal === 'review'}>
              <Studio
                key={studioMode}
                undoIds={undoIds}
                sessionPlan={session}
                intent={matches?.restore}
                keepStyles={keepStyles}
                keep={keep}
                failureId={failureId}
                mode={studioMode}
                versions={versions}
                id={id}
                settings={state.settings}
                activePrompt={state.activePrompt}
                setMode={setModal}
                busy={
                  busy ||
                  (modal === 'begin' && !state.activePrompt && (scanning || !scope?.files.length))
                }
                api={api}
                jump={jump}
                warn={warn}
                act={act}
                review={(next, kept) => act('review', { picks: next, kept })}
              />
            </div>
          )}
          {['save', 'record', 'protect', 'scope'].includes(modal) && (
            <>
              {modal === 'scope' && (
                <button className="option" onClick={() => setModal('preferences')}>
                  <ShieldCheck />
                  Storage and privacy
                  <ChevronRight />
                </button>
              )}
              {modal === 'save' && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    act('checkpoint', { label: new FormData(e.currentTarget).get('label') })
                  }}
                >
                  <input
                    name="label"
                    aria-label="Checkpoint name"
                    autoFocus
                    maxLength={100}
                    placeholder="Before refactor"
                  />
                  <button disabled={busy || scanning || !scope?.files.length} className="solid">
                    Save checkpoint
                  </button>
                </form>
              )}
              {(modal === 'record' || modal === 'protect') && (
                <>
                  <p>
                    Capture changes every {state.settings.interval}s until paused or the server
                    stops. New eligible files are included automatically.
                  </p>
                  <label className="resume">
                    <input
                      type="checkbox"
                      checked={auto}
                      onChange={(e) => resume(e.target.checked)}
                    />
                    <span>
                      Resume when I reopen Repick here
                      <small>Only in this project. Pause turns this off.</small>
                    </span>
                  </label>
                  <button
                    className="solid"
                    disabled={busy || scanning || !scope?.files.length}
                    onClick={stop}
                  >
                    Start recording
                  </button>
                </>
              )}
            </>
          )}
          {modal === 'updates' && (
            <Updates
              api={api}
              installed={state.installed}
              auto={state.autoUpdates}
              release={state.release}
            />
          )}
          {modal === 'guide' && (
            <>
              <p>
                Press Ctrl+Alt+R to review the last change. For missing files, choose Recover a
                file. To protect new work, save a checkpoint or start recording. Open Recent work
                and choose Undo session to select files or functions. Review the diff before
                applying. Undo and Redo stay available while the files match.
              </p>
              <p>
                Press Enter in history search to look through saved code. Try “login yesterday”,
                “last passing” or “undo last prompt but keep styling”. The latter leaves stylesheet
                files unchecked. Review inline styles yourself.
              </p>
              <h3>
                <Monitor />
                From another terminal in this folder
              </h3>
              <p>
                Use the same Repick build as this dashboard. Replace <code>repick</code> below with
                the command you used to start it. Run only trusted commands. Each result includes a
                checkpoint of the files before the run. Outputs may contain sensitive data.
              </p>
              <pre>
                {[
                  'checkpoint "Before refactor"',
                  'verify',
                  'test -- npm test',
                  'run -- python main.py',
                  'probe http://localhost:3000/health',
                  'image screen.png',
                  'mcp',
                ]
                  .map((s) => 'repick ' + s)
                  .join('\n')}
              </pre>
              <p>
                Use the npm CLI with --web for visual history. Use mcp with a trusted agent client.
                Choose another saved version in the comparison menu to see two results together.
              </p>
            </>
          )}
          {modal === 'delete' && active && (
            <>
              <p>
                Delete {label(active)} from local history? This cannot be undone. Working files stay
                unchanged.
              </p>
              <button
                className="danger"
                disabled={busy}
                onClick={() => {
                  setPicks(picks.filter((p) => p.id !== id))
                  act('remove', { id })
                }}
              >
                Delete permanently
              </button>
            </>
          )}
          {modal === 'gitconfirm' && (
            <>
              {missingFiles && (
                <>
                  <p>
                    Review the copies below.{' '}
                    {picks.length > 0 && 'This replaces your current selection.'} Nothing is written
                    to your project until you apply the restore.
                  </p>
                  <pre>
                    {missingFiles
                      .map(
                        (f) =>
                          f.name +
                          ' · ' +
                          (f.id
                            ? 'Checkpoint #' + f.id
                            : f.oid === 'index'
                              ? 'Git index'
                              : 'Commit ' + f.oid?.slice(0, 8)),
                      )
                      .join('\n')}
                  </pre>
                </>
              )}
              {(!missingFiles || missingFiles.some((f) => f.oid)) && (
                <>
                  <p>
                    Save a local comparison using{' '}
                    {missingFiles
                      ? 'the selected Git copies'
                      : gitRef === 'index'
                        ? 'the Git index'
                        : 'commit ' + gitRef.slice(0, 8)}{' '}
                    and eligible working files, including untracked text. Current exclusions apply.
                    Your branch and Git index stay unchanged.
                  </p>
                  <button className="border" onClick={() => setModal('scope')}>
                    Capture scope
                  </button>
                </>
              )}
              <button
                className="solid"
                disabled={busy}
                onClick={() =>
                  missingFiles
                    ? act('reviewdeleted', { files: missingFiles })
                    : act('import', { oid: gitRef })
                }
              >
                {missingFiles
                  ? missingFiles.some((f) => f.oid)
                    ? 'Save and review'
                    : 'Review restore'
                  : 'Save comparison'}
              </button>
            </>
          )}
          {modal === 'journal' && recovery && (
            <>
              <p>
                {recovery.depth} undoable · {state.redo?.depth || 0} redoable. Repick retains up to
                20 restores within a 64 MiB budget. New restores clear redo history.
              </p>
              <pre>{recovery.names.join('\n')}</pre>
              <button className="border" onClick={() => act('backup', { id: recovery.id })}>
                Download last backup
              </button>
              {recovery.state === 'Applied' && <AppliedReport key={recovery.id} id={recovery.id} />}
              {recovery.depth > 1 && (
                <button
                  className="option"
                  onClick={async () => {
                    try {
                      const names = await api<string[]>('restorepaths', {
                        id: recovery.id,
                        depth: recovery.depth,
                      })
                      setStack({ ...recovery, names })
                      setModal('undoall')
                    } catch (e) {
                      failed(e as Error)
                    }
                  }}
                >
                  Undo all {recovery.depth} restores
                </button>
              )}
            </>
          )}
          {modal === 'undoall' && stack && (
            <>
              <p>
                Reverse the {stack.depth} retained restores, newest first. Edits made between
                restores can block recovery. Each completed step can be redone.
              </p>
              <pre>{stack.names.join('\n')}</pre>
              <button
                className="solid"
                disabled={busy}
                onClick={() => act('undoall', { id: stack.id, depth: stack.depth })}
              >
                Confirm undo all
              </button>
            </>
          )}
          {modal === 'redo' && stack && (
            <>
              <p>Reapply the last undone restore. New edits block redo.</p>
              <pre>{stack.names.join('\n')}</pre>
              <button
                className="solid"
                disabled={busy}
                onClick={() => act('redo', { id: stack.id })}
              >
                Confirm redo
              </button>
            </>
          )}
          {modal === 'undo' && stack && (
            <>
              <p>
                {stack.action === 'redo'
                  ? 'Finish the interrupted redo.'
                  : 'Return these files to their state before the last restore.'}{' '}
                New edits block recovery.
              </p>
              <pre>{stack.names.join('\n')}</pre>
              <button
                className="solid"
                disabled={busy}
                onClick={() => act('undo', { id: stack.id })}
              >
                {stack.state === 'Pending' ? 'Finish recovery' : 'Confirm undo'}
              </button>
            </>
          )}
          {modal === 'choose' && detail && (
            <>
              <p>
                Choose functions, cells or individual changed regions from #{id}. Overlapping picks
                must be resolved before applying.
              </p>
              {detail.choices.map((c) => (
                <button
                  key={c.key}
                  className="option"
                  aria-pressed={selected(c.key)}
                  onClick={() => pick(c.key, c.label)}
                >
                  {selected(c.key) ? <Check /> : <Plus />}
                  {c.label}
                  <small>Working line {c.line}</small>
                </button>
              ))}
              <button className="solid" onClick={close}>
                Done
              </button>
            </>
          )}
          {modal === 'basket' && (
            <>
              {picks.map((p, i) => (
                <button
                  className="option"
                  key={i}
                  onClick={() => setPicks(picks.filter((q) => p !== q))}
                >
                  #{p.id} · {p.name} · {p.label}
                  <X />
                </button>
              ))}
              {!!picks.length && (
                <button className="solid" disabled={busy} onClick={() => act('review', { picks })}>
                  Review selection
                </button>
              )}
              <button
                className="border"
                onClick={() => {
                  setPicks([])
                  close()
                }}
              >
                Clear selection
              </button>
            </>
          )}
          {modal === 'review' && review && (
            <>
              <p>
                <strong>
                  {review.changes.length} {review.changes.length === 1 ? 'file' : 'files'} affected
                  · {review.kept} {review.kept === 1 ? 'other file' : 'other files'} unchanged
                </strong>
                <br />
                Repick saves an undo copy before writing.
              </p>
              <RestoreSummary review={review} />
              {!!review.keptPaths?.length &&
                (review.keptPaths.length < 4 ? (
                  <p className="kept">
                    Keeping <code>{review.keptPaths.join(', ')}</code>
                  </p>
                ) : (
                  <details>
                    <summary>Keeping {review.keptPaths.length} files</summary>
                    <pre>{review.keptPaths.join('\n')}</pre>
                  </details>
                ))}
              {review.warnings.map((msg) => (
                <p key={msg} className="danger">
                  {msg}
                </p>
              ))}
              <details>
                <summary>Run checks before applying</summary>
                <p>
                  Prepare a private copy of eligible files with this proposal. Run a trusted test in
                  a terminal in your project. The copy has no installed dependencies. This is not a
                  security sandbox.
                </p>
                <button
                  disabled={busy || review.stale}
                  className="border"
                  onClick={() => act('stage')}
                >
                  Prepare check
                </button>
                {staged && (
                  <>
                    {checks.length ? (
                      <>
                        <p>
                          Detected {checks.map((c) => c.join(' ')).join(', ')}. Run this only if you
                          trust the project and its tests.
                        </p>
                        <pre>repick validate --auto</pre>
                      </>
                    ) : (
                      <>
                        <p>Choose a trusted command for your project. For example</p>
                        <pre>repick validate -- python -m unittest</pre>
                      </>
                    )}
                    <p>Results update here automatically. Keep this review open.</p>
                  </>
                )}
              </details>
              {review.changes.map((c) => (
                <section key={c.name}>
                  <h3>
                    {!c.after ? 'Delete' : !c.before ? 'Create' : 'Update'} {c.name}
                  </h3>
                  <small>
                    {c.before?.mode !== c.after?.mode &&
                      (c.before?.mode.toString(8) || 'Absent') +
                        ' → ' +
                        (c.after?.mode.toString(8) || 'Absent') +
                        ' · '}
                    {picks
                      .filter((p) => p.name === c.name)
                      .map((p) => p.label)
                      .join(', ')}
                  </small>
                  <Diff text={c.diff} />
                  <details>
                    <summary>Full contents</summary>
                    <h3>Current</h3>
                    <SourceView file={c.before} />
                    <h3>After restore</h3>
                    <SourceView file={c.after} />
                  </details>
                </section>
              ))}
              <Report changes={review.changes} kept={review.kept} />
              {review.stale && (
                <p className="caution">
                  The project changed. Reopen the comparison before applying this restore.
                </p>
              )}
              <div className="actions planActions">
                {review.stale ? (
                  <button
                    onClick={() => {
                      const pick = picks[0]
                      const source = versions.find((v) => v.id === pick.id)
                      setPicks([])
                      jump(source?.before ?? source?.id ?? versions[0]?.id ?? 0)
                      matchingFile.current = pick.name
                    }}
                  >
                    Compare again
                  </button>
                ) : (
                  <button
                    disabled={busy}
                    onClick={() => {
                      warn('')
                      setModal(review.mode || 'basket')
                      setReview(undefined)
                      stage(false)
                    }}
                  >
                    <Undo2 />
                    Edit selection
                  </button>
                )}
                <button
                  className="solid"
                  disabled={busy || !!review.validation?.status || !!review.stale}
                  onClick={() => act('apply', { picks, stamp: review.stamp })}
                >
                  Apply restore
                </button>
              </div>
            </>
          )}
        </Dialog>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
