import test from 'node:test'
import { strict as assert } from 'node:assert'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import repick from '@kazu-labs/repick'

test('A second Vite project combines two modules, exports a patch, applies it and undoes it', async (t) => {
  const root = mkdtempSync(resolve(tmpdir(), 'repick-project-'))
  process.env.REPICK_STORE = mkdtempSync(resolve(tmpdir(), 'repick-store-'))
  const write = (name, text) => writeFileSync(resolve(root, name), text)
  const read = (name) => readFileSync(resolve(root, name), 'utf8')
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe' })
  git('init', '--quiet')
  symlinkSync(resolve('node_modules'), resolve(root, 'node_modules'), 'dir')
  write('package.json', '{"type":"module"}')
  write(
    'index.html',
    '<style>.bg-blue-500 {background:blue}.bg-green-500 {background:green}.text-sm {font-size:12px}.text-lg {font-size:18px}.text-2xl {font-size:24px}</style><div id="root"></div><script type="module" src="/main.jsx"></script>',
  )
  write(
    'main.jsx',
    `import {createRoot} from 'react-dom/client'
 import Action from './Action.jsx'
 import Head from './Head.jsx'
 createRoot(document.querySelector('#root')).render(<><Head/><Action/><section data-mask>Private text</section></>)`,
  )
  write(
    'Action.jsx',
    `export default function Action(){ return <button data-rewind-id="Buy" className="bg-blue-500" onClick={e=>e.target.textContent='Done'}>Checkout</button> }`,
  )
  write(
    'Head.jsx',
    `export default function Head(){return <h1 className="text-sm" data-rewind-id="Title">My store</h1>}`,
  )
  git('add', 'Action.jsx', 'Head.jsx')
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'First example')
  git('branch', 'first-style')
  const a = read('Action.jsx').replace('bg-blue-500', 'bg-green-500')
  const h = read('Head.jsx').replace('text-sm', 'text-lg')
  write('Action.jsx', a)
  write('Head.jsx', h)
  let fail = false
  const protect = []
  const server = await createServer({
    configFile: false,
    root,
    server: { port: 3280, fs: { allow: [root, process.cwd()] } },
    cacheDir: resolve(root, '.cache'),
    plugins: [
      repick({
        name: 'Store',
        files: ['Action.jsx', 'Head.jsx'],
        ready: 'h1',
        protect,
        mask: ['[data-mask]'],
        async check(page) {
          await page.getByText('Checkout').click()
          await page.getByText('Done').waitFor()
          if (fail) throw Error('Save test failed')
        },
        async generate({ slots, index }) {
          if (index === 1) throw Error('Generator unavailable')
          return { [slots.find((s) => s.slot === 'Title').key]: 'text-2xl' }
        },
      }),
      react(),
    ],
  })
  await server.listen()
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  t.after(async () => {
    await browser.close()
    await server.close()
    rmSync(process.env.REPICK_STORE, { recursive: true, force: true })
    rmSync(root, { recursive: true, force: true })
  })
  const page = await browser.newPage()
  page.setDefaultTimeout(20000)
  const base = server.resolvedUrls.local[0]
  await page.goto(base + '__repick/')
  await page.getByRole('button', { name: 'Store' }).waitFor()
  const api = (action, params = {}) =>
    page.evaluate(
      async ({ action, params }) => {
        const { token } = await fetch('/__rewind/session', {
          headers: { 'X-Rewind': 'viewer' },
        }).then((r) => r.json())
        const res = await fetch('/__rewind/' + action, {
          method: 'POST',
          headers: { 'X-Rewind': token },
          body: JSON.stringify({ width: 1200, ...params }),
        })
        return res.json()
      },
      { action, params },
    )
  assert.equal((await api('state')).versions.length, 0)
  assert.equal((await page.request.post(base + '__rewind/undo')).status(), 400)
  const imported = await api('import', { ref: 'first-style' })
  assert.deepEqual(imported, { ids: [1] })
  const detail = await api('detail', { id: 1 })
  assert.ok(!JSON.stringify(detail.items).includes('Private text'))
  assert.match((await api('generate', { runs: 4, brief: 'large' })).error, /1–3/)
  const generated = await api('generate', { runs: 2, brief: 'large' })
  assert.deepEqual(generated, { ids: [2], failed: 1 })
  const { nodes, baseline } = await api('variants', { ids: [1, 2] })
  const picks = nodes.map((n) => ({ key: n.key, id: n.slot === 'Buy' ? 1 : 2 }))
  fail = true
  assert.match((await api('preview', { picks, baseline })).error, /Save test failed/)
  assert.equal(read('Action.jsx'), a)
  fail = false
  protect.push('h1')
  assert.match((await api('preview', { picks, baseline })).error, /Protected region changed/)
  protect.pop()
  const preview = await api('preview', { picks, baseline })
  assert.ok(preview.plan, preview.error)
  assert.equal(preview.frames[0].width, 390)
  assert.equal(preview.checks.types, false)
  assert.equal(preview.checks.interaction, true)
  write('review.patch', preview.patch)
  git('apply', '--check', 'review.patch')
  assert.match((await api('apply', { plan: preview.plan })).error, /unverified/)
  const applied = await api('apply', { plan: preview.plan, unverified: true })
  assert.equal(applied.journal?.status, 'Applied', applied.error)
  assert.equal(read('Action.jsx'), a.replace('bg-green-500', 'bg-blue-500'))
  assert.equal(read('Head.jsx'), h.replace('text-lg', 'text-2xl'))
  assert.equal((await api('undo', { id: applied.journal.id })).journal.status, 'Undone')
  assert.equal(read('Action.jsx'), a)
  assert.equal(read('Head.jsx'), h)
})
