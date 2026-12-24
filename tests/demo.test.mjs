import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  symlinkSync,
  rmSync,
} from 'node:fs'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'

test('Inspect → V03 → preview → apply → save → undo', async (t) => {
  const root = mkdtempSync(resolve(tmpdir(), 'rewind-'))
  for (const path of [
    'plugin',
    'viewer',
    'trip',
    'tsconfig.json',
    'vite.config.js',
    'package.json',
    'package-lock.json',
    'postcss.config.js',
    'index.html',
  ])
    cpSync(path, resolve(root, path), { recursive: true })
  symlinkSync(resolve('node_modules'), resolve(root, 'node_modules'), 'dir')
  process.env.REPICK_STORE = mkdtempSync(resolve(tmpdir(), 'repick-store-'))
  const server = await createServer({
    root,
    configFile: resolve(root, 'vite.config.js'),
    cacheDir: resolve(root, '.cache'),
    server: { host: '127.0.0.1', port: 3108, fs: { allow: [root, process.cwd()] } },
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
  const file = resolve(root, 'trip/Trip.tsx')
  const read = () => readFileSync(file, 'utf8')
  const original = read()
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(30000)
  const origin = server.resolvedUrls.local[0]
  await page.route('**/*', (route) =>
    route.request().url().startsWith(origin) ? route.continue() : route.abort(),
  )
  page.on('pageerror', (e) => console.error(e.message))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const live = page.frameLocator('iframe')
  const shot = async (name) => {
    if (process.env.SHOTS) {
      await page.waitForTimeout(300)
      await page.screenshot({ path: resolve(process.env.SHOTS, name + '.png') })
    }
  }
  await page.goto(origin)
  await page.locator('.active').waitFor()
  const create = live.locator('[data-rewind-id="Add stop"]')
  await create.waitFor()
  await shot('01')
  await button('Try a restore').click()
  await button('Preview style').waitFor()
  await page.keyboard.press('Escape')
  await create.waitFor()
  await button('Inspect').click()
  const box = await create.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await shot('02')
  await page.mouse.down()
  await page.mouse.up()
  await page.getByText('Choose a past version').waitFor()
  assert.equal(await live.locator('article').count(), 10)
  await page.locator('.tile').filter({ hasText: 'V03' }).click()
  await shot('03')
  await button('Preview style').click()
  await page.locator('.diff,aside .error').waitFor()
  assert.equal(
    await page
      .locator('aside .error')
      .textContent({ timeout: 400 })
      .catch(() => null),
    null,
  )
  assert.equal(read(), original)
  await shot('04')
  await button('Apply to button').click()
  await button('Undo').waitFor()
  assert.equal(
    read(),
    original.replace('bg-stone-900 text-white rounded-lg', 'bg-orange-600 text-white rounded-full'),
  )
  await create.waitFor()
  await page.waitForTimeout(350)
  assert.equal(
    await create.evaluate((el) => getComputedStyle(el).backgroundColor),
    'rgb(234, 88, 12)',
  )
  await shot('05')
  await create.click()
  await live.getByLabel('Place', { exact: true }).fill('Hello, Repick')
  await live.getByText('Save stop', { exact: true }).click()
  assert.equal(await live.locator('article').count(), 11)
  await shot('06')
  await button('Undo').click()
  await page.getByText('Undone', { exact: true }).waitFor()
  assert.equal(read(), original)
  await button('Dark mode').click()
  await shot('07')
  await t.test(
    'offline review contains only selected snapshots and supports voting and playback',
    async () => {
      await page.getByTitle('Share a review').click()
      await button('V03').click()
      await button('V08').click()
      const pending = page.waitForEvent('download')
      await button('Download review (2)').click()
      const html = readFileSync(await (await pending).path(), 'utf8')
      assert.ok(!html.includes('Trip.tsx') && !html.includes(root))
      const offline = await browser.newPage()
      await offline.setContent(html)
      assert.equal(await offline.locator('main img').count(), 2)
      await offline.getByText('Pick A', { exact: true }).click()
      assert.match(await offline.locator('textarea').inputValue(), /V0[38]/)
      await offline.getByText('Play timeline').click()
      await offline.getByText('Back to voting').click()
      await offline.close()
      await page.keyboard.press('Escape')
    },
  )
  await t.test(
    'Cherry mixes versions, reviews two sizes, applies and undoes one combined patch',
    async () => {
      await button('Cherry').click()
      await button('Add stop from A').click()
      await button('Cover from B').click()
      await button('Stop card from B').click()
      await button('Undo last pick').click()
      await button('Stop card from B').click()
      await page.mouse.move(0, 0)
      await page
        .frameLocator('iframe[title="Combined preview"]')
        .locator('article')
        .first()
        .waitFor()
      await shot('08')
      await button('Review (3)').click()
      await button('390px').click()
      await button('1200px').click()
      await shot('09')
      await button('Apply to all instances').click()
      await button('Undo').waitFor()
      assert.match(read(), /bg-orange-600 text-white rounded-full/)
      assert.match(read(), /p-4 mb-4 rounded-2xl/)
      assert.match(read(), /mx-\[5%\] rounded-xl/)
      await button('Undo').click()
      await page.getByText('Undone', { exact: true }).waitFor()
      assert.equal(read(), original)
    },
  )
  for (const width of [390, 1440]) {
    await page.getByTitle('Viewport').click()
    await page
      .locator('.menu button')
      .filter({ hasText: String(width) })
      .click()
    await page.locator('.active').waitFor()
    await create.waitFor()
    await button('Inspect').click()
    await button('Element list').click()
    await page
      .locator('dialog .results button')
      .filter({ hasText: 'Add stop' })
      .filter({ hasText: 'button' })
      .first()
      .click()
    await page.locator('.tile').filter({ hasText: 'V03' }).click()
    await button('Preview style').click()
    await button('Apply to button').waitFor()
    await button('Crop').click()
    await button('Full page').click()
    await button('Cancel').click()
    await page.keyboard.press('Escape')
    assert.equal(read(), original)
  }
  await t.test('shared row definition needs approval for all ten instances', async () => {
    await button('Inspect').click()
    await button('Element list').click()
    await page.locator('dialog .results button').filter({ hasText: 'article' }).first().click()
    await page.locator('.tile').filter({ hasText: 'V05' }).click()
    await button('Preview style').click()
    await button('Apply to definition (10)').waitFor()
    await button('Cancel').click()
    await page.keyboard.press('Escape')
    assert.equal(read(), original)
  })
  await button('Record').click()
  await button('Start recording').click()
  await page.locator('.tile').filter({ hasText: 'V09' }).waitFor()
  await button('Pause').click()
  await button('Record').waitFor()
  await button('Inspect').click()
  await button('Element list').click()
  await page
    .locator('dialog .results button')
    .filter({ hasText: 'Add stop' })
    .filter({ hasText: 'button' })
    .first()
    .click()
  await page.locator('.tile').filter({ hasText: 'V03' }).click()
  await button('Preview style').click()
  await button('Apply to button').waitFor()
  const changed = original.replace('Breakfast at Casa e Bottega', 'Changed sibling')
  writeFileSync(file, changed)
  await button('Apply to button').click()
  await page.getByText('Stale preview.', { exact: false }).waitFor()
  assert.equal(read(), changed)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(1600)
  assert.equal(await page.locator('.tile').count(), 9)
})
