import { createServer } from 'node:http'
import { localURL } from './launch.mjs'
import { browserRenderer } from './browser.mjs'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { resolve, dirname, isAbsolute, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mark, hash, stale } from './source.mjs'
import { renderer, sizes, typecheck, utilities } from './render.mjs'
import { store, branch } from './store.mjs'
import { project } from './project.mjs'

const viewer = fileURLToPath(new URL('../ui/', import.meta.url))
const mime = {
  js: 'application/javascript',
  css: 'text/css',
  html: 'text/html',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
}
const image = (data) => 'data:image/jpeg;base64,' + data.toString('base64')
// Vite uses forward slashes in module IDs, even when the OS reports native paths.
function inside(root, path) {
  const name = relative(root, path)
  return name !== '..' && !name.startsWith('..' + sep) && !isAbsolute(name)
}

function checkStore(root, dir) {
  // Resolve existing ancestors before SQLite creates a new project directory.
  let parent = dir
  while (!existsSync(parent) && dirname(parent) !== parent) parent = dirname(parent)
  const destination = resolve(realpathSync(parent), relative(parent, dir))
  if (inside(root, dir) || inside(realpathSync(root), destination))
    throw Error('Keep REPICK_STORE outside the public project root.')
}

export default function repick(options = {}) {
  const overrides = new Map()
  const paths = new Map()
  return {
    name: 'repick',
    apply: 'serve',
    enforce: 'pre',
    config() {
      return { server: { host: '127.0.0.1' } }
    },
    transform(code, id) {
      const [path, query] = id.split('?')
      if (!isAbsolute(path)) return
      const file = paths.get(resolve(path))
      if (!file) return
      const token = new URLSearchParams(query).get('repick')
      return mark(overrides.get(token)?.[file] ?? code, file)
    },
    configureServer(server) {
      const { root } = server.config
      if (server.config.server.host !== '127.0.0.1' || server.config.base !== '/')
        throw Error('Repick requires loopback and a root Vite base.')
      if (options.web) throw Error('Use the CLI for local URLs.')
      attach(server, options, paths, overrides)
    },
  }
}

export function standalone(options) {
  localURL(options.web)
  let handler
  const httpServer = createServer((req, res) =>
    handler(req, res, () => {
      res.statusCode = 404
      res.end()
    }),
  )
  attach(
    {
      config: { root: process.cwd(), logger: console },
      httpServer,
      middlewares: {
        use(fn) {
          handler = fn
        },
      },
    },
    options,
    new Map(),
  )
  return httpServer
}

