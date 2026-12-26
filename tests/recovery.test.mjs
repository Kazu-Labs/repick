import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdtempSync,
  realpathSync,
  existsSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { history } from '../plugin/history.mjs'
import { groups, recentWork } from '../plugin/sessions.mjs'
import { loginSpec, menuState, control } from '../plugin/menu.mjs'
import { dashboard, recorder } from '../plugin/code-server.mjs'
import {
  gitStatus,
  importCommit,
  remember,
  recoverableFiles,
  reviewMissing,
} from '../plugin/workspaces.mjs'

function setup(t) {
  const dir = realpathSync(mkdtempSync(resolve(tmpdir(), 'repick-qa-')))
  const root = resolve(dir, 'checkout')
  mkdirSync(root)
  const original = process.env.REPICK_STORE
  process.env.REPICK_STORE = resolve(dir, 'store')
  const h = history(root)
  t.after(() => {
    h.close()
    if (original) process.env.REPICK_STORE = original
    else delete process.env.REPICK_STORE
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
  })
  const write = (text, name = 'cart.js') => writeFileSync(resolve(root, name), text)
  const read = (name = 'cart.js') => readFileSync(resolve(root, name), 'utf8')
  return { root, h, write, read }
}
function restore(h, id, name = 'cart.js') {
  const picks = [{ id, name, key: 'file', stamp: h.compare(id, 0, name).stamp }]
  return h.apply(picks, h.review(picks).stamp)
}
test('undo and redo survive restart, preserve edits and invalidate a divergent redo', (t) => {
  const { h, write, read, root } = setup(t)
  write('one')
  const one = h.save('one')
  write('two')
  const two = h.save('two')
  write('three')
  const a = restore(h, one)
  const b = restore(h, two)
  assert.equal(b.depth, 2)
  assert.throws(() => h.undo(a.id))
  h.close()
  const next = history(root)
  try {
    assert.deepEqual(next.restorePaths(b.id, 2), ['cart.js'])
    next.undoAll(b.id, 2)
    assert.equal(read(), 'three')
    assert.equal(next.redoInfo().depth, 2)
    assert.equal(next.recovery(), null)
    next.redo(a.id)
    assert.equal(read(), 'one')
    write('later')
    assert.throws(() => next.redo(b.id), /changed/)
    assert.equal(read(), 'later')
    const c = restore(next, two)
    assert.equal(next.redoInfo(), null)
    assert.throws(() => next.undoAll(c.id, 2), /between restores/)
    assert.equal(read(), 'two')
    next.undo(c.id)
    assert.equal(read(), 'later')
    assert.throws(() => next.undo(a.id), /changed/)
    assert.equal(next.verify().versions, 2)
  } finally {
    next.close()
  }
})
test('only the latest 20 restores are retained', (t) => {
  const { h, write } = setup(t)
  write('one')
  const one = h.save('one')
  write('two')
  const two = h.save('two')
  for (let i = 0; i < 21; i++) restore(h, i % 2 ? two : one)
  const { depth, id } = h.recovery()
  assert.equal(depth, 20)
  h.undoAll(id, depth)
  assert.equal(h.redoInfo().depth, 20)
})
test('sessions respect breaks and prompt boundaries, undo keeps later non-overlapping edits', (t) => {
  const { h, write, read } = setup(t)
  const save = (n) => write('function tax(){return ' + n + '}\n\n// stable\n\nlet count=1\n')
  save(1)
  const start = h.save('first', 'auto')
  save(2)
  h.save('next', 'auto')
  save(3)
  const end = h.save('next', 'auto')
  const [g] = recentWork(h)(h.list())
  assert.match(g.label, /tax/)
  assert.equal(g.base, start)
  assert.equal(g.ids.length, 3)
  const at = h.list().map((v, i) => ({ ...v, created: i ? 0 : 1000000 }))
  assert.equal(groups(at).length, 2)
  write(read().replace('count=1', 'count=2'))
  const plan = h.suggest(undefined, undefined, undefined, [start, end])
  assert.equal(plan.picks.length, 1)
  h.apply(plan.picks, h.review(plan.picks).stamp)
  assert.match(read(), /return 1.*count=2/s)
  save(4)
  assert.equal(h.suggest(undefined, undefined, undefined, [start, end]).conflicts.length, 1)
  h.begin('Pricing', 'Codex')
  save(5)
  h.save('nested', 'auto')
  h.end()
  const [prompt, earlier] = groups(h.list())
  assert.equal(prompt.ids.length, 3)
  assert.equal(earlier.id, end)
  assert.throws(() => h.suggest(undefined, undefined, undefined, [end, prompt.id]))
})
test('Git recovery before recording respects scope, leaves staging and branch intact', (t) => {
  const { h, root, write, read } = setup(t)
  const git = (...args) =>
    execFileSync('git', ['-c', 'core.autocrlf=false', ...args], {
      cwd: root,
      encoding: 'utf8',
    }).trim()
  git('init', '-q')
  write('baseline')
  mkdirSync(resolve(root, 'src'))
  write('previous', 'src/missing.js')
  write('skipped', '.env')
  write('skipped', 'ignored.txt')
  write('npm_' + 'x'.repeat(32), 'blocked.txt')
  git('add', '.')
  git(
    '-c',
    'user.name=Repick',
    '-c',
    'user.email=repick@example.invalid',
    'commit',
    '-qm',
    'Initial',
  )
  write('ignored.txt\n', '.repickignore')
  for (const file of ['src/missing.js', 'ignored.txt', '.env', 'blocked.txt'])
    rmSync(resolve(root, file))
  write('staged')
  git('add', 'cart.js')
  write('on disk')
  write('untouched', 'extra.py')
  const head = git('rev-parse', 'HEAD'),
    index = git('ls-files', '--stage')
  const info = gitStatus(h)
  assert.equal(info.recent[0].oid, head)
  assert.ok(info.changed.some((f) => f.deleted && f.name === 'src/missing.js'))
  assert.ok(!info.changed.some((f) => ['.env', 'ignored.txt'].includes(f.name)))
  assert.equal(info.staged, 1)
  assert.equal(h.list().length, 0)
  const id = importCommit(h, head)
  assert.equal(h.compare(id, 0, 'cart.js').old.text, 'baseline')
  assert.equal(h.compare(id, 0, 'extra.py').old.text, 'untouched')
  for (const file of ['ignored.txt', '.env', 'blocked.txt'])
    assert.ok(!h.version(id).files.has(file))
  const stage = importCommit(h, 'index')
  assert.equal(h.compare(stage, 0, 'cart.js').old.text, 'staged')
  assert.equal(read(), 'on disk')
  const applied = restore(h, id, 'src/missing.js')
  assert.equal(read('src/missing.js'), 'previous')
  h.undo(applied.id)
  assert.ok(!existsSync(resolve(root, 'src/missing.js')))
  h.redo(applied.id)
  assert.equal(git('rev-parse', 'HEAD'), head)
  assert.equal(git('ls-files', '--stage'), index)
  assert.equal(read(), 'on disk')
})
test('quick undo and private reports on a narrow screen', { timeout: 40000 }, async (t) => {
  const { h, write, read } = setup(t)
  write('original')
  h.begin('Checkout', 'Codex')
  write('<script>privateText()</script>')
  h.end()
  const server = await dashboard(h)
  t.after(() => server.close())
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 360, height: 800 }, colorScheme: 'dark' })
  page.setDefaultTimeout(6500)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const download = async (name) => {
    const result = page.waitForEvent('download')
    await click(name)
    return readFileSync(await (await result).path(), 'utf8')
  }
  await page.goto('http://127.0.0.1:' + server.address().port + '/__repick/#undo-session')
  await click('Review 1 file')
  await page.getByText('Export recovery report').click()
  const summary = await download('Save Markdown')
  assert.doesNotMatch(summary, /cart\.js|privateText|original/)
  await page.getByLabel('Include changed lines').check()
  const html = await download('Save HTML')
  assert.match(html, /&lt;script&gt;privateText/)
  assert.doesNotMatch(html, /cart\.js|<script>/)
  assert.equal(read(), '<script>privateText()</script>')
  await click('Apply restore')
  await click('Undo')
  await click('Confirm undo')
  await click('Redo')
  await click('Confirm redo')
  await page.getByText(/Last restore/).waitFor()
  assert.equal(read(), 'original')
  assert.equal(await page.getByText('Retry Git scan').count(), 0)
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
})

