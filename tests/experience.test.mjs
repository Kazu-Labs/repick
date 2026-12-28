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