function attach(server, options, paths, overrides) {
  const { root } = server.config
  const web = options.web
  const app = project(root, options)
  const { files, demo, route, name } = app
  for (const f of files) paths.set(resolve(root, f), f)
  const identity = hash(
    JSON.stringify([
      root,
      files,
      route,
      web ? 'web:' + (options.identity || web) : options.fixture || 'default',
    ]),
  )
  const dir = resolve(process.env.REPICK_STORE || resolve(dirname(root), '.repick'), identity)
  checkStore(root, dir)
  const db = store(root, dir, undefined, app)
  const { render, close } = web ? browserRenderer(app) : renderer(app, server, overrides)
  if (demo) server.repick = { render }
  else
    server.httpServer.once('listening', () =>
      server.config.logger.info(
        '  Repick → http://127.0.0.1:' + server.httpServer.address().port + '/__repick/',
      ),
    )
  const token = crypto.randomUUID()
  const plans = new Map()
  let recording = 0,
    generation = 0,
    notice = '',
    timer,
    revision = 0
  const inputs = () => hash(JSON.stringify([branch(root), app.inputs(), revision]))
  let lastCapture = 0
  function schedule(force = false) {
    clearTimeout(timer)
    const run = ++generation
    if (!recording) return
    timer = setTimeout(
      async () => {
        let deadline
        try {
          const source = app.snapshot()
          const result = await Promise.race([
            render(source, recording),
            new Promise((_, reject) => {
              deadline = setTimeout(
                () => reject(Error('Render did not settle before timeout.')),
                web ? 32000 : 8000,
              )
            }),
          ])
          if (run === generation && source === app.snapshot()) {
            const id = db.save(recording, source, result, force)
            if (id) db.tick('capture')
            if (web) lastCapture = id || db.list(recording).at(-1)?.id
            notice = ''
          }
        } catch (e) {
          if (run !== generation) return
          if (e.message.startsWith('Storage full')) recording = 0
          notice = 'Incomplete capture. ' + e.message.slice(0, 180)
        } finally {
          clearTimeout(deadline)
          if (web && recording && run === generation) schedule()
        }
      },
      web ? (force ? 0 : 2600) : 750,
    )
  }
  server.watcher?.on('all', (event, path) => {
    if (!['change', 'add', 'unlink'].includes(event) || !inside(root, path)) return
    const name = relative(root, path).split(sep).join('/')
    if (/^(ui|dist|\.git)\//.test(name) || name.split('/').includes('node_modules')) return
    if (/\.(?:[jt]sx?|css|html|json|svg|png|jpe?g|webp)$/.test(name)) revision++
    if (paths.has(resolve(path)) || name.endsWith('.css')) schedule()
  })
  server.httpServer.once('close', () => {
    generation++
    clearTimeout(timer)
    db.close()
    close()
  })
  async function review(body, width) {
    const source = app.snapshot(),
      baseline = inputs()
    if (body.baseline && body.baseline !== hash(source)) throw Error(stale)
    const picks = body.picks ?? [{ id: body.id, key: body.key }]
    if (!Array.isArray(picks) || picks.length > 50) throw Error('Invalid selection.')
    if (body.picks && picks.some((p) => !app.nodes(source).some((n) => n.key === p.key && n.slot)))
      throw Error('Cherry needs named slots.')
    const versions = picks.map(({ id, key }) => ({ id, key, version: db.get(id, width) }))
    const edit = app.assemble(source, versions)
    const types = web ? false : typecheck(app, edit.next)
    const widths = body.picks ? [width, width === 390 ? 1440 : 390] : [width]
    const classes = edit.changes.map((c) =>
      c.after
        .split(/\s+/)
        .filter((v) => !c.before.split(/\s+/).includes(v))
        .join(' '),
    )
    const frames = []
    for (const w of widths) {
      const before = body.picks || options.protect?.length ? await render(source, w) : null
      const result = await render(edit.next, w, { verify: true, classes })
      if (
        before &&
        JSON.stringify(before.protectedRegions) !== JSON.stringify(result.protectedRegions)
      )
        throw Error('Protected region changed at ' + w + 'px. Remove the conflicting pick.')
      for (const c of edit.changes) {
        const count = result.items.filter((i) => i.key === c.key).length
        if ((w === width || before?.items.some((i) => i.key === c.key)) && !count)
          throw Error('The proposed style hides the target.')
        c.count = Math.max(
          c.count || 0,
          count,
          before?.items.filter((i) => i.key === c.key).length || 0,
        )
      }
      frames.push({
        width: w,
        image: image(result.image),
        before: before ? image(before.image) : null,
        items: result.items.filter((i) => edit.changes.some((c) => c.key === i.key)),
      })
    }
    if (source !== app.snapshot() || baseline !== inputs()) throw Error(stale)
    const plan = crypto.randomUUID()
    for (const [k, v] of plans) if (v.expires < Date.now()) plans.delete(k)
    if (plans.size >= 20) plans.delete(plans.keys().next().value)
    const checks = { types, interaction: !!options.check }
    plans.set(plan, {
      ...edit,
      checks,
      baseline,
      width,
      expires: Date.now() + 600000,
      refs: versions.map(({ id, version }) => [id, hash(version.source)]),
    })
    return {
      plan,
      checks,
      changes: edit.changes,
      patch: edit.patch,
      frames: frames.slice(1),
      ...frames[0],
    }
  }
  async function saveVariant(source, classes, name, width) {
    const variant = app.variant(source, classes)
    const capture = await render(variant, width)
    if (app.snapshot() !== source) throw Error(stale)
    const id = db.save(width, variant, capture, true)
    db.edit(id, width, { name })
    return id
  }
  server.middlewares.use(async (req, res, next) => {
    if (demo && req.url === '/') req.url = '/viewer/index.html'
    if (!req.url.startsWith('/__rewind/') && !req.url.startsWith('/__repick/')) return next()
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('X-Frame-Options', 'DENY')
    const send = (value) => res.end(JSON.stringify(value))
    try {
      const host = req.headers.host
      const url = new URL(req.url, 'http://' + host)
      if (
        !/^(localhost|127\.0\.0\.1):\d+$/.test(host) ||
        req.headers['sec-fetch-site'] === 'cross-site' ||
        (req.headers.origin && req.headers.origin !== url.origin)
      )
        throw Error('Local access only.')
      if (url.pathname.startsWith('/__repick/')) {
        const path = url.pathname.slice('/__repick/'.length) || 'index.html'
        if (!/^(?:assets\/)?[\w-]+\.(js|css|html|woff2|svg)$/.test(path))
          throw Error('Viewer file unavailable.')
        const asset = readFileSync(
          resolve(viewer, path === 'index.html' ? 'viewer/index.html' : path),
        )
        res.setHeader('Content-Type', mime[path.split('.').pop()])
        return res.end(asset)
      }
      const action = url.pathname.slice('/__rewind/'.length)
      if (
        action === 'session' &&
        req.headers['sec-fetch-site'] === 'same-origin' &&
        req.headers['x-rewind'] === 'viewer'
      )
        return send({
          token,
          root,
          sizes,
          name,
          route,
          files,
          demo,
          web,
          framework: options.framework,
          agent: !!options.generate,
        })
      if (action === 'image' && req.headers['sec-fetch-site'] === 'same-origin') {
        const img = db
          .get(Number(url.searchParams.get('id')), Number(url.searchParams.get('width')))
          .image()
        res.setHeader('Content-Type', 'image/jpeg')
        return res.end(img)
      }
      if (
        req.method !== 'POST' ||
        req.headers.origin !== url.origin ||
        req.headers['x-rewind'] !== token
      )
        throw Error('Session expired. Reload Repick.')
      let raw = ''
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 12000) throw Error('Invalid request.')
      }
      const body = JSON.parse(raw),
        { width, id } = body
      if (!sizes.some((s) => s[0] === width)) throw Error('Unsupported viewport.')
      if (
        web &&
        !files.length &&
        !['summary', 'state', 'record', 'detail', 'matching', 'update', 'still'].includes(action)
      )
        throw Error('Read-only capture. Pass source files to enable editing.')
      if (web && action === 'still') {
        const source = app.snapshot()
        const result = await render(source, width)
        return send({ width, image: image(result.image), items: result.items })
      }
      if (web && action === 'candidate') {
        const source = app.snapshot()
        if (hash(source) !== body.baseline) throw Error(stale)
        if (!Array.isArray(body.picks) || body.picks.length > 50) throw Error('Invalid picks.')
        const picks = body.picks.map(({ id, key }) => ({ id, key, version: db.get(id, width) }))
        const next = picks.length ? app.assemble(source, picks).next : source
        const result = await render(next, width)
        return send({ image: image(result.image), items: result.items })
      }
      if (action === 'summary') return send(db.summary())
      if (action === 'matching') {
        db.tick('inspect')
        return send(db.matching(width, body.key))
      }
      if (action === 'record') {
        recording = body.enabled ? width : 0
        notice = ''
        schedule(true)
      }
      if (action === 'update') db.edit(id, width, body)
      if (action === 'undo') {
        db.undo(id)
        db.tick('undo')
      }
      if (action === 'recovery') return send({ source: db.latest()?.before })
      if (action === 'cancel') {
        plans.delete(body.plan)
        return send({})
      }
      if (action === 'apply') {
        const p = plans.get(body.plan)
        if (
          !p ||
          p.expires < Date.now() ||
          p.width !== width ||
          inputs() !== p.baseline ||
          p.refs.some(([v, h]) => hash(db.get(v, width).source) !== h)
        )
          throw Error(stale)
        if (p.changes.some((c) => c.count > 1) && !body.all) throw Error('Confirm every instance.')
        if ((!p.checks.types || !p.checks.interaction) && !body.unverified)
          throw Error('Accept unverified checks or export the patch.')
        if (web) {
          // The app can change without a source edit (server data, CSS, HMR).
          // Recheck each selected definition against the rendered page before writing.
          const result = await render(p.next, width, { verify: true })
          if (
            plans.get(body.plan) !== p ||
            inputs() !== p.baseline ||
            p.refs.some(([v, h]) => hash(db.get(v, width).source) !== h) ||
            p.changes.some((c) => {
              const count = result.items.filter((i) => i.key === c.key).length
              return !count || count > c.count
            })
          )
            throw Error(stale)
        }
        plans.delete(body.plan)
        db.apply(p)
        db.tick('apply')
      }
      if (action === 'preview') {
        const preview = await review(body, width)
        db.tick('preview')
        return send(preview)
      }
      if (action === 'detail') {
        const v = db.get(id, width)
        return send({ nodes: app.nodes(v.source), items: v.items })
      }
      if (action === 'variants') {
        if (!Array.isArray(body.ids) || body.ids.length !== 2) throw Error('Choose two versions.')
        const source = app.snapshot(),
          nodes = app.nodes(source).filter((n) => n.slot && n.classes)
        const variants = body.ids.map((id) => {
          const v = db.get(id, width),
            prior = app.nodes(v.source)
          return Object.fromEntries(
            nodes.map((n) => {
              const matches = prior.filter(
                (o) => o.key === n.key && o.classes && v.items.some((i) => i.key === n.key),
              )
              return [n.key, matches.length === 1 ? matches[0].classes : null]
            }),
          )
        })
        const css = web
          ? ''
          : await utilities(
              [...nodes.map((n) => n.classes), ...variants.flatMap((v) => Object.values(v))].join(
                ' ',
              ),
              demo ? {} : options.tailwind,
            )
        return send({ baseline: hash(source), nodes, variants, css })
      }
      if (action === 'branches') return send(app.refs())
      if (action === 'import') {
        const source = app.snapshot(),
          prior = app.nodes(app.fromBranch(body.ref)).filter((n) => !web || n.kind === 'class')
        const classes = Object.fromEntries(
          app
            .nodes(source)
            .filter((n) => n.slot && n.classes)
            .flatMap((n) => {
              const matches = prior.filter((o) => o.key === n.key && o.classes)
              return matches.length === 1 ? [[n.key, matches[0].classes]] : []
            }),
        )
        return send({ ids: [await saveVariant(source, classes, body.ref, width)] })
      }
      if (action === 'generate') {
        if (
          !options.generate ||
          ![1, 2, 3].includes(body.runs) ||
          typeof body.brief !== 'string' ||
          !body.brief.trim()
        )
          throw Error('Provide a design brief and 1–3 runs.')
        const source = app.snapshot()
        const slots = app
          .nodes(source)
          .filter((n) => n.slot && n.classes)
          .map(({ key, slot, classes }) => ({ key, slot, classes }))
        const results = await Promise.allSettled(
          Array.from({ length: body.runs }, async (_, index) => {
            const classes = await options.generate({
              brief: body.brief,
              slots: structuredClone(slots),
              index,
            })
            return saveVariant(source, classes, 'Alternative ' + (index + 1), width)
          }),
        )
        return send({
          ids: results.filter((r) => r.status === 'fulfilled').map((r) => r.value),
          failed: results.filter((r) => r.status === 'rejected').length,
        })
      }
      const versions = db.list(width)
      let current = [],
        same = false,
        journal = null,
        problem = ''
      try {
        const source = app.snapshot()
        current = app.nodes(source)
        same =
          !!versions.length &&
          (!web || (recording === width && lastCapture === versions.at(-1).id)) &&
          source === db.get(versions.at(-1).id, width).source
        journal = db.reconcile()
      } catch (e) {
        problem = 'Source unavailable. ' + e.message
      }
      send({
        versions,
        current,
        same,
        journal,
        recording,
        notice: problem || notice,
        branch: branch(root),
      })
    } catch (e) {
      res.statusCode = 400
      send({ error: e.message })
    }
  })
}
