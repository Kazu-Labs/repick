import { fork, spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, unlinkSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { resolve, basename, dirname } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { dashboard, recorder } from './code-server.mjs'
import { history } from './history.mjs'
import { background, recents, service } from './workspaces.mjs'

const cli = fileURLToPath(new URL('./cli.mjs', import.meta.url))
const windows = process.platform === 'win32'
const label = 'com.kazulabs.repick'
const regKey = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'
const winPath = (...parts) => resolve(process.env.SystemRoot || 'C:\\Windows', ...parts)
const reg = (action, ...args) =>
  execFileSync(winPath('System32', 'reg.exe'), [action, regKey, '/v', label, ...args], {
    windowsHide: true,
    stdio: 'ignore',
  })
const plist = resolve(homedir(), 'Library', 'LaunchAgents', label + '.plist')

export function loginSpec(root, win = windows) {
  const args = [process.execPath, cli, 'menu', '--at-login', root]
  if (args.some((s) => /[\u0000-\u001f]/.test(s)))
    throw Error('Use a folder without control characters.')
  if (win) {
    const command = args.map((s) => '"' + s + '"').join(' ')
    if (command.includes('\n') || args.some((s) => s.includes('"')) || command.length > 259)
      throw Error('Use a shorter installation and project path for login.')
    return command
  }
  const xml = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>Label</key><string>' +
    label +
    '</string><key>ProgramArguments</key><array>' +
    args.map((s) => '<string>' + xml(s) + '</string>').join('') +
    '</array><key>RunAtLoad</key><true/></dict></plist>'
  )
}
function loginEnabled() {
  if (!windows) return existsSync(plist)
  try {
    reg('query')
    return true
  } catch {
    return false
  }
}
export function allowLogin(h) {
  return !h.encrypted && !h.settings().privatePaths && !process.env.REPICK_STORE
}
function setLogin(h, enable) {
  if (enable && !allowLogin(h))
    throw Error('Login requires the default store and visible recent projects.')
  if (enable === loginEnabled()) return enable
  if (windows) {
    if (enable) reg('add', '/t', 'REG_SZ', '/d', loginSpec(h.root), '/f')
    else reg('delete', '/f')
  } else if (enable) {
    mkdirSync(dirname(plist), { recursive: true })
    writeFileSync(plist, loginSpec(h.root), { flag: 'wx', mode: 0o600 })
  } else unlinkSync(plist)
  return loginEnabled()
}
export function menuState(h, clock, login) {
  const projects = recents(h)
    .filter((p) => p.root !== h.root)
    .slice(0, 5)
  return {
    name: h.name,
    recording: clock.status().recording || !!service(h),
    prompt: !!h.activity(),
    login,
    canLogin: login || allowLogin(h),
    projects: projects.map((p) => ({ key: p.key, label: basename(p.root) })),
  }
}
export async function control(h, clock, action) {
  switch (action) {
    case 'checkpoint':
      h.save('Menu checkpoint')
      return 'Checkpoint saved.'
    case 'begin':
      h.begin()
      return 'Prompt started.'
    case 'end':
      h.end()
      return 'Prompt saved.'
    case 'start':
      if (h.recovery()?.state === 'Pending') throw Error('Recover the interrupted restore first.')
      if (!h.current().files.size) throw Error('No eligible files. Check capture scope first.')
      if (!clock.status().recording) await background(h, 'start')
      return 'Background recording is on.'
    case 'pause':
      h.set('autoResume', false)
      clock.pause()
      if (service(h)) await background(h, 'stop')
      return 'Recording paused for this project.'
    default:
      throw Error('Unknown menu command.')
  }
}

