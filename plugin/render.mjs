import { chromium } from 'playwright-core'
import tailwind from 'tailwindcss-v3'
import postcss from 'postcss'
import { API, flattenDiagnosticMessage } from 'typescript/sync'
import { createFileSystemLayer } from 'typescript/fs'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { hash } from './source.mjs'

export const sizes = [
  [1200, 680],
  [390, 844],
  [1440, 900],
]
export function typecheck(project, source) {
  const { root, options } = project
  const configPath = resolve(root, options.tsconfig || 'tsconfig.json')
  if (!existsSync(configPath)) return false
  const parts = project.unpack(source)
  const overrides = project.files.map((f) => [resolve(root, f), parts[f]])
  const api = new API({ cwd: root, runExternalCode: false })
  try {
    // Overlay every proposed file together. The compiler never needs a temporary source edit.
    const snapshot = api.createSnapshot({
      openProjects: [configPath],
      fileSystem: createFileSystemLayer(overrides),
    })
    const program = snapshot.getConfiguredProject(configPath)?.program
    if (!program) throw Error('Cannot load TypeScript project.')
    const issue =
      program.getConfigFileParsingDiagnostics()[0] ??
      program.getSyntacticDiagnostics()[0] ??
      program.getProgramDiagnostics()[0] ??
      program.getGlobalDiagnostics()[0] ??
      program.getSemanticDiagnostics()[0] ??
      (program.getCompilerOptions().declaration
        ? program.getDeclarationDiagnostics()[0]
        : undefined)
    if (issue) throw Error('Type check failed: ' + flattenDiagnosticMessage(issue, ' '))
    const included = new Set(program.getSourceFileNames().map((f) => resolve(f)))
    return overrides.every(
      ([f]) => included.has(f) && (!f.endsWith('.jsx') || program.getCompilerOptions().checkJs),
    )
  } finally {
    api.close()
  }
}

export async function utilities(classes, config) {
  if (!config) return ''
  if (config === 'v4') {
    // Generate only the requested utilities. The app supplies its own reset and theme.
    const { compile } = await import('tailwindcss')
    const theme = readFileSync(new URL(import.meta.resolve('tailwindcss/theme.css')), 'utf8')
    const compiler = await compile(
      '@layer theme, base, components, utilities; @layer theme {' +
        theme +
        '} @layer utilities { @tailwind utilities; }',
    )
    return compiler.build(classes.split(/\s+/).filter(Boolean))
  }
  const { css } = await postcss([
    tailwind({
      ...config,
      content: [{ raw: classes, extension: 'tsx' }],
      corePlugins: { ...config.corePlugins, preflight: false },
    }),
  ]).process('@tailwind utilities;', { from: undefined })
  return css
}

