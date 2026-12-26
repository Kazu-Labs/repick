import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { listen } from './launch.mjs'
// Only packaged demo assets are addressable. The practice session never opens user history.
const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/demo.css', ['demo.css', 'text/css']],
  ['/demo.js', ['demo.js', 'text/javascript']],
  ['/inter.woff2', ['inter.woff2', 'font/woff2']],
  ['/lora.woff2', ['lora.woff2', 'font/woff2']],
  ['/walkthrough.mp4', ['walkthrough.mp4', 'video/mp4']],
])
export function practice(req, res, path) {
  const entry = assets.get(path)
  if (
    !entry ||
    req.headers.host !== '127.0.0.1:' + req.socket.localPort ||
    !['GET', 'HEAD'].includes(req.method)
  ) {
    res.writeHead(404)
    res.end()
    return
  }
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  )
  res.setHeader('Content-Type', entry[1])
  try {
    res.end(readFileSync(new URL('../site/' + entry[0], import.meta.url)))
  } catch {
    res.writeHead(404)
    res.end()
  }
}
export async function demo() {
  const server = createServer((req, res) => practice(req, res, req.url))
  console.log('  Repick demo → http://127.0.0.1:' + (await listen(server)) + '/')
  return server
}
