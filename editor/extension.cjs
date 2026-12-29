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
  if (vscode.languages?.registerCodeLensProvider) {
    context.subscriptions.push(
      vscode.languages.registerCodeLensProvider(
        { scheme: 'file' },
        {
          provideCodeLenses(doc) {
            if (
              doc.isDirty ||
              !workspace.isTrusted ||
              !workspace.getWorkspaceFolder(doc.uri) ||
              !workspace.getConfiguration('repick').get('inlineHistory', false)
            )
              return []
            return [
              new vscode.CodeLens(new vscode.Range(0, 0, 0, 0), {
                title: 'Repick · File history and restore',
                command: 'repick.restore',
                arguments: [doc.uri],
              }),
            ]
          },
        },
      ),
    )
  }
  // Keep opt-in in local extension state, never in a checked-in project setting.
  const key = (dir) => 'repick.recordSaves.' + dir
  const recording = (dir) => context.workspaceState.get(key(dir), false)
  const status = window.createStatusBarItem?.(vscode.StatusBarAlignment?.Left, 5)
  function refreshStatus() {
    if (!status) return
    const folders = workspace.workspaceFolders || []
    if (!workspace.isTrusted || !folders.length) return status.hide()
    const active = folders.filter((f) => f.uri.scheme === 'file' && recording(f.uri.fsPath))
    status.text = active.length ? '$(history) Repick · On save' : '$(history) Repick'
    status.tooltip = active.length
      ? 'Recording on save in ' + active.map((f) => f.name).join(', ') + '. Open project history.'
      : 'Open local history. Use Toggle History on Save for automatic checkpoints.'
    status.command = 'repick.open'
    status.show()
  }
  if (status) {
    context.subscriptions.push(
      status,
      workspace.onDidChangeWorkspaceFolders(refreshStatus),
      workspace.onDidGrantWorkspaceTrust(refreshStatus),
    )
    refreshStatus()
  }
  const captures = new Map()
  const runBridge = async (cwd, ...args) => {
    const node = workspace.getConfiguration('repick').get('node', 'node')
    const out = await promisify(execFile)(node, [bridge, ...args], {
      cwd,
      maxBuffer: 8 * 1024 * 1024,
    })
    return JSON.parse(out.stdout)
  }
  async function capture(folder) {
    if (!workspace.isTrusted || folder?.uri.scheme !== 'file') return
    const dir = folder.uri.fsPath
    if (!recording(dir)) return
    if (captures.has(dir)) {
      captures.set(dir, true)
      return
    }
    try {
      do {
        captures.set(dir, false)
        await runBridge(dir, 'capture')
      } while (captures.get(dir) && recording(dir) && workspace.isTrusted)
    } catch (e) {
      await context.workspaceState.update(key(dir), false)
      refreshStatus()
      window.showErrorMessage('Repick paused history on save · ' + e.message)
    } finally {
      captures.delete(dir)
    }
  }
  context.subscriptions.push(
    workspace.onDidSaveTextDocument((doc) => {
      if (doc.uri.scheme === 'file') return capture(workspace.getWorkspaceFolder(doc.uri))
    }),
  )
  for (const folder of workspace.workspaceFolders || []) void capture(folder)
  for (const name of [
    'open',
    'recover',
    'checkpoint',
    'begin',
    'end',
    'diff',
    'recordSaves',
    'restore',
    'quick',
    'undoRestore',
  ]) {
    context.subscriptions.push(
      commands.registerCommand('repick.' + name, async (resource) => {
        try {
          if (!workspace.isTrusted) throw Error('Open a trusted folder.')
          const file =
            resource?.scheme === 'file' ? resource : window.activeTextEditor?.document.uri
          const folder =
            (file && workspace.getWorkspaceFolder(file)) ||
            (workspace.workspaceFolders?.length === 1
              ? workspace.workspaceFolders[0]
              : await window.showWorkspaceFolderPick())
          if (!folder || folder.uri.scheme !== 'file') throw Error('Choose a local project folder.')
          const cwd = folder.uri.fsPath
          const node = workspace.getConfiguration('repick').get('node', 'node')
          const run = (...args) => runBridge(cwd, ...args)
          if (name === 'recordSaves') {
            if (recording(cwd)) {
              await context.workspaceState.update(key(cwd), false)
              refreshStatus()
              window.showInformationMessage('Repick history on save is off for this folder.')
              return
            }
            const answer = await window.showInformationMessage(
              'Record eligible files in ' +
                cwd +
                ' now, when this workspace opens and on each editor save? Includes untracked files. Review .repickignore first.',
              { modal: true },
              'Enable',
            )
            if (answer !== 'Enable' || !workspace.isTrusted) return
            await run('capture')
            await context.workspaceState.update(key(cwd), true)
            refreshStatus()
            window.showInformationMessage(
              'Repick history on save is on. Use Toggle History on Save to stop.',
            )
            return
          }
          if (name === 'open' || name === 'recover' || name === 'quick') {
            const serverKey = name + ':' + cwd
            const open = (url) => vscode.env.openExternal(Uri.parse(url))
            const server = servers.get(serverKey)
            if (server) return open(await server.address)
            const child = spawn(node, [bridge, name], { cwd, stdio: ['pipe', 'pipe', 'pipe'] })
            servers.set(serverKey, child)
            child.address = new Promise((done, fail) => {
              let output = ''
              child.on('error', fail)
              child.once('close', () => {
                servers.delete(serverKey)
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
          if (name === 'undoRestore') {
            const last = await run('last')
            if (last?.state !== 'Applied')
              throw Error('No completed restore to undo. Open History for recovery options.')
            const ok = await window.showInformationMessage(
              'Undo the last restore in ' + cwd + '?',
              { modal: true, detail: last.names.join('\n') },
              'Undo',
            )
            if (ok !== 'Undo' || !workspace.isTrusted) return
            if (
              workspace.textDocuments.some(
                (doc) =>
                  doc.isDirty &&
                  last.names.includes(relative(cwd, doc.uri.fsPath).split(sep).join('/')),
              )
            )
              throw Error('Save affected files before undoing.')
            await run('undo', String(last.id))
            return window.showInformationMessage('Repick restore undone.')
          }
          if (name === 'restore') {
            if (file?.scheme !== 'file' || !workspace.getWorkspaceFolder(file))
              throw Error('Select a saved project file.')
            const path = relative(cwd, file.fsPath).split(sep).join('/')
            const check = () => {
              if (
                !workspace.isTrusted ||
                workspace.textDocuments.some((doc) => doc.isDirty && doc.uri.fsPath === file.fsPath)
              )
                throw Error('Save the file in a trusted workspace before restoring.')
            }
            check()
            const copies = await run('copies', '', path)
            if (!copies.length)
              return window.showInformationMessage(
                'No different copy found. Save a checkpoint before editing or search older snapshots in Open History.',
              )
            const version = await window.showQuickPick(
              copies.map((c) => ({
                label: c.label,
                description: new Date(c.created).toLocaleString(),
                id: c.id,
              })),
              { title: 'Restore ' + path, placeHolder: 'Choose a saved copy' },
            )
            if (!version) return
            const { stamp, choices } = await run('parts', String(version.id), path)
            const current = window.activeTextEditor
            const line =
              current?.document.uri.fsPath === file.fsPath
                ? current.selection?.active.line + 1
                : undefined
            const options = choices.map((c) => ({
              label: c.label,
              description: 'Line ' + c.line,
              key: c.key,
              line: c.line,
            }))
            if (line) options.sort((a, b) => Math.abs(a.line - line) - Math.abs(b.line - line))
            options.push({ label: 'Entire file', key: 'file' })
            const pick = await window.showQuickPick(options, {
              title: 'Preview a function, line change or entire file',
            })
            if (!pick) return
            const request = { id: version.id, stamp, key: pick.key }
            const plan = await run('preview', JSON.stringify(request), path)
            const uri = Uri.from({ scheme: 'repick', path: '/' + randomUUID() + '/' + path })
            previews.set(uri.toString(), plan.after)
            await commands.executeCommand(
              'vscode.diff',
              file,
              uri,
              path + ' ↔ ' + pick.label + ' · Proposed restore',
            )
            const ok = await window.showInformationMessage(
              'Apply ' + pick.label + ' to ' + path + '? ' + plan.warnings.join(' '),
              'Apply restore',
              'Cancel',
            )
            if (ok !== 'Apply restore') return
            check()
            await run('restore', JSON.stringify({ ...request, review: plan.stamp }), path)
            return window.showInformationMessage(
              'Restored ' + path + '. Use Repick: Undo Last Restore to reverse it.',
            )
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
