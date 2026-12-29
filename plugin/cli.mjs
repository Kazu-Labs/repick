#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { detect, launch, listen, localURL, vite } from './launch.mjs'

const usage = `Usage: repick [command]

Start here
  repick               Open local history in this project
  repick demo          Try a restore with sample code
  repick desktop       Choose a project and open it in your browser
  repick plan "query"  Review a recovery search, optionally add -- program [args]
  repick pr NUMBER     Compare eligible GitHub pull request files from origin
  repick doctor        Check eligible files, privacy and storage
  repick checkpoint    Save the state before an edit
  repick recover       Find missing files in local history and Git
  repick recover PATH  Review copies of one file, e.g. repick recover src/cart.py
  repick status        Inspect an unfinished prompt and its changed files
  repick restore       Review and restore in the terminal
  repick quick         Preview undo for the latest saved change
  repick updates       Check for a new release
  repick list          Find the saved checkpoint number
  repick diff 1        Compare checkpoint 1 with disk

Other commands

  init [--hooks claude,codex,cursor]  Save a starting point and optionally set up agent hooks
  init --auto                       Save now and resume recording whenever Repick opens here
  init --no-auto                    Turn off automatic resume in this folder
  verify                            Check local history and saved file contents
  init --remove-hooks agent         Remove Repick's project hooks
  menu                              Open the macOS menu or Windows tray
  doctor [--json]                   Check setup, storage and recovery
  undo [count]                      Review reversing the last 1–10 prompts
  find "question" -- program        Rephrase a search with your optional model
  find "when auth worked"           Search labels, code and passing tests
  compare <ref>                     Compare a branch, tag or commit without checkout
  rescue -- cmd [args]              Search for a passing restore in disposable copies
  trace -- cmd [args]               Retest the last passing baseline and subsequent prompts
  race "task" --agent JSON ...      Run agents in separate copies, optionally --test JSON
  summarize id [-- program ...]     Explain a change, optionally with a local model
  begin [label] [agent] [session]    Save a safety checkpoint
  status [--json]                   Check an open prompt without saving
  end                               Save the active prompt and its result
  close                             Close without saving a result, keep files and checkpoints
  prompt <label> -- cmd [args]      Wrap one coding agent invocation
  event claude|codex|cursor                Read a lifecycle hook from stdin
  passing                           Show the latest verified test checkpoint
  fork <label> [id]                 Create an isolated experiment
  collect <copy-id>                 Add an experiment to the timeline
  validate --auto                   Run detected tests on a prepared copy
  validate -- cmd [args]            Test the prepared restore on a private copy
  projects                          List recent and nearby projects
  open <key>                         Open a recent dashboard
  daemon start|status|stop          Manage background recording
  checkpoint [name]    Save eligible project text, even without Git
  hook [label]         Quiet checkpoint for a trusted agent hook, if changed
  diff <id> [file]     Compare a version with disk
  watch                Record file changes without the dashboard
  run -- cmd [args]    Capture output, status and duration
  test -- cmd [args]   Capture a test run
  probe <url>          Capture a local HTTP GET response
  image <path>         Attach a PNG or JPEG to a checkpoint
  mcp [project]        Run the local stdio server for a trusted AI client

Visual history (npm)
  repick --web [files ...] [--url http://localhost:3000] [--route /path]
Use --url to attach to an existing local site. Without files this is screenshot-only.
Pass project-relative files to enable reviewed edits, e.g. src/App.vue or index.html.
--ready <selector> waits for a visible element. --tailwind v4 or v3 previews utilities.
For web capture choose Record. Set CHROMIUM_PATH or let Repick install Chromium.`