test('menu controls reflect recording, prompt state, privacy and explicit login configuration', async (t) => {
  const { h, root, write } = setup(t)
  const clock = recorder(h)
  t.after(() => clock.pause())
  const other = resolve(root, 'sibling')
  mkdirSync(other)
  const prev = history(other)
  remember(prev)
  prev.close()
  const status = () => menuState(h, clock, false)
  assert.equal(status().projects[0].label, 'sibling')
  assert.equal(status().canLogin, false)
  write('hello')
  await control(h, clock, 'checkpoint')
  await control(h, clock, 'begin')
  assert.ok(status().prompt)
  write('goodbye')
  await control(h, clock, 'end')
  assert.equal(status().prompt, false)
  clock.start(true)
  assert.ok(status().recording)
  await control(h, clock, 'pause')
  assert.equal(status().recording, false)
  assert.equal(h.setting('autoResume'), false)
  h.settings({ ...h.settings(), privatePaths: true })
  assert.deepEqual(status().projects, [])
  assert.match(loginSpec('/home/A & B <demo>', false), /A &amp; B &lt;demo&gt;/)
  assert.match(loginSpec('C:\\projects\\demo app', true), /"menu" "--at-login" "C:.*demo app"/)
  await assert.rejects(() => control(h, clock, 'login-on'), /Unknown menu command/)
})