export function renderer(project, server, overrides) {
  const released = []
  let browser
  const close = async () => {
    await (await browser)?.close()
    browser = null
  }
  async function render(source, width, { verify = false, classes = [] } = {}) {
    const port = server.httpServer.address().port
    const origin = 'http://127.0.0.1:' + port
    if (!browser)
      browser = chromium
        .launch({
          executablePath:
            process.env.CHROMIUM_PATH ||
            (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
        })
        .catch(() => {
          browser = null
          throw Error(
            'Chromium could not start. Set CHROMIUM_PATH or run npx playwright-core install chromium.',
          )
        })
    const height = sizes.find((s) => s[0] === width)[1]
    const page = await (
      await browser
    ).newPage({ viewport: { width, height }, reducedMotion: 'reduce', serviceWorkers: 'block' })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('response', (r) => {
      if (
        r.status() >= 400 &&
        ['image', 'font', 'script', 'stylesheet'].includes(r.request().resourceType())
      )
        errors.push('A required asset is unavailable.')
    })
    page.setDefaultTimeout(8000)
    const { route, files, options } = project
    const parts = project.unpack(source)
    const key = released.pop() ?? crypto.randomUUID()
    const urls = files.map((f) => '/' + f + '?repick=' + key)
    try {
      overrides.set(key, parts)
      await page.route('**/*', async (route) => {
        const url = new URL(route.request().url())
        if (url.origin !== origin || url.pathname.startsWith('/__rewind/')) {
          if (['image', 'font', 'stylesheet', 'script'].includes(route.request().resourceType()))
            errors.push('Serve required assets locally for repeatable captures.')
          return route.abort()
        }
        const index = files.indexOf(decodeURIComponent(url.pathname.slice(1)))
        if (index < 0) return route.continue()
        try {
          const result = await server.transformRequest(urls[index])
          if (!result) throw Error('Module could not be transformed.')
          return await route.fulfill({ contentType: 'application/javascript', body: result.code })
        } catch (e) {
          errors.push(e.message)
          await route.abort().catch(() => {})
        }
      })
      await page.goto(origin + route, { waitUntil: 'domcontentloaded' })
      await page.waitForSelector('[data-rw]').catch(() => {
        throw Error(errors[0] || 'No visible Repick target. Check the route, files and build.')
      })
      if (options.ready) await page.locator(options.ready).first().waitFor({ state: 'visible' })
      const css = await utilities(
        project
          .nodes(source)
          .map((n) => n.classes || '')
          .join(' '),
        project.demo ? {} : options.tailwind,
      )
      await page.addStyleTag({
        content: css + ' *{transition:none!important;animation:none!important}',
      })
      await page.evaluate(async () => {
        await document.fonts.ready
        await Promise.all(Array.from(document.images, (i) => i.decode()))
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      })
      if (
        errors.length ||
        (await page.locator('vite-error-overlay').count()) ||
        page.url() !== origin + route
      )
        throw Error('Incomplete render. ' + errors.join(' '))
      const mask = [
        '[data-rewind-mask]',
        'input',
        'textarea',
        '[contenteditable=true]',
        ...(options.mask || []),
      ].join(',')
      const items = await page.locator('[data-rw]').evaluateAll(
        (elements, mask) =>
          elements
            .filter((el) => !el.closest(mask) && el.getBoundingClientRect().width)
            .map((el) => {
              const { x, y, width, height } = el.getBoundingClientRect()
              return {
                key: el.dataset.rw,
                x: x + scrollX,
                y: y + scrollY,
                width,
                height,
                label: el.querySelector(mask)
                  ? el.tagName
                  : (el.getAttribute('aria-label') || el.innerText || el.tagName)
                      .trim()
                      .slice(0, 38),
              }
            }),
        mask,
      )
      if (!items.length) throw Error('No available elements on this route.')
      const masks = [page.locator(mask)]
      const image = await page.screenshot({
        type: 'jpeg',
        quality: 90,
        mask: masks,
        animations: 'disabled',
        fullPage: true,
      })
      const protectedRegions = []
      for (const selector of options.protect || []) {
        const el = page.locator(selector)
        if ((await el.count()) !== 1) throw Error('Protected region unavailable: ' + selector)
        protectedRegions.push([
          selector,
          await el.boundingBox(),
          hash(await el.screenshot({ mask: masks })),
        ])
      }
      if (verify) {
        const missing = await page.evaluate(
          (tokens) =>
            tokens.filter(
              (c) =>
                !Array.from(document.styleSheets).some((sheet) => {
                  try {
                    return Array.from(sheet.cssRules).some(
                      (r) =>
                        r.cssText.includes('.' + CSS.escape(c) + ' ') ||
                        r.cssText.includes('.' + CSS.escape(c) + ':'),
                    )
                  } catch {
                    return false
                  }
                }),
            ),
          [...new Set(classes.flatMap((c) => c.split(/\s+/)).filter(Boolean))],
        )
        if (missing.length) throw Error('Missing style rules: ' + missing.join(', '))
        if (options.check) await options.check(page)
        if (errors.length) throw Error(errors.join(' '))
      }
      return { image, items, protectedRegions }
    } finally {
      await page.close()
      overrides.delete(key)
      for (const url of urls) {
        const module = await server.moduleGraph.getModuleByUrl(url)
        if (module) server.moduleGraph.invalidateModule(module)
      }
      released.push(key)
    }
  }
  return { render, close }
}
