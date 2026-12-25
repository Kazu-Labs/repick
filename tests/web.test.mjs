import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  readFileSync,
  symlinkSync,
  existsSync,
} from 'node:fs'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { analyze, plan, file } from '../plugin/source.mjs'
import { detect, listen, localURL, staticSite } from '../plugin/launch.mjs'

function fixture(t) {
  const dir = mkdtempSync(resolve(tmpdir(), 'repick-web-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
const button = '<button id="buy" class="red">Order</button>'
const style = '<style>.red{color:red}.blue{color:blue}</style>'
test('templates accept only named, literal styles and preserve the rest of the file', () => {
  for (const [name, source] of [
    ['index.html', button],
    ['src/app/app.html', button],
    ['src/App.vue', '<template>' + button + '</template>'],
    [
      'app/page.js',
      'export default function Page(){return ' + button.replace('class=', 'className=') + '}',
    ],
    ['src/routes/+page.svelte', button],
    ['src/pages/index.astro', '---\nconst x=1\n---\n' + button],
    ['styles.css', '.action { color: red; }'],
    ['styles.module.css', '.action { color: red; }'],
    ['app/page.jsx', 'export default ()=> <button id="buy" style={{color:"red"}}>Order</button>'],
    ['inline.html', '<main id="main" style="color: red;">Order</main>'],
  ]) {
    const now = source.replace('red', 'blue').replace('Order', 'Confirm')
    const [node] = analyze(now, name, true)
    assert.ok(node, name)
    const edit = plan(now, source, node.key, name, true)
    assert.equal(edit.next, source.replace('Order', 'Confirm'))
  }
  for (const extra of [
    ':class="theme"',
    '[class.active]="ok"',
    'class:active={ok}',
    '{...props}',
    'v-bind="rest"',
    'class="other"',
  ]) {
    assert.deepEqual(
      analyze(button.replace('<button', '<button ' + extra), 'src/App.html', true),
      [],
    )
  }
  for (const expr of ['getStyle()', '{color: palette.red}', '{...custom}', '{color:"url(test)"}']) {
    assert.deepEqual(analyze('<button id="buy" style={' + expr + '}/>', 'page.jsx', true), [])
  }
  for (const name of ['a.css', 'theme.module.css']) {
    for (const css of [
      '.a{color:red}.a{color:blue}',
      '.a:hover{color:red}',
      '.a{background:url(foo)}',
      '@media(screen){.a{color:red}}',
    ])
      assert.deepEqual(analyze(css, name, true), [])
  }
})
test('local origin, file and static serving boundaries', async (t) => {
  for (const target of [
    'https://localhost:3000',
    'http://localhost.example.org',
    'http://localhost@remote.example',
    'http://127.0.0.1/?token=x',
    'file:///tmp',
    'http://name:pass@localhost',
  ])
    assert.throws(() => localURL(target))
  assert.throws(() => localURL('http://localhost', '//other'))
  assert.equal(localURL('http://[::1]:3210', '/shop').pathname, '/shop')
  const root = fixture(t)
  writeFileSync(resolve(root, 'index.html'), button)
  writeFileSync(resolve(root, '.private.js'), 'hidden')
  symlinkSync(resolve(root, '.private.js'), resolve(root, 'link.js'))
  for (const path of ['../index.html', 'link.js', '.private.js', 'node_modules/a.css'])
    assert.throws(() => file(root, path))
  const server = staticSite(root)
  const port = await listen(server)
  t.after(() => server.close())
  for (const path of ['/.private.js', '/link.js', '/%2Ftmp/file.js', '/node_modules/deps.js']) {
    assert.equal((await fetch('http://127.0.0.1:' + port + path)).status, 404)
  }
  assert.equal(detect(root).framework, 'HTML')
  assert.deepEqual(detect(root, [], 'http://localhost:3000').files, [])
  mkdirSync(resolve(root, 'app'))
  writeFileSync(resolve(root, 'app/page.tsx'), '')
  writeFileSync(resolve(root, 'package.json'), '{"dependencies":{"next":"16"}}')
  assert.deepEqual(detect(root).files, ['app/page.tsx'])
})
async function openViewer(t, root, args = []) {
  const cli = resolve('plugin/cli.mjs')
  const child = spawn(process.execPath, [cli, ...args], {
    cwd: root,
    env: { ...process.env, REPICK_STORE: root + '-history', NO_COLOR: '1' },
  })
  let browser
  t.after(async () => {
    await browser?.close()
    if (child.exitCode === null && !child.signalCode) {
      const done = once(child, 'exit')
      child.kill()
      await done
    }
    rmSync(root + '-history', { recursive: true, force: true })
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
  page.setDefaultTimeout(15000)
  await page.goto(url)
  await page.locator('.page img').first().waitFor()
  assert.equal(await page.locator('iframe').count(), 0)
  const session = await page.evaluate(() =>
    fetch('/__rewind/session', { headers: { 'X-Rewind': 'viewer' } }).then((r) => r.json()),
  )
  const api = (action, data = {}) =>
    page.evaluate(
      async ({ action, data, token }) => {
        const res = await fetch('/__rewind/' + action, {
          method: 'POST',
          headers: { 'X-Rewind': token },
          body: JSON.stringify({ width: 1200, ...data }),
        })
        return res.json()
      },
      { action, data, token: session.token },
    )
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await click('Record')
  await click('Start recording')
  await page.locator('.tile').first().waitFor()
  return { page, api, session, click }
}
test(
  'URL only records a server-rendered site without source access, follows no external redirect, masks labels and compares edits',
  { timeout: 50000 },
  async (t) => {
    const root = fixture(t)
    let calls = 0,
      caption = 'Order'
    const other = createServer((_, res) => {
      calls++
      res.end()
    })
    const otherPort = await listen(other)
    const server = createServer((req, res) => {
      if (req.url === '/redirect') {
        res.writeHead(302, { location: 'http://127.0.0.1:' + otherPort + '/' })
        res.end()
        return
      }
      res.setHeader('content-type', 'text/html')
      res.end(
        '<main><button>' +
          caption +
          '</button><button data-rewind-mask>Private</button><img src="/redirect"></main>',
      )
    })
    const port = await listen(server)
    t.after(() => {
      server.close()
      other.close()
    })
    const { api, session, page, click } = await openViewer(t, root, [
      '--url',
      'http://127.0.0.1:' + port,
    ])
    assert.deepEqual(session.files, [])
    assert.match((await api('apply')).error, /Read-only/)
    assert.equal(await page.getByRole('button', { name: 'Cherry' }).count(), 0)
    caption = 'Checkout'
    await page.locator('.tile').nth(1).waitFor()
    await click('Pause')
    await page.getByTitle('Compare versions').click()
    await page.locator('.page img').nth(1).waitFor()
    assert.deepEqual((await api('detail', { id: 1 })).nodes, [])
    assert.doesNotMatch(JSON.stringify(await api('detail', { id: 1 })), /Private/)
    assert.equal(calls, 0)
  },
)
test(
  'standalone HTML supports Rewind, Cherry, CSS and inline previews, stale checks and undo',
  { timeout: 65000 },
  async (t) => {
    const root = fixture(t)
    const write = (name, value) => writeFileSync(resolve(root, name), value)
    const html =
      style +
      '<link rel="stylesheet" href="/theme.css">' +
      button +
      '<p id="title" style="color:red">Hello</p><b class="badge">Sale</b>'
    write('index.html', html)
    write('theme.css', '.badge { color:red }')
    const { api, page, click } = await openViewer(t, root, ['index.html', 'theme.css'])
    const current = html
      .replace('class="red"', 'class="blue"')
      .replace('style="color:red"', 'style="color:blue"')
      .replace('Order', 'Pay')
    write('index.html', current)
    write('theme.css', '.badge { color:blue }')
    await page.locator('.tile').nth(1).waitFor()
    await click('Pause')
    const old = await api('detail', { id: 1 })
    assert.equal(old.nodes.length, 3)
    const picks = old.nodes.map(({ key }) => ({ id: 1, key }))
    const preview = await api('preview', { picks })
    assert.ok(preview.plan, preview.error)
    assert.equal(preview.frames.length, 1)
    assert.equal(readFileSync(resolve(root, 'index.html'), 'utf8'), current)
    write('index.html', current + ' ')
    assert.match((await api('apply', { plan: preview.plan, unverified: true })).error, /Stale/)
    write('index.html', current)
    await click('Cherry')
    await page.locator('.snapshotCandidate img').nth(2).waitFor()
    await page.getByRole('button', { name: 'buy from A' }).click()
    await page.locator('.snapshotCandidate img').nth(2).waitFor()
    await click('Rewind')
    await page.locator('.tile').first().click()
    await click('Inspect')
    await click('Element list')
    await page.getByRole('button', { name: /button Order/ }).click()
    await click('Preview style')
    await page.getByText('Accept unverified checks').click()
    await click('Apply to button')
    await page.getByRole('button', { name: 'Undo', exact: true }).waitFor()
    assert.equal(
      readFileSync(resolve(root, 'index.html'), 'utf8'),
      current.replace('class="blue"', 'class="red"'),
    )
    await click('Undo')
    await page.getByText('Undone', { exact: true }).waitFor()
    assert.equal(readFileSync(resolve(root, 'index.html'), 'utf8'), current)
  },
)
