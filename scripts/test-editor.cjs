/** Exercise the actual release bundle with a small VS Code API stand-in. */
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const Module = require('node:module')
const os = require('node:os')
const path = require('node:path')
const expected = require('../editor/package.json')
const fileName = 'repick-' + expected.version + '.vsix'
const archive = path.resolve(process.argv[2] || 'dist/editor/' + fileName)
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'repick-vsix-'))
process.on('exit', () => fs.rmSync(temp, { recursive: true, force: true }))
execFileSync('unzip', ['-q', archive, '-d', temp])
const base = path.join(temp, 'extension')
const manifest = require(path.join(base, 'package.json'))
assert.equal(manifest.version, expected.version)
assert.equal(manifest.publisher + '.' + manifest.name, 'kazu-labs.repick')
assert.match(manifest.version, /^\d+\.\d+\.\d+$/)
assert.match(
  fs.readFileSync(path.join(temp, 'extension.vsixmanifest'), 'utf8'),
  /Id="Microsoft.VisualStudio.Code.PreRelease" Value="true"/,
)
assert(fs.statSync(path.join(base, manifest.icon)).size > 0)
const root = fs.mkdtempSync(path.join(temp, 'sample-'))
process.env.REPICK_STORE = path.join(temp, 'store')
const file = { scheme: 'file', fsPath: path.join(root, 'price.py') }
fs.writeFileSync(file.fsPath, 'old')
let commands = {},
  provider,
  preview,
  url,
  errors = []
let onSave
const state = new Map()
const context = {
  workspaceState: { get: (k, d) => state.get(k) ?? d, update: (k, v) => state.set(k, v) },
  asAbsolutePath: (f) => path.resolve(base, f),
  subscriptions: [],
}
const badge = { show() {}, hide() {}, dispose() {} }
let lensProvider,
  inline = false
const api = {
  CodeLens: class {
    constructor(range, command) {
      this.command = command
    }
  },
  Range: class {},
  languages: {
    registerCodeLensProvider(_, p) {
      lensProvider = p
      return { dispose() {} }
    },
  },
  workspace: {
    isTrusted: true,
    workspaceFolders: [{ uri: { scheme: 'file', fsPath: root }, name: 'sample' }],
    onDidChangeWorkspaceFolders: () => ({ dispose() {} }),
    onDidGrantWorkspaceTrust: () => ({ dispose() {} }),
    textDocuments: [],
    getWorkspaceFolder: () => ({ uri: { scheme: 'file', fsPath: root } }),
    getConfiguration: () => ({
      get: (name) => (name === 'inlineHistory' ? inline : process.execPath),
    }),
    registerTextDocumentContentProvider: (_, p) => {
      provider = p
    },
    onDidCloseTextDocument: () => {},
    onDidSaveTextDocument: (fn) => {
      onSave = fn
    },
  },
  window: {
    createStatusBarItem: () => badge,
    activeTextEditor: { document: { uri: file } },
    showInputBox: async () => 'Before',
    showQuickPick: async (options) => options.at(-1),
    showInformationMessage: async (_, ...actions) =>
      actions.includes('Apply restore')
        ? 'Apply restore'
        : actions.includes('Undo')
          ? 'Undo'
          : 'Enable',
    showErrorMessage: (e) => errors.push(e),
  },
  commands: {
    registerCommand: (name, run) => {
      commands[name] = run
    },
    executeCommand: (name, uri, other) => {
      assert.equal(name, 'vscode.diff')
      preview = provider.provideTextDocumentContent(uri === file ? other : uri)
    },
  },
  env: { openExternal: async (u) => (url = u) },
  Uri: { parse: (u) => u, from: ({ path }) => new URL('repick:' + path) },
}
const load = Module._load
Module._load = function (m, ...args) {
  if (m === 'vscode') return api
  return load.call(this, m, ...args)
}
const extension = require(path.join(base, manifest.main))
Module._load = load
extension.activate(context)
assert.deepEqual(lensProvider.provideCodeLenses({ uri: file }), [])
inline = true
assert.equal(lensProvider.provideCodeLenses({ uri: file })[0].command.command, 'repick.restore')
assert.deepEqual(lensProvider.provideCodeLenses({ uri: file, isDirty: true }), [])
assert.deepEqual(
  Object.keys(commands).sort(),
  manifest.contributes.commands.map((c) => c.command).sort(),
)
async function main() {
  try {
    await commands['repick.checkpoint']()
    await commands['repick.begin']()
    fs.writeFileSync(file.fsPath, 'new')
    await commands['repick.end']()
    await commands['repick.diff']()
    assert.equal(preview, 'old')
    await commands['repick.recordSaves']()
    assert.equal([...state.values()][0], true)
    assert.match(badge.text, /On save/)
    fs.writeFileSync(file.fsPath, 'saved')
    await onSave({ uri: file })
    await commands['repick.recordSaves']()
    assert.equal([...state.values()][0], false)
    assert.doesNotMatch(badge.text, /On save/)
    const list = () =>
      JSON.parse(
        execFileSync(process.execPath, [path.join(base, 'plugin/bridge.mjs'), 'list'], {
          cwd: root,
        }),
      )
    assert.equal(list()[0].label, 'Editor save')
    const count = list().length
    fs.writeFileSync(file.fsPath, 'paused')
    await onSave({ uri: file })
    assert.equal(list().length, count)
    fs.writeFileSync(file.fsPath, 'def total(): return 12\n\ndef tax(): return 3\n')
    await commands['repick.checkpoint']()
    fs.writeFileSync(file.fsPath, 'def total(): return 19\n\ndef tax(): return 7\n')
    api.window.showQuickPick = async (options) =>
      options.find((o) => o.label === 'total') || options[0]
    await commands['repick.restore'](file)
    assert.equal(preview, 'def total(): return 12\n\ndef tax(): return 7\n')
    assert.equal(fs.readFileSync(file.fsPath, 'utf8'), preview)
    await commands['repick.undoRestore']()
    assert.match(fs.readFileSync(file.fsPath, 'utf8'), /return 19/)
    api.workspace.textDocuments = [{ uri: file, isDirty: true }]
    await commands['repick.restore']()
    assert.match(errors.pop(), /Save the file/)
    api.workspace.textDocuments = []
    await commands['repick.quick']()
    const quickURL = url
    await commands['repick.open']()
    assert.notEqual(url, quickURL)
    assert.match(url, /127\.0\.0\.1:/)
    const html = await fetch(url).then((r) => r.text())
    assert.match(html, /Code history/)
    await commands['repick.recover']()
    const session = await fetch(new URL('/api/session', url), {
      method: 'POST',
      headers: {
        origin: new URL(url).origin,
        'sec-fetch-site': 'same-origin',
        'x-repick': 'viewer',
      },
      body: '{}',
    }).then((r) => r.json())
    assert.equal(session.recoverFile, '')
    assert.equal(session.recording, false)
    assert.deepEqual(errors, [])
    console.log(
      'Packaged VSIX passed ten commands with simulated editor APIs and a real local server',
    )
  } finally {
    for (const s of context.subscriptions) s?.dispose()
  }
}
main()
