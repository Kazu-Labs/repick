import { Agent, get } from 'node:https'
import { readFileSync } from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'

export function detectChecks(rows) {
  const paths = [...rows.keys()]
  const checks = []
  try {
    const test = JSON.parse(rows.get('package.json')?.text || '{}').scripts?.test
    if (typeof test === 'string' && test.trim() && !test.includes('no test specified'))
      checks.push(['npm', 'test'])
  } catch {
    /* Partial manifests are common during edits. */
  }
  if (paths.some((n) => /(?:^|\/)(?:test_.*|.*_test)\.py$/.test(n))) {
    const py = process.platform === 'win32' ? 'python' : 'python3'
    if (
      paths.some((n) => n === 'pytest.ini' || n === 'conftest.py') ||
      /pytest/.test(rows.get('pyproject.toml')?.text || '')
    )
      checks.push([py, '-m', 'pytest'])
    else
      checks.push([
        py,
        '-m',
        'unittest',
        'discover',
        ...(paths.some((n) => n.startsWith('tests/')) ? ['-s', 'tests'] : []),
        '-p',
        '*test*.py',
      ])
  }
  if (rows.has('Cargo.toml')) checks.push(['cargo', 'test'])
  if (rows.has('go.mod')) checks.push(['go', 'test', './...'])
  if (rows.has('Package.swift')) checks.push(['swift', 'test'])
  if (rows.has('pom.xml')) checks.push(['mvn', 'test'])
  if (paths.some((n) => /\.(test|spec)\.[cm]?js$/.test(n)) && !checks.some((c) => c[0] === 'npm'))
    checks.push(['node', '--test'])
  return checks
}
export function environment(root, rows) {
  let git = false
  try {
    git =
      execFileSync('git', ['rev-parse', '--is-inside-work-tree'], {
        cwd: root,
        timeout: 1500,
        stdio: ['ignore', 'pipe', 'ignore'],
      })
        .toString()
        .trim() === 'true'
  } catch {
    /* Git is optional. */
  }
  const terminal = process.env.TERM_PROGRAM?.toLowerCase()
  const editor =
    process.env.CURSOR_TRACE_ID || terminal === 'cursor'
      ? 'Cursor'
      : process.env.VSCODE_PID || terminal === 'vscode'
        ? 'VS Code'
        : process.env.TERMINAL_EMULATOR?.includes('JetBrains')
          ? 'JetBrains'
          : process.env.ZED_TERM
            ? 'Zed'
            : undefined
  return { git, editor, checks: detectChecks(rows) }
}

// The optional local model receives only the user's query. Its answer is a search string.
export function rephrase(query, command) {
  if (!query || query.length > 240 || !command.length)
    throw Error('Use find "question" -- program [arguments].')
  const result = spawnSync(command[0], command.slice(1), {
    encoding: 'utf8',
    timeout: 30000,
    maxBuffer: 16384,
    input:
      'Return only a short Repick history search. Use file names or symbols, yesterday, last passing, or undo last AGENT change but keep CSS. No explanation. Question: ' +
      query,
  })
  const text = result.stdout?.trim()
  if (result.status !== 0 || !text || text.length > 240 || /[\r\n]/.test(text))
    throw Error('Model did not return one short query. Try find without the model.')
  return text
}

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const channel = import.meta.repickDesktop
  ? 'desktop'
  : import.meta.repickEditor
    ? 'editor'
    : import.meta.repickPython
      ? 'python'
      : 'npm'
export const installed = {
  channel,
  version: channel === 'python' ? pkg.pythonVersion : pkg.version,
}
const feeds = {
  desktop: 'https://api.github.com/repos/Kazu-Labs/repick/releases',
  npm: 'https://registry.npmjs.org/@kazu-labs%2frepick/latest',
  python: 'https://pypi.org/pypi/repick/json',
  editor: 'https://open-vsx.org/api/kazu-labs/repick/latest',
}
function parts(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:(?:-alpha\.|a)(\d+))?$/.exec(version)
  if (!match) throw Error('Unrecognized release version.')
  return [...match.slice(1, 4).map(Number), match[4] ? Number(match[4]) : Infinity]
}
export function newer(current, latest) {
  const a = parts(current),
    b = parts(latest)
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return b[i] > a[i]
  return false
}
// Honor the user's proxy for this lookup without changing the app's global agents.
function listing(url) {
  return new Promise((resolve, reject) => {
    get(
      url,
      {
        agent: new Agent({ proxyEnv: process.env }),
        headers: { 'User-Agent': 'Repick' },
        signal: AbortSignal.timeout(7000),
      },
      (res) => {
        res.on('error', reject)
        if (res.statusCode !== 200) {
          res.resume()
          reject(Error('Registry unavailable'))
          return
        }
        let body = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          body += chunk
          if (body.length > 2097152) res.destroy(Error('Listing too large'))
        })
        res.on('end', () => {
          try {
            resolve(JSON.parse(body))
          } catch (e) {
            reject(e)
          }
        })
      },
    ).on('error', reject)
  })
}
export async function updates(client = listing, source = installed) {
  const { version, channel } = source
  try {
    const body = await client(feeds[channel])
    const latest =
      channel === 'desktop'
        ? body
            .find(
              (r) =>
                !r.draft &&
                r.assets?.some((a) => a.name.includes(process.platform + '-' + process.arch)),
            )
            ?.tag_name.slice(1)
        : channel === 'python'
          ? body.info.version
          : body.version
    return {
      ...source,
      latest,
      available: newer(version, latest),
      checked: Date.now(),
      command: {
        desktop: 'Download the installer for your system from the Repick GitHub releases.',
        npm: 'npx --yes @kazu-labs/repick@latest',
        python: 'uvx --refresh repick@latest',
        editor: 'Use Extensions → Check for Extension Updates, or install the latest Repick VSIX.',
      }[channel],
    }
  } catch {
    if (channel === 'editor')
      throw Error('No Open VSX listing available. Check GitHub Releases for a newer VSIX.')
    throw Error('Could not check the release registry. Check your connection or try again later.')
  }
}
