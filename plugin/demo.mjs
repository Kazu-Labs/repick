import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { listen } from './launch.mjs'
// Only packaged demo assets are addressable. The practice session never opens user history.
export async function demo() {
  const assets = new Map([
    ['/', ['index.html', 'text/html']],
    ['/demo.css', ['demo.css', 'text/css']],
    ['/demo.js', ['demo.js', 'text/javascript']],
    ['/walkthrough.mp4', ['walkthrough.mp4', 'video/mp4']],
  ])
  const server = createServer((req, res) => {
    const entry = assets.get(req.url)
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
  })
  console.log('  Repick demo → http://127.0.0.1:' + (await listen(server)) + '/')
  return server
}
