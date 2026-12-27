import { spawn, spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { history } from './history.mjs'
import { dashboard } from './code-server.mjs'

function choose() {
  const args =
    process.platform === 'darwin'
      ? [
          '/usr/bin/osascript',
          '-e',
          'POSIX path of (choose folder with prompt "Choose a trusted project for Repick")',
        ]
      : process.platform === 'win32'
        ? [
            resolve(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
            '-NoProfile',
            '-STA',
            '-Command',
            '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; Add-Type -AssemblyName System.Windows.Forms; $f=New-Object Windows.Forms.FolderBrowserDialog; $f.Description="Choose a trusted project for Repick"; if ($f.ShowDialog() -eq "OK") {Write-Output $f.SelectedPath}',
          ]
        : [
            'zenity',
            '--file-selection',
            '--directory',
            '--title=Choose a trusted project for Repick',
          ]
  const selected = spawnSync(args[0], args.slice(1), { encoding: 'utf8', windowsHide: true })
  if (selected.error)
    throw Error('No folder picker available. Run repick desktop . inside your project.')
  return selected.status === 0 ? selected.stdout.replace(/\r?\n$/, '') : null
}

export async function desktop(args) {
  const action = args[1] || 'open'
  if (args.length > 2 || !['open', 'recover', 'quick'].includes(action))
    throw Error('Choose one project folder.')
  const root = args[0] || choose()
  if (!root) return
  const h = history(resolve(root))
  const server = await dashboard(h, {
    desktop: true,
    quick: action === 'quick',
    recoverFile: action === 'recover' ? '' : undefined,
  })
  const url = 'http://127.0.0.1:' + server.address().port + '/__repick/'
  const [app, ...params] =
    process.platform === 'darwin'
      ? ['/usr/bin/open', url]
      : process.platform === 'win32'
        ? [resolve(process.env.SystemRoot, 'explorer.exe'), url]
        : ['xdg-open', url]
  const start = spawn(app, params, { windowsHide: true, stdio: 'ignore' })
  start.on('error', () => console.warn('Open the local link above in a browser.'))
  start.unref()
}
