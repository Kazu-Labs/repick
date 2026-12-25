import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { dirname, resolve, extname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawn } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import { file } from './source.mjs'

const host = '127.0.0.1'
export function localURL(value, route) {
  const url = new URL(value)
  if (
    url.protocol !== 'http:' ||
    !['localhost', host, '[::1]'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.port === '0'
  )
    throw Error(
      'Use a local HTTP URL without credentials, query or fragment, e.g. http://localhost:3000.',
    )
  if (route !== undefined) {
    if (!/^\/(?!\/)[\w./-]*$/.test(route)) throw Error('Choose a local route starting with /.')
    url.pathname = route
  }
  return url
}

export function detect(root, paths = [], url) {
  const has = (f) => existsSync(resolve(root, f))
  const pkg =
    !url && has('package.json')
      ? JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
      : {}
  const deps = { ...pkg.dependencies, ...pkg.devDependencies }
  const first = (...names) => names.find(has)
  let framework = 'Local site',
    engine,
    entry
  if (has('manage.py')) framework = 'Django'
  else if (has('artisan')) framework = 'Laravel'
  else if (has('config/routes.rb')) framework = 'Rails'
  else if (deps.next) {
    framework = 'Next.js'
    engine = 'next'
    entry = first(
      ...['app/page', 'src/app/page', 'pages/index', 'src/pages/index'].flatMap((p) =>
        ['tsx', 'jsx', 'js'].map((e) => p + '.' + e),
      ),
    )
  } else if (deps.nuxt) {
    framework = 'Nuxt'
    engine = 'nuxt'
    entry = first('app/pages/index.vue', 'pages/index.vue', 'app/app.vue', 'app.vue')
  } else if (deps.astro) {
    framework = 'Astro'
    engine = 'astro'
    entry = first('src/pages/index.astro')
  } else if (has('angular.json') || deps['@angular/core']) {
    framework = 'Angular'
    engine = '@angular/cli'
    entry = first('src/app/app.html', 'src/app/app.component.html')
  } else if (deps.svelte || deps['@sveltejs/kit'] || has('src/App.svelte')) {
    framework = deps['@sveltejs/kit'] ? 'SvelteKit' : 'Svelte'
    engine = 'vite'
    entry = first('src/routes/+page.svelte', 'src/App.svelte')
  } else if (deps.vue || has('src/App.vue')) {
    framework = 'Vue'
    engine = 'vite'
    entry = first('src/App.vue')
  } else if (deps.vite || has('src/App.jsx') || has('src/App.tsx')) {
    const react = deps.react || has('src/App.jsx') || has('src/App.tsx')
    framework = react ? 'React + Vite' : 'Vite'
    engine = 'vite'
    entry = react ? first('src/App.tsx', 'src/App.jsx') : first('index.html')
  } else if (has('index.html') || paths[0]?.endsWith('.html')) {
    framework = 'HTML'
    engine = 'static'
    entry = first('index.html') || paths[0]
  }
  if (url && paths.length) {
    const format = extname(paths[0])
    framework =
      {
        '.vue': 'Vue',
        '.svelte': 'Svelte',
        '.astro': 'Astro',
        '.jsx': 'JSX',
        '.tsx': 'TSX',
        '.html': 'HTML',
        '.css': 'CSS',
      }[format] || framework
  }
  const files = paths.length ? paths : !url && entry ? [entry] : []
  for (const f of files) {
    if (!has(f)) throw Error('Cannot find ' + f + '. Run Repick from your app root.')
    file(root, f)
  }
  const plugin =
    !url &&
    engine === 'vite' &&
    framework === 'React + Vite' &&
    files.length > 0 &&
    files.every((f) => /\.[jt]sx$/.test(f))
  return { framework, engine, files, plugin, entry }
}

const contentTypes = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.avif': 'image/avif',
  '.ttf': 'font/ttf',
}
export function staticSite(root) {
  return createServer((req, res) => {
    try {
      if (
        !['GET', 'HEAD'].includes(req.method) ||
        req.headers.host !== host + ':' + req.socket.localPort ||
        req.headers['sec-fetch-site'] === 'cross-site'
      )
        throw Error()
      let path = decodeURIComponent(new URL(req.url, 'http://' + host).pathname).slice(1)
      if (!path || path.endsWith('/')) path += 'index.html'
      const type = contentTypes[extname(path)]
      if (
        !type ||
        path
          .split('/')
          .some((p) => !p || p.startsWith('.') || p === 'node_modules' || /[\\:\0]/.test(p))
      )
        throw Error()
      const filename = resolve(root, path)
      if (realpathSync(filename) !== filename || !statSync(filename).isFile()) throw Error()
      res.setHeader('Content-Type', type)
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'no-store')
      res.end(readFileSync(filename))
    } catch {
      res.statusCode = 404
      res.end()
    }
  })
}

export async function listen(server) {
  server.listen(0, host)
  await once(server, 'listening')
  return server.address().port
}
const resolvePackage = (name) => {
  try {
    return createRequire(resolve('package.json')).resolve(name + '/package.json')
  } catch {
    throw Error('Install your project dependencies first or use --url http://localhost:3000.')
  }
}
export async function vite() {
  const from = createRequire(resolve('package.json'))
  resolvePackage('vite')
  return import(pathToFileURL(from.resolve('vite')))
}
export async function launch(engine) {
  if (engine === 'static') {
    const server = staticSite(process.cwd())
    return { port: await listen(server), close: () => server.close() }
  }
  if (engine === 'vite') {
    const { createServer } = await vite()
    const server = await createServer({ server: { host, open: false } })
    await server.listen()
    return { port: server.httpServer.address().port, close: () => server.close() }
  }
  const manifest = resolvePackage(engine)
  const bin = JSON.parse(readFileSync(manifest, 'utf8')).bin
  const path = resolve(dirname(manifest), bin[engine === '@angular/cli' ? 'ng' : engine])
  const probe = createServer()
  const port = await listen(probe)
  await new Promise((done) => probe.close(done))
  const args = [
    engine === '@angular/cli' ? 'serve' : 'dev',
    engine === 'next' ? '--hostname' : '--host',
    host,
    '--port',
    String(port),
  ]
  const child = spawn(process.execPath, [path, ...args], {
    stdio: 'inherit',
    detached: process.platform !== 'win32',
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: '1',
      ASTRO_TELEMETRY_DISABLED: '1',
      NUXT_TELEMETRY_DISABLED: '1',
      NG_CLI_ANALYTICS: 'false',
    },
  })
  const close = () => {
    if (!child.pid) return
    try {
      if (process.platform === 'win32') child.kill()
      else process.kill(-child.pid, 'SIGTERM')
    } catch {}
  }
  process.once('exit', close)
  const stop = () => {
    close()
    process.exit()
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  let failed = false
  child.on('error', () => {
    failed = true
  })
  for (let i = 0; i < 180; i++) {
    if (failed || child.exitCode !== null || child.signalCode) break
    const { connect } = await import('node:net')
    const ready = await new Promise((done) => {
      const socket = connect(port, host)
      socket.once('connect', () => {
        socket.destroy()
        done(true)
      })
      socket.once('error', () => done(false))
    })
    if (ready) return { port, close }
    await wait(250)
  }
  close()
  throw Error(
    'Could not start the app. Start your dev server and use --url with its local address.',
  )
}