test('a deleted file has a direct Git recovery review before any snapshot', async (t) => {
  const { h, root, write, read } = setup(t)
  const git = (...args) => execFileSync('git', args, { cwd: root })
  git('init', '-q')
  write('index version')
  git('add', 'cart.js')
  rmSync(resolve(root, 'cart.js'))
  const server = await dashboard(h)
  t.after(() => server.close())
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } })
  page.setDefaultTimeout(6500)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('http://127.0.0.1:' + server.address().port + '/__repick/')
  await click('Recover cart.js')
  assert.equal(h.list().length, 0)
  await click('Save and review')
  await page.getByText('Create cart.js').waitFor()
  assert.ok(!existsSync(resolve(root, 'cart.js')))
  await click('Apply restore')
  await page.getByText(/Last restore/).waitFor()
  assert.equal(read(), 'index version')
  await click('Details')
  await click('Prepare recovery report')
  await page.getByText('Export recovery report').click()
  await page.getByText(/Restore applied/).waitFor()
})

test('the dashboard previews every path before undoing a chain and supports ordered redo', async (t) => {
  const { h, write, read } = setup(t)
  write('a')
  write('b', 'shipping.py')
  const id = h.save('before')
  write('first')
  write('second', 'shipping.py')
  restore(h, id)
  restore(h, id, 'shipping.py')
  const server = await dashboard(h)
  t.after(() => server.close())
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(6500)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('http://127.0.0.1:' + server.address().port + '/__repick/')
  await click('Details')
  await click('Undo all 2 restores')
  const paths = await page
    .getByRole('dialog', { name: 'Return to the starting point' })
    .locator('pre')
    .textContent()
  assert.match(paths, /shipping.py/)
  assert.match(paths, /cart.js/)
  assert.equal(read(), 'a')
  await click('Confirm undo all')
  await page.getByText('Restore undone').waitFor()
  assert.equal(read(), 'first')
  assert.equal(read('shipping.py'), 'second')
  await click('Redo')
  await click('Confirm redo')
  await page.getByText(/Last restore/).waitFor()
  assert.equal(read(), 'a')
  assert.equal(read('shipping.py'), 'second')
})

