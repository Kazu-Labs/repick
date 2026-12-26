// Build an isolated, static review kit. Never connect to the production origin.
import { chromium } from 'playwright-core'
import {
  mkdirSync,
  mkdtempSync,
  copyFileSync,
  readFileSync,
  writeFileSync,
  existsSync,
} from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const origin = 'https://kazulabs.com/repick/'
const project = {
  name: 'Repick',
  category: 'Developer tools',
  status: 'Alpha',
  license: 'MIT',
  tagline: 'Keep the fix. Undo the rest.',
  description:
    'Local history for AI coding. Restore one line, a function, or an entire prompt while keeping the changes you want.',
  href: '/repick/',
  action: { label: 'Try a restore', href: '/repick/#demo' },
  repository: 'https://github.com/Kazu-Labs/repick',
  image: '/repick/social.png',
  imageAlt: 'Repick previews a change to the free shipping threshold from $50 back to $75.',
}
mkdirSync('dist', { recursive: true })
const kit = mkdtempSync(resolve('dist', 'kazulabs-'))
const site = resolve(kit, 'public/repick')
const review = resolve(kit, 'review')
mkdirSync(site, { recursive: true })
mkdirSync(review)
copyFileSync('docs/kazulabs.md', resolve(kit, 'README.md'))
writeFileSync(resolve(kit, 'project.json'), JSON.stringify(project, null, 2) + '\n')
const assets = ['demo.css', 'demo.js', 'walkthrough.mp4', 'inter.woff2', 'lora.woff2']
for (const name of assets) copyFileSync('site/' + name, resolve(site, name))
for (const name of ['LICENSE', 'THIRD_PARTY.md']) copyFileSync(name, resolve(site, name))
copyFileSync('viewer/icon.svg', resolve(site, 'icon.svg'))
const page = readFileSync('site/index.html', 'utf8').replace(
  '</head>',
  `
    <link rel="icon" href="icon.svg" type="image/svg+xml">
    <link rel="canonical" href="${origin}">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="Kazu Labs">
    <meta property="og:title" content="Repick — ${project.tagline}">
    <meta property="og:description" content="${project.description}">
    <meta property="og:url" content="${origin}">
    <meta property="og:image" content="${origin}social.png">
    <meta property="og:image:alt" content="${project.imageAlt}">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta name="twitter:card" content="summary_large_image">
  </head>`,
)
writeFileSync(resolve(site, 'index.html'), page)
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH ||
    (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
})
try {
  const tab = await browser.newPage({
    colorScheme: 'light',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  })
  const errors = []
  tab.on('pageerror', (e) => errors.push(e.message))
  await tab.route('**/*', (route) => {
    const url = route.request().url()
    const name = url.slice(origin.length) || 'index.html'
    if (url.startsWith(origin) && [...assets, 'index.html', 'icon.svg'].includes(name))
      return route.fulfill({ path: resolve(site, name) })
    errors.push(url)
    return route.abort()
  })
  await tab.goto(origin)
  await tab.evaluate(() => document.fonts.ready)
  for (const [name, width, height] of [
    ['desktop', 1440, 930],
    ['mobile', 390, 844],
    ['dark', 1280, 880],
  ]) {
    await tab.setViewportSize({ width, height })
    if (name === 'dark') {
      await tab.click('#theme')
      await tab.mouse.move(0, 0)
    }
    assert(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await tab.screenshot({
      animations: 'disabled',
      path: resolve(review, name + '.png'),
      fullPage: name === 'mobile',
    })
  }
  await tab.click('#theme')
  await tab.click('#apply')
  assert.match(await tab.innerText('#feedback'), /Both checks passed/)
  await tab.click('#reset')
  assert.deepEqual(errors, [])
  await tab.setViewportSize({ width: 1200, height: 630 })
  await tab.addStyleTag({
    content: `
  header{height:108px;width:86%}
  .brand{font-size:33px}.brand svg{width:42px}
  nav,.actions,.instruction,.hint,#guide,footer,.bar,#stage,.checks,.hero p{display:none}
  header:after{content:"Kazu Labs";font-size:24px;font-weight:550;letter-spacing:-.04em}
  .hero{padding:57px 0 60px}
  h1{font-size:90px}
  .demo{display:block;width:930px}
  .editor{border:none}
  #code{padding:24px 0}
  #code>div:nth-child(n+4){display:none}
  #code code{font-size:27px}#code>div>span{width:88px;font-size:21px}
 `,
  })
  await tab.evaluate(() => document.fonts.ready)
  await tab.screenshot({ animations: 'disabled', path: resolve(site, 'social.png') })
} finally {
  await browser.close()
}
console.log(kit)
