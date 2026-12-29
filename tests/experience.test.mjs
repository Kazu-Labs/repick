import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import {
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
  readFileSync,
  mkdirSync,
  existsSync,
} from 'node:fs'
import { resolve, dirname } from 'node:path'
import { chromium } from 'playwright-core'
import { history } from '../plugin/history.mjs'
import { dashboard } from '../plugin/code-server.mjs'
import { configureAgent, diagnose } from '../plugin/setup.mjs'
import { pullRequest, background } from '../plugin/workspaces.mjs'
import { find } from '../plugin/insights.mjs'
import { explain } from '../plugin/plans.mjs'

function project(t) {
  const parent = realpathSync(mkdtempSync(resolve(tmpdir(), 'repick-tools-')))
  const root = resolve(parent, 'my project')
  mkdirSync(root)
  const old = process.env.REPICK_STORE
  process.env.REPICK_STORE = resolve(parent, 'store')
  const h = history(root)
  const write = (name, text) => {
    mkdirSync(dirname(resolve(root, name)), { recursive: true })
    writeFileSync(resolve(root, name), text)
  }
  const read = (name) => readFileSync(resolve(root, name), 'utf8')
  const run = (...args) =>
    execFileSync(process.execPath, [resolve('plugin/cli.mjs'), ...args], {
      cwd: root,
      encoding: 'utf8',
    })
  t.after(() => {
    h.close()
    if (old) process.env.REPICK_STORE = old
    else delete process.env.REPICK_STORE
    rmSync(parent, { recursive: true, force: true, maxRetries: 5 })
  })
  return { root, parent, h, write, read, run }
}
test('plans retain exceptions, explain ambiguity and flag imports outside the selection', (t) => {
  const { h, write, read } = project(t)
  write('api.ts', 'export const cart = 40')
  write('migrations/001.sql', '-- original')
  h.begin('cart', 'claude')
  write('api.ts', 'export const tax = 3')
  write('migrations/001.sql', '-- new')
  const first = h.end()
  h.begin('invoice', 'Claude Code')
  write('invoice.ts', 'export const total = 43')
  const last = h.end()
  write('checkout.ts', "import { tax } from './api.js'")
  const { undo } = find(h, 'Undo everything Claude changed except the database migration.')
  assert.deepEqual(undo.ids, [last, first])
  const proposal = explain(h.suggest(undo.ids), h.list(), undo.keep)
  assert.deepEqual(proposal.keptPaths, ['migrations/001.sql'])
  assert.match(explain(proposal, [], 'account.txt').notices[0], /No matching file/)
  assert.match(find(h, 'undo last 11 prompts').explanation, /ten prompts/)
  const picks = proposal.picks.filter((p) => !proposal.keptPaths.includes(p.name))
  const review = h.review(picks)
  assert.ok(review.warnings.some((w) => w.includes('checkout.ts') && w.includes('tax')))
  assert.equal(read('api.ts'), 'export const tax = 3')
  const result = h.apply(picks, review.stamp)
  assert.equal(read('migrations/001.sql'), '-- new')
  assert.equal(read('api.ts'), 'export const cart = 40')
  h.undo(result.id)
  assert.equal(
    find(h, 'Restore previous API behavior without reverting the UI').restore.term,
    'api',
  )
})
test('hook approval requires a current revision and only reports eligible files from matching clients', (t) => {
  const { h, write, read } = project(t)
  write('app.py', 'a')
  const agent = () => diagnose(h).agents.find((a) => a.agent === 'claude')
  const initial = agent()
  write(initial.file, '{"other":true}')
  assert.throws(() => configureAgent(h, { ...initial, remove: false }), /changed/)
  configureAgent(h, { ...agent(), remove: false })
  assert.equal(agent().connected, true)
  configureAgent(h, { ...agent(), remove: true })
  assert.ok(JSON.parse(read(initial.file)).other)
  assert.equal(agent().connected, false)
  h.hookStart('task', 'claude', '123')
  write('app.py', 'b')
  write('.env', 'never store')
  h.hookEdit('123', 'claude', '.env')
  h.hookEdit('wrong', 'cursor', 'app.py')
  h.hookEdit('123', 'claude', 'app.py')
  h.hookStop('123')
  const turn = h.list()[0]
  assert.deepEqual(turn.reports, [{ agent: 'claude', name: 'app.py' }])
  assert.deepEqual(explain(h.suggest([turn.id]), [turn]).picks[0].reported, ['claude'])
})
test('pull request comparison imports eligible edits and leaves the worktree, index and branch alone', (t) => {
  const { h, root, parent, write, read } = project(t)
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  git('init', '-q', '-b', 'main')
  git('config', 'user.email', 'demo@example.org')
  git('config', 'user.name', 'Demo')
  write('file.py', 'start')
  git('add', '.')
  git('commit', '-qm', 'base')
  const remote = resolve(parent, 'remote.git')
  git('init', '--bare', '-q', remote)
  git('remote', 'add', 'origin', remote)
  git('switch', '-qc', 'pr')
  write('file.py', 'updated')
  write('user.env', 'sensitive')
  write('src/hello.py', 'new file')
  git('add', '.')
  git('commit', '-qm', 'pr')
  git('push', '-q', 'origin', 'HEAD:refs/pull/3/head')
  git('switch', '-q', 'main')
  write('file.py', 'local')
  git('add', 'file.py')
  const before = git('status', '--porcelain')
  assert.throws(() => pullRequest(h, '-h'), /NUMBER/)
  const id = pullRequest(h, '3')
  assert.equal(h.get(h.version(id), 'file.py').text, 'updated')
  assert.ok(h.version(id).files.has('src/hello.py'))
  assert.ok(!h.version(id).files.has('user.env'))
  assert.equal(git('branch', '--show-current'), 'main')
  assert.equal(git('status', '--porcelain'), before)
  assert.equal(read('file.py'), 'local')
})
test('dashboard connects and removes hooks, explains exclusions and controls the real recorder', async (t) => {
  const { root, h, write, run } = project(t)
  write('cart.py', 'qty=1')
  write('.env', 'test')
  const server = await dashboard(history(root))
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  try {
    const page = await browser.newPage({
      viewport: { width: 375, height: 825 },
      colorScheme: 'dark',
    })
    page.setDefaultTimeout(7000)
    const button = (name) => page.getByRole('button', { name, exact: true })
    await page.goto('http://127.0.0.1:' + server.address().port + '/__repick/')
    await button('Protection settings').click()
    await page.getByText('Excluded files and folders').click()
    await page.getByText('.env', { exact: true }).waitFor()
    await page.getByRole('button', { name: /Cursor.*Connect/ }).click()
    assert.equal(existsSync(resolve(root, '.cursor/hooks.json')), false)
    await button('Install hooks').click()
    await button('Install hooks').waitFor({ state: 'hidden' })
    assert.ok(diagnose(h).agents.find((a) => a.agent === 'cursor').connected)
    await button('Protection settings').click()
    await page.getByRole('button', { name: /Cursor.*Connected/ }).click()
    await button('Remove hooks').click()
    await button('Remove hooks').waitFor({ state: 'hidden' })
    await button('Protection settings').click()
    await button('Keep recording after closing').click()
    await button('Start background recording').click()
    await button('Background on').waitFor()
    assert.match(run('daemon', 'status'), /Recording/)
    await button('Protection settings').click()
    await button('Stop background recording').click()
    await button('Stop background recording').waitFor({ state: 'hidden' })
    assert.match(run('daemon', 'status'), /Stopped/)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  } finally {
    if (h.setting('daemon')) await background(h, 'stop')
    await browser.close()
    await new Promise((r) => server.close(r))
  }
})

