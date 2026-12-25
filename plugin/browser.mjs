import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import { sizes, utilities } from './render.mjs'

// This function runs in an isolated Chromium context. Never serve app HTML or scripts
// from the viewer origin. Only structured geometry and a masked screenshot leave it.
function mapPage({ nodes, mask, verify }) {
  const records = []
  const marked = new Set()
  const rules = Array.from(document.styleSheets).flatMap((sheet) => {
    try {
      return Array.from(sheet.cssRules).filter((r) => r instanceof CSSStyleRule)
    } catch {
      return []
    }
  })
  const normalize = (text) => {
    const style = document.createElement('div').style
    style.cssText = text
    return style.cssText
  }
  const matches = []
  for (const n of nodes) {
    let elements = [],
      rule
    if (n.kind === 'rule') {
      const candidates = rules.filter((r) => {
        const selector = r.selectorText
        if (!n.module) return selector === n.id
        if (!/^\.[\w-]+$/.test(selector)) return false
        const local = n.id.slice(1)
        return (
          selector.startsWith('._' + local + '_') ||
          selector.endsWith('__' + local) ||
          selector.endsWith('_' + local)
        )
      })
      if (candidates.length !== 1) continue
      rule = candidates[0]
      if (!rule.style.cssText || rule.style.cssText !== normalize(n.classes)) continue
      elements = Array.from(document.querySelectorAll(rule.selectorText))
    } else {
      const candidates = Array.from(document.querySelectorAll('[' + n.marker + ']')).filter(
        (el) => el.getAttribute(n.marker) === n.id,
      )
      if (candidates.length !== 1 || candidates[0].localName !== n.tag) continue
      const el = candidates[0]
      if (n.kind === 'class') {
        const tokens = (el.getAttribute('class') || '').trim().split(/\s+/)
        if (
          tokens.filter((c) => !/^svelte-[\w-]+$/.test(c)).join(' ') !==
          n.classes.trim().split(/\s+/).join(' ')
        )
          continue
      } else if (!el.style?.cssText || el.style.cssText !== normalize(n.classes)) continue
      elements = [el]
    }
    if (elements.length && elements.every((el) => !el.closest(mask)))
      matches.push({ n, elements, rule })
  }
  for (const { n, elements, rule } of matches) {
    if (
      matches.some(
        (m) =>
          m.n.key !== n.key && (rule ? m.rule === rule : !m.rule && elements[0] === m.elements[0]),
      )
    )
      continue
    if (n.next !== undefined && n.next !== n.classes) {
      if (n.kind !== 'class' && !normalize(n.next))
        throw Error('The proposed CSS cannot be rendered.')
      if (rule) rule.style.cssText = n.next
      else if (n.kind === 'inline') elements[0].style.cssText = n.next
      else {
        if (verify) {
          const missing = n.next.split(/\s+/).filter(
            (c) =>
              c &&
              !n.classes.split(/\s+/).includes(c) &&
              !Array.from(document.styleSheets).some((sheet) => {
                try {
                  return Array.from(sheet.cssRules).some(
                    (r) =>
                      r.cssText.includes('.' + CSS.escape(c) + ' ') ||
                      r.cssText.includes('.' + CSS.escape(c) + ':') ||
                      r.cssText.includes('.' + CSS.escape(c) + '['),
                  )
                } catch {
                  return false
                }
              }),
          )
          if (missing.length) throw Error('Missing style rules: ' + missing.join(', '))
        }
        const scoped = Array.from(elements[0].classList).filter((c) => c.startsWith('svelte-'))
        elements[0].setAttribute('class', [n.next, ...scoped].join(' '))
      }
    }
    for (const el of elements) {
      records.push({ key: n.key, el })
      marked.add(el)
    }
  }
  // Read-only landmarks make it possible to compare a control across captures,
  // including on pages where the user supplied no files.
  for (const el of document.querySelectorAll(
    'h1,h2,h3,button,a,article,section,main,img,[id],[data-rewind-id]',
  )) {
    if (marked.has(el) || el.closest(mask) || records.length >= 600) continue
    let part = el,
      path = ''
    while (part && part !== document.body) {
      path =
        '/' +
        part.localName +
        ':' +
        Array.prototype.indexOf.call(part.parentElement?.children || [], part) +
        path
      part = part.parentElement
    }
    records.unshift({
      key: 'dom:' + el.localName + ':' + (el.getAttribute('data-rewind-id') || el.id || path),
      el,
    })
  }
  return records
    .map(({ key, el }) => {
      const { x, y, width, height } = el.getBoundingClientRect()
      if (
        !width ||
        !height ||
        !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })
      )
        return null
      return {
        key,
        x: x + scrollX,
        y: y + scrollY,
        width,
        height,
        label: el.querySelector(mask)
          ? el.localName
          : (el.getAttribute('aria-label') || el.innerText || el.localName).trim().slice(0, 38),
      }
    })
    .filter(Boolean)
    .sort((a, b) => b.width * b.height - a.width * a.height)
}

