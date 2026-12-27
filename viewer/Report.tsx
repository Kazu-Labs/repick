import { useState } from 'react'
import { Download } from 'lucide-react'
import { diffLines } from 'diff'

type Change = { name: string; before: { text: string } | null; after: { text: string } | null }
const escape = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const style = `body{font:16px/1.6 system-ui;color:#212220;background:#fafaf8;padding:5vw;margin:auto;max-width:840px}h1{letter-spacing:-.05em;font-size:clamp(28px,5vw,46px);margin:.45em 0}header{font-weight:600;color:#cb452b}section{margin-top:18px;border:1px solid #8885;border-radius:14px;overflow:hidden}h2{font-size:16px;padding:0 18px;overflow-wrap:anywhere}pre{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;padding:8px 18px;background:#d5312712;border-top:1px solid #8882}pre.plus{background:#17974619}small{display:block;margin-top:28px}@media(prefers-color-scheme:dark){body{background:#191a19;color:#f1f1ed}header{color:#ff8067}}`
function download(name: string, body: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([body], {
      type: name.endsWith('.svg')
        ? 'image/svg+xml'
        : name.endsWith('.html')
          ? 'text/html'
          : 'text/markdown',
    }),
  )
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export function Report({
  changes,
  kept,
  applied = false,
}: {
  changes: Change[]
  kept?: number
  applied?: boolean
}) {
  const [paths, includePaths] = useState(false)
  const [code, includeCode] = useState(false)
  const title = applied ? 'Restore applied' : 'Proposed restore'
  const stats =
    changes.length +
    ' ' +
    (changes.length === 1 ? 'file' : 'files') +
    ' affected' +
    (kept === undefined ? '' : ' · ' + kept + ' unchanged')
  function story() {
    // Generate a self-contained card using counts only. Never interpolate user content.
    const count = changes.length
    const text = applied ? 'Restored' : 'Reviewed'
    const card = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="480" viewBox="0 0 960 480">
    <rect width="960" height="480" rx="32" fill="#1e201f"/>
    <g font-family="system-ui,sans-serif" fill="#fafaf7"><path d="M65 80l26-18v36zm27 0l26-18v36z" fill="#ff8067"/>
    <text x="136" y="91" font-size="32" font-weight="600">Repick</text>
    <text x="64" y="238" font-size="66" font-weight="600">${text} ${count} file${count === 1 ? '' : 's'}.</text>
    <text x="64" y="302" font-size="35" fill="#bfc4c1">${kept === undefined ? 'Local recovery history' : kept + ' other files unchanged'}</text>
    <text x="64" y="413" font-size="24" fill="#ff9d84">github.com/Kazu-Labs/repick</text></g></svg>`
    download('repick-story.svg', card)
  }
  function save(markdown: boolean) {
    let content = ''
    for (const [i, c] of changes.entries()) {
      const file = paths ? c.name : 'File ' + (i + 1)
      const status = !c.before ? 'Create' : !c.after ? 'Delete' : 'Update'
      const header = status + ' · ' + file
      content += markdown ? '\n    ' + header + '\n' : '<section><h2>' + escape(header) + '</h2>'
      if (code) {
        const diff = diffLines(c.before?.text || '', c.after?.text || '', {
          timeout: 300,
          maxEditLength: 5000,
        })
        if (!diff) content += markdown ? '\n    Diff too large.\n' : '<pre>Diff too large.</pre>'
        for (const row of diff || []) {
          if (!row.added && !row.removed) continue
          const lines = row.value
            .replace(/\r\n?/g, '\n')
            .replace(/\n$/, '')
            .split('\n')
            .map((line) => (row.added ? '+ ' : '- ') + line)
          content += markdown
            ? lines.map((line) => '    ' + line + '\n').join('')
            : '<pre class="' +
              (row.added ? 'plus' : 'minus') +
              '">' +
              escape(lines.join('\n')) +
              '</pre>'
        }
      }
      if (!markdown) content += '</section>'
    }
    const privacy =
      (paths ? 'Paths included' : 'Paths hidden') +
      ' · ' +
      (code ? 'Changed lines included' : 'Source hidden')
    const body = markdown
      ? '# Repick · ' + title + '\n\n' + stats + '\n' + content + '\n' + privacy + '\n'
      : `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Repick · ${title}</title><style>${style}</style><header>◀ Repick</header><h1>${title}</h1><p>${stats}</p>${content}<small>${privacy}</small></html>`
    download('repick-report.' + (markdown ? 'md' : 'html'), body)
  }
  return (
    <details className="report">
      <summary>Export recovery report</summary>
      <p>
        {title} · {stats}. File names and code are hidden by default.
      </p>
      <label>
        <input type="checkbox" checked={paths} onChange={(e) => includePaths(e.target.checked)} />
        Include file paths
      </label>
      <label>
        <input type="checkbox" checked={code} onChange={(e) => includeCode(e.target.checked)} />
        Include changed lines
      </label>
      {(code || paths) && (
        <p className="danger">
          Check the download for secrets and private information before sharing.
        </p>
      )}
      <button className="border" onClick={story}>
        Save story card · counts only
      </button>
      <div className="sessionButtons">
        <button className="border" onClick={() => save(false)}>
          <Download />
          Save HTML
        </button>
        <button className="border" onClick={() => save(true)}>
          Save Markdown
        </button>
      </div>
    </details>
  )
}