test('natural-language preview requires selection, preserves test files and exports an anonymous story', async (t) => {
  const { root, h, write, read } = project(t)
  write('api.js', 'export const limit = 75')
  write('test_cart.py', 'a')
  h.begin('Update price', 'codex')
  write('api.js', 'export const limit = 50')
  write('test_cart.py', 'b')
  h.end()
  const server = await dashboard(history(root), {
    query: 'Restore previous API behavior without reverting the UI',
  })
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } })
    page.setDefaultTimeout(7000)
    await page.goto('http://127.0.0.1:' + server.address().port + '/__repick/')
    await page.getByText(/Review matching files from/).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByText(/All start unchecked/).waitFor()
    assert.equal(await dialog.getByRole('checkbox').first().isChecked(), false)
    await dialog.getByRole('checkbox').first().check()
    await dialog.getByText('Review 1 file').click()
    await page.getByText('Export recovery report').click()
    const downloading = page.waitForEvent('download')
    await page.getByText(/Save story card/).click()
    const card = readFileSync(await (await downloading).path(), 'utf8')
    assert.doesNotMatch(card, /api\.js|test_cart|limit|prompt|price|script/i)
    assert.match(card, /Reviewed 1 file/)
    assert.equal(read('api.js'), 'export const limit = 50')
    await page.getByText('Apply restore', { exact: true }).click()
    await page.getByText(/Last restore/).waitFor()
    assert.equal(read('api.js'), 'export const limit = 75')
    assert.equal(read('test_cart.py'), 'b')
  } finally {
    await browser.close()
    await new Promise((r) => server.close(r))
  }
})

