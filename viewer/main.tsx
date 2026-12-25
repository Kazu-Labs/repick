import { Thumbnails } from './Thumbnails'
import { Frame, type Item } from './Frame'
import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Folder,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Maximize,
  Minimize,
  Moon,
  Sun,
  Settings2,
  SquareDashedMousePointer,
  Columns2,
  Monitor,
  Smartphone,
  Globe,
  RefreshCw,
  ArrowUpRight,
  History,
  Pin,
  Pause,
  X,
  Search,
  Undo2,
  Check,
  CodeXml,
  Trash2,
  Pencil,
  MousePointer2,
  GitBranch,
  SquareDashed,
  Layers,
  LoaderCircle,
  Keyboard,
  Play,
  Download,
} from 'lucide-react'
import '@fontsource-variable/inter'
import './style.css'

import {
  type Session,
  type Detail,
  type State,
  type Version,
  type Preview,
  checks,
  verified,
  version,
  image,
  time,
  session,
  request,
  download,
} from './api'
import { Share } from './Share'
import { Share2 } from 'lucide-react'
import { Cherry } from './Cherry'
import logo from './icon.svg'
import { Cherry as Fruit, CircleHelp, WandSparkles } from 'lucide-react'
function Menu({ children, side = '' }: { children: ReactNode; side?: string }) {
  return <div className={'menu ' + side}>{children}</div>
}
function App() {
  const [dark, theme] = useState(
    localStorage['repick.theme']
      ? localStorage['repick.theme'] === 'dark'
      : matchMedia('(prefers-color-scheme:dark)').matches,
  )
  const [cherry, mix] = useState(false)
  const [ack, accept] = useState(false)
  const [width, resize] = useState(window.innerWidth <= 650 ? 390 : 1200)
  const [settings, configure] = useState<Session>()
  const [still, showStill] = useState<{ image: string; items: Item[]; width: number }>()
  const [fetching, setFetching] = useState(false)
  const [captureError, setCaptureError] = useState('')
  const web = settings?.web
  const readOnly = !!web && !settings?.files.length
  const [data, setData] = useState<State>()
  const [selected, select] = useState(0)
  const [detail, details] = useState<Detail>()
  const [inspect, inspectMode] = useState(false)
  const [focus, pick] = useState<Item>()
  const [instance, chooseInstance] = useState(0)
  const [compare, split] = useState(false)
  const [preview, proposal] = useState<Preview>()
  const [crop, cropped] = useState(false)
  const [diff, showDiff] = useState(true)
  const [busy, work] = useState('')
  const [menu, open] = useState('')
  const [dialog, modal] = useState('')
  const [error, warn] = useState('')
  const [zoom, magnify] = useState(0)
  const [area, measure] = useState([900, 500])
  const [full, expand] = useState(false)
  const [fold, collapse] = useState(false)
  const [pinned, filter] = useState(false)
  const [search, query] = useState('')
  const [editing, edit] = useState<Version>()
  const [refresh, reload] = useState(0)
  const stage = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const list = data?.versions || []
  const latest = list.at(-1)
  const current = latest && data?.same ? latest.id : 0
  const active = selected || current
  const target = list.find((v) => v.id === active)
  const historic = !!selected && selected !== current
  const height = settings?.sizes.find((s) => s[0] === width)?.[1] || 680
  const node = data?.current.find((n) => n.key === focus?.key)
  const historical = detail?.nodes.find((n) => n.key === focus?.key)
  const [available, eligible] = useState<Set<number>>(new Set())
  const filtered = list.filter(
    (v) => (!pinned || v.pin) && (!focus || v.id === current || available.has(v.id)),
  )
  const at = filtered.findIndex((v) => v.id === active)
  const dual = compare || !!preview
  const h = crop && focus ? Math.min(height, Math.max(220, focus.height + 128)) : height
  const stacked = dual && window.innerWidth <= 650
  const fit = stacked
    ? Math.min(area[0] / width, (area[1] - 76) / 2 / h)
    : Math.min(
        (area[0] - (dual ? 22 : 0)) / (dual ? 2 : 1) / width,
        (area[1] - (dual ? 38 : 0)) / h,
        1.2,
      )
  const scale = Math.max(0.08, zoom || fit)
  const api = (action: string, body: object = {}) => request(action, { width, ...body })
  const isRecording = data?.recording
  const journal = data?.journal
  const all = preview?.changes[0]?.count || 0
  const blocked =
    readOnly || (web && focus?.key.startsWith('dom:'))
      ? 'Read-only · Visual comparison'
      : !node || !historical
        ? 'Target unavailable in this version.'
        : !node.classes || !historical.classes
          ? 'Read-only · Requires a static className.'
          : node.classes === historical.classes
            ? 'Same style as current.'
            : ''
  function cancel() {
    if (preview) void api('cancel', { plan: preview.plan })
    proposal(undefined)
    cropped(false)
    warn('')
  }
  function reset() {
    cancel()
    pick(undefined)
    split(false)
    inspectMode(false)
    select(0)
    open('')
    magnify(0)
  }
  function jump(id: number) {
    if (busy) return
    cancel()
    select(id === current ? 0 : id)
    open('')
  }
  function step(by: number) {
    const index = at === -1 ? filtered.length : at
    const dest = filtered[index + by]
    if (dest) jump(dest.id)
    else if (by === 1) jump(0)
  }
  function toggle(name: string) {
    open(menu === name ? '' : name)
  }
  function choose(item: Item, index = 0) {
    cancel()
    chooseInstance(index)
    pick(item)
    inspectMode(false)
    modal('')
    query('')
    filter(false)
    collapse(false)
  }
  async function task(label: string, fn: () => Promise<void>) {
    work(label)
    warn('')
    open('')
    try {
      await fn()
    } catch (e) {
      if ((e as Error).message.includes('Stale')) cancel()
      warn((e as Error).message)
    } finally {
      work('')
    }
  }
  function previewStyle() {
    if (blocked || !historic || !focus || busy) return
    task('Checking the proposed change…', async () => {
      const p = await api('preview', { key: focus.key, id: active })
      accept(false)
      proposal(p)
      showDiff(true)
      magnify(0)
      split(false)
    })
  }
  function change(action: string, body: object, after?: () => void) {
    task('Updating…', async () => {
      const state = await api(action, body)
      setData(state)
      modal('')
      after?.()
    })
  }
  useEffect(() => {
    session.then(configure).catch(() => warn('Restart Repick on loopback and reload the viewer.'))
    const observer = new ResizeObserver(([entry]) =>
      measure([entry.contentRect.width, entry.contentRect.height]),
    )
    observer.observe(stage.current!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    localStorage['repick.theme'] = dark ? 'dark' : 'light'
    document.documentElement.dataset.theme = localStorage['repick.theme']
  }, [dark])
  useEffect(() => {
    if (dialog) dialogRef.current?.showModal()
    else dialogRef.current?.close()
  }, [dialog])
  useEffect(() => {
    let live = true
    async function load() {
      try {
        const result = await api('state')
        if (live) setData(result)
      } catch (e) {
        if (live) warn((e as Error).message)
      }
    }
    load()
    const timer = setInterval(load, 2000)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [width])
  useEffect(() => {
    if (!web) return
    let valid = true
    setCaptureError('')
    if (current) {
      setFetching(false)
      return
    }
    setFetching(true)
    api('still')
      .then((v) => {
        if (valid) showStill(v)
      })
      .catch((e) => {
        if (valid) {
          showStill(undefined)
          setCaptureError(e.message)
        }
      })
      .finally(() => {
        if (valid) setFetching(false)
      })
    return () => {
      valid = false
    }
  }, [web, width, refresh, !!current])
  useEffect(() => {
    let live = true
    details(undefined)
    if (active)
      api('detail', { id: active })
        .then((v) => {
          if (live) details(v)
        })
        .catch(() => {
          if (live) select(0)
        })
    strip.current?.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    return () => {
      live = false
    }
  }, [active, width, fold, pinned])
  useEffect(() => {
    if (!focus) return
    let live = true
    api('matching', { key: focus.key })
      .then((ids: number[]) => {
        if (live) eligible(new Set(ids))
      })
      .catch((e) => warn(e.message))
    return () => {
      live = false
    }
  }, [focus, width, list.length])
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if (dialog || busy || cherry) return
      if (e.key === 'Escape') {
        if (menu) open('')
        else if (preview) cancel()
        else if (full) expand(false)
        else reset()
      }
      if (preview) return
      if (e.key === 'ArrowLeft') step(-1)
      if (e.key === 'ArrowRight') step(1)
      if (e.key === 'Enter' && e.target === document.body && !preview) previewStyle()
      if (e.key === 'i' && !e.ctrlKey && !e.metaKey && !preview) inspectMode(!inspect)
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  })
  const leftItem = focus && detail?.items.filter((i) => i.key === focus.key)[instance]
  const rightItem =
    preview?.items[instance] ||
    (focus && liveItems().filter((i) => i.key === focus.key)[instance]) ||
    focus
  const canvas = (right = false) => {
    const live = web
      ? current && latest
        ? image(latest)
        : still?.width === width
          ? still.image
          : undefined
      : undefined
    const src = right ? preview?.image || live : historic && target ? image(target) : live
    if (web && !src)
      return (
        <div className="captureEmpty">
          {fetching ? (
            <>
              <LoaderCircle className="spin" />
              Loading local page…
            </>
          ) : (
            <>
              <strong>Couldn’t load this page</strong>
              <span>{captureError || 'Check that the local app is running.'}</span>
              <button onClick={() => reload((v) => v + 1)}>Try again</button>
            </>
          )}
        </div>
      )
    return (
      <div className="view">
        {dual && (
          <strong>
            {right
              ? preview
                ? 'Proposed style'
                : 'Current'
              : target
                ? version(target.id) + ' · ' + (target.name || time(target))
                : 'Current'}
          </strong>
        )}
        <Frame
          route={settings!.route}
          key={String(right) + refresh + src?.slice(-20) + String(crop)}
          width={width}
          height={h}
          scale={scale}
          src={src}
          inspect={inspect && !right}
          pick={(item) => {
            const instances = (historic ? elements : liveItems()).filter((i) => i.key === item.key)
            choose(
              item,
              Math.max(
                0,
                instances.findIndex(
                  (i) => Math.abs(i.y - item.y) < 1 && Math.abs(i.x - item.x) < 1,
                ),
              ),
            )
          }}
          sync={dual && !crop}
          cropping={crop}
          items={right ? preview?.items || liveItems() : historic ? detail?.items : liveItems()}
          focus={right ? rightItem : historic ? leftItem : focus}
        />
      </div>
    )
  }
  const themeButton = (
    <button title={dark ? 'Light mode' : 'Dark mode'} onClick={() => theme(!dark)}>
      {dark ? <Sun /> : <Moon />}
    </button>
  )
  const elements = detail?.items || []
  function liveItems(): Item[] {
    if (web) return current ? detail?.items || [] : still?.width === width ? still.items : []
    const doc = document.querySelector('iframe')?.contentDocument
    return Array.from(doc?.querySelectorAll<HTMLElement>('[data-rw]') || [])
      .filter((el) => el.getBoundingClientRect().width)
      .map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect()
        return {
          key: el.dataset.rw!,
          x,
          y: y + (doc?.defaultView?.scrollY || 0),
          width,
          height,
          label: (el.getAttribute('aria-label') || el.innerText || el.tagName).slice(0, 38),
        }
      })
  }
  const choices = dialog === 'elements' && !historic ? liveItems() : elements
  return (
    <div
      className={'app ' + (full ? 'full' : '')}
      onPointerDown={(e) => {
        if (!(e.target as HTMLElement).closest('.pop')) open('')
      }}
    >
      {!full && (
        <header>
          <div className="brand">
            <img src={logo} width="30" alt="" />
            Repick
          </div>
          <span className="slash">/</span>
          <div className="pop">
            <button onClick={() => toggle('project')}>
              <Folder />
              {settings?.name}
              <ChevronDown size={14} />
            </button>
            {menu === 'project' && (
              <Menu side="left">
                <b>{settings?.name}</b>
                <span>
                  <GitBranch />
                  {data?.branch}
                </span>
                <small>{settings?.root}</small>
                <button
                  onClick={() => {
                    open('')
                    modal('settings')
                  }}
                >
                  <Settings2 />
                  Project settings
                </button>
              </Menu>
            )}
          </div>
          {!readOnly && (
            <div className="modes" aria-label="Workspace">
              <button
                aria-pressed={!cherry}
                disabled={!!busy}
                onClick={() => {
                  mix(false)
                  reset()
                }}
              >
                <History /> Rewind
              </button>
              <button
                aria-pressed={cherry}
                disabled={!!busy}
                onClick={() => {
                  reset()
                  mix(true)
                }}
              >
                <Fruit /> Cherry
              </button>
            </div>
          )}
          {readOnly && <div className="captureMode">Visual history</div>}
          <div className="push" />
          <button title="Quick guide" className="help" onClick={() => modal('guide')}>
            <CircleHelp />
          </button>
          <button
            className="record"
            title={isRecording ? 'Recording at ' + isRecording + 'px' : 'Record local versions'}
            onClick={() => (isRecording ? change('record', { enabled: false }) : modal('record'))}
          >
            {isRecording ? (
              <>
                <Pause size={14} />
                Pause
              </>
            ) : (
              <>
                <i />
                Record
              </>
            )}
          </button>
          <div className="divider" />
          {themeButton}
          <button title="Settings" onClick={() => modal('settings')}>
            <Settings2 />
          </button>
        </header>
      )}
      {cherry && settings && data && (
        <Cherry
          settings={settings}
          data={data}
          width={width}
          setWidth={(w) => {
            resize(w)
          }}
          onChange={setData}
          onApply={() => {
            mix(false)
            reset()
            reload(refresh + 1)
          }}
        />
      )}
      <div className="workspace" hidden={cherry}>
        <nav className="tools">
          <div className="group">
            <button
              className={inspect ? 'selected' : ''}
              disabled={!!preview}
              aria-pressed={inspect}
              title="Inspect element (I)"
              onClick={() => {
                inspectMode(!inspect)
                pick(undefined)
              }}
            >
              <SquareDashedMousePointer />
              <span>Inspect</span>
            </button>
            <button
              className={compare ? 'selected' : ''}
              disabled={!list.length || !!preview}
              aria-pressed={compare}
              title="Compare versions"
              onClick={() => {
                if (!compare && !historic) step(-1)
                split(!compare)
                magnify(0)
              }}
            >
              <Columns2 />
              <span>Compare</span>
            </button>
          </div>
          {web && (
            <button
              title="Refresh snapshot"
              disabled={fetching || !!current || !!preview}
              onClick={() => {
                reset()
                reload((v) => v + 1)
              }}
            >
              <RefreshCw className={fetching ? 'spin' : ''} />
            </button>
          )}
          <a className="route" href={web || settings?.route} target="_blank" rel="noreferrer">
            <Globe size={15} />
            <span>{web ? new URL(web).host + settings?.route : settings?.route}</span>
            <ArrowUpRight size={14} />
          </a>
          <div className="push" />
          <div className="pop">
            <button title="Viewport" onClick={() => toggle('size')}>
              {width === 390 ? <Smartphone /> : <Monitor />}
              <span>
                {width} × {height}
              </span>
              <ChevronDown size={14} />
            </button>
            {menu === 'size' && (
              <Menu>
                {settings?.sizes.map(([w, h]) => (
                  <button
                    key={w}
                    onClick={() => {
                      reset()
                      if (w !== width) {
                        setData(undefined)
                        resize(w)
                      }
                    }}
                  >
                    {w === 390 ? <Smartphone /> : <Monitor />}
                    {w} × {h}
                    {w === width && <Check />}
                  </button>
                ))}
              </Menu>
            )}
          </div>
          <div className="divider" />
          <div className="pop">
            <button title="Zoom" onClick={() => toggle('zoom')}>
              {Math.round(scale * 100)}%<ChevronDown size={14} />
            </button>
            {menu === 'zoom' && (
              <Menu>
                {[0, 0.5, 0.75, 1, 1.25, 1.5].map((z) => (
                  <button
                    key={z}
                    onClick={() => {
                      magnify(z)
                      open('')
                    }}
                  >
                    {z ? z * 100 + '%' : 'Fit to view'}
                    {z === zoom && <Check />}
                  </button>
                ))}
              </Menu>
            )}
          </div>
          <button title={full ? 'Exit fullscreen' : 'Fullscreen'} onClick={() => expand(!full)}>
            {full ? <Minimize /> : <Maximize />}
          </button>
        </nav>
        <main>
          <section className="stage" ref={stage}>
            <div className="canvases">
              {settings && !cherry && canvas()}
              {settings && !cherry && dual && canvas(true)}
            </div>
          </section>
          {!full &&
            (focus ||
              inspect ||
              historic ||
              journal ||
              (!data?.same && data) ||
              isRecording ||
              error ||
              busy ||
              data?.notice) && (
              <aside aria-live="polite">
                {busy ? (
                  <span>
                    <LoaderCircle className="spin" />
                    {busy}
                  </span>
                ) : error ? (
                  <>
                    <span role="alert" className="error">
                      {error}
                    </span>
                    <button aria-label="Dismiss" onClick={() => warn('')}>
                      <X />
                    </button>
                  </>
                ) : inspect ? (
                  <>
                    <span>
                      <MousePointer2 />
                      Select an element
                    </span>
                    <button onClick={() => modal('elements')}>
                      <Layers />
                      Element list
                    </button>
                    <button onClick={() => inspectMode(false)}>Cancel</button>
                  </>
                ) : focus ? (
                  <>
                    <code>
                      {node ? node.tag + ' · ' + node.file + ':' + node.line : focus.label}
                    </code>
                    {preview ? (
                      <>
                        {verified(preview) ? (
                          <span className="success">
                            <Check /> Checks passed
                          </span>
                        ) : (
                          <label>
                            <input
                              type="checkbox"
                              checked={ack}
                              onChange={(e) => accept(e.target.checked)}
                            />
                            Accept unverified checks
                          </label>
                        )}
                        <button
                          title="Export patch"
                          onClick={() => download('repick.patch', preview.patch)}
                        >
                          <Download />
                        </button>
                        <button onClick={() => cropped(!crop)}>
                          <SquareDashed />
                          {crop ? 'Full page' : 'Crop'}
                        </button>
                        <button onClick={() => showDiff(!diff)}>
                          <CodeXml />
                          Diff
                        </button>
                        <button onClick={cancel}>Cancel</button>
                        <button
                          className="primary"
                          disabled={!verified(preview) && !ack}
                          onClick={() =>
                            change(
                              'apply',
                              { id: active, plan: preview.plan, all: all > 1, unverified: ack },
                              () => {
                                reset()
                                reload(refresh + 1)
                              },
                            )
                          }
                        >
                          {all > 1 ? 'Apply to definition (' + all + ')' : 'Apply to ' + node?.tag}
                        </button>
                      </>
                    ) : (
                      <>
                        <span>
                          {historic
                            ? blocked
                            : !node && web
                              ? 'Compare this element across versions'
                              : 'Choose a past version'}
                        </span>
                        <button onClick={() => modal('elements')} title="Change element">
                          <Layers />
                        </button>
                        {historic && (!web || node) && (
                          <button className="primary" disabled={!!blocked} onClick={previewStyle}>
                            Preview style
                          </button>
                        )}
                        <button title="Clear selection" onClick={reset}>
                          <X />
                        </button>
                      </>
                    )}
                  </>
                ) : historic ? (
                  <>
                    <span>
                      <History />
                      {version(active)} · {target?.name || (target ? time(target) : '')}
                    </span>
                    <button onClick={() => jump(0)}>Back to current</button>
                  </>
                ) : (
                  <>
                    {data?.notice ? (
                      <span className="error">{data.notice}</span>
                    ) : journal ? (
                      <>
                        <span>
                          {journal.status} {journal.changed?.join(', ')}
                        </span>
                        {journal.status === 'Applied' ? (
                          <button
                            onClick={() =>
                              change('undo', { id: journal.id }, () => reload(refresh + 1))
                            }
                          >
                            <Undo2 />
                            Undo
                          </button>
                        ) : (
                          journal.status !== 'Undone' && (
                            <button
                              onClick={async () => {
                                const a = document.createElement('a')
                                a.href = URL.createObjectURL(
                                  new Blob([(await api('recovery')).source]),
                                )
                                a.download = settings?.demo
                                  ? 'Trip.recovery.tsx'
                                  : 'repick-recovery.json'
                                a.click()
                                URL.revokeObjectURL(a.href)
                              }}
                            >
                              <Download />
                              Recovery copy
                            </button>
                          )
                        )}
                      </>
                    ) : isRecording ? (
                      <span>
                        <i />
                        Recording · {isRecording}px
                      </span>
                    ) : (
                      <span>
                        {web
                          ? readOnly
                            ? 'Screenshots only · Read-only'
                            : settings?.framework + ' · Snapshot preview'
                          : list.length
                            ? 'Live · Unrecorded changes'
                            : 'Live preview'}
                      </span>
                    )}
                  </>
                )}
              </aside>
            )}
        </main>
        {preview && diff && !full && (
          <section className="diff">
            <b>
              {node?.file} · line {node?.line} · {all} instance{all === 1 ? '' : 's'} ·{' '}
              {checks(preview)}
            </b>{' '}
            {all > 1 && (
              <span>
                All uses will change ·{' '}
                {preview.items.map((item, i) => '#' + (i + 1) + ' ' + item.label).join(' · ')}
              </span>
            )}
            <code>
              − {web ? preview.changes[0].before : `className="${preview.changes[0].before}"`}
            </code>
            <code>
              + {web ? preview.changes[0].after : `className="${preview.changes[0].after}"`}
            </code>
          </section>
        )}
        {!full && !preview && (
          <footer>
            <div className="heading">
              <History />
              <strong>Version history</strong>
              <b className="badge">{filtered.length}</b>
              {settings?.demo &&
                current === 8 &&
                !historic &&
                !focus &&
                !inspect &&
                list.some((v) => v.id === 3) && (
                  <button
                    className="try"
                    onClick={() => {
                      const n = data?.current.find((n) => n.slot === 'Add stop')
                      const item =
                        liveItems().find((i) => i.key === n?.key) ||
                        detail?.items.find((i) => i.key === n?.key)
                      if (item) {
                        choose(item)
                        jump(3)
                      } else warn('Return to Itinerary to try a restore.')
                    }}
                  >
                    <WandSparkles />
                    Try a restore
                  </button>
                )}
              <div className="push" />
              <button
                title="Share a review"
                disabled={list.length < 2}
                onClick={() => modal('share')}
              >
                <Share2 size={16} />
              </button>
              <button
                className={pinned ? 'selected' : ''}
                title="Show pinned versions"
                onClick={() => filter(!pinned)}
              >
                <Pin size={16} />
                Pinned
              </button>
              <div className="divider" />
              <button
                disabled={at === 0 || !filtered.length}
                title="Previous version"
                onClick={() => step(-1)}
              >
                <ChevronLeft />
              </button>
              <button title="Next version" disabled={!historic} onClick={() => step(1)}>
                <ChevronRight />
              </button>
              <div className="divider" />
              <button aria-expanded={!fold} title="Toggle history" onClick={() => collapse(!fold)}>
                {fold ? <ChevronUp /> : <ChevronDown />}
              </button>
            </div>
            {!fold && (
              <div className="strip" ref={strip}>
                <Thumbnails
                  filtered={filtered}
                  current={current}
                  active={active}
                  width={width}
                  height={height}
                  branch={data?.branch}
                  jump={jump}
                  manage={(v) => {
                    edit(v)
                    modal('version')
                  }}
                />
                {!filtered.length && (
                  <p>
                    {pinned
                      ? 'No pinned versions. Open a version’s menu to pin it.'
                      : focus
                        ? 'No snapshots of this element.'
                        : isRecording
                          ? 'Recording started here. Make a change to capture another version.'
                          : 'Choose Record to start a local timeline for this viewport.'}
                  </p>
                )}
              </div>
            )}
          </footer>
        )}
      </div>
      <dialog
        ref={dialogRef}
        onCancel={() => modal('')}
        onClick={(e) => {
          if (e.target === dialogRef.current) modal('')
        }}
      >
        <section>
          <button className="close" title="Close" aria-label="Close" onClick={() => modal('')}>
            <X />
          </button>
          {dialog === 'share' ? (
            <Share versions={list} />
          ) : dialog === 'guide' ? (
            <>
              <h2>Get started with Repick</h2>
              {web && (
                <p>
                  <strong>{readOnly ? 'Visual history' : 'Snapshot preview'}.</strong> Repick
                  captures the local page in a fresh browser. Use the address above the preview to
                  interact with the app. While recording, Repick checks for changes every few
                  seconds.
                </p>
              )}
              {!readOnly && (
                <>
                  <p>
                    <strong>Rewind a style.</strong> Click Inspect, pick an element and choose an
                    earlier version. Preview the change before you apply it.
                  </p>
                  <p>
                    <strong>Mix designs in Cherry.</strong> Choose two versions and pick the parts
                    you like. Review the combined change at two sizes.
                  </p>
                </>
              )}
              <p>
                <strong>Build your timeline.</strong> Start recording before you edit a file. Use
                the menu on a version to name or pin it.
              </p>
              {settings?.demo && (
                <p>
                  Roam is a sample trip planner. To use your own Vite app, see the plugin setup in
                  the README.
                </p>
              )}
              <button className="primary" onClick={() => modal('')}>
                Got it
              </button>
            </>
          ) : dialog === 'elements' ? (
            <>
              <h2>Inspect element</h2>
              <label>
                <Search />
                <input
                  autoFocus
                  placeholder="Search by label or tag"
                  value={search}
                  onChange={(e) => query(e.target.value)}
                />
              </label>
              <div className="results">
                {choices.map((i, k) => {
                  const n = (historic ? detail?.nodes : data?.current)?.find((n) => n.key === i.key)
                  const index = choices.slice(0, k).filter((el) => el.key === i.key).length
                  return (
                    ((n?.tag || i.key.split(':')[1]) + ' ' + i.label)
                      .toLowerCase()
                      .includes(search.toLowerCase()) && (
                      <button key={k} onClick={() => choose(i, index)}>
                        <code>{n?.tag || i.key.split(':')[1]}</code>
                        {i.label}
                        <small>#{index + 1}</small>
                      </button>
                    )
                  )
                })}
              </div>
            </>
          ) : dialog === 'version' && editing ? (
            <>
              <h2>
                {version(editing.id)} · {time(editing)}
              </h2>
              <p>
                {editing.branch === 'sample' ? 'Bundled example' : editing.branch} ·{' '}
                {settings?.route} · {width} × {height}
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  change('update', { id: editing.id, name: editing.name })
                }}
              >
                <input
                  aria-label="Version name"
                  placeholder="Name this version"
                  maxLength={48}
                  value={editing.name}
                  onChange={(e) => edit({ ...editing, name: e.target.value })}
                />
                <button className="primary">
                  <Pencil />
                  Save
                </button>
              </form>
              <button onClick={() => change('update', { id: editing.id, pin: !editing.pin })}>
                <Pin />
                {editing.pin ? 'Unpin' : 'Pin'} version
              </button>
              <button className="error" onClick={() => modal('delete')}>
                <Trash2 />
                {settings?.demo && editing.id <= 8 ? 'Hide sample' : 'Delete version'}
              </button>
            </>
          ) : dialog === 'delete' && editing ? (
            <>
              <h2>Remove {version(editing.id)}?</h2>
              <p>This removes the version from history. Your project files stay unchanged.</p>
              <button
                className="primary"
                onClick={() => change('update', { id: editing.id, del: true }, reset)}
              >
                Confirm removal
              </button>
            </>
          ) : (
            <>
              <h2>{dialog === 'record' ? 'Start recording?' : 'Project settings'}</h2>
              <p>
                {settings?.name} · {settings?.route} · {width} × {height}
              </p>
              <code>{web || settings?.root}</code>
              {web && (
                <p>
                  While recording, Repick reloads this page in a fresh browser every few seconds.
                  Use a test page that is safe to reload. External assets may be missing.
                </p>
              )}
              {readOnly ? (
                <p>
                  Only screenshots, visible element labels and positions are saved. No source files
                  are recorded or changed.
                </p>
              ) : (
                <>
                  <p>
                    {settings?.demo ? 'V01–V08 are sample versions of Roam. ' : ''}Recording saves
                    screenshots in a fresh browser and full copies of the files below. Use test data
                    only.
                  </p>
                  <code>{settings?.files.join(', ')}</code>
                  <p>Keep credentials out of these files.</p>
                </>
              )}
              <p>
                Stored locally · 500 MB limit. Oldest unpinned captures expire first. Recovery
                copies are separate.
              </p>
              {dialog === 'record' ? (
                <button
                  className="primary"
                  onClick={() => change('record', { enabled: true }, reset)}
                >
                  <Play />
                  Start recording
                </button>
              ) : (
                <>
                  <button
                    onClick={async () =>
                      download('repick-counts.json', JSON.stringify(await api('summary'), null, 2))
                    }
                  >
                    <Download />
                    Export local usage counts
                  </button>
                  <button onClick={() => modal('guide')}>
                    <CircleHelp />
                    Quick guide
                  </button>
                  <div className="setting">
                    {themeButton}
                    {dark ? 'Dark' : 'Light'} mode
                  </div>
                  <p>
                    <Keyboard /> I to inspect · ← → history · Enter to preview · Esc to exit
                  </p>
                  <button
                    onClick={() => {
                      modal('elements')
                      query('')
                    }}
                  >
                    <Layers />
                    Browse elements
                  </button>
                </>
              )}
            </>
          )}
        </section>
      </dialog>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
