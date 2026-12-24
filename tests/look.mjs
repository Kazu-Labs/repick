import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH ||
    (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
})
try {
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [768, 1024],
    [390, 844],
    [360, 740],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, colorScheme: 'light' })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(10000)
    await page.goto('http://127.0.0.1:3000/')
    await page.frameLocator('iframe').getByText('Add stop', { exact: true }).waitFor()
    await page.locator('.tile').first().waitFor()
    for (const mode of ['light', 'dark']) {
      if (mode === 'dark') await page.getByRole('button', { name: 'Dark mode' }).click()
      await page.locator('html[data-theme="' + mode + '"]').waitFor()
      await page.evaluate(() => document.fonts.ready)
      const clipped = await page
        .locator('header,nav,.heading')
        .evaluateAll((nodes) =>
          nodes
            .filter((n) => n.scrollWidth > n.clientWidth + 1)
            .map((n) => n.className || n.tagName),
        )
      assert.deepEqual(clipped, [], width + 'px: clipped controls ' + clipped)
      if (process.env.SHOTS)
        await page.screenshot({ path: resolve(process.env.SHOTS, mode + '-' + width + '.png') })
    }
    await page.getByRole('button', { name: 'Cherry', exact: true }).click()
    await page.getByRole('button', { name: 'Cover from B' }).click()
    await page.frameLocator('iframe[title="Combined preview"]').locator('article').first().waitFor()
    assert.ok(
      await page.locator('.cherry').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      width + 'px: Cherry overflow',
    )
    assert.deepEqual(errors, [])
    console.log(width + 'px · light, dark and Cherry passed')
    await page.close()
  }
} finally {
  await browser.close()
}
