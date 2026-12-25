import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Download,
  GitBranch,
  LoaderCircle,
  Monitor,
  Plus,
  RotateCcw,
  Smartphone,
  Undo2,
  X,
} from 'lucide-react'
import {
  checks,
  download,
  request,
  verified,
  version,
  type NodeInfo,
  type Preview,
  type Session,
  type State,
} from './api'
import './cherry.css'

type Variants = {
  nodes: NodeInfo[]
  variants: Record<string, string>[]
  css: string
  baseline: string
}
type Props = {
  settings: Session
  data: State
  width: number
  setWidth: (w: number) => void
  onChange: (state: State) => void
  onApply: () => void
}
type Choices = Record<string, number>

// Populate the three interactive canvases from one live route. Only styling changes.
// Review renders the actual proposed modules in separate browser contexts.
function Canvas({
  route,
  width,
  height,
  label,
  styles,
  css,
  highlight,
}: {
  route: string
  width: number
  height: number
  label: string
  styles: Record<string, string>
  css: string
  highlight: string
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const holder = useRef<HTMLDivElement>(null)
  const [scale, zoom] = useState(0)
  const [ready, load] = useState(0)
  const serialized = JSON.stringify(styles)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      zoom(Math.min(entry.contentRect.width / width, entry.contentRect.height / height)),
    )
    observer.observe(holder.current!)
    return () => observer.disconnect()
  }, [width, height])
  useEffect(() => {
    const win = frame.current?.contentWindow
    if (!win || !ready) return
    const doc = win.document
    const style = doc.createElement('style')
    style.textContent =
      css +
      (highlight
        ? ' [data-rw="' + highlight + '"]{outline:3px solid #ff6743!important;outline-offset:3px}'
        : '')
    doc.head.appendChild(style)
    function apply() {
      doc.querySelectorAll<HTMLElement>('[data-rw]').forEach((el) => {
        const cls = styles[el.dataset.rw!]
        if (cls && el.className !== cls) el.className = cls
      })
    }
    const observer = new MutationObserver(apply)
    observer.observe(doc.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class'],
    })
    apply()
    function scroll() {
      document.querySelectorAll<HTMLIFrameElement>('.candidate iframe').forEach((other) => {
        if (other.contentWindow !== win) other.contentWindow?.scrollTo(0, win!.scrollY)
      })
    }
    win.addEventListener('scroll', scroll)
    return () => {
      observer.disconnect()
      style.remove()
      win.removeEventListener('scroll', scroll)
    }
  }, [ready, css, serialized, highlight])
  return (
    <div className="candidate" ref={holder} style={{ aspectRatio: width + '/' + height }}>
      <div style={{ width: width * scale, height: height * scale }}>
        <iframe
          ref={frame}
          title={label}
          width={width}
          height={height}
          style={{ transform: 'scale(' + scale + ')' }}
          src={route}
          onLoad={() => load((x) => x + 1)}
        />
      </div>
    </div>
  )
}