async function openDashboard(t, root, options = {}) {
  const server = await dashboard(history(root), options)
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  t.after(async () => {
    await browser.close()
    await new Promise((r) => server.close(r))
  })
  const page = await browser.newPage({ viewport: { width: 360, height: 790 }, colorScheme: 'dark' })
  page.setDefaultTimeout(8000)
  await page.goto('http://127.0.0.1:' + server.address().port + '/__repick/')
  const dialog = page.getByRole('dialog')
  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  return { page, dialog, button, click }
}

test('scope flags private paths, explains skips and refuses unseen additions before saving', async (t) => {
  const { root, h, write } = project(t)
  write('app.py', 'print(1)')
  write('data/orders.csv', 'private')
  write('.env', 'hidden')
  const { page, dialog, click } = await openDashboard(t, root)
  await click('Protect this project')
  await dialog.getByText('data/orders.csv', { exact: true }).waitFor()
  assert.equal(h.list().length, 0)
  assert.ok(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth))
  await click('Skipped')
  const filter = dialog.getByLabel('Filter capture scope')
  await filter.fill('default')
  await dialog.getByText('.env', { exact: true }).waitFor()
  await filter.clear()
  await click('Check')
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await click('Copy ignore rule for data/orders.csv')
  await dialog.getByText(/Copied \/data/).waitFor()
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '/data/orders.csv')
  write('.repickignore', '/data/orders.csv\n')
  write('extra.py', 'x=1')
  await click('Start recording')
  await dialog
    .getByRole('alert')
    .getByText(/Capture scope changed/)
    .waitFor()
  assert.equal(h.list().length, 0)
  await click('Rescan')
  await dialog.getByText(/No paths flagged/).waitFor()
  await click('Included')
  await dialog.getByText('extra.py', { exact: true }).waitFor()
  await click('Start recording')
  await click('Pause')
  const v = h.version(h.list()[0].id)
  assert.equal(v.files.has('data/orders.csv'), false)
  assert.equal(v.files.has('extra.py'), true)
})

