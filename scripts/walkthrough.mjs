// Record the real dashboard against a disposable checkout. Requires Chromium and ffmpeg.
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  realpathSync,
  mkdirSync,
  rmSync,
  existsSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { history } from '../plugin/history.mjs'
import { dashboard } from '../plugin/code-server.mjs'
const base = realpathSync(mkdtempSync(resolve(tmpdir(), 'repick-film-')))
const root = resolve(base, 'coastline')
mkdirSync(root)
process.env.REPICK_STORE = resolve(base, 'history')
const h = history(root)
const original = readFileSync('examples/python/checkout.py', 'utf8')
const write = (text) => writeFileSync(resolve(root, 'checkout.py'), text)
write(original.replace(' * item["quantity"]', ''))
h.save('Checkout baseline')
h.begin('Fix cart quantities', 'Codex', 'checkout')
write(original.replace('75', '50'))
h.end()
const server = await dashboard(h)
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH ||
    (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
})
const movie = spawn(
  'ffmpeg',
  [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-f',
    'image2pipe',
    '-framerate',
    '12',
    '-i',
    '-',
    '-an',
    '-c:v',
    'libx264',
    '-threads',
    '3',
    '-crf',
    '19',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    'site/walkthrough.mp4',
  ],
  { stdio: ['pipe', 'ignore', 'inherit'] },
)
const finished = once(movie, 'exit')
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    colorScheme: 'light',
    bypassCSP: true,
  })
  page.setDefaultTimeout(6000)
  await page.goto('http://127.0.0.1:' + server.address().port + '/__repick/')
  const button = (name) => page.getByRole('button', { name, exact: true })
  await button('View prompt diff').click()
  await page.locator('pre.patch').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.addStyleTag({
    content:
      '#root{height:820px}dialog{margin-top:80px;max-height:720px}#caption{position:fixed;bottom:0;left:0;width:100%;height:80px;display:flex;align-items:center;padding-left:40px;background:#1a1b1c;color:#fff;z-index:9999;font:500 23px system-ui;letter-spacing:-.5px}#caption:before{content:"◀◀";color:tomato;margin-right:20px;font-size:18px}#cursor{pointer-events:none;position:fixed;z-index:10000;width:22px;height:22px;border-radius:50%;background:#ef543d9e;box-shadow:0 0 0 5px #ef543d30;border:2px solid white;transform:translate(-50%,-50%)}',
  })
  let frame = 0,
    x = 1000,
    y = 650,
    message = ''
  async function hold(seconds, caption, loc) {
    const count = Math.round(seconds * 12)
    if (caption) message = caption
    const box = loc ? await loc.boundingBox() : null
    if (loc && !box) throw Error('Control unavailable')
    const dx = box ? box.x + box.width / 2 : x,
      dy = box ? box.y + box.height / 2 : y
    if (loc) await page.mouse.move(dx, dy)
    let bytes
    const steps = Math.min(count, loc ? 7 : 1)
    for (let i = 0; i < count; i++) {
      if (i < steps) {
        const p = 1 - (1 - (i + 1) / steps) ** 3
        await page.evaluate(
          ({ x, y, message }) => {
            const root = document.querySelector('dialog') || document.body
            for (const id of ['cursor', 'caption']) {
              let el = document.getElementById(id)
              if (!el) {
                el = document.createElement('div')
                el.id = id
              }
              if (el.parentNode !== root) root.append(el)
              if (id === 'cursor') {
                el.style.left = x + 'px'
                el.style.top = y + 'px'
              } else el.textContent = message
            }
          },
          { x: x + (dx - x) * p, y: y + (dy - y) * p, message },
        )
        bytes = await page.screenshot({ animations: 'disabled' })
      }
      if (!movie.stdin.write(bytes)) await once(movie.stdin, 'drain')
      frame++
    }
    x = dx
    y = dy
  }
  async function click(seconds, text, loc) {
    await hold(seconds, text, loc)
    await loc.click()
    await page.waitForTimeout(220)
  }
  await hold(4, 'One prompt fixed quantities and changed the free shipping threshold.')
  await click(
    4,
    'Open the safety checkpoint from before the prompt.',
    page.locator('.timeline button').filter({ hasText: 'Before' }),
  )
  await page.getByLabel('Compare with').selectOption('0')
  await button('Pick parts').waitFor()
  await click(3, 'Compare the saved code with your working files.', button('Pick parts'))
  await click(
    3,
    'Select just the shipping function.',
    page.getByRole('button', { name: /shipping.*Working line/ }),
  )
  await click(2, 'Leave the new quantity calculation in place.', button('Done'))
  await click(3, 'Review the selected change before writing to disk.', button('Review picks'))
  await click(4, 'Only the threshold changes back to $75.', button('Apply restore'))
  await page.getByText(/Last restore/).waitFor()
  if (readFileSync(resolve(root, 'checkout.py'), 'utf8') !== original)
    throw Error('Unexpected contents')
  await hold(4, 'The quantity fix remains. Undo is available if you need it.', button('Undo'))
  await hold(3, 'Repick   ·   Local code history, with or without Git.')
  if (frame !== 360) throw Error('Unexpected frame count')
} finally {
  movie.stdin.end()
  await browser.close()
  server.close()
  rmSync(base, { recursive: true, force: true })
  if ((await finished)[0] !== 0) throw Error('Video encoding failed.')
}