test('file history groups identical copies, follows changes on disk and respects new exclusions', (t) => {
  const { h, root, write } = setup(t)
  const name = 'cart.js'
  write('v1')
  const one = h.save('First')
  write('v2')
  h.save('Second')
  const latest = h.save('Before removal')
  const current = h.browse({ name })
  assert.deepEqual(
    current.copies.map((c) => [c.id, c.matches]),
    [
      [latest, true],
      [one, false],
    ],
  )
  rmSync(resolve(root, name))
  h.save('After removal')
  assert.deepEqual(
    h.browse().paths.map((p) => [p.name, p.missing]),
    [[name, true]],
  )
  const { stamp, copies } = h.browse({ name })
  assert.equal(copies[0].id, latest)
  assert.equal(copies[0].matches, false)
  assert.equal(h.browse({ name, before: one }).copies.length, 0)
  const picks = [{ id: latest, name, stamp, key: 'file' }]
  const review = h.review(picks)
  write('new work')
  assert.throws(() => h.apply(picks, review.stamp), /changed/)
  rmSync(resolve(root, name))
  write('cart.js\n', '.repickignore')
  assert.deepEqual(h.browse().paths, [])
  assert.throws(() => h.browse({ name }), /excluded/)
  assert.throws(() => h.browse({ name: '../lost.js' }), /excluded/)
  assert.throws(() => h.review(picks), /ignored/)
})
test('recover opens missing files without Git, with review before writing and undo after', async (t) => {
  const { h, root, write, read } = setup(t)
  write('before')
  write('unrelated', 'other.py')
  h.save('Before editing')
  rmSync(resolve(root, 'cart.js'))
  write('after', 'other.py')
  h.save('After removal')
  h.set('autoResume', true)
  const server = await dashboard(h, { recoverFile: '' })
  t.after(() => server.close())
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 360, height: 800 }, colorScheme: 'dark' })
  page.setDefaultTimeout(7000)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('http://127.0.0.1:' + server.address().port + '/__repick/')
  const dialog = page.getByRole('dialog', { name: 'File history' })
  await dialog.getByRole('button', { name: /cart\.js/ }).click()
  assert.equal(await dialog.getByText('other.py').count(), 0)
  await click('Review restore')
  await page.getByText('Create cart.js').waitFor()
  assert.ok(!existsSync(resolve(root, 'cart.js')))
  await click('Apply restore')
  await page.getByText(/Last restore/).waitFor()
  assert.equal(read(), 'before')
  assert.equal(read('other.py'), 'after')
  await click('Undo')
  await click('Confirm undo')
  await page.getByText('Restore undone').waitFor()
  assert.ok(!existsSync(resolve(root, 'cart.js')))
  assert.equal(h.list().length, 2)
  await click('File history')
  await page.getByLabel('Search saved paths').fill('other')
  await dialog.getByRole('button', { name: /other\.py/ }).click()
  await dialog.getByText('Matches disk').waitFor()
  await dialog.getByRole('button', { name: 'Compare', exact: true }).last().click()
  await page.locator('.viewer h3').getByText('other.py').waitFor()
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
})

function repository(root) {
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'core.autocrlf=false',
        '-c',
        'user.name=Repick',
        '-c',
        'user.email=repick@example.invalid',
        ...args,
      ],
      { cwd: root, encoding: 'utf8' },
    ).trim()
  git('init', '-q')
  return git
}