test('editing a review keeps individual functions, updates checks and protects newer edits', async (t) => {
  const { root, h, write, read, run } = project(t)
  write('cart.py', 'def total(): return 1\n\ndef tax(): return 2\n')
  write('notes.md', 'before')
  h.save('First draft')
  write('cart.py', 'def total(): return 5\n\ndef tax(): return 6\n')
  write('notes.md', 'after')
  const { dialog, button, click } = await openDashboard(t, root, { quick: true })
  await click('Keep all files')
  await dialog.getByRole('checkbox', { name: /cart.py/ }).check()
  await dialog.getByText('Choose functions or lines').click()
  const part = dialog.getByRole('checkbox', { name: /total/ })
  await part.check()
  await click('Review 1 file')
  await dialog.getByText(/Keeping/).waitFor()
  await click('Edit selection')
  assert.equal(await part.isChecked(), true)
  assert.equal(await dialog.getByRole('checkbox', { name: /notes.md/ }).isChecked(), false)
  await click('Review 1 file')
  await dialog.getByText('Run checks before applying').click()
  await click('Prepare check')
  await dialog.getByText(/Results update here/).waitFor()
  assert.throws(
    () => run('validate', '--', process.execPath, '-e', 'console.log("# tests 0")'),
    /No tests ran/,
  )
  await dialog.getByText(/No tests ran/).waitFor()
  assert.ok(await button('Apply restore').isDisabled())
  run(
    'validate',
    '--',
    process.execPath,
    '-e',
    `require('node:assert').match(require('node:fs').readFileSync('cart.py','utf8'),/return 1[^]*return 6/);console.log("# tests 1")`,
  )
  await dialog.getByText('1 test reported', { exact: false }).waitFor()
  assert.ok(await button('Apply restore').isEnabled())
  write('cart.py', 'newer edits')
  await click('Apply restore')
  await button('Compare again').waitFor()
  assert.ok(await button('Apply restore').isDisabled())
  assert.equal(read('cart.py'), 'newer edits')
  assert.equal(read('notes.md'), 'after')
  await click('Compare again')
  await dialog.waitFor({ state: 'hidden' })
})

test('quick undo keeps unsaved additions without offering an unrelated older change', async (t) => {
  const { root, h, write } = project(t)
  write('total.py', '1')
  h.begin('Update total')
  write('total.py', '2')
  h.end()
  write('notes.md', 'new')
  const { dialog, button } = await openDashboard(t, root, { quick: true })
  await dialog.getByText(/Only new files since/).waitFor()
  assert.equal(await button('Review 1 file').count(), 0)
})

test('a late validation result cannot override a newer failure', async (t) => {
  const { h, write } = project(t)
  const { validate } = await import('../plugin/workspaces.mjs')
  write('value.txt', 'original')
  const id = h.save('Start')
  write('value.txt', 'working')
  const { picks } = h.suggest(null, id)
  const { stamp } = h.review(picks)
  h.set('staged', { picks, stamp })
  let finish
  const first = validate(
    h,
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
    ['check'],
  )
  assert.ok(h.review(picks).validation.pending)
  assert.throws(() => h.apply(picks, stamp), /Validation failed/)
  await validate(h, async () => ({ status: 2 }), ['check'])
  finish({ status: 0 })
  await assert.rejects(first, /newer check/)
  assert.equal(h.review(picks).validation.status, 2)
  assert.throws(() => h.apply(picks, stamp), /Validation failed/)
})

test('observed client prompts expire on reconnection and incomplete intervals never verify', (t) => {
  const { h, root, write } = project(t)
  write('demo.py', 'a')
  for (const agent of ['cursor', 'codex', 'claude']) {
    const info = () => diagnose(h).agents.find((a) => a.agent === agent)
    configureAgent(h, { ...info(), remove: false })
    const event = (hook_event_name) =>
      execFileSync(process.execPath, [resolve('plugin/cli.mjs'), 'event', agent], {
        cwd: root,
        input: JSON.stringify({
          hook_event_name,
          conversation_id: 'test',
          session_id: 'test',
          cwd: root,
        }),
      })
    event(agent === 'cursor' ? 'beforeSubmitPrompt' : 'UserPromptSubmit')
    assert.equal(info().verified, null)
    write('demo.py', agent)
    event(agent === 'cursor' ? 'stop' : 'Stop')
    assert.equal(info().verified, h.list()[0].id)
    assert.equal(diagnose(h).unsaved, 0)
    configureAgent(h, { ...info(), remove: true })
    configureAgent(h, { ...info(), remove: false })
    assert.equal(info().verified, null)
  }
})

