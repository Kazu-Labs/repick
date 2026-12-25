import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, symlinkSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { chromium } from 'playwright-core'

const cli = resolve(dirname(fileURLToPath(import.meta.resolve('@kazu-labs/repick'))), 'cli.mjs')

test('Web CLI gives setup help before starting Vite when the component is ambiguous', (t) => {
  const cwd = mkdtempSync(resolve(tmpdir(), 'repick-empty-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' })
  assert.match(run('--help').stdout, /Usage:/)
  assert.match(run('--web').stderr, /Choose a component/)
  assert.match(run('src/Missing.tsx').stderr, /Cannot find/)
})

test(
  'Web CLI starts the viewer for an existing React app without writing configuration',
  { timeout: 40000 },
  async (t) => {
    const base = mkdtempSync(resolve(tmpdir(), 'repick-cli-'))
    const cwd = resolve(base, 'app')
    mkdirSync(resolve(cwd, 'src'), { recursive: true })
    symlinkSync(resolve('node_modules'), resolve(cwd, 'node_modules'), 'junction')
    const write = (path, source) => writeFileSync(resolve(cwd, path), source)
    write('package.json', '{"type":"module"}')
    write('index.html', '<div id="root"></div><script type="module" src="/src/App.jsx"></script>')
    write(
      'src/App.jsx',
      `import React from 'react'
    import {createRoot} from 'react-dom/client'
    function App(){return <button className="item">Checkout</button>}
    createRoot(document.getElementById('root')).render(<App/>)`,
    )
    const child = spawn(process.execPath, [cli, '--web'], {
      cwd,
      env: { ...process.env, REPICK_STORE: resolve(base, 'history'), NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let browser
    t.after(async () => {
      await browser?.close()
      if (child.exitCode === null && !child.signalCode) {
        const exited = once(child, 'exit')
        child.kill()
        await exited
      }
      rmSync(base, { recursive: true, force: true })
    })
    let output = ''
    const url = await new Promise((done, fail) => {
      child.on('error', fail)
      child.once('exit', () => fail(Error(output)))
      for (const stream of [child.stdout, child.stderr])
        stream.on('data', (chunk) => {
          output += chunk
          const match = output.match(/http:\/\/127\.0\.0\.1:\d+\/__repick\//)
          if (match) done(match[0])
        })
    })
    browser = await chromium.launch({
      executablePath:
        process.env.CHROMIUM_PATH ||
        (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    })
    const page = await browser.newPage()
    page.setDefaultTimeout(12000)
    await page.goto(url)
    await page.getByRole('button', { name: 'Record', exact: true }).waitFor()
    await page.frameLocator('iframe').locator('button[data-rw]').waitFor()
    assert.equal(existsSync(resolve(cwd, 'vite.config.js')), false)
  },
)
