// Run after npm pack. Only embed the bundled synthetic demo, never project history.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
const dir = process.argv[2] || '.'
const read = (file) => readFileSync(file, 'utf8')
const { version } = JSON.parse(read('package.json'))
const digest = createHash('sha256')
  .update(readFileSync(resolve(dir, 'repick.tgz')))
  .digest('hex')
const styles = read('site/demo.css').replace(
  /url\(['"]?([\w-]+\.woff2)['"]?\)/g,
  (_, file) =>
    'url(data:font/woff2;base64,' + readFileSync('site/' + file).toString('base64') + ')',
)
const page = read('site/index.html')
  .replace('<link rel="stylesheet" href="demo.css" />', () => '<style>' + styles + '</style>')
  .replace('<script src="demo.js" defer></script>', '')
  .replace(
    'walkthrough.mp4',
    () => 'data:video/mp4;base64,' + readFileSync('site/walkthrough.mp4').toString('base64'),
  )
  .replace('</body>', () => '<script>' + read('site/demo.js') + '</script></body>')
if (/url\((?!data:)/.test(styles) || /(?:src|href)="(?:demo\.|walkthrough)/.test(page))
  throw Error('Incomplete offline demo.')
writeFileSync(resolve(dir, 'repick-demo.html'), page)
const formula = [
  'class Repick < Formula',
  '  desc "Local history and selective undo for coding projects"',
  '  homepage "https://github.com/Kazu-Labs/repick"',
  '  url "https://github.com/Kazu-Labs/repick/releases/download/v' + version + '/repick.tgz"',
  '  version "' + version + '"',
  '  sha256 "' + digest + '"',
  '  license "MIT"',
  '',
  '  depends_on "node@24"',
  '',
  '  def install',
  '    ENV.prepend_path "PATH", Formula["node@24"].opt_bin',
  '    system "npm", "install", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"',
  '    libexec.install Dir["*"]',
  '    (bin/"repick").write_env_script libexec/"plugin/cli.mjs", PATH: "#{Formula["node@24"].opt_bin}:$PATH"',
  '  end',
  '',
  '  test do',
  '    assert_match version.to_s, shell_output("#{bin}/repick --version")',
  '  end',
  'end',
  '',
]
writeFileSync(resolve(dir, 'repick.rb'), formula.join('\n'))