export function browserRenderer(app) {
  const target = new URL(app.options.web)
  let browser
  const close = async () => {
    await (await browser)?.close()
    browser = null
  }
  async function render(source, width, { verify = false } = {}) {
    const baseline = app.snapshot()
    const actual = app.nodes(baseline)
    const proposed = new Map(app.nodes(source).map((n) => [n.key, n.cssText ?? n.classes]))
    const nodes = actual.map((n) => ({
      ...n,
      classes: n.cssText ?? n.classes,
      next: proposed.get(n.key),
    }))
    if (!browser)
      browser = chromium
        .launch({
          handleSIGTERM: false,
          handleSIGINT: false,
          executablePath:
            process.env.CHROMIUM_PATH ||
            (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
        })
        .catch((e) => {
          browser = null
          throw e
        })
    const height = sizes.find((s) => s[0] === width)[1]
    const page = await (
      await browser
    ).newPage({ viewport: { width, height }, reducedMotion: 'reduce', serviceWorkers: 'block' })
    const context = page.context()
    const timeout = setTimeout(() => void context.close().catch(() => {}), 30000)
    try {
      page.setDefaultTimeout(15000)
      await context.route('**/*', async (route) => {
        const req = route.request()
        const url = new URL(req.url())
        if (
          url.origin !== target.origin ||
          !['GET', 'HEAD'].includes(req.method()) ||
          url.pathname.startsWith('/__rewind/')
        )
          return route.abort()
        // Playwright continue() follows redirects outside routing. Inspect each hop.
        try {
          const response = await route.fetch({ maxRedirects: 0, timeout: 18000 })
          const destination = response.headers().location
          if (destination && new URL(destination, url).origin !== target.origin)
            return route.abort()
          return await route.fulfill({ response })
        } catch {
          await route.abort().catch(() => {})
        }
      })
      await context.routeWebSocket('**/*', (socket) => socket.close())
      let response
      for (let i = 0; i < 16; i++) {
        response = await page.goto(target.href, { waitUntil: 'domcontentloaded' })
        if (
          response?.ok() ||
          app.options.framework !== 'Nuxt' ||
          ![undefined, 503, 502, 404].includes(response?.status())
        )
          break
        await page.waitForTimeout(450)
      }
      const matchesTarget = () => {
        const url = new URL(page.url())
        return (
          url.origin === target.origin &&
          url.pathname.replace(/\/$/, '') === target.pathname.replace(/\/$/, '') &&
          !url.search
        )
      }
      if (!response?.ok() || !matchesTarget())
        throw Error('Check the app URL and route. Page returned HTTP ' + response?.status() + '.')
      if (app.options.ready)
        await page.locator(app.options.ready).first().waitFor({ state: 'visible' })
      else await page.waitForTimeout(450)
      if (
        await page.locator('vite-error-overlay, nextjs-portal [data-nextjs-dialog-overlay]').count()
      )
        throw Error('Fix the app build error and refresh.')
      const css = await utilities(
        nodes
          .filter((n) => n.kind === 'class')
          .map((n) => n.next || n.classes)
          .join(' '),
        app.options.tailwind,
      )
      await page.addStyleTag({
        content: css + ' *{transition:none!important;animation:none!important}',
      })
      await page.evaluate(async () => {
        await document.fonts.ready
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      })
      const mask = '[data-rewind-mask],input,textarea,select,[contenteditable],iframe'
      const items = await page.evaluate(mapPage, { nodes, mask, verify })
      if (nodes.some((n) => n.next !== n.classes && !items.some((i) => i.key === n.key)))
        throw Error(
          'Cannot verify this style on the current page. Check the route, ID and rendered styles.',
        )
      const image = await page.screenshot({
        type: 'jpeg',
        quality: 90,
        fullPage: true,
        mask: [page.locator(mask)],
        animations: 'disabled',
      })
      if (!matchesTarget() || app.snapshot() !== baseline)
        throw Error('Page changed during capture. Try again.')
      return { image, items, protectedRegions: [] }
    } finally {
      clearTimeout(timeout)
      await context.close()
    }
  }
  return { render, close }
}
