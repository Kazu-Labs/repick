const vscode = require('vscode')
const { spawn, execFile } = require('node:child_process')
const { promisify } = require('node:util')
const { relative, sep } = require('node:path')
const { randomUUID } = require('node:crypto')
function activate(context) {
  const servers = new Map(),
    previews = new Map()
  const bridge = context.asAbsolutePath('plugin/bridge.mjs')
  const { workspace, window, commands, Uri } = vscode
  context.subscriptions.push({
    dispose: () => {
      for (const child of servers.values()) child.kill()
      previews.clear()
    },
  })
  context.subscriptions.push(
    workspace.registerTextDocumentContentProvider('repick', {
      provideTextDocumentContent: (u) => previews.get(u.toString()),
    }),
  )
  context.subscriptions.push(
    workspace.onDidCloseTextDocument((doc) => previews.delete(doc.uri.toString())),
  )
  for (const name of ['open', 'checkpoint', 'begin', 'end', 'diff']) {
    context.subscriptions.push(
      commands.registerCommand('repick.' + name, async () => {
        try {
          if (!workspace.isTrusted) throw Error('Open a trusted folder.')
          const file = window.activeTextEditor?.document.uri
          const folder =
            (file && workspace.getWorkspaceFolder(file)) ||
            (workspace.workspaceFolders?.length === 1
              ? workspace.workspaceFolders[0]
              : await window.showWorkspaceFolderPick())
          if (!folder || folder.uri.scheme !== 'file') throw Error('Choose a local project folder.')
          const cwd = folder.uri.fsPath
          const node = workspace.getConfiguration('repick').get('node', 'node')
          const run = async (...args) => {
            const out = await promisify(execFile)(node, [bridge, ...args], {
              cwd,
              maxBuffer: 8 * 1024 * 1024,
            })
            return JSON.parse(out.stdout)
          }
          if (name === 'open') {
            const open = (url) => vscode.env.openExternal(Uri.parse(url))
            const server = servers.get(cwd)
            if (server) return open(await server.address)
            const child = spawn(node, [bridge, 'open'], { cwd, stdio: ['pipe', 'pipe', 'pipe'] })
            servers.set(cwd, child)
            child.address = new Promise((done, fail) => {
              let output = ''
              child.on('error', fail)
              child.once('close', () => {
                servers.delete(cwd)
                fail(Error(output || 'Could not start Repick. Check your Node installation.'))
              })
              child.stderr.on('data', (s) => (output += s))
              child.stdout.on('data', (s) => {
                output += s
                const url = output.match(/http:\/\/127\.0\.0\.1:\d+\/__repick\//)?.[0]
                if (url) done(url)
              })
            })
            return open(await child.address)
          }
          if (name === 'diff') {
            if (file?.scheme !== 'file' || !workspace.getWorkspaceFolder(file))
              throw Error('Open a file from this project.')
            const path = relative(cwd, file.fsPath).split(sep).join('/')
            const options = await run('list')
            const choice = await window.showQuickPick(
              options.map((v) => ({ label: '#' + v.id + ' ' + v.label, id: v.id })),
              { title: 'Compare ' + path },
            )
            if (!choice) return
            const old = await run('diff', String(choice.id), path)
            const uri = Uri.from({ scheme: 'repick', path: '/' + randomUUID() + '/' + path })
            previews.set(uri.toString(), old)
            return commands.executeCommand('vscode.diff', uri, file, choice.label + ' ↔ ' + path)
          }
          const label =
            name === 'end'
              ? ''
              : await window.showInputBox({
                  title: 'Repick',
                  prompt:
                    'Save eligible files on disk, including untracked files. Exclude private paths via .repickignore.',
                  placeHolder: 'Name this checkpoint or prompt',
                })
          if (label === undefined) return
          const result = await run(name, label)
          window.showInformationMessage('Repick saved #' + result)
        } catch (e) {
          window.showErrorMessage('Repick · ' + e.message)
        }
      }),
    )
  }
}
module.exports = { activate }