function launch(dir) {
  const flags = { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, cwd: dir }
  if (!windows)
    return spawn('/usr/bin/swift', [fileURLToPath(new URL('./Menu.swift', import.meta.url))], flags)
  const exe = resolve(dir, 'Repick.exe')
  const source = fileURLToPath(new URL('./Tray.cs', import.meta.url))
  const compiler = winPath('Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe')
  execFileSync(
    compiler,
    [
      '/nologo',
      '/target:winexe',
      '/r:System.Drawing.dll',
      '/r:System.Windows.Forms.dll',
      '/r:System.Web.dll',
      '/r:System.Web.Extensions.dll',
      '/out:' + exe,
      source,
    ],
    { cwd: dir, windowsHide: true, timeout: 30000 },
  )
  return spawn(exe, [], flags)
}
const url = (server) => 'http://127.0.0.1:' + server.address().port + '/__repick/'
export async function menu(h) {
  if (!windows && process.platform !== 'darwin')
    throw Error(
      'The menu requires macOS or Windows. Use daemon start for terminal-free recording here.',
    )
  if (process.argv[3] !== 'host' || !process.send) {
    h.close()
    const child = fork(cli, ['menu', 'host'], {
      cwd: h.root,
      detached: true,
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    })
    await new Promise((ok, fail) => {
      child.once('error', fail)
      child.once('exit', () => fail(Error('Could not start the desktop helper.')))
      child.once('message', (message) => {
        child.disconnect()
        child.unref()
        if (message !== 'ready') fail(Error(message))
        else ok()
      })
    })
    console.log(
      'Repick is in your ' +
        (windows ? 'system tray' : 'menu bar') +
        '. Background recording is controlled separately.',
    )
    return
  }
  const dir = mkdtempSync(resolve(tmpdir(), 'repick-menu-'))
  const clock = recorder(h)
  const servers = new Map()
  const hint = windows
    ? 'Check the Windows desktop and .NET Framework 4.8.'
    : 'Check desktop access and install Xcode Command Line Tools.'
  let child,
    timer,
    ready = false,
    error = '',
    login = loginEnabled()
  try {
    const server = await dashboard(h, undefined, clock)
    servers.set(h.root, server)
    child = launch(dir)
    child.on('error', (e) => {
      error = e.message
    })
    child.stdin.on('error', () => child.kill())
    child.stderr.on('data', (b) => {
      error = (error + b).slice(-900)
    })
    let last = ''
    const send = (object) => {
      if (child.stdin.writable) child.stdin.write(JSON.stringify(object) + '\n')
    }
    function update() {
      const state = menuState(h, clock, login)
      const data = JSON.stringify(state)
      if (data !== last) {
        send(state)
        last = data
      }
    }
    async function handle(action) {
      if (action === 'ready') {
        update()
        if (!ready && process.connected) process.send('ready')
        ready = true
      } else if (action === 'open' || action === 'undo') {
        send({ open: url(server) + (action === 'undo' ? '#undo-session' : '') })
      } else if (action.startsWith('recent:')) {
        const p = recents(h).find((p) => p.key === action.slice(7))
        if (!p) throw Error('Project is no longer available.')
        if (!servers.has(p.root)) servers.set(p.root, await dashboard(history(p.root)))
        send({ open: url(servers.get(p.root)) })
      } else if (action === 'login-on' || action === 'login-off') {
        login = setLogin(h, action === 'login-on')
        update()
      } else {
        const message = await control(h, clock, action)
        update()
        send({ message })
      }
    }
    const lines = createInterface({ input: child.stdout })
    timer = setInterval(() => {
      try {
        if (ready) update()
      } catch (e) {
        error = e.message
      }
    }, 3000)
    for await (const action of lines) {
      try {
        await handle(action)
      } catch (e) {
        send({ message: e.message })
      }
    }
  } catch (e) {
    error = e.message
  } finally {
    clearInterval(timer)
    if (!ready && process.connected) process.send(hint + ' ' + error)
    if (child && child.exitCode === null) child.kill()
    for (const server of servers.values()) {
      server.close()
      server.closeAllConnections()
    }
    if (!servers.size) h.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
  }
}