test('a committed deletion can be recovered by its literal path without local recordings', (t) => {
  const { h, root, write, read } = setup(t)
  const git = repository(root)
  const name = 'total [1].js'
  write('previous', name)
  write('other', 'total 1.js')
  git('add', '.')
  git('commit', '-qm', 'Original cart')
  const original = git('rev-parse', 'HEAD')
  git('rm', '-q', '--', ':(literal)' + name)
  git('commit', '-qm', 'Delete file')
  const branch = git('rev-parse', 'HEAD')
  const { sources, copies } = recoverableFiles(h, { name })
  assert.deepEqual(copies, [])
  assert.deepEqual(
    sources.map((s) => s.oid),
    [original],
  )
  assert.equal(h.list().length, 0)
  const { review, picks } = reviewMissing(h, [{ name, oid: original }])
  assert.equal(review.changes.length, 1)
  assert.ok(!existsSync(resolve(root, name)))
  const restored = h.apply(picks, review.stamp)
  assert.equal(read(name), 'previous')
  assert.equal(read('total 1.js'), 'other')
  assert.equal(git('rev-parse', 'HEAD'), branch)
  assert.equal(git('diff', '--cached', '--name-only'), '')
  h.undo(restored.id)
  assert.ok(!existsSync(resolve(root, name)))
})
test('a mixed recovery rejects invalid, stale or excluded paths before making changes', (t) => {
  const { h, root, write, read } = setup(t)
  const git = repository(root)
  write('initial')
  const id = h.save('Baseline')
  rmSync(resolve(root, 'cart.js'))
  write('new', 'route.py')
  git('add', 'route.py')
  rmSync(resolve(root, 'route.py'))
  const gitFile = { name: 'route.py', oid: 'index' },
    local = { name: 'cart.js', id }
  assert.throws(() => reviewMissing(h, [gitFile, gitFile]), /distinct/)
  assert.throws(() => reviewMissing(h, [gitFile, { ...local, id: 999 }]))
  assert.equal(h.list().length, 1)
  assert.throws(() => reviewMissing(h, [{ name: '../escape.py', oid: 'index' }]), /Unsafe/)
  write('route.py\n', '.repickignore')
  assert.throws(() => reviewMissing(h, [gitFile, local]), /ignored/)
  assert.throws(() => recoverableFiles(h, { name: 'route.py' }), /excluded/)
  assert.deepEqual(recoverableFiles(h, {}).gitPaths, [])
  write('', '.repickignore')
  const { picks, review } = reviewMissing(h, [local, gitFile])
  write('concurrent', 'route.py')
  assert.throws(() => h.apply(picks, review.stamp), /changed/)
  assert.ok(!existsSync(resolve(root, 'cart.js')))
  assert.equal(read('route.py'), 'concurrent')
  assert.throws(() => reviewMissing(h, [gitFile, local]), /changed/)
})
test('recover combines Git, the index and local history into one mobile review and undo', async (t) => {
  const { h, root, write, read } = setup(t)
  const git = repository(root)
  write('checkpoint')
  h.save('Start')
  rmSync(resolve(root, 'cart.js'))
  write('shipping', 'shipping.py')
  git('add', 'shipping.py')
  git('commit', '-qm', 'Shipping rules')
  git('rm', '-q', 'shipping.py')
  write('tax', 'tax.py')
  git('add', 'tax.py')
  rmSync(resolve(root, 'tax.py'))
  write('untouched', 'readme.md')
  const index = git('ls-files', '--stage')
  const server = await dashboard(h, { recoverFile: '' })
  t.after(() => server.close())
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 360, height: 780 }, colorScheme: 'dark' })
  page.setDefaultTimeout(6500)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('http://127.0.0.1:' + server.address().port + '/__repick/')
  const files = ['cart.js', 'shipping.py', 'tax.py']
  for (const file of files)
    await page.getByRole('checkbox', { name: 'Select ' + file, exact: true }).check()
  assert.equal(h.list().length, 1)
  await click('Review 3 files')
  await page
    .getByText(/Git index/)
    .last()
    .waitFor()
  assert.equal(h.list().length, 1)
  await click('Save and review')
  await page
    .getByText(/3 files affected/)
    .first()
    .waitFor()
  for (const file of files) assert.ok(!existsSync(resolve(root, file)))
  assert.equal(h.list().length, 2)
  assert.ok(await page.locator('dialog').evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
  await click('Apply restore')
  await page.getByText(/Last restore/).waitFor()
  assert.deepEqual(
    files.map((f) => read(f)),
    ['checkpoint', 'shipping', 'tax'],
  )
  assert.equal(read('readme.md'), 'untouched')
  assert.equal(git('ls-files', '--stage'), index)
  await click('Undo')
  await click('Confirm undo')
  await page.getByText('Restore undone').waitFor()
  for (const file of files) assert.ok(!existsSync(resolve(root, file)))
  assert.equal(git('ls-files', '--stage'), index)
})

test('first launch can review a deleted staged file before any checkpoint or commit', async (t) => {
  const { h, root, write, read } = setup(t)
  const git = repository(root)
  write('staged')
  git('add', 'cart.js')
  rmSync(resolve(root, 'cart.js'))
  const server = await dashboard(h, { recoverFile: '' })
  t.after(() => server.close())
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  t.after(() => browser.close())
  const page = await browser.newPage({ colorScheme: 'light' })
  page.setDefaultTimeout(6500)
  const dialog = page.getByRole('dialog')
  const click = (name) => dialog.getByRole('button', { name }).click()
  await page.goto('http://127.0.0.1:' + server.address().port + '/__repick/')
  await click(/cart\.js/)
  await click('Review Git copy')
  assert.equal(h.list().length, 0)
  await click('Save and review')
  await dialog.getByText('Create cart.js').waitFor()
  assert.ok(!existsSync(resolve(root, 'cart.js')))
  await click('Apply restore')
  await page.getByText(/Last restore/).waitFor()
  assert.equal(read('cart.js'), 'staged')
  assert.equal(git('show', ':cart.js'), 'staged')
})