function chromium() {
  if (process.env.CHROMIUM_PATH && !existsSync(process.env.CHROMIUM_PATH))
    throw Error('CHROMIUM_PATH does not point to a browser executable.')
  if (process.env.CHROMIUM_PATH || existsSync('/usr/bin/chromium')) return
  const cli = fileURLToPath(
    new URL('./cli.js', import.meta.resolve('playwright-core/package.json')),
  )
  if (
    spawnSync(process.execPath, [cli, 'install', '--only-shell', 'chromium'], { stdio: 'inherit' })
      .status !== 0
  )
    throw Error('Could not set up Chromium. Set CHROMIUM_PATH to an installed browser and retry.')
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2)
  if (cmd === 'updates') {
    const { updates } = await import('./assist.mjs')
    const release = await updates()
    console.log('Installed ' + release.version + ' · Published ' + release.latest)
    return console.log(release.available ? release.command : 'No newer version found.')
  }
  if (
    !cmd ||
    [
      'quick',
      'plan',
      'pr',
      'desktop',
      'init',
      'doctor',
      'verify',
      'recover',
      'menu',
      'undo',
      'find',
      'trace',
      'race',
      'summarize',
      'begin',
      'status',
      'close',
      'end',
      'prompt',
      'event',
      'passing',
      'fork',
      'collect',
      'restore',
      'rescue',
      'compare',
      'editor',
      'validate',
      'projects',
      'open',
      'daemon',
      'demo',
      'checkpoint',
      'hook',
      'list',
      'diff',
      'watch',
      'run',
      'test',
      'probe',
      'image',
      'mcp',
    ].includes(cmd)
  ) {
    if (cmd === 'desktop') return (await import('./desktop.mjs')).desktop(rest)
    if (cmd === 'demo') return (await import('./demo.mjs')).demo()
    const { history } = await import('./history.mjs')
    let h = history(
      cmd === 'mcp' ? rest[0] : cmd === 'menu' && rest[0] === '--at-login' ? rest[1] : undefined,
    )
    if (cmd === 'compare') {
      if (rest.length !== 1) throw Error('Use repick compare <ref>.')
      const { compareRef } = await import('./workspaces.mjs')
      const compareId = compareRef(h, rest[0])
      return (await import('./code-server.mjs')).dashboard(h, { compareId })
    }
    if (cmd === 'rescue' && rest[0] !== '--') throw Error('Use repick rescue -- program [args].')
    if (cmd === 'pr') {
      if (rest.length !== 1) throw Error('Use repick pr NUMBER.')
      const { pullRequest } = await import('./workspaces.mjs')
      const compareId = pullRequest(h, rest[0])
      return (await import('./code-server.mjs')).dashboard(h, { compareId })
    }
    if (cmd === 'plan') {
      if (!rest[0]?.trim() || rest[0].length > 240 || (rest.length > 1 && rest[1] !== '--'))
        throw Error('Use repick plan "query" [-- program args].')
      const query =
        rest.length > 1 ? (await import('./assist.mjs')).rephrase(rest[0], rest.slice(2)) : rest[0]
      return (await import('./code-server.mjs')).dashboard(h, { query })
    }
    if (cmd === 'menu') return (await import('./menu.mjs')).menu(h)
    if (cmd === 'quick') return (await import('./code-server.mjs')).dashboard(h, { quick: true })
    if (cmd === 'recover') {
      const name = (rest[0] || '').replaceAll('\\', '/').replace(/^\.\//, '')
      if (
        rest.length > 1 ||
        (name &&
          name
            .split('/')
            .some((part) => !part || part === '..' || part === '.' || part.includes(':')))
      )
        throw Error('Run repick recover with one project-relative file path or no arguments.')
      return (await import('./code-server.mjs')).dashboard(h, { recoverFile: name })
    }
    if (cmd === 'undo') {
      const count = Number(rest[0] ?? 1)
      const ids = h
        .list()
        .filter((v) => v.kind === 'prompt')
        .slice(0, count)
        .map((v) => v.id)
      if (rest.length > 1 || !Number.isInteger(count) || count < 1 || count > 10)
        throw Error('Use undo with 1–10 prompts.')
      if (ids.length !== count)
        throw Error('Not enough completed prompts. Record one with begin and end first.')
      return (await import('./code-server.mjs')).dashboard(h, { undoIds: ids })
    }
    if (cmd === 'daemon') {
      const { background } = await import('./workspaces.mjs')
      return background(h, ...rest)
    }
    if (cmd === 'open') {
      const { recents } = await import('./workspaces.mjs')
      const entry = recents(h).find((r) => r.key === rest[0])
      h.close()
      if (!entry) throw Error('Unknown project. Run projects first.')
      h = history(entry.root)
    }
    if (!cmd || cmd === 'open' || cmd === 'watch') {
      const { dashboard, recorder } = await import('./code-server.mjs')
      if (cmd !== 'watch') return dashboard(h)
      recorder(h, true).start()
      console.log(
        'Recording project files every ' + h.settings().interval + 's. Press Ctrl+C to stop.',
      )
      return
    }
    try {
      const { command } = await import('./agent.mjs')
      await command(h, cmd, rest[0] === '--' ? rest.slice(1) : rest)
    } finally {
      h.close()
    }
    return
  }
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      web: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
      route: { type: 'string' },
      url: { type: 'string' },
      ready: { type: 'string' },
      tailwind: { type: 'string' },
    },
  })
  if (values.help)
    return console.log(
      import.meta.repickPython ? usage.split('Visual history (npm)')[0].trimEnd() : usage,
    )
  if (values.version) {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
    return console.log(pkg.pythonVersion || pkg.version)
  }
  if (import.meta.repickPython)
    throw Error(
      'Use repick --help for code history. Visual capture requires npx @kazu-labs/repick@latest --web.',
    )
  if (values.url !== undefined) localURL(values.url, values.route)
  if (values.tailwind && !['v3', 'v4'].includes(values.tailwind))
    throw Error('Choose --tailwind v3 or v4.')
  const paths = positionals.map((f) => f.replaceAll('\\', '/').replace(/^\.\//, ''))
  const { framework, engine, files, plugin, entry } = detect(process.cwd(), paths, values.url)
  if (!engine && !values.url && process.stdin.isTTY && !paths.length) {
    const { createInterface } = await import('node:readline/promises')
    const input = createInterface({ input: process.stdin, output: process.stdout })
    try {
      const address = await input.question(
        'Paste the URL of your running local app (e.g. http://localhost:3000) → ',
      )
      if (address.trim()) values.url = localURL(address.trim(), values.route).href
    } finally {
      input.close()
    }
  }
  if (!engine && !values.url && framework !== 'Local site') {
    throw Error(
      'Start ' +
        framework +
        ' and attach Repick with npx @kazu-labs/repick --url http://localhost:' +
        (framework === 'Rails' ? 3000 : 8000),
    )
  }
  if (!engine && !values.url)
    throw Error(
      'Choose a component from a supported project, or run npx @kazu-labs/repick --url http://localhost:3000 with your local server.',
    )
  const options = {
    files,
    route: values.route,
    ready: values.ready,
    framework,
    tailwind: values.tailwind === 'v3' ? {} : values.tailwind,
  }
  chromium()
  const { default: repick, standalone } = await import('./index.mjs')
  console.log('  ' + framework + ' · ' + (files.join(', ') || 'Screenshots only'))
  if (plugin) {
    if (existsSync('tsconfig.app.json')) options.tsconfig = 'tsconfig.app.json'
    const { createServer } = await vite()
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
      await server.listen()
      server.printUrls()
      server.bindCLIShortcuts({ print: true })
    } catch (error) {
      await server.close()
      throw error
    }
    return
  }
  const site = values.url ? null : await launch(engine)
  try {
    const route =
      values.route ??
      (!values.url && engine === 'static' && entry !== 'index.html' ? '/' + entry : undefined)
    const target = localURL(values.url ?? 'http://127.0.0.1:' + site.port, route)
    const server = standalone({
      ...options,
      web: target.href,
      route: target.pathname,
      identity: site ? framework + target.pathname : target.href,
    })
    console.log('  App → ' + target.href)
    await listen(server)
    const stop = () => {
      server.close()
      server.closeAllConnections()
      site?.close()
      process.exit()
    }
    process.once('SIGTERM', stop)
    process.once('SIGINT', stop)
  } catch (error) {
    await site?.close()
    throw error
  }
}
main().catch((error) => {
  console.error('Repick: ' + error.message)
  process.exitCode = 1
})
