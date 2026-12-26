import { fork, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dashboard } from './code-server.mjs'

export async function menu(h) {
  if (process.platform !== 'darwin')
    throw Error(
      'The menu bar requires macOS. Use daemon start for terminal-free recording on this platform.',
    )
  const cli = fileURLToPath(new URL('./cli.mjs', import.meta.url))
  if (process.argv[3] !== 'host' || !process.send) {
    h.close()
    const child = fork(cli, ['menu', 'host'], {
      detached: true,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    })
    await new Promise((ok, fail) => {
      child.once('error', fail)
      child.once('exit', () => fail(Error('Install the Xcode command line tools, then try again.')))
      child.once('message', (message) => {
        child.disconnect()
        child.unref()
        if (message !== 'ready') fail(Error(message))
        else ok()
      })
    })
    console.log('Repick is in your menu bar. Background recording is controlled separately.')
    return
  }
  const server = await dashboard(h)
  const url = 'http://127.0.0.1:' + server.address().port + '/__repick/'
  const proc = spawn(
    '/usr/bin/swift',
    [fileURLToPath(new URL('./Menu.swift', import.meta.url)), url, h.name, process.execPath, cli],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  )
  let error = ''
  proc.stderr.on('data', (b) => {
    error = (error + b).slice(-1000)
  })
  proc.stdout.once('data', () => process.send?.('ready'))
  const finish = () => {
    if (process.connected)
      process.send?.(error || 'Could not launch the menu. Check Swift and macOS desktop access.')
    server.close()
    server.closeAllConnections()
  }
  proc.once('error', () => {
    error = 'Install the Xcode command line tools.'
  })
  proc.once('close', finish)
}
