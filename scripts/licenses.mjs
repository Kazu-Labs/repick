import { readFileSync } from 'node:fs'
export function noticesFor(out) {
  let notices = readFileSync('THIRD_PARTY.md', 'utf8')
  const modules = new Set(
    Object.keys(out.metafile.inputs)
      .map((s) => s.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1])
      .filter(Boolean),
  )
  for (const name of modules) {
    let license
    for (const file of [
      'LICENSE',
      'LICENSE.md',
      'LICENSE.txt',
      'License.txt',
      'LICENSE-MIT',
      'LICENSE-MIT.txt',
    ])
      try {
        license = readFileSync('node_modules/' + name + '/' + file, 'utf8')
        break
      } catch {}
    if (!license) throw Error('License unavailable for ' + name)
    notices += '\n## ' + name + '\n\n' + license + '\n'
  }
  return notices
}