function SnapshotCanvas({
  label,
  picks,
  baseline,
  width,
  height,
  highlight,
}: {
  label: string
  picks: { key: string; id: number }[]
  baseline: string
  width: number
  height: number
  highlight: string
}) {
  const [result, show] = useState<{ image: string; items: import('./Frame').Item[] }>()
  const [error, warn] = useState('')
  useEffect(() => {
    let live = true
    show(undefined)
    warn('')
    const timer = setTimeout(
      () =>
        request('candidate', { width, baseline, picks })
          .then((v) => {
            if (live) show(v)
          })
          .catch((e) => {
            if (live) warn(e.message)
          }),
      250,
    )
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [width, baseline, JSON.stringify(picks)])
  const item = result?.items.find((i) => i.key === highlight)
  return (
    <div
      className="proof snapshotCandidate"
      style={{ aspectRatio: width + '/' + height }}
      onScroll={(e) => {
        document.querySelectorAll<HTMLElement>('.snapshotCandidate').forEach((other) => {
          if (other !== e.currentTarget) other.scrollTop = e.currentTarget.scrollTop
        })
      }}
    >
      {result ? (
        <>
          <img src={result.image} alt={label} />
          {item && (
            <div
              className="outline"
              style={{
                left: (item.x / width) * 100 + '%',
                top: (item.y / height) * 100 + '%',
                width: (item.width / width) * 100 + '%',
                height: (item.height / height) * 100 + '%',
              }}
            />
          )}
        </>
      ) : (
        <span>{error || 'Rendering…'}</span>
      )}
    </div>
  )
}

export function Cherry({ settings, data, width, setWidth, onChange, onApply }: Props) {
  const versions = data.versions.filter((v) => v.width === width)
  const ids = versions.map((v) => v.id)
  const [pair, choose] = useState<number[]>([])
  const [model, modelSet] = useState<Variants>()
  const [history, save] = useState<Choices[]>([{}])
  const [highlight, focus] = useState('')
  const [busy, wait] = useState('')
  const [error, warn] = useState('')
  const [review, show] = useState<Preview>()
  const [accepted, accept] = useState(false)
  const [view, resize] = useState(0)
  const [branches, showImport] = useState<string[]>()
  const [blind, hide] = useState(false)
  const modal = useRef<HTMLDialogElement>(null)
  const height = settings.sizes.find((s) => s[0] === width)![1]
  const choices = history.at(-1)!
  const count = Object.keys(choices).length
  const api = (action: string, body: object = {}) => request(action, { width, ...body })
  const current = Object.fromEntries((model?.nodes || []).map((n) => [n.key, n.classes!]))
  const option = (key: string, id: number) =>
    model?.variants[pair.indexOf(id)]?.[key] || current[key]
  const result = Object.fromEntries(Object.keys(current).map((k) => [k, option(k, choices[k])]))
  const frame = review && [review, ...review.frames][view]
  const repeated = review?.changes.some((c) => c.count > 1)
  function reset() {
    save([{}])
    warn('')
    focus('')
  }
  function cancel() {
    if (review) void api('cancel', { plan: review.plan }).catch(() => {})
    show(undefined)
    accept(false)
    resize(0)
  }
  useEffect(() => {
    if (versions.length < 2) {
      choose([])
      modelSet(undefined)
      return
    }
    if (pair.length === 2 && pair.every((id) => ids.includes(id))) return
    choose(settings.demo && ids.includes(3) && ids.includes(6) ? [3, 6] : ids.slice(-2))
  }, [ids.join(), width])
  useEffect(() => {
    let valid = true
    reset()
    modelSet(undefined)
    if (pair.length === 2)
      api('variants', { ids: pair })
        .then((v) => {
          if (valid) modelSet(v)
        })
        .catch((e) => {
          if (valid) warn(e.message)
        })
    return () => {
      valid = false
    }
  }, [pair, width])
  useEffect(() => {
    if (branches) modal.current?.showModal()
    else modal.current?.close()
  }, [branches])
  function pick(key: string, id: number) {
    const next = { ...choices }
    if (!id || next[key] === id) delete next[key]
    else next[key] = id
    save([...history, next])
    warn('')
  }
  async function task(label: string, fn: () => Promise<void>) {
    if (busy) return
    wait(label)
    warn('')
    try {
      await fn()
    } catch (e) {
      warn((e as Error).message)
    } finally {
      wait('')
    }
  }
  function sourceDialog() {
    void task('Finding branches…', async () => showImport(await api('branches')))
  }
  function create(action: string, body: object) {
    showImport(undefined)
    void task('Rendering alternatives…', async () => {
      const created = await api(action, body)
      const next = await api('state')
      onChange(next)
      const candidates = [...created.ids, ...ids.slice().reverse()].slice(0, 2)
      if (candidates.length === 2) choose(candidates)
      if (created.failed)
        warn(
          created.failed +
            ' alternative(s) failed. Check the generator and its returned class names.',
        )
    })
  }
  function validate() {
    task('Checking both sizes…', async () => {
      const picks = Object.entries(choices).map(([key, id]) => ({ key, id }))
      const p = await api('preview', { baseline: model?.baseline, picks })
      show(p)
      resize(0)
      hide(false)
    })
  }
  function apply() {
    if (review)
      task('Applying…', async () => {
        onChange(await api('apply', { plan: review.plan, all: !!repeated, unverified: accepted }))
        onApply()
      })
  }
  return (
    <section className="cherry">
      <div className="cherryBar">
        {review ? (
          <>
            <button onClick={cancel} disabled={!!busy}>
              <ArrowLeft />
              Back to picks
            </button>
            <b>Review changes</b>
          </>
        ) : (
          <>
            <strong>Mix styles</strong>
            <button onClick={sourceDialog} disabled={!!busy}>
              <Plus />
              Add source
            </button>
            <label className="blind">
              <input
                type="checkbox"
                checked={blind}
                onChange={(e) => {
                  if (e.target.checked && Math.random() < 0.5 && !count) choose([...pair].reverse())
                  hide(e.target.checked)
                }}
              />
              Blind comparison
            </label>
          </>
        )}
        <div className="push" />
        {review ? (
          <>
            <button onClick={() => download('repick.patch', review.patch)}>
              <Download />
              Patch
            </button>
            <button
              onClick={() =>
                download(
                  'repick-styles.json',
                  JSON.stringify(
                    Object.fromEntries(
                      review.changes.map((c) => [
                        c.file + '#' + c.slot,
                        c.kind && c.kind !== 'class'
                          ? { style: c.after, version: c.id }
                          : { classes: c.after.split(/\s+/), version: c.id },
                      ]),
                    ),
                    null,
                    2,
                  ),
                )
              }
            >
              <Download />
              Styles
            </button>
            <button
              className="primary"
              disabled={!!busy || (!verified(review) && !accepted)}
              onClick={apply}
            >
              {repeated ? 'Apply to all instances' : 'Apply changes'}
            </button>
          </>
        ) : (
          <>
            <label className="viewport">
              {width === 390 ? <Smartphone /> : <Monitor />}
              <select
                aria-label="Cherry viewport"
                value={width}
                disabled={!!busy}
                onChange={(e) => {
                  choose([])
                  setWidth(+e.target.value)
                }}
              >
                {settings.sizes.map(([w, h]) => (
                  <option key={w} value={w}>
                    {w} × {h}
                  </option>
                ))}
              </select>
            </label>
            <button
              title="Undo last pick"
              disabled={!!busy || history.length < 2}
              onClick={() => save(history.slice(0, -1))}
            >
              <Undo2 />
            </button>
            <button title="Reset picks" disabled={!!busy || !count} onClick={reset}>
              <RotateCcw />
            </button>
            <button className="primary" disabled={!!busy || !count} onClick={validate}>
              Review{count ? ' (' + count + ')' : ''}
              <ArrowRight />
            </button>
          </>
        )}
      </div>
      {error && (
        <div className="warning" role="alert">
          {error}
          <button title="Dismiss" onClick={() => warn('')}>
            <X />
          </button>
        </div>
      )}
      {busy && (
        <div className="progress" role="status">
          <LoaderCircle className="spin" />
          {busy}
        </div>
      )}
      {review && frame ? (
        <div className="review">
          <div className="checks">
            <span>{checks(review)}</span>
            {!verified(review) && (
              <label>
                <input
                  type="checkbox"
                  checked={accepted}
                  onChange={(e) => accept(e.target.checked)}
                />
                Accept unverified checks
              </label>
            )}
            {[review, ...review.frames].map((f, i) => (
              <button
                key={f.width}
                className={i === view ? 'selected' : ''}
                onClick={() => resize(i)}
              >
                {f.width}px
              </button>
            ))}
          </div>
          <div className="visuals">
            {[frame.before, frame.image].map((image, i) => (
              <div key={i}>
                <b>{i ? 'Proposed' : 'Current'}</b>
                <div
                  className="proof"
                  onScroll={(e) => {
                    const nodes = e.currentTarget.closest('.visuals')!.querySelectorAll('.proof')
                    nodes[1 - i].scrollTop = e.currentTarget.scrollTop
                  }}
                >
                  <img src={image} alt={i ? 'Proposed appearance' : 'Current appearance'} />
                </div>
              </div>
            ))}
          </div>
          <section className="patches">
            {review.changes.map((c) => (
              <div key={c.key}>
                <strong>
                  {c.slot} · {version(c.id)} · {c.file}:{c.line} · {c.count}{' '}
                  {c.count === 1 ? 'instance' : 'instances'}
                </strong>
                <code>− {c.before}</code>
                <code>+ {c.after}</code>
              </div>
            ))}
          </section>
        </div>
      ) : !model ? (
        <div className="empty">
          {versions.length < 2 ? (
            <>
              <h2>Start with two versions</h2>
              <p>
                Record two snapshots at this size in Rewind, or import styles from a local branch.
              </p>
              <button onClick={sourceDialog}>
                <GitBranch />
                Add source
              </button>
            </>
          ) : (
            !error && <LoaderCircle className="spin" />
          )}
        </div>
      ) : (
        <>
          <div className="canvasRow">
            {[0, 1, 2].map((i) => (
              <div key={i} className="pane">
                <div className="paneTitle">
                  {i === 2 ? (
                    <>
                      <b>Result</b>
                      <small>{count ? count + ' selected' : 'Current styles'}</small>
                    </>
                  ) : (
                    <>
                      <b>{i ? 'B' : 'A'}</b>
                      {!blind && (
                        <label>
                          <select
                            aria-label={'Source ' + (i ? 'B' : 'A')}
                            value={pair[i]}
                            disabled={!!busy}
                            onChange={(e) => {
                              const next = [...pair]
                              next[i] = +e.target.value
                              choose(next)
                            }}
                          >
                            {versions.map((v) => (
                              <option key={v.id} value={v.id} disabled={v.id === pair[1 - i]}>
                                {version(v.id)} {v.name}
                              </option>
                            ))}
                          </select>
                          <ChevronDown size={14} />
                        </label>
                      )}
                    </>
                  )}
                </div>
                {settings.web ? (
                  <SnapshotCanvas
                    label={['Source A preview', 'Source B preview', 'Combined preview'][i]}
                    width={width}
                    height={height}
                    highlight={highlight}
                    baseline={model.baseline}
                    picks={model.nodes.flatMap((n) => {
                      const id = i === 2 ? choices[n.key] : pair[i]
                      const val = option(n.key, id)
                      return id && val && val !== n.classes ? [{ key: n.key, id }] : []
                    })}
                  />
                ) : (
                  <Canvas
                    route={settings.route}
                    label={['Source A preview', 'Source B preview', 'Combined preview'][i]}
                    width={width}
                    height={height}
                    styles={i === 2 ? result : { ...current, ...model.variants[i] }}
                    css={model.css}
                    highlight={highlight}
                  />
                )}
              </div>
            ))}
          </div>
          <section className="tray">
            <div className="trayTitle">
              <strong>Choose styles</strong>
              <small>Pick A or B for each part. Keep the rest as it is.</small>
            </div>
            {!model.nodes.length && (
              <p>
                Add data-rewind-id to an element with a static class, then record both versions.
              </p>
            )}
            {model.nodes.map((n) => (
              <div
                key={n.key}
                className="slot"
                onMouseEnter={() => focus(n.key)}
                onMouseLeave={() => focus('')}
              >
                <span title={n.file + ':' + n.line}>{n.slot}</span>
                <div className="options">
                  {pair.map((id, i) => {
                    const val = model.variants[i][n.key]
                    const same = val === n.classes
                    const label = i ? 'B' : 'A'
                    return (
                      <button
                        key={id}
                        disabled={!val || same || !!busy}
                        aria-label={n.slot + ' from ' + label}
                        aria-pressed={choices[n.key] === id}
                        title={same ? 'Already current' : val || 'Unavailable'}
                        onClick={() => pick(n.key, id)}
                      >
                        {label} {choices[n.key] === id && <Check size={14} />}
                      </button>
                    )
                  })}
                </div>
                <small>
                  {choices[n.key] ? (blind ? 'Picked' : version(choices[n.key])) : 'Current'}
                </small>
                <button
                  title={'Clear ' + n.slot}
                  disabled={!choices[n.key] || !!busy}
                  onClick={() => pick(n.key, 0)}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </section>
        </>
      )}
      <dialog ref={modal} onCancel={() => showImport(undefined)}>
        <section>
          <button className="close" title="Close" onClick={() => showImport(undefined)}>
            <X />
          </button>
          <h2>Add a source</h2>
          <p>
            Import named styles from a local branch. Repick renders them with the current app and
            saves a snapshot.
          </p>
          {branches?.length ? (
            branches.map((ref) => (
              <button key={ref} onClick={() => create('import', { ref })}>
                <GitBranch />
                {ref}
              </button>
            ))
          ) : (
            <p>No local branches found.</p>
          )}
          {settings.agent && (
            <form
              className="generate"
              onSubmit={(e) => {
                e.preventDefault()
                const values = new FormData(e.currentTarget)
                create('generate', { brief: values.get('brief'), runs: Number(values.get('runs')) })
              }}
            >
              <h2>Generate alternatives</h2>
              <p>
                Your configured generator receives the brief and named class lists. Each run may
                incur costs. No monetary cap is enforced.
              </p>
              <input
                required
                maxLength={800}
                name="brief"
                placeholder="Describe a visual direction"
              />
              <select aria-label="Run limit" name="runs">
                {[1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    {n} run{n === 1 ? '' : 's'}
                  </option>
                ))}
              </select>
              <button className="primary">Generate</button>
            </form>
          )}
        </section>
      </dialog>
    </section>
  )
}