test('rescue reproduces failure, keeps independent edits and reviews the verified fix on mobile', async (t) => {
  const { h, root, write, read, run } = project(t)
  const args = ['--', process.execPath, '--test', 'checkout.test.cjs']
  write(
    'checkout.test.cjs',
    "require('node:test')('cart',()=>require('node:assert').equal(require('./checkout.cjs').price(),42))",
  )
  write('checkout.cjs', 'function price(){return 42}\nmodule.exports={price}\n')
  run('test', ...args)
  write('checkout.cjs', 'function price(){return 0}\nmodule.exports={price}\n// keep this\n')
  assert.throws(() => run('test', ...args))
  const broken = h.list()[0]
  assert.equal(find(h, 'find when checkout stopped working').recovery, broken.id)
  assert.throws(() => run('rescue', '--', process.execPath, '--version'), /exact test command/)
  assert.match(run('rescue', ...args), /Passed twice/)
  assert.match(read('checkout.cjs'), /return 0/)
  const { click, dialog } = await openDashboard(t, root)
  await click('Review tested fix')
  await dialog
    .getByText(/checkout.cjs/)
    .first()
    .waitFor()
  await click('Apply restore')
  await dialog.waitFor({ state: 'hidden' })
  assert.match(read('checkout.cjs'), /return 42[^]*keep this/)
  h.undo(h.recovery().id)
  assert.match(read('checkout.cjs'), /return 0/)
  write('later.py', 'new')
  const { recommended } = await import('../plugin/rescue.mjs')
  assert.throws(() => recommended(h, broken.id), /changed/)
})

test('terminal confirms, cancels, and reverses a reviewed change with no browser', async (t) => {
  const { h, write, read } = project(t)
  const { terminal } = await import('../plugin/rescue.mjs')
  write('note.txt', 'old')
  const id = h.save('first')
  write('note.txt', 'new')
  const act = (...answers) => terminal(h, [String(id)], async () => answers.shift())
  await act('1', '1', '')
  assert.equal(read('note.txt'), 'new')
  await act('1', '1', 'restore', 'undo')
  assert.equal(read('note.txt'), 'new')
  await act('1', '1', 'restore', '')
  assert.equal(read('note.txt'), 'old')
})

