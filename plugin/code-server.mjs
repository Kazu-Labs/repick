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
    notice = ''
  function pause() {
    clearInterval(timer)
    timer = null
  }
  function start() {
    if (timer) return
    h.save('Recording started', 'auto')
    notice = ''
    timer = setInterval(() => {
      try {
        h.save('File changes', 'auto')
      } catch (e) {
        notice = e.message
        if (headless) {
          console.error('Repick paused. ' + notice)
          process.exitCode = 1
        }
        pause()
      }
    }, 2000)
  }
  return { start, pause, status: () => ({ recording: !!timer, notice }) }
}
export async function dashboard(h) {
  const token = randomUUID()
  const clock = recorder(h)
  const state = () => ({
    name: h.name,
    versions: h.list(),
    recovery: h.recovery(),
    ...clock.status(),
  })
  function api(action, data) {
    switch (action) {
      case 'session':
        return { token, ...state() }
      case 'state':
        return state()
      case 'compare':
        return h.compare(data.id, data.target, data.name)
      case 'review':
        return h.review(data.picks)
      case 'apply':
        h.apply(data.picks, data.stamp)
        break
      case 'undo':
        h.undo(data.id)
        break
      case 'backup':
        return h.backup()
      case 'checkpoint':
        h.save(data.label)
        break
      case 'remove':
        h.remove(data.id)
        break
      case 'start':
        clock.start()
        break
      case 'pause':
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
      res.end(JSON.stringify(api(path.slice(5), JSON.parse(body))))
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
  console.log(
    '  ' +
      h.name +
      ' · Code history\n  Repick → http://127.0.0.1:' +
      port +
      '/__repick/\n  Open the link to record. Use --web for visual history.',
  )
  return server
}
