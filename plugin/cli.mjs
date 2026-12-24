#!/usr/bin/env node
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const usage = `Usage: npx --no repick [file.tsx ...] [--route /path]

Starts your Vite app with Repick on loopback without changing vite.config.
Defaults to src/App.tsx or src/App.jsx. Recording starts only when you choose Record.
Use CHROMIUM_PATH for a local browser or let Playwright install headless Chromium.`

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { help: { type: 'boolean', short: 'h' }, route: { type: 'string', default: '/' } },
  })
  if (values.help) return console.log(usage)
  const files = positionals.length
    ? positionals.map((file) => file.replaceAll('\\', '/').replace(/^\.\//, ''))
    : ['src/App.tsx', 'src/App.jsx'].filter((file) => existsSync(file))
  if (!positionals.length && files.length !== 1)
    throw Error('Choose a component from your app root, e.g. npx --no repick src/Checkout.tsx')
  for (const file of files) {
    if (!existsSync(file))
      throw Error('Cannot find ' + file + '. Run Repick from your Vite app root.')
  }

  const { createServer } = await import('vite')
  const { default: repick } = await import('./index.mjs')
  const options = { files, route: values.route }
  if (existsSync('tsconfig.app.json')) options.tsconfig = 'tsconfig.app.json'
  const server = await createServer({
    plugins: [
      {
        name: 'repick-cli',
        configResolved(config) {
          if (config.plugins.filter((p) => p.name === 'repick').length > 1)
            throw Error('Repick is already configured. Use your normal Vite dev command.')
        },
      },
      repick(options),
    ],
    server: { host: '127.0.0.1', open: false },
  })
  try {
    if (process.env.CHROMIUM_PATH && !existsSync(process.env.CHROMIUM_PATH))
      throw Error('CHROMIUM_PATH does not point to a browser executable.')
    if (!process.env.CHROMIUM_PATH && !existsSync('/usr/bin/chromium')) {
      const cli = fileURLToPath(
        new URL('./cli.js', import.meta.resolve('playwright-core/package.json')),
      )
      const result = spawnSync(process.execPath, [cli, 'install', '--only-shell', 'chromium'], {
        stdio: 'inherit',
      })
      if (result.status !== 0)
        throw Error(
          'Could not set up Chromium. Set CHROMIUM_PATH to an installed browser and retry.',
        )
    }
    console.log('  Components: ' + files.join(', '))
    await server.listen()
    server.printUrls()
    server.bindCLIShortcuts({ print: true })
  } catch (error) {
    await server.close()
    throw error
  }
}

main().catch((error) => {
  console.error('Repick: ' + error.message)
  process.exitCode = 1
})