test('deleted function review keeps surrounding edits and supports prompt refinements', async (t) => {
  const { h, write, read, root } = project(t)
  write('main.py', 'def price():\n    return 2\n\ndef total():\n    return 4\n')
  h.save('before')
  write('main.py', 'def total():\n    return 4\n')
  const { part } = find(h, 'restore the function I accidentally deleted')
  assert.equal(part.label, 'price')
  h.apply([part], h.review([part]).stamp)
  assert.match(read('main.py'), /def price/)
  for (let n = 0; n < 3; n++) {
    h.begin('Edit ' + n)
    write('schema.sql', '-- ' + n)
    write('main.py', 'count = ' + n)
    h.end()
  }
  const plan = find(h, 'undo last three prompts but keep database changes')
  assert.equal(plan.undo.ids.length, 3)
  assert.deepEqual(explain(h.suggest(plan.undo.ids), [], plan.undo.keep).keptPaths, ['schema.sql'])
  const { page, click, dialog } = await openDashboard(t, root)
  await click('Undo a prompt')
  await click('Keep database changes')
  await page.getByRole('button', { name: /Preview undo #/ }).click()
  assert.equal(await dialog.getByRole('checkbox', { name: /schema.sql/ }).isChecked(), false)
})
test('Git ref comparison supports local branches and preserves the index and working files', async (t) => {
  const { root, h, write, read } = project(t)
  const { compareRef } = await import('../plugin/workspaces.mjs')
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  git('init', '-q', '-b', 'main')
  write('a.py', 'base')
  git('add', 'a.py')
  git('-c', 'user.name=Demo', '-c', 'user.email=demo@example.org', 'commit', '-qm', 'base')
  git('branch', 'feature/demo')
  write('a.py', 'staged')
  git('add', 'a.py')
  write('a.py', 'live')
  for (const ref of ['feature/demo', git('rev-parse', 'HEAD')]) {
    const id = compareRef(h, ref)
    assert.equal(h.compare(id, 0, 'a.py').old.text, 'base')
  }
  assert.throws(() => compareRef(h, '--help'))
  assert.equal(read('a.py'), 'live')
  assert.equal(git('show', ':a.py'), 'staged')
  assert.equal(git('branch', '--show-current'), 'main')
})
test('linked selections use imports and native editor review rejects intervening changes', (t) => {
  const { h, write, read, run } = project(t)
  write('lib.py', 'value = 1')
  write('app.py', 'from lib import value\nprint(value)')
  const id = h.begin('switch')
  write('lib.py', 'value = 2')
  write('app.py', 'from lib import value\nprint(value*2)')
  const plan = h.suggest([h.end()])
  assert.deepEqual(plan.picks.find((p) => p.name === 'lib.py').related, ['app.py'])
  assert.match(run('editor', 'history', 'app.py'), /switch/)
  const preview = () => run('editor', 'preview', 'app.py', String(id)).split('\n')[0]
  const stamp = preview()
  write('lib.py', 'value = 3')
  const apply = (hash) => run('editor', 'apply', 'app.py', String(id), hash)
  assert.throws(() => apply(stamp), /changed/)
  apply(preview())
  assert.equal(read('app.py'), 'from lib import value\nprint(value)')
  assert.equal(read('lib.py'), 'value = 3')
})
test('recovery search refuses an empty test run, a flaky fix, drift and concurrent failures', async (t) => {
  const { h, write, read } = project(t)
  const { testInfo } = await import('../plugin/insights.mjs')
  const { rescue } = await import('../plugin/rescue.mjs')
  const args = ['runner', 'test']
  function record(status) {
    const source = h.current()
    return h.save('run', 'test', null, source, testInfo(h, args, source, status, 1))
  }
  write('pricing.py', 'amount = 3')
  write('test_pricing.py', 'old')
  record(0)
  write('pricing.py', 'amount = 5')
  write('test_pricing.py', 'current')
  record(1)
  const fail = { status: 1, count: 1 }
  const pass = { status: 0, count: 1 }
  const dirs = []
  function run(...results) {
    return rescue(h, args, async (_, dir) => {
      dirs.push(dir)
      assert.equal(readFileSync(resolve(dir, 'test_pricing.py'), 'utf8'), 'current')
      return results.shift()
    })
  }
  await assert.rejects(run(pass), /reproduce/)
  await assert.rejects(run(fail, { status: 0, count: 0 }), /No tests/)
  await assert.rejects(run(fail, pass, fail), /No candidate/)
  assert.equal(h.setting('rescue'), null)
  assert.ok(dirs.every((d) => !existsSync(d)))
  let calls = 0
  await assert.rejects(
    rescue(h, args, async () => {
      if (!calls++) return fail
      write('unrelated.py', 'new')
      return pass
    }),
    /Project or test history changed/,
  )
  const plan = h.suggest(null, 1, (name) => name === 'pricing.py')
  const { stamp } = h.review(plan.picks)
  calls = 0
  await assert.rejects(
    rescue(h, args, async () => {
      if (!calls++) return fail
      h.set('validation/' + stamp, { stamp, status: 1, run: 'other' })
      return pass
    }),
    /newer check/,
  )
  assert.equal(h.validation(stamp).run, 'other')
  assert.equal(h.setting('rescue'), null)
  assert.equal(read('pricing.py'), 'amount = 5')
})

test('yesterday and agent plan queries use recorded paths without applying anything', (t) => {
  const { h, write, root, read } = project(t)
  write('ui/login.py', 'before')
  write('db/schema.sql', 'old')
  h.begin('Make changes', 'Claude')
  write('ui/login.py', 'after')
  write('db/schema.sql', 'new')
  const id = h.end()
  const date = new Date()
  date.setDate(date.getDate() - 1)
  const mock = {
    list: () => h.list().map((v) => ({ ...v, created: date.getTime() })),
    current: h.current,
    version: h.version,
  }
  assert.equal(find(mock, 'Bring back the login page from yesterday').restore.term, 'login')
  const message = {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: {
      name: 'repick_plan',
      arguments: { query: 'undo last prompt but keep database changes' },
    },
  }
  const reply = execFileSync(process.execPath, [resolve('plugin/cli.mjs'), 'mcp', root], {
    cwd: root,
    encoding: 'utf8',
    input: JSON.stringify(message) + '\n',
  })
  const plan = JSON.parse(JSON.parse(reply).result.content[0].text)
  assert.deepEqual(plan.keptPaths, ['db/schema.sql'])
  assert.equal(plan.files[0].id, id)
  assert.equal(plan.files[0].name, 'ui/login.py')
  assert.equal(read('ui/login.py'), 'after')
})
