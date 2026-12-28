import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  realpathSync,
  existsSync,
  readFileSync,
  writeFileSync,
  mkdtempSync,
  mkdirSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { history } from '../plugin/history.mjs'
import { dashboard } from '../plugin/code-server.mjs'
import { commits, importCommit, recents, remember, fork, collect } from '../plugin/workspaces.mjs'
import { registerAdapter, segments } from '../plugin/sdk.mjs'
const cli = resolve('plugin/cli.mjs')
function project(t) {
  const base = realpathSync(mkdtempSync(resolve(tmpdir(), 'repick-prompts-')))
  const root = resolve(base, 'cart')
  mkdirSync(root)
  const store = process.env.REPICK_STORE
  process.env.REPICK_STORE = resolve(base, 'history')
  const h = history(root)
  const write = (text, name = 'main.py') => writeFileSync(resolve(root, name), text)
  const read = (name = 'main.py') => readFileSync(resolve(root, name), 'utf8')
  const run = (args, input) =>
    spawnSync(process.execPath, [cli, ...args], {
      input,
      cwd: root,
      encoding: 'utf8',
      timeout: 10000,
    })
  t.after(() => {
    h.close()
    if (store) process.env.REPICK_STORE = store
    else delete process.env.REPICK_STORE
    rmSync(base, { recursive: true, force: true })
  })
  return { h, write, read, root, run }
}
test('reverse two prompts while preserving later work, skip overlap and check the journal', (t) => {
  const { h, read, write } = project(t)
  write('a\nseparator\nb\nseparator\nc\n')
  write('old', 'settings.yml')
  const checkpoint = h.begin('first', 'codex', 'cart')
  assert.throws(() => h.begin('overlap'), /already/)
  assert.throws(() => h.remove(checkpoint), /safety/)
  write('A\nseparator\nb\nseparator\nc\n')
  write('agent', 'settings.yml')
  const one = h.end()
  h.begin('second', 'claude')
  write('A\nseparator\nB\nseparator\nc\n')
  write('new', 'extra.go')
  const two = h.end()
  write('A\nseparator\nB\nseparator\nC\n')
  write('later', 'settings.yml')
  const { picks, conflicts } = h.suggest([one, two])
  assert.deepEqual(
    conflicts.map((c) => c.name),
    ['settings.yml'],
  )
  assert.equal(picks.length, 2)
  const before = h.review(picks)
  assert.match(before.changes[0].diff, /\+a/)
  const journal = h.apply(picks, before.stamp)
  assert.equal(read(), 'a\nseparator\nb\nseparator\nC\n')
  assert.equal(read('settings.yml'), 'later')
  assert.equal(existsSync(resolve(h.root, 'extra.go')), false)
  h.undo(journal.id)
  assert.equal(read('extra.go'), 'new')
  assert.equal(read(), 'A\nseparator\nB\nseparator\nC\n')
  assert.equal(h.list().find((v) => v.id === one).before, checkpoint)
})
test('prompt wrappers, hooks, redacted sessions and stable passing tests', (t) => {
  const { h, write, run } = project(t)
  write('a')
  const event = (name, agent = 'claude') =>
    run(
      ['event', agent],
      JSON.stringify({
        cwd: h.root,
        hook_event_name: name,
        prompt: 'private prompt',
        session_id: 'sensitive session',
      }),
    )
  for (const agent of ['codex', 'claude']) {
    assert.equal(event('UserPromptSubmit', agent).status, 0)
    write(agent)
    assert.equal(event('Stop', agent).status, 0)
  }
  assert.doesNotMatch(JSON.stringify(h.list()), /private prompt|sensitive session/)
  assert.equal(
    run(['prompt', 'add tests', '--', process.execPath, '-e', 'process.exit(5)']).status,
    5,
  )
  assert.equal(h.list()[0].exit, 5)
  assert.match(h.suggest([h.list()[0].id]).notices[0], /exited with status 5/)
  assert.equal(run(['test', '--', process.execPath, '-e', 'process.exit(0)']).status, 0)
  const pass = h.list()[0]
  assert.ok(pass.passed)
  run(['test', '--', process.execPath, '-e', 'require("fs").writeFileSync("main.py","changed")'])
  assert.equal(h.list()[0].passed, false)
  run(['test', '--', process.execPath, '-e', 'process.exit(4)'])
  assert.equal(JSON.parse(run(['passing']).stdout).id, pass.id)
  const { picks } = h.suggest([], pass.id)
  assert.equal(h.review(picks).changes[0].after.text, 'claude')
})
test('temporary validation checks approved inputs and preliminary checks block unsafe applies', (t) => {
  const { h, write, read, run } = project(t)
  write('import missing from "./not-installed"\nconsole.log(missing)', 'main.js')
  const id = h.save('first')
  write('console.log(2)', 'main.js')
  const { picks } = h.suggest([], id)
  const { stamp, warnings } = h.review(picks)
  assert.match(warnings.join(' '), /local import/)
  h.set('staged', { picks, stamp })
  const validate = (cmd) => run(['validate', '--', process.execPath, '-e', cmd])
  assert.equal(validate('process.exit(2)').status, 2)
  assert.throws(() => h.apply(picks, stamp), /failed/)
  assert.equal(
    validate(
      'const fs=require("fs");if(!fs.readFileSync("main.js","utf8").includes("missing"))process.exit(1);fs.writeFileSync("main.js","side effect")',
    ).status,
    0,
  )
  assert.equal(read('main.js'), 'console.log(2)')
  assert.equal(h.review(picks).validation.status, 0)
  write('unexpected', 'new.file')
  assert.throws(() => h.apply(picks, stamp), /changed/)
  assert.notEqual(validate('process.exit(0)').status, 0)
})
test('experiments remain independent, recents respect privacy and Git overlay never checks out', (t) => {
  const { h, write, read, root } = project(t)
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' })
  write('first')
  git('init', '-q')
  git('add', 'main.py')
  git('-c', 'user.name=fixture', '-c', 'user.email=a@example.test', 'commit', '-qm', 'start')
  const oid = commits(h)[0].oid
  write('later')
  write('secret', '.env')
  const id = importCommit(h, oid)
  assert.equal(h.compare(id, 0, 'main.py').old.text, 'first')
  assert.equal(read(), 'later')
  const a = fork(h, 'a', id),
    b = fork(h, 'b')
  assert.equal(readFileSync(resolve(a.path, 'main.py'), 'utf8'), 'first')
  assert.equal(existsSync(resolve(b.path, '.env')), false)
  writeFileSync(resolve(b.path, 'main.py'), 'choice B')
  const collected = collect(h, b.name)
  assert.equal(h.compare(collected, 0, 'main.py').old.text, 'choice B')
  assert.equal(read(), 'later')
  assert.equal(git('diff', '--cached'), '')
  remember(h)
  assert.equal(recents(h)[0].root, h.root)
  h.settings({ interval: 1, keep: 2, mb: 80, privatePaths: true })
  remember(h)
  assert.deepEqual(recents(h), [])
  for (let i = 0; i < 4; i++) {
    write(String(i))
    h.save('edit', 'auto')
  }
  assert.equal(h.list().filter((v) => v.kind === 'auto').length, 2)
  assert.ok(h.list().find((v) => v.id === id))
})
test('native function selections and extension points reject ambiguous or invalid spans', () => {
  for (const [file, text, key] of [
    ['a.go', 'package main\nfunc add() int { return 1 }', 'add'],
    ['a.rs', 'fn add() -> i32 { 1 }', 'add'],
    ['a.java', 'class Clock {int add(){return 1;}}', 'Clock.add'],
    ['a.swift', 'func add() -> Int {return 1}', 'add'],
  ]) {
    const edits = segments(file, { text }, { text: text.replace('1', '2') })
    assert.equal(edits[0].label, key)
    assert.equal(edits[0].value, text.slice(edits[0].start, edits[0].end).replace('1', '2'))
  }
  const drop = registerAdapter('component', (text) => [
    { name: 'Header', start: 0, end: text.length },
  ])
  assert.equal(segments('a.component', { text: 'abc' }, { text: 'xyz' })[0].label, 'Header')
  drop()
  assert.equal(segments('a.component', { text: 'abc' }, { text: 'xyz' })[0].label, 'Line 1')
})
test(
  'dashboard previews a prompt undo, search and GIF replay on mobile and desktop',
  { timeout: 45000 },
  async (t) => {
    const { h, write, read } = project(t)
    write('price = 1\n')
    h.begin('New pricing', 'Codex')
    write('price = 2\n')
    h.end()
    const server = await dashboard(h)
    const browser = await chromium.launch({
      executablePath:
        process.env.CHROMIUM_PATH ||
        (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    })
    t.after(async () => {
      await browser.close()
      server.close()
    })
    const page = await browser.newPage()
    page.setDefaultTimeout(7000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto('http://127.0.0.1:' + server.address().port + '/__repick/')
    const click = (name) => page.getByRole('button', { name, exact: true }).click()
    await page.getByLabel('Search history').fill('before I changed pricing')
    assert.equal(await page.locator('.timeline button').count(), 1)
    await page.getByLabel('Search history').fill('')
    await click('Undo prompts')
    await click('Preview undo (1)')
    await click('Review 1 file')
    await click('Apply restore')
    await page.getByText(/Last restore/).waitFor()
    assert.equal(read(), 'price = 1\n')
    await page.keyboard.press('Control+k')
    await click('Make a replay or blind vote')
    await page.getByLabel('Replay file').fill('main.py')
    await click('Preview replay')
    const download = page.waitForEvent('download')
    await click('Save GIF')
    const gif = await download
    assert.equal(
      readFileSync(await gif.path())
        .subarray(0, 6)
        .toString(),
      'GIF89a',
    )
    const html = page.waitForEvent('download')
    await click('Blind vote HTML')
    const content = readFileSync(await (await html).path(), 'utf8')
    const offline = await browser.newPage()
    await offline.setContent(content)
    await offline.getByText('Choose B').click()
    await offline.getByText(/Vote B/).waitFor()
    await click('Close')
    for (const width of [360, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 810 })
      assert.ok(
        await page.evaluate(
          () =>
            document.body.scrollWidth <= innerWidth &&
            document.querySelector('main').scrollWidth <=
              document.querySelector('main').clientWidth + 1,
        ),
      )
    }
    assert.deepEqual(errors, [])
  },
)
test('partial picks flag dependencies that only existed in the saved function', (t) => {
  const { h, write } = project(t)
  write('import {money} from "./money.js"\nexport function total(n){return money(n)}', 'app.js')
  const id = h.save('first')
  write('export function total(n){return n}', 'app.js')
  const name = 'app.js'
  const { stamp, choices } = h.compare(id, 0, name)
  const review = h.review([{ id, name, stamp, key: choices.find((c) => c.label === 'total').key }])
  assert.match(review.warnings.join(' '), /missing import for money/)
})
test('interactive practice site loads the bundled film and never serves project files', async (t) => {
  const { demo } = await import('../plugin/demo.mjs')
  const server = await demo()
  const path = 'http://127.0.0.1:' + server.address().port
  t.after(() => server.close())
  assert.match(await (await fetch(path)).text(), /Try a restore/)
  assert.equal((await fetch(path + '/walkthrough.mp4')).headers.get('content-type'), 'video/mp4')
  assert.equal((await fetch(path + '/package.json')).status, 404)
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  t.after(() => browser.close())
  const page = await browser.newPage({ colorScheme: 'light', reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (response) => {
    if (!response.ok() || !response.url().startsWith(path + '/')) errors.push(response.url())
  })
  await page.goto(path)
  await page.evaluate(() => document.fonts.ready)
  assert.equal(await page.locator('#code .add').count(), 1)
  await page.getByRole('button', { name: 'Restore 1 change' }).click()
  assert.match(await page.innerText('#feedback'), /Both checks passed/)
  assert.match(await page.innerText('#code'), /75.*else 5/)
  assert.match(await page.innerText('#code'), /price \* qty/)
  await page.getByRole('button', { name: 'Undo restore' }).click()
  assert.equal(await page.locator('#apply').isDisabled(), true)
  assert.match(await page.innerText('#fee'), /\$0/)
  await page.setViewportSize({ width: 360, height: 800 })
  await page.getByRole('button', { name: 'Use dark mode' }).click()
  await page.getByLabel('Cart calculation').check()
  assert.match(await page.innerText('#qty'), /\$20/)
  await page.getByLabel('Shipping threshold').check()
  assert.equal(await page.locator('#code .add').count(), 2)
  await page.getByRole('button', { name: 'Restore 2 changes' }).click()
  assert.match(await page.innerText('#feedback'), /cart check failed/)
  await page.getByRole('button', { name: 'Reset' }).click()
  assert.equal(await page.getByLabel('Shipping threshold').isChecked(), true)
  assert.equal(await page.getByLabel('Cart calculation').isChecked(), false)
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  for (const [scenario, code] of [
    ['frontend', 'gap: 16px'],
    ['backend', 'limit: 50'],
  ]) {
    await page.getByLabel('Choose a sample project').selectOption(scenario)
    await page.click('#apply')
    assert.match(await page.innerText('#feedback'), /Both checks passed/)
    assert((await page.innerText('#code')).includes(code))
    await page.click('#reset')
    await page.check('#cart')
    await page.click('#apply')
    assert.match(await page.innerText('#feedback'), /Undo the restore/)
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  }
  await page.getByRole('button', { name: /Watch demo/ }).click()
  assert(await page.locator('dialog').isVisible())
  await page.keyboard.press('Escape')
  await page.locator('dialog').waitFor({ state: 'hidden' })
  await page.reload()
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
  assert.deepEqual(errors, [])
})

test('status inspects interrupted prompts and close keeps work and existing checkpoints', (t) => {
  const { h, write, read, run } = project(t)
  write('original')
  write('old', 'removed.py')
  assert.equal(JSON.parse(run(['status', '--json']).stdout), null)
  const before = h.begin('Checkout', 'Manual')
  write('modified')
  write('new', '新しい.py')
  rmSync(resolve(h.root, 'removed.py'))
  const check = run(['status', '--json'])
  assert.equal(check.status, 0, check.stderr)
  const status = JSON.parse(check.stdout)
  assert.equal(status.before, before)
  assert.deepEqual(Object.fromEntries(status.changes.map((c) => [c.name, c.status])), {
    'main.py': 'Modified',
    '新しい.py': 'Added',
    'removed.py': 'Deleted',
  })
  assert.doesNotMatch(check.stdout, /original|modified/)
  assert.match(run(['status']).stdout, /repick close/)
  assert.equal(run(['close', 'unexpected']).status, 1)
  assert.equal(h.list().length, 1)
  assert.equal(run(['close']).status, 0)
  assert.equal(h.activity(), null)
  assert.equal(h.list().length, 1)
  assert.equal(h.get(h.version(before), 'main.py').text, 'original')
  assert.equal(read(), 'modified')
  assert.equal(read('新しい.py'), 'new')
  assert.equal(existsSync(resolve(h.root, 'removed.py')), false)
  const next = h.begin('Fresh')
  assert.throws(() => h.closePrompt(before), /changed/)
  assert.throws(() => h.end('local', 0, { before }), /changed/)
  assert.equal(h.activity().before, next)
})

test('overlapping hook sessions share one interval and only matching stops close it', (t) => {
  const { h, run, write, read } = project(t)
  const event = (agent, name, id) => {
    const result = run(
      ['event', agent],
      JSON.stringify({
        cwd: h.root,
        hook_event_name: name,
        prompt: 'private prompt',
        session_id: id,
      }),
    )
    assert.equal(result.status, 0, result.stderr)
  }
  write('base')
  event('claude', 'UserPromptSubmit', 'secret-one')
  const first = h.promptStatus()
  const old = h.promptInfo()
  event('codex', 'UserPromptSubmit', 'secret-two')
  assert.throws(() => h.end(undefined, undefined, first), /changed/)
  assert.throws(() => h.closePrompt(old.before, old.revision), /changed/)
  write('writer A')
  event('claude', 'Stop', 'secret-one')
  event('claude', 'Stop', 'secret-one')
  event('codex', 'Stop', 'wrong')
  assert.equal(h.promptStatus().waiting, 1)
  assert.equal(h.list().length, 1)
  write('writer B', 'second.py')
  event('codex', 'Stop', 'secret-two')
  assert.equal(h.activity(), null)
  const [turn] = h.list()
  assert.equal(h.list().length, 2)
  assert.ok(turn.shared)
  assert.equal(turn.label, 'Shared edits')
  assert.deepEqual(turn.agents, ['claude', 'codex'])
  assert.doesNotMatch(JSON.stringify(h.list()), /secret-|private prompt/)
  const { picks, notices } = h.suggest([turn.id])
  assert.match(notices[0], /multiple writers/)
  assert.equal(picks.length, 2)
  const only = picks.filter((p) => p.name === 'main.py')
  const plan = h.review(only)
  assert.match(plan.warnings.join(' '), /multiple writers/)
  h.apply(only, plan.stamp)
  assert.equal(read(), 'base')
  assert.equal(read('second.py'), 'writer B')
})

test('a missed stop preserves the old boundary and cannot finish a manual prompt', (t) => {
  const { h, write } = project(t)
  write('before')
  h.hookStart('first', 'cursor', 'cursor-abc')
  write('partial')
  h.hookStart('second', 'cursor', 'cursor-abc')
  const first = h.list().find((v) => v.kind === 'prompt')
  assert.equal(first.interrupted, true)
  assert.match(h.suggest([first.id]).notices[0], /missing/)
  assert.equal(h.get(h.version(h.activity().before), 'main.py').text, 'partial')
  write('final')
  h.hookStop('cursor-abc')
  assert.ok(!h.list()[0].interrupted)
  assert.equal(h.activity(), null)
  const manual = h.begin('manual')
  h.hookStart('another', 'cursor', 'cursor-abc')
  h.hookStop('cursor-abc')
  assert.equal(h.activity().before, manual)
  assert.equal(h.promptStatus().waiting, 0)
  const result = h.end()
  assert.match(h.suggest([result]).notices[0], /multiple writers/)
})

test('mobile prompt review checks stale changes, supports close and starts shared undo unchecked', async (t) => {
  const { h, write, read } = project(t)
  write('start')
  h.begin('New cart')
  write('one')
  const server = await dashboard(h)
  t.after(() => server.close())
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  t.after(() => browser.close())
  const p = await browser.newPage({ viewport: { width: 360, height: 800 }, colorScheme: 'dark' })
  p.setDefaultTimeout(6500)
  const url = 'http://127.0.0.1:' + server.address().port + '/__repick/'
  const dialog = p.getByRole('dialog')
  const click = (name) => dialog.getByRole('button', { name, exact: true }).click()
  await p.goto(url)
  await p.getByRole('button', { name: /Review or close/ }).click()
  await dialog.getByText('1 changed file').waitFor()
  write('two')
  await click('Finish prompt')
  await dialog.getByText(/Refresh the preview/).waitFor()
  assert.equal(h.list().length, 1)
  await click('Refresh')
  await dialog.getByText('1 changed file').waitFor()
  await click('Close without saving')
  await click('Keep files and close')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(read(), 'two')
  assert.equal(h.activity(), null)
  assert.equal(h.list().length, 1)
  h.hookStart('Update cart', 'codex', 'a')
  h.hookStart('New totals', 'claude', 'b')
  write('three')
  await p.reload()
  await p.getByRole('button', { name: /Review or close/ }).click()
  await dialog.getByText(/Waiting for 2 sessions/).waitFor()
  assert.ok(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
  await click('Finish prompt')
  await p.getByRole('button', { name: 'Undo session', exact: true }).click()
  await dialog.getByText(/All start unchecked/).waitFor()
  assert.equal(await dialog.getByRole('checkbox').first().isChecked(), false)
  await dialog.getByRole('checkbox').first().check()
  await click('Review 1 file')
  // The hidden selection stays mounted so Edit selection can restore its state.
  const review = p.getByRole('dialog', { name: 'Review restore' })
  await review
    .getByRole('paragraph')
    .filter({ hasText: /multiple writers/ })
    .waitFor()
  await click('Edit selection')
  assert.equal(await dialog.getByRole('checkbox').first().isChecked(), true)
  assert.equal(read(), 'three')
})
