import { once } from 'node:events'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  mkdirSync,
  realpathSync,
  renameSync,
  existsSync,
  symlinkSync,
  readdirSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { spawnSync, spawn } from 'node:child_process'
import { chromium } from 'playwright-core'
import { history } from '../plugin/history.mjs'

function fixture(t) {
  const dir = realpathSync(mkdtempSync(resolve(tmpdir(), 'repick-next-')))
  const root = resolve(dir, 'demo')
  mkdirSync(root)
  const original = process.env.REPICK_STORE
  process.env.REPICK_STORE = resolve(dir, 'store')
  const h = history(root)
  const write = (name, text) => writeFileSync(resolve(root, name), text)
  const read = (name) => readFileSync(resolve(root, name), 'utf8')
  const cli = resolve('plugin/cli.mjs')
  const run = (args, input = '', extra = {}) =>
    spawnSync(process.execPath, [cli, ...args], {
      cwd: root,
      encoding: 'utf8',
      input,
      env: { ...process.env, ...extra },
      timeout: 20000,
    })
  t.after(() => {
    h.close()
    if (original) process.env.REPICK_STORE = original
    else delete process.env.REPICK_STORE
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
  })
  return { h, root, dir, write, read, run, cli }
}
test('init preserves settings and removes only its own hooks, doctor reports health', (t) => {
  const { h, root, write, read, run } = fixture(t)
  write('main.py', 'x=1')
  mkdirSync(resolve(root, '.claude'))
  const local = '.claude/settings.local.json'
  const existing = {
    other: 1,
    hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo safe' }] }] },
  }
  write(local, JSON.stringify(existing))
  assert.equal(run(['init']).status, 0)
  assert.deepEqual(JSON.parse(read(local)), existing)
  for (let n = 0; n < 2; n++)
    assert.equal(run(['init', '--hooks', 'claude,codex,cursor']).status, 0)
  assert.equal(JSON.parse(read(local)).hooks.Stop.length, 2)
  assert.ok(JSON.parse(run(['doctor', '--json']).stdout).agents.every((a) => a.connected))
  for (const event of ['beforeSubmitPrompt', 'stop']) {
    const r = run(
      ['event', 'cursor'],
      JSON.stringify({
        conversation_id: 'redact',
        workspace_roots: [root],
        hook_event_name: event,
      }),
    )
    assert.equal(r.status, 0, r.stderr)
    if (event === 'beforeSubmitPrompt') assert.equal(JSON.parse(r.stdout).continue, true)
  }
  assert.equal(h.list()[0].agent, 'cursor')
  assert.equal(run(['init', '--remove-hooks', 'claude']).status, 0)
  assert.deepEqual(JSON.parse(read(local)), existing)
  write(local, '{oops')
  assert.notEqual(run(['init', '--hooks', 'claude']).status, 0)
  assert.equal(read(local), '{oops')
  assert.notEqual(run(['undo', '0']).status, 0)
})
test('select one prompt function after a rename and reject new concurrent edits', (t) => {
  const { h, root, write, read } = fixture(t)
  const content = (a, b) => 'def cart(): return ' + a + '\n\ndef tax(): return ' + b + '\n'
  write('a.py', content(1, 2))
  h.begin('checkout')
  write('a.py', content(3, 4))
  const id = h.end()
  renameSync(resolve(root, 'a.py'), resolve(root, 'b.py'))
  const [file] = h.suggest([id]).picks
  assert.equal(file.source, 'a.py')
  const part = { ...file, ...file.parts.find((o) => o.label === 'tax') }
  const plan = h.review([part])
  h.apply([part], plan.stamp)
  assert.equal(read('b.py'), content(3, 2))
  assert.equal(existsSync(resolve(root, 'a.py')), false)
  h.undo(h.recovery().id)
  write('b.py', content(5, 4))
  assert.throws(() => h.apply([part], plan.stamp), /changed/)
  assert.equal(h.suggest([id]).conflicts.length, 1)
})
test('undo command opens a preselected interactive review without writing', async (t) => {
  const { h, root, write, read, cli } = fixture(t)
  write('a.py', 'def price(): return 1\n\ndef items(): return 2\n')
  h.begin('checkout')
  write('a.py', 'def price(): return 3\n\ndef items(): return 4\n')
  h.end()
  const child = spawn(process.execPath, [cli, 'undo'], { cwd: root })
  let browser
  try {
    const url = await new Promise((ok, fail) => {
      child.on('exit', () => fail(Error('Dashboard exited')))
      child.stdout.on('data', (chunk) => {
        const match = chunk.toString().match(/http:\/\/127.0.0.1:\d+\/__repick\//)
        if (match) ok(match[0])
      })
    })
    browser = await chromium.launch({
      executablePath:
        process.env.CHROMIUM_PATH ||
        (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    })

    const page = await browser.newPage({
      viewport: { width: 375, height: 810 },
      colorScheme: 'dark',
    })
    page.setDefaultTimeout(9000)
    await page.goto(url)
    await page.getByText('Choose functions or lines').click()
    await page.getByRole('checkbox', { name: 'price', exact: true }).check()
    await page.getByRole('button', { name: 'Review 1 file', exact: true }).click()
    await page.getByText('Apply restore', { exact: true }).waitFor()
    assert.match(read('a.py'), /return 3/)
    await page.getByText('Apply restore', { exact: true }).click()
    await page.getByText(/Last restore/).waitFor()
    assert.equal(read('a.py'), 'def price(): return 1\n\ndef items(): return 4\n')
    await page.getByRole('button', { name: 'History', exact: true }).click()
    await page.getByLabel('History position').waitFor()
  } finally {
    if (child.exitCode === null && !child.signalCode) {
      const exited = once(child, 'exit')
      child.kill()
      await exited
    }
    await browser?.close()
  }
})

test('matches tests by arguments, finds working source and reproduces the first failing turn', (t) => {
  const { h, run, read, write } = fixture(t)
  const args = [
    '--',
    process.execPath,
    '-e',
    'process.exit(require("fs").readFileSync("main.js","utf8").includes("auth")?0:3)',
  ]
  write('main.js', 'function auth(){return true}')
  assert.equal(run(['test', ...args]).status, 0)
  const pass = h.list()[0]
  h.begin('clean up')
  write('main.js', 'function signup(){}')
  const prompt = h.end()
  assert.equal(run(['test', '--', process.execPath, '-e', 'process.exit(1)']).status, 1)
  assert.equal(h.list()[0].regression, undefined)
  assert.equal(run(['test', ...args]).status, 3)
  assert.equal(h.list()[0].regression.candidate, prompt)
  assert.equal(
    JSON.parse(run(['find', 'when authentication worked']).stdout).results[0].id,
    pass.id,
  )
  const trace = run(['trace', ...args])
  assert.equal(trace.status, 3, trace.stderr)
  assert.match(trace.stdout, /First failing prompt #3/)
  assert.match(run(['summarize', String(prompt)]).stdout, /Modified main.js/)
  assert.match(
    run([
      'summarize',
      String(prompt),
      '--',
      process.execPath,
      '-e',
      'console.log(require("fs").readFileSync(0,"utf8").includes("signup"))',
    ]).stdout,
    /true/,
  )
  assert.equal(read('main.js'), 'function signup(){}')
})
test('race collects isolated results, timing, costs and tests without touching the working folder', (t) => {
  const { h, run, read, write } = fixture(t)
  write('a.py', 'start')
  const spec = (name) =>
    JSON.stringify({
      name,
      usd: 0.2,
      cmd: [
        process.execPath,
        '-e',
        'require("fs").writeFileSync("a.py","' + name + '"+process.argv[1])',
        '{task}',
      ],
    })
  const result = run([
    'race',
    'x',
    '--agent',
    spec('A'),
    '--agent',
    spec('B'),
    '--test',
    JSON.stringify([process.execPath, '-e', 'process.exit(0)']),
  ])
  assert.equal(result.status, 0, result.stderr)
  const [a, b] = JSON.parse(result.stdout)
  assert.equal(a.testExit, 0)
  assert.ok(b.ms >= 0)
  assert.equal(h.compare(a.id, b.id, 'a.py').old.text, 'Ax')
  assert.equal(h.list()[0].usd, 0.2)
  assert.equal(read('a.py'), 'start')
})
test('private key protects bodies, command output and recovery across restarts', (t) => {
  const { h, dir, root, write, read } = fixture(t)
  h.close()
  const key = resolve(dir, 'master.key')
  const old = process.env.REPICK_KEY_FILE
  t.after(() => {
    if (old) process.env.REPICK_KEY_FILE = old
    else delete process.env.REPICK_KEY_FILE
  })
  writeFileSync(key, 'ab'.repeat(32), { mode: 0o600 })
  process.env.REPICK_KEY_FILE = key
  let db = history(root)
  write('a', 'private-contents')
  const id = db.save('version', 'run', { text: 'private-output' })
  write('a', 'private-replacement')
  const { picks } = db.suggest([], id)
  const op = db.apply(picks, db.review(picks).stamp)
  db.close()
  const store = resolve(dir, 'store', 'code')
  const bytes = readFileSync(resolve(store, readdirSync(store)[0], 'history.sqlite'))
  for (const value of ['private-contents', 'private-output', 'private-replacement'])
    assert.ok(!bytes.includes(value))
  delete process.env.REPICK_KEY_FILE
  assert.throws(() => history(root), /Encrypted/)
  process.env.REPICK_KEY_FILE = key
  writeFileSync(key, 'cd'.repeat(32))
  assert.throws(() => history(root), /Wrong history key/)
  writeFileSync(key, 'ab'.repeat(32))
  db = history(root)
  assert.equal(db.version(id).result.text, 'private-output')
  db.undo(op.id)
  assert.equal(read('a'), 'private-replacement')
  db.close()
})
test('existing plaintext histories require a new store for encryption and unsafe hook directories fail closed', (t) => {
  const { h, root, dir, run, write } = fixture(t)
  write('source', 'hello')
  h.save()
  const key = resolve(dir, 'master.key')
  writeFileSync(key, 'ab'.repeat(32), { mode: 0o600 })
  assert.match(run(['checkpoint'], '', { REPICK_KEY_FILE: key }).stderr, /fresh REPICK_STORE/)
  symlinkSync(dir, resolve(root, '.codex'), 'junction')
  assert.notEqual(run(['init', '--hooks', 'codex']).status, 0)
  assert.equal(existsSync(resolve(dir, 'hooks.json')), false)
})
test('a restored function suggests missing types and helpers', (t) => {
  const { h, write } = fixture(t)
  write(
    'a.ts',
    'type Price = number\nfunction round(x: number){return x}\nfunction cost(x: Price){return round(x)}',
  )
  const id = h.save()
  write('a.ts', 'function cost(x: number){return x}')
  const { stamp, choices } = h.compare(id, 0, 'a.ts')
  const review = h.review([
    { name: 'a.ts', id, stamp, key: choices.find((c) => c.label === 'cost').key },
  ])
  assert.match(review.warnings.join(' '), /type Price/)
  assert.match(review.warnings.join(' '), /function round/)
})

test('opt-in automatic recording resumes per project, deduplicates and turns off explicitly', async (t) => {
  const { h, write, run } = fixture(t)
  const { recorder } = await import('../plugin/code-server.mjs')
  const clock = recorder(h)
  t.after(() => clock.pause())
  write('main.py', 'v=1')
  clock.resume()
  assert.equal(clock.status().recording, false)
  assert.equal(run(['init', '--auto']).status, 0)
  clock.resume()
  assert.equal(clock.status().recording, true)
  assert.equal(h.list().length, 1)
  clock.pause()
  write('main.py', 'v=2')
  clock.resume()
  assert.equal(h.list().length, 2)
  clock.pause()
  assert.equal(run(['init', '--no-auto']).status, 0)
  clock.resume()
  assert.equal(clock.status().recording, false)
  assert.equal(h.verify().contents, 2)
  assert.match(run(['verify']).stdout, /History verified/)
})
test('verified recovery preserves later edits, files added after a pass and unrelated work', async (t) => {
  const { h, write, read } = fixture(t)
  const { testInfo, recoveryPlan, failure, find } = await import('../plugin/insights.mjs')
  const record = (status) => {
    const snapshot = h.current()
    return h.save('Test', 'test', null, snapshot, testInfo(h, ['check'], snapshot, status))
  }
  write('login.py', 'v=1')
  write('styles.css', 'old')
  write('notes.md', 'original')
  const good = record(0)
  h.begin('Login form', 'Claude')
  write('login.py', 'v=2')
  write('styles.css', 'new')
  write('new.py', 'added')
  const prompt = h.end()
  const bad = record(1)
  write('notes.md', 'later')
  write('styles.css', 'later')
  assert.equal(failure(h.list()).id, bad)
  assert.equal(find(h, 'Find the version before my tests started failing').recovery, bad)
  assert.equal(failure(h.list()).regression.changed, 3)
  const plan = recoveryPlan(h, bad)
  assert.deepEqual(
    plan.picks.map((p) => p.name),
    ['login.py'],
  )
  assert.deepEqual(
    plan.conflicts.map((p) => p.name),
    ['styles.css'],
  )
  assert.equal(find(h, 'Find the last version where my tests passed').results[0].id, good)
  assert.equal(find(h, 'Bring back the login page from today').results[0].id, bad)
  assert.equal(find(h, 'yesterday').results.length, 0)
  assert.deepEqual(find(h, 'undo the last Claude change but keep the styling').undo, {
    id: prompt,
    keepStyles: true,
  })
  assert.equal(find(h, 'undo last Cursor change').results.length, 0)
  const review = h.review(plan.picks)
  assert.equal(read('login.py'), 'v=2')
  h.apply(plan.picks, review.stamp)
  assert.equal(read('login.py'), 'v=1')
  assert.equal(read('styles.css'), 'later')
  assert.equal(read('notes.md'), 'later')
  assert.equal(read('new.py'), 'added')
  record(0)
  assert.equal(failure(h.list()), undefined)
  assert.throws(() => recoveryPlan(h, bad), /changed/)
})
test('verify detects missing content without touching the working tree', async (t) => {
  const { h, root, write, read } = fixture(t)
  const { DatabaseSync } = await import('node:sqlite')
  const { storage } = await import('../plugin/worktree.mjs')
  write('main.js', 'const x=1')
  h.save()
  const db = new DatabaseSync(storage(root))
  db.exec('DELETE FROM blobs')
  db.close()
  assert.throws(() => h.verify(), /damaged file/)
  assert.equal(read('main.js'), 'const x=1')
})

test('dashboard suggests a test recovery and previews agent undo without styles', async (t) => {
  const { h, root, write, read } = fixture(t)
  const { testInfo } = await import('../plugin/insights.mjs')
  const { dashboard } = await import('../plugin/code-server.mjs')
  function record(status) {
    const snapshot = h.current()
    h.save(
      'test · pytest',
      'test',
      { status, text: 'Checkout', ms: 25 },
      snapshot,
      testInfo(h, ['pytest'], snapshot, status),
    )
  }
  write('price.py', 'limit=75')
  write('form.css', '.box { padding: 8px }')
  record(0)
  h.begin('Refine checkout', 'Claude')
  write('price.py', 'limit=50')
  write('form.css', '.box { padding: 16px }')
  h.end()
  record(1)
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  const server = await dashboard(history(root))
  try {
    const page = await browser.newPage({
      viewport: { width: 375, height: 810 },
      colorScheme: 'dark',
    })
    page.setDefaultTimeout(9000)
    const click = (name) => page.getByRole('button', { name, exact: true }).click()
    await page.goto('http://127.0.0.1:' + server.address().port + '/__repick/')
    await click('Preview recovery')
    await page.getByText('Review 2 files', { exact: true }).waitFor()
    await click('Close')
    const search = page.getByLabel('Search history')
    await search.fill('Undo the last Claude change but keep the styling')
    await search.press('Enter')
    await click('Preview undo #3')
    await click('Review 1 file')
    assert.equal(read('price.py'), 'limit=50')
    await click('Apply restore')
    await page.getByText(/Last restore/).waitFor()
    assert.equal(read('price.py'), 'limit=75')
    assert.match(read('form.css'), /16px/)
    await click('Capture scope')
    await click('Storage and privacy')
    await click('Verify history')
    await page.getByText(/Verified 4 versions/).waitFor()
  } finally {
    await browser.close()
    await new Promise((resolve) => server.close(resolve))
  }
})

test('edited moves require reciprocal matches and preserve later independent edits', (t) => {
  const { h, write, read, root } = fixture(t)
  const content = (price, count) =>
    [
      'def shipping(total):',
      '    price = ' + price,
      '    return total + price',
      '',
      'def quantity(items):',
      '    count = ' + count,
      '    return count',
      '',
    ].join('\n')
  write('cart.py', content(75, 'len(items)'))
  h.begin('Set threshold')
  write('cart.py', content(50, 'len(items)'))
  const id = h.end()
  renameSync(resolve(root, 'cart.py'), resolve(root, 'checkout.py'))
  write('checkout.py', content(50, 'sum(items)'))
  const plan = h.suggest([id])
  assert.equal(plan.picks.length, 1)
  assert.equal(plan.picks[0].source, 'cart.py')
  assert.equal(plan.picks[0].name, 'checkout.py')
  assert.match(plan.notices[0], /moved/)
  const review = h.review(plan.picks)
  h.apply(plan.picks, review.stamp)
  assert.equal(read('checkout.py'), content(75, 'sum(items)'))
  assert.ok(!existsSync(resolve(root, 'cart.py')))
  h.undo(h.recovery().id)
  write('duplicate.py', content(50, 'sum(items)'))
  const ambiguous = h.suggest([id])
  assert.equal(ambiguous.picks.length, 0)
  assert.match(ambiguous.conflicts[0].message, /unique destination/)
  assert.throws(() => h.apply(plan.picks, review.stamp), /changed/)
  assert.equal(read('checkout.py'), content(50, 'sum(items)'))
})

test('natural search resolves a real function, respects dates and never executes model output', async (t) => {
  const { h, write, run, read } = fixture(t)
  const { find } = await import('../plugin/insights.mjs')
  write('auth.py', 'def checkout(): return 1\n\ndef tax(): return 2\n')
  h.save('Fix authentication')
  write('auth.py', 'def checkout(): return 3\n\ndef tax(): return 4\n')
  const { part } = find(h, 'Bring back my checkout function from today.')
  assert.equal(part.name, 'auth.py')
  assert.match(h.review([part]).changes[0].after.text, /return 1[\s\S]*return 4/)
  assert.equal(find(h, 'Bring back my checkout function from yesterday').part, undefined)
  assert.equal(find(h, 'What changed while I was working on authentication?').results.length, 1)
  const a = run([
    'find',
    'something about billing',
    '--',
    process.execPath,
    '-e',
    'console.log("restore checkout function")',
  ])
  assert.equal(a.status, 0, a.stderr)
  assert.equal(JSON.parse(a.stdout).part.label, 'checkout')
  const b = run(['find', 'other', '--', process.execPath, '-e', 'console.log("repick close")'])
  assert.deepEqual(JSON.parse(b.stdout).results, [])
  assert.match(read('auth.py'), /return 3/)
})

test('automatic validation uses the proposed copy and blocks failed restores', async (t) => {
  const { h, write, read, run, root } = fixture(t)
  write('value.cjs', 'module.exports=75')
  const id = h.save('Good')
  write('value.cjs', 'module.exports=50')
  function validate(expected) {
    write(
      'value.test.cjs',
      "require('node:fs').writeFileSync('only-in-copy.txt','yes');require('node:assert').equal(require('./value.cjs')," +
        expected +
        ')',
    )
    const { picks } = h.suggest(null, id)
    const { stamp } = h.review(picks)
    h.set('staged', { picks, stamp })
    const result = run(['validate', '--auto'])
    assert.ok(!existsSync(resolve(root, 'only-in-copy.txt')))
    assert.equal(read('value.cjs'), 'module.exports=50')
    return { result, picks, stamp }
  }
  const failed = validate(50)
  assert.notEqual(failed.result.status, 0, failed.result.stdout + failed.result.stderr)
  assert.throws(() => h.apply(failed.picks, failed.stamp), /Validation failed/)
  const pass = validate(75)
  assert.equal(pass.result.status, 0, pass.result.stdout + pass.result.stderr)
  assert.equal(h.review(pass.picks).validation.status, 0)
  h.apply(pass.picks, pass.stamp)
  assert.equal(read('value.cjs'), 'module.exports=75')
})

test('check suggestions and update results use fixed commands and known registries', async () => {
  const { detectChecks, newer, updates } = await import('../plugin/assist.mjs')
  const rows = new Map([
    ['package.json', { text: '{"scripts":{"test":"untrusted command"}}' }],
    ['tests/test_cart.py', {}],
    ['go.mod', {}],
  ])
  assert.deepEqual(
    detectChecks(rows).map((c) => c[0]),
    ['npm', process.platform === 'win32' ? 'python' : 'python3', 'go'],
  )
  assert.equal(newer('0.9.0-alpha.1', '0.10.0-alpha.1'), true)
  assert.equal(newer('0.9.0a4', '0.9.0a3'), false)
  assert.equal(newer('0.9.0a1', '0.9.0'), true)
  const info = await updates(
    (url) => {
      assert.equal(url, 'https://pypi.org/pypi/repick/json')
      return { info: { version: '1.0.0' } }
    },
    { channel: 'python', version: '0.9.0a1' },
  )
  assert.equal(info.available, true)
  await assert.rejects(
    updates(() => ({ version: 'unsupported' })),
    /registry/,
  )
})

test('one-click protection, keyboard undo and function search work on a narrow screen', async (t) => {
  const { h, root, write, read } = fixture(t)
  const { dashboard } = await import('../plugin/code-server.mjs')
  write('cart.py', 'def checkout(): return 1\n\ndef tax(): return 2\n')
  const server = await dashboard(history(root))
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  try {
    const page = await browser.newPage({
      viewport: { width: 360, height: 780 },
      colorScheme: 'dark',
    })
    page.setDefaultTimeout(9000)
    const button = (name) => page.getByRole('button', { name, exact: true })
    await page.goto('http://127.0.0.1:' + server.address().port + '/__repick/')
    await button('Protect this project').click()
    await button('Pause').waitFor()
    assert.equal(h.setting('autoResume'), true)
    assert.equal(h.setting('release/npm/auto'), null)
    assert.ok(await page.locator('main').evaluate((m) => m.scrollWidth <= m.clientWidth))
    await button('Pause').click()
    await button('Record').waitFor()
    assert.equal(h.setting('autoResume'), false)
    write('cart.py', 'def checkout(): return 3\n\ndef tax(): return 4\n')
    await page.keyboard.press('Control+Alt+r')
    await button('Review 1 file').waitFor()
    await button('Close').click()
    const field = page.getByLabel('Search history')
    await field.fill('Bring back my checkout function')
    await field.press('Enter')
    await button('Review checkout in cart.py').click()
    assert.match(read('cart.py'), /return 3/)
    await button('Apply restore').click()
    await page.getByText(/Last restore/).waitFor()
    assert.match(read('cart.py'), /return 1[\s\S]*return 4/)
  } finally {
    await browser.close()
    await new Promise((r) => server.close(r))
  }
})

test('an empty suite cannot establish a pass or unblock a different proposal', async (t) => {
  const { h, write, run } = fixture(t)
  const { testCount } = await import('../plugin/checks.mjs')
  assert.equal(testCount('Ran 0 tests in 0.000s\nOK'), 0)
  assert.equal(testCount('ℹ tests 0\nℹ suites 0'), 0)
  assert.equal(testCount('test result: ok. 3 passed;\ntest result: ok. 0 passed;'), 3)
  assert.equal(testCount('0 passed around the room today'), undefined)
  assert.equal(testCount('no tests ran in 0.03s'), 0)
  assert.equal(testCount('?   example/cart   [no test files]'), 0)
  assert.equal(
    testCount('?   example/cart   [no test files]\nok  example/store   0.200s'),
    undefined,
  )
  assert.equal(testCount('Tests run: 1, Failures: 0\nTests run: 2, Failures: 0'), 2)
  write('cart.js', '1')
  write('style.css', 'old')
  const original = h.save('original')
  write('cart.js', '2')
  write('style.css', 'new')
  const empty = ['--', process.execPath, '--test']
  const result = run(['test', ...empty])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /No tests ran/)
  assert.equal(h.list()[0].passed, false)
  assert.equal(h.list()[0].count, 0)
  const { picks } = h.suggest(null, original)
  const first = [picks[0]]
  const second = [picks[1]]
  const { stamp } = h.review(first)
  h.set('staged', { stamp, picks: first })
  assert.notEqual(run(['validate', ...empty]).status, 0)
  assert.equal(h.review(first).validation.runs[0].count, 0)
  h.set('staged', { stamp: h.review(second).stamp, picks: second })
  assert.equal(run(['validate', '--', process.execPath, '-e', 'process.exit(0)']).status, 0)
  assert.equal(h.review(second).validation.status, 0)
  assert.throws(() => h.apply(first, stamp), /Validation failed/)
})
