import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  mkdirSync,
  symlinkSync,
  linkSync,
  existsSync,
  unlinkSync,
  chmodSync,
  statSync,
} from 'node:fs'
import { dirname, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { chromium } from 'playwright-core'
import { history } from '../plugin/history.mjs'
import { segments } from '../plugin/segments.mjs'
import { listen } from '../plugin/launch.mjs'
import { storage } from '../plugin/worktree.mjs'
import { DatabaseSync } from 'node:sqlite'
const cli = resolve('plugin/cli.mjs')
function setup(t) {
  const base = mkdtempSync(resolve(tmpdir(), 'repick-code-'))
  const root = resolve(base, 'demo')
  mkdirSync(root)
  const old = process.env.REPICK_STORE
  process.env.REPICK_STORE = resolve(base, 'history')
  const h = history(root)
  const path = (name) => resolve(root, name)
  const write = (name, text) => {
    mkdirSync(dirname(path(name)), { recursive: true })
    writeFileSync(path(name), text)
  }
  const read = (name) => readFileSync(path(name), 'utf8')
  const run = (args, input) =>
    spawnSync(process.execPath, [cli, ...args], {
      encoding: 'utf8',
      cwd: root,
      input,
      timeout: 10000,
    })
  const pick = (id, name, label) => {
    const { stamp, choices } = h.compare(id, 0, name)
    const key = label ? choices.find((c) => c.label === label)?.key : 'file'
    assert.ok(key, label)
    return { id, name, key, stamp }
  }
  t.after(() => {
    h.close()
    if (old) process.env.REPICK_STORE = old
    else delete process.env.REPICK_STORE
    rmSync(base, { recursive: true, force: true })
  })
  return { base, root, h, path, write, read, run, pick }
}

test('scope skips dependencies, binary, credentials, ignored files and links, including nested rules', (t) => {
  const { h, path, write, base } = setup(t)
  for (const name of [
    '.env.local',
    'credentials.json',
    'auth.json',
    'node_modules/x.js',
    'target/app.rs',
    'venv/python',
    '.ssh/config',
    'cert.pem',
    'a/generated/out.py',
    'a/tmp.txt',
    'one.xyz',
    'private/api.ts',
  ])
    write(name, 'secret')
  write('a/.gitignore', 'generated/\n*.txt\n!keep.txt')
  write('a/keep.txt', 'keep')
  write('.repickignore', 'one.xyz\nprivate/')
  write('blob', Buffer.from([0, 1, 2]))
  write('binary', Buffer.from([0xff]))
  write('huge', 'a'.repeat(1048577))
  write('code', '-----BEGIN PRIVATE KEY-----')
  write('main.unknown', 'good')
  write('auth/login.py', 'def login(): pass')
  write('a/b/hello world.🍎', 'ok')
  write('link-target', 'never')
  linkSync(path('link-target'), path('hardlink'))
  symlinkSync(path('main.unknown'), path('alias'))
  symlinkSync(base, path('outside'))
  const names = [...h.current().files.keys()]
  assert.deepEqual(names, [
    '.repickignore',
    'a/.gitignore',
    'a/b/hello world.🍎',
    'a/keep.txt',
    'auth/login.py',
    'main.unknown',
  ])
  const id = h.save('Scope')
  assert.throws(() => h.compare(id, 0, '../outside'))
  process.env.REPICK_STORE = path('local')
  assert.throws(() => storage(h.root), /outside/)
})
test('checkpoint, combine functions across versions, review, apply, undo and handle conflicts', (t) => {
  const { h, write, read, pick } = setup(t)
  const file = 'checkout.ts'
  const text = (x, y) =>
    'export function price(){return ' + x + '}\nexport const tax=()=>' + y + '\n'
  write(file, text(1, 2))
  write('cli.go', 'one\n')
  const a = h.save('First')
  assert.equal(h.save('auto', 'auto'), null)
  write(file, text(3, 4))
  const b = h.save('Second')
  write(file, text(5, 6))
  write('cli.go', 'two\n')
  assert.match(h.compare(a, b, file).diff, /tax/)
  const picks = [pick(a, file, 'price'), pick(b, file, 'tax'), pick(a, 'cli.go', 'Line 1')]
  const { stamp } = h.review(picks)
  assert.throws(() => h.review([...picks, pick(b, file, 'price')]), /Overlapping/)
  write('cli.go', 'edited')
  assert.throws(() => h.apply(picks, stamp), /changed/)
  assert.equal(read(file), text(5, 6))
  write('cli.go', 'two\n')
  assert.throws(() => h.apply(picks, 'invalid'), /changed/)
  const saved = h.apply(picks, stamp)
  assert.equal(read(file), text(1, 4))
  assert.equal(read('cli.go'), 'one\n')
  write('cli.go', 'do not touch')
  assert.throws(() => h.undo(saved.id), /changed/)
  assert.equal(read(file), text(1, 4))
  write('cli.go', 'one\n')
  h.undo(saved.id)
  assert.equal(read(file), text(5, 6))
  assert.equal(read('cli.go'), 'two\n')
  h.remove(a)
  assert.throws(() => h.compare(a))
  assert.equal(h.compare(b, 0, 'cli.go').old.text, 'one\n')
})
test('deleted directories, executable modes, additions, interrupted restores and changed exclusions', (t) => {
  const { h, root, write, read, pick, path, base } = setup(t)
  write('bin/task', 'run')
  chmodSync(path('bin/task'), 0o755)
  const id = h.save('Baseline')
  rmSync(path('bin'), { recursive: true })
  write('empty.txt', '')
  const picks = [pick(id, 'bin/task'), pick(id, 'empty.txt')]
  const { stamp } = h.review(picks)
  write('.repickignore', 'bin/')
  assert.throws(() => h.apply(picks, stamp), /ignored/)
  unlinkSync(path('.repickignore'))
  symlinkSync(base, path('bin'))
  assert.throws(() => h.apply(picks, stamp), /Unsafe/)
  unlinkSync(path('bin'))
  const saved = h.apply(picks, stamp)
  assert.equal(read('bin/task'), 'run')
  assert.equal(statSync(path('bin/task')).mode & 0o777, 0o755)
  assert.equal(existsSync(path('empty.txt')), false)
  const db = new DatabaseSync(storage(root))
  db.exec("UPDATE recovery SET state='Pending'")
  db.close()
  write('empty.txt', '')
  h.undo(saved.id)
  assert.equal(existsSync(path('bin/task')), false)
  assert.equal(read('empty.txt'), '')
})
test('Python methods, notebook cells, ambiguous symbols and fallback edits', () => {
  const choices = (file, before, after) =>
    segments(file, { text: after }, { text: before }).map((c) => c.label)
  const code = 'class Account:\n    def debit(self):\n        return 42\n'
  assert.ok(choices('account.py', code, code.replace('42', '30')).includes('Account.debit'))
  const book = JSON.stringify({ cells: [{ id: 'run', source: ['print(1)'] }] })
  assert.ok(choices('a.ipynb', book, book.replace('1', '2')).includes('Cell run'))
  assert.deepEqual(choices('demo.py', code + code, (code + code).replace('42', '3')), ['Line 3'])
  assert.deepEqual(choices('input.xyz', 'a\r\nb\r\n', 'a\r\nc\r\n'), ['Line 2'])
})
test('CLI checkpoints, commands, API response, screenshots and stdio MCP work with a shared private history', async (t) => {
  const { h, run, write, root } = setup(t)
  write('main.rs', 'fn main() {}')
  assert.equal(run(['checkpoint', 'Rust']).status, 0)
  write('main.rs', 'fn main(){println!("hello")}')
  assert.match(run(['diff', '1', 'main.rs']).stdout, /println/)
  const result = run(['test', '--', process.execPath, '-e', 'console.log(123);process.exit(3)'])
  assert.equal(result.status, 3)
  assert.equal(h.compare(1, 2).to.status, 3)
  assert.match(h.compare(1, 2).to.text, /123/)
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json')
    res.end('{"passed":true}')
  })
  const port = await listen(server)
  t.after(() => server.close())
  const child = spawn(process.execPath, [cli, 'probe', 'http://127.0.0.1:' + port], { cwd: root })
  assert.equal((await once(child, 'exit'))[0], 0)
  assert.equal(h.compare(3).from.status, 200)
  assert.match(h.compare(3).from.text, /passed/)
  assert.notEqual(run(['probe', 'https://example.org']).status, 0)
  write(
    'device.png',
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
      'base64',
    ),
  )
  assert.equal(run(['image', 'device.png']).status, 0)
  assert.match(h.compare(4).from.image, /^data:image\/png;base64,/)
  const requests = [
    ['initialize', { protocolVersion: '2025-06-18' }],
    ['tools/list'],
    ['tools/call', { name: 'repick_checkpoint', arguments: { label: 'Agent' } }],
    ['tools/call', { name: 'repick_diff', arguments: { id: 1, file: 'main.rs' } }],
    ['tools/call', { name: 'apply' }],
    ['tools/call', { name: 'repick_find', arguments: { query: 'main.rs today' } }],
    ['tools/call', { name: 'repick_preview', arguments: { id: 1, file: 'main.rs' } }],
    ['tools/call', { name: 'repick_recovery' }],
    ['tools/call', { name: 'repick_plan', arguments: { query: 'undo last prompt' } }],
  ]
  const messages = requests
    .map(([method, params], id) => JSON.stringify({ jsonrpc: '2.0', id, method, params }))
    .join('\n')
  const response = run(['mcp', root], messages)
  assert.equal(response.status, 0, response.stderr)
  const replies = response.stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line).result)
  assert.equal(replies[0].protocolVersion, '2025-06-18')
  assert.deepEqual(replies[1].tools.map((t) => t.name).sort(), [
    'repick_checkpoint',
    'repick_diff',
    'repick_find',
    'repick_list',
    'repick_plan',
    'repick_preview',
    'repick_recovery',
  ])
  assert.equal(JSON.parse(replies[5].content[0].text).results.length, 5)
  assert.match(replies[6].content[0].text, /-.*println/)
  assert.match(replies[7].content[0].text, /No matching/)
  assert.match(replies[8].content[0].text, /matching recorded prompts/)
  assert.equal(h.list()[0].label, 'Agent')
  assert.match(replies[3].content[0].text, /println/)
  assert.ok(replies[4].isError)
  assert.equal(run(['hook', 'before edit']).stdout, '')
  assert.equal(JSON.parse(run(['list']).stdout).length, 5)
  write('main.rs', 'fn main(){println!("agent edit")}')
  assert.equal(run(['hook', 'after edit']).status, 0)
  assert.equal(h.list()[0].label, 'after edit')
})
test(
  'default dashboard records changes, reviews a Python function and undoes it in light and dark themes',
  { timeout: 45000 },
  async (t) => {
    const { root, write, read } = setup(t)
    const child = spawn(process.execPath, [cli], {
      cwd: root,
      env: { ...process.env, CHROMIUM_PATH: '/missing' },
    })
    let browser
    t.after(async () => {
      await browser?.close()
      child.kill()
    })
    const url = await new Promise((done, fail) => {
      let output = ''
      child.on('exit', () => fail(Error(output)))
      for (const stream of [child.stdout, child.stderr])
        stream.on('data', (chunk) => {
          output += chunk
          const match = output.match(/http:\/\/127\.0\.0\.1:\d+\/__repick\//)
          if (match) done(match[0])
        })
    })
    assert.equal(
      (
        await fetch(new URL('/api/session', url), {
          method: 'POST',
          headers: { origin: 'https://example.org' },
        })
      ).status,
      403,
    )
    browser = await chromium.launch({
      executablePath:
        process.env.CHROMIUM_PATH ||
        (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    })
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      colorScheme: 'light',
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(11000)
    await page.goto(url)
    const click = (name) => page.getByRole('button', { name, exact: true }).click()
    await page.getByText('No files to save yet').waitFor()
    write('pricing.py', 'def total():\n    return 12\n\nprint("old")\n')
    await click('Scan again')
    await click('Capture scope · 1 file')
    await page.getByText('pricing.py', { exact: true }).waitFor()
    await click('Close')
    const sample = page.waitForEvent('popup')
    await page.getByRole('link', { name: 'Try a restore with sample code' }).click()
    const demo = await sample
    await demo.getByRole('button', { name: 'Restore 1 change' }).click()
    assert.match(await demo.innerText('#feedback'), /Both checks passed/)
    await demo.close()
    assert.equal((await fetch(new URL('/practice/pricing.py', url))).status, 404)
    await click('Checkpoint')
    await page.getByLabel('Checkpoint name').fill('Before discount')
    await click('Save checkpoint')
    await page.getByRole('button', { name: 'Check for changes' }).waitFor()
    await click('Record')
    await page.getByLabel('Resume when I reopen').check()
    await click('Start recording')
    // Let the recorder finish its baseline before the first file change.
    await page.getByRole('button', { name: 'Pause', exact: true }).waitFor()
    write('pricing.py', 'def total():\n    return 9\n\nprint("new")\n')
    await page.getByText('File changes', { exact: true }).waitFor()
    await click('Pause')
    await click('Pick parts')
    await page.getByRole('button', { name: /total.*Working line/ }).click()
    await click('Done')
    await click('Review picks')
    await click('Apply restore')
    await page.getByText(/Last restore/).waitFor()
    assert.equal(read('pricing.py'), 'def total():\n    return 12\n\nprint("new")\n')
    await click('Dark mode')
    for (const width of [1440, 768, 390, 360]) {
      await page.setViewportSize({ width, height: 780 })
      assert.equal(
        await page.evaluate(
          () =>
            document.body.scrollWidth <= innerWidth &&
            document.querySelector('main').scrollWidth <=
              document.querySelector('main').clientWidth + 1,
        ),
        true,
      )
    }
    await click('Undo')
    await click('Confirm undo')
    await page.getByText(/Last restore/).waitFor({ state: 'hidden' })
    assert.match(read('pricing.py'), /return 9/)
    assert.deepEqual(errors, [])
  },
)
