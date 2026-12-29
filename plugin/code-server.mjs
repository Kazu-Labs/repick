import { recommended } from './rescue.mjs'
import { explain } from './plans.mjs'
import { installed, updates, detectChecks } from './assist.mjs'
import { recentWork } from './sessions.mjs'
import { practice } from './demo.mjs'
import { diagnose, needsReview, configureAgent } from './setup.mjs'
import { failure, recoveryPlan, find } from './insights.mjs'
import {
  remember,
  recents,
  commits,
  gitStatus,
  importCommit,
  service,
  background,
  recoverableFiles,
  reviewMissing,
} from './workspaces.mjs'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { listen } from './launch.mjs'

const mime = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
}
export function recorder(h, headless = false) {
  let timer,
    notice = '',
    persistent = false
  function pause() {
    clearInterval(timer)
    timer = null
  }
  function start(auto = false, snapshot) {
    if (timer) return
    if (!headless && service(h)) throw Error('A background recorder is already active.')
    if (h.recovery()?.state === 'Pending')
      throw Error('Recover the interrupted restore before recording.')
    const baseline = snapshot ?? h.current()
    if (!baseline.files.size) throw Error('No eligible files to record.')
    h.save('Recording started', 'auto', null, baseline)
    persistent = auto
    notice = ''
    timer = setInterval(() => {
      try {
        if (persistent && h.setting('autoResume') !== true) return pause()
        if (!headless && service(h)) return pause()
        h.save('File changes', 'auto')
      } catch (e) {
        notice = e.message
        if (headless) {
          console.error('Repick paused. ' + notice)
          process.exitCode = 1
        }
        pause()
      }
    }, h.settings().interval * 1000)
  }
  function resume() {
    if (h.setting('autoResume') !== true || service(h)) return
    try {
      start(true)
    } catch (e) {
      notice = e.message
    }
  }
  return { start, pause, resume, status: () => ({ recording: !!timer, notice }) }
}
export async function dashboard(
  h,
  {
    undoIds,
    compareId,
    query,
    desktop = false,
    clock = recorder(h),
    recoverFile,
    quick = false,
  } = {},
) {
  remember(h)
  h.locked(() => {
    h.set('previousVisit', h.setting('lastVisit'))
    h.set('lastVisit', Date.now())
  })
  const token = randomUUID()
  const sessions = recentWork(h)
  const feed = 'release/' + installed.channel
  const autoFeed = feed + '/auto'
  async function checkUpdates() {
    h.set(feed + '/attempt', Date.now())
    const info = await updates()
    h.set(feed, info)
    return info
  }
  if (h.setting(autoFeed) === true && Date.now() - (h.setting(feed + '/attempt') || 0) > 86400000)
    checkUpdates().catch(() => {})
  const state = () => {
    const versions = h.list()
    return {
      name: h.name,
      desktop,
      installed,
      autoUpdates: h.setting(autoFeed) === true,
      release: h.setting(feed)?.version === installed.version ? h.setting(feed) : undefined,
      activePrompt: h.promptInfo(),
      settings: h.settings(),
      background: !!service(h)?.ready,
      backgroundError: h.setting('daemonError'),
      versions,
      auto: h.setting('autoResume') === true,
      failure: failure(versions),
      rescued: h.setting('rescue')?.id,
      recovery: h.recovery(),
      redo: h.redoInfo(),
      sessions: sessions(versions),
      ...clock.status(),
    }
  }
  function api(action, data) {
    switch (action) {
      case 'session':
        return { token, undoIds, recoverFile, quick, compareId, query, ...state() }
      case 'quit':
        if (!desktop) throw Error('Use Ctrl+C in the terminal.')
        setImmediate(() => server.close())
        return { closed: true }
      case 'updates':
        return checkUpdates()
      case 'notify':
        h.set(autoFeed, data.enabled === true)
        break
      case 'quick': {
        if (h.activity()) throw Error('A prompt is open. Review or close it before undoing.')
        const versions = h.list()
        const recent = sessions(versions).find((g) => g.base && g.count)
        const point = versions.find((v) =>
          ['checkpoint', 'prompt', 'auto', 'safety'].includes(v.kind),
        )
        if (point) {
          const files = h.compare(point.id).files
          const changed = files.filter((f) => f.status !== 'Same' && f.status !== 'Added')
          if (changed.length) {
            const paths = new Set(changed.map((f) => f.name))
            return {
              ...h.suggest(null, point.id, (n) => paths.has(n)),
              title: 'Changes since ' + point.label,
            }
          }
          // New files have no previous contents. Never substitute an older undo.
          if (files.some((f) => f.status === 'Added'))
            return {
              picks: [],
              conflicts: [],
              empty: true,
              title: 'Only new files since ' + point.label,
            }
        }
        if (point?.kind === 'checkpoint' && (!recent || recent.id < point.id)) {
          const prior = versions.find(
            (v) => v.id < point.id && ['checkpoint', 'prompt', 'auto'].includes(v.kind),
          )
          if (prior) {
            const names = new Set(
              h
                .compare(prior.id, point.id)
                .files.filter((f) => f.status !== 'Same')
                .map((f) => f.name),
            )
            const plan = h.suggest(null, prior.id, (n) => names.has(n))
            if (plan.picks.length || plan.conflicts.length)
              return { ...plan, title: 'Changes between ' + prior.label + ' and ' + point.label }
          }
          return {
            picks: [],
            conflicts: [],
            empty: true,
            title: 'No restorable changes in the latest checkpoint',
          }
        }
        if (point && recent && recent.id < point.id)
          return {
            picks: [],
            conflicts: [],
            empty: true,
            title: 'No changes in the latest recording',
          }
        if (!recent) return { picks: [], conflicts: [], empty: true }
        return { ...api('sessionplan', recent), title: recent.label }
      }
      case 'files':
        return recoverableFiles(h, data)
      case 'state':
        return {
          ...state(),
          validation:
            typeof data.review === 'string' && /^[a-f0-9]{64}$/.test(data.review)
              ? h.validation(data.review)
              : undefined,
        }
      case 'begin':
        h.begin(data.label, undefined, undefined, h.capture(data.scopeId))
        break
      case 'promptstatus':
      case 'closeprompt':
      case 'end':
        if (!Number.isSafeInteger(data.before)) throw Error('Reopen the prompt.')
        if (action === 'promptstatus') return h.promptStatus(data.before)
        if (action === 'closeprompt') {
          if (typeof data.revision !== 'string') throw Error('Reopen the prompt.')
          h.closePrompt(data.before, data.revision)
        } else {
          if (typeof data.stamp !== 'string') throw Error('Review the prompt before finishing.')
          h.end(undefined, undefined, { before: data.before, stamp: data.stamp })
        }
        break
      case 'protection': {
        const snapshot = h.current()
        const profile = diagnose(h, snapshot)
        const { exclusions } = snapshot
        return { ...profile, exclusions, canDetach: !import.meta.repickEditor }
      }
      case 'integration':
        configureAgent(h, data)
        break
      case 'background': {
        if (typeof data.enabled !== 'boolean') throw Error('Choose a recording mode.')
        if (!data.enabled) {
          h.set('autoResume', false)
          return background(h, 'stop').then(state)
        }
        if (import.meta.repickEditor) throw Error('Use the installed CLI for background recording.')
        if (h.recovery()?.state === 'Pending' || !h.current().files.size)
          throw Error('Check recovery and capture scope before recording.')
        if (service(h)) throw Error('Already recording in the background.')
        const previous = clock.status().recording
        clock.pause()
        return background(h, 'start')
          .then(() => {
            h.set('autoResume', false)
            return state()
          })
          .catch((error) => {
            if (previous && !service(h)) clock.start(h.setting('autoResume') === true)
            throw error
          })
      }
      case 'health':
        return diagnose(h)
      case 'verify':
        return h.verify()
      case 'verified':
        return recommended(h, data.id)
      case 'recovery':
        return recoveryPlan(h, data.id)
      case 'find':
        return find(h, data.query)
      case 'sessionplan': {
        const session = sessions(h.list()).find(
          (g) => g.id === data.id && g.base === data.base && g.count,
        )
        if (!session) throw Error('Refresh the session before reviewing it.')
        if (session.kind === 'prompt') return h.suggest([session.id])
        return h.suggest(undefined, undefined, undefined, [session.base, session.id])
      }
      case 'gitstatus':
        return gitStatus(h)
      case 'restoreintent': {
        if (typeof data.term !== 'string' || !data.term || !Number.isSafeInteger(data.id))
          throw Error('Review the matching history entry.')
        const plan = h.suggest(null, data.id, (n) => n.toLowerCase().includes(data.term))
        plan.notices = ['These are path matches. Review changes inside each file.']
        return explain(plan, [], data.keep)
      }
      case 'suggest': {
        const result = h.suggest(data.ids, data.restore)
        if (data.restore) return result
        return explain(
          result,
          h.list().filter((v) => data.ids.includes(v.id)),
          data.keep,
        )
      }
      case 'projects':
        return recents(h)
      case 'commits':
        return commits(h)
      case 'reviewdeleted':
        return { ...reviewMissing(h, data.files), state: state() }
      case 'import':
        importCommit(h, data.oid)
        break
      case 'preferences': {
        if (clock.status().recording || service(h))
          throw Error('Pause recording and stop the background recorder before changing settings.')
        h.settings(data)
        remember(h)
        break
      }
      case 'stage': {
        const { stamp, changes } = h.review(data.picks)
        if (stamp !== data.stamp) throw Error('Files changed. Refresh the review.')
        h.set('staged', { picks: data.picks, stamp })
        const rows = new Map(h.current().rows)
        for (const change of changes) {
          if (change.after) rows.set(change.name, change.after)
          else rows.delete(change.name)
        }
        return { stamp, checks: detectChecks(rows) }
      }
      case 'compare': {
        const result = h.compare(data.id, data.target, data.name)
        if (data.id === 0 && result.files)
          for (const file of result.files) if (needsReview(file.name)) file.review = true
        return result
      }
      case 'review':
        return h.review(data.picks)
      case 'apply':
        h.apply(data.picks, data.stamp)
        break
      case 'undo':
        h.undo(data.id)
        break
      case 'redo':
        h.redo(data.id)
        break
      case 'undoall':
        h.undoAll(data.id, data.depth)
        break
      case 'backup':
        return h.backup(data.id)
      case 'restorepaths':
        return h.restorePaths(data.id, data.depth)
      case 'checkpoint':
        h.save(data.label, 'checkpoint', null, h.capture(data.scopeId))
        break
      case 'remove':
        h.remove(data.id)
        break
      case 'start':
        h.locked(() => {
          clock.start(data.auto === true, h.capture(data.scopeId))
          h.set('autoResume', data.auto === true)
        })
        break
      case 'pause':
        h.set('autoResume', false)
        clock.pause()
        break
      default:
        throw Error('Unknown request.')
    }
    return state()
  }
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data:; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'",
    )
    const host = '127.0.0.1:' + req.socket.localPort
    function denied() {
      res.writeHead(403)
      res.end()
    }
    if (
      req.headers.host !== host ||
      (req.headers['sec-fetch-site'] === 'cross-site' && req.method !== 'GET')
    )
      return denied()
    const path = req.url
    if (path.startsWith('/practice/')) return practice(req, res, path.slice('/practice'.length))
    if (req.method === 'GET') {
      if (path === '/') {
        res.writeHead(302, { Location: '/__repick/' })
        return res.end()
      }
      const file = path === '/__repick/' ? 'viewer/code.html' : path.slice('/__repick/'.length)
      if (path !== '/__repick/' && !/^\/__repick\/assets\/[\w-]+\.(js|woff2|css|svg)$/.test(path))
        return denied()
      try {
        res.setHeader('Content-Type', mime[extname(file)])
        res.end(readFileSync(new URL('../ui/' + file, import.meta.url)))
      } catch {
        res.writeHead(404)
        res.end('Run npm run build:viewer in the Repick checkout.')
      }
      return
    }
    if (
      req.method !== 'POST' ||
      !/^\/api\/[a-z]+$/.test(path) ||
      req.headers.origin !== 'http://' + host ||
      req.headers['sec-fetch-site'] !== 'same-origin' ||
      req.headers['x-repick'] !== (path === '/api/session' ? 'viewer' : token)
    )
      return denied()
    res.setHeader('Content-Type', 'application/json')
    try {
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += chunk
        if (body.length > 128 * 1024) throw Error('Request too large.')
      }
      res.end(JSON.stringify(await api(path.slice(5), JSON.parse(body))))
    } catch (e) {
      res.statusCode = 400
      res.end(JSON.stringify({ error: e.message }))
    }
  })
  server.on('close', () => {
    clock.pause()
    h.close()
  })
  const port = await listen(server)
  if (!quick && !undoIds && !query && !compareId && recoverFile === undefined) clock.resume()
  if (clock.status().recording)
    console.log('  Recording saved edits. Pause disables automatic resume.')
  if (clock.status().notice) console.warn('  Recording paused. ' + clock.status().notice)
  console.log(
    '  ' +
      h.name +
      ' · Code history\n  Repick → http://127.0.0.1:' +
      port +
      '/__repick/\n  ' +
      (recoverFile === undefined
        ? 'Open the link to review files and save a checkpoint.'
        : 'Open the link to review saved files. Nothing is restored automatically.') +
      ' Ctrl+C stops the dashboard.',
  )
  return server
}
