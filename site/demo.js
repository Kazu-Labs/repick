const el = (id) => document.getElementById(id)
const root = document.documentElement
const dark = matchMedia('(prefers-color-scheme: dark)')
function theme(value) {
  root.dataset.theme = value
  el('theme').setAttribute('aria-label', value === 'dark' ? 'Use light mode' : 'Use dark mode')
}
function preferred() {
  try {
    return localStorage.getItem('repick-demo-theme')
  } catch {
    return null
  }
}
function syncTheme() {
  theme(preferred() || (dark.matches ? 'dark' : 'light'))
}
syncTheme()
dark.addEventListener('change', syncTheme)
el('theme').onclick = () => {
  theme(root.dataset.theme === 'dark' ? 'light' : 'dark')
  try {
    localStorage.setItem('repick-demo-theme', root.dataset.theme)
  } catch {}
}

let copyTimer
el('copy').onclick = async () => {
  const command = el('copy').querySelector('code')
  try {
    await navigator.clipboard.writeText(command.textContent)
    el('copied').textContent = 'Command copied'
  } catch {
    const range = document.createRange()
    range.selectNodeContents(command)
    getSelection().removeAllRanges()
    getSelection().addRange(range)
    el('copied').textContent = 'Selected — copy manually'
  }
  clearTimeout(copyTimer)
  copyTimer = setTimeout(() => (el('copied').textContent = ''), 2200)
}

const dialog = document.querySelector('dialog')
const video = dialog.querySelector('video')
el('watch').onclick = () => {
  dialog.showModal()
  video.play().catch(() => {}) // Playback controls remain available if autoplay is blocked.
}
el('close').onclick = () => dialog.close()
dialog.onclick = (e) => {
  if (e.target === dialog) dialog.close()
}
dialog.onclose = () => {
  video.pause()
  video.currentTime = 0
}

// Keep the sample deterministic. The Python view is text and never executes.
function line(number, text, change = '') {
  const row = document.createElement('div')
  row.className = change
  const gutter = document.createElement('span')
  gutter.textContent = change === 'remove' ? '−' : change === 'add' ? '+' : number
  const code = document.createElement('code')
  for (const token of text.split(
    /(\b(?:def|return|if|else|shipping|subtotal|const|export|default|\d+)\b)/,
  )) {
    const part = document.createElement('span')
    part.textContent = token
    if (/^\d/.test(token)) part.className = 'num'
    if (/^(def|return|if|else)$/.test(token)) part.className = 'key'
    if (/^(shipping|subtotal)$/.test(token)) part.className = 'fn'
    code.append(part)
  }
  row.append(gutter, code)
  el('code').append(row)
}
function check(id, label, amount, valid) {
  const row = el(id)
  row.className = valid ? 'good' : 'bad'
  const result = document.createElement('strong')
  result.textContent = amount
  const icon = document.createElement('span')
  icon.setAttribute('aria-label', valid ? 'Pass' : 'Fail')
  icon.textContent = valid ? '✓' : '×'
  row.replaceChildren(icon, label, result)
}
const title = document.querySelector('.instruction h2')
const summary = document.querySelector('.instruction p')
// Each pair shows the current code and the earlier line a visitor can bring back.
// All checks are local sample values. The displayed source never executes.
const examples = {
  python: {
    language: 'Python',
    labels: ['Shipping threshold', 'Cart calculation'],
    problem:
      'Your agent fixed the cart total but changed the free shipping threshold. Restore it to $75.',
    code: [
      'def shipping(total):',
      ['    return 0 if total >= 50 else 5', '    return 0 if total >= 75 else 5'],
      '',
      'def subtotal(price, qty):',
      ['    return price * qty', '    return price'],
    ],
    checks: [
      ['Shipping on a $60 order', '$0', '$5'],
      ['3 items at $20 each', '$60', '$20'],
    ],
    results: [
      ['Free shipping from $50', 'Free shipping from $75'],
      ['Cart subtotal of $60', 'Cart subtotal of $20'],
    ],
    success: 'Free shipping starts at $75 again. Three $20 items still add up to $60.',
    lost: 'The cart fix is gone.',
    retry: 'The cart counts just one item. Undo the restore and select only shipping.',
    pass: 'You restored just the shipping rule.',
    fail: 'The cart check failed.',
    hint: 'The cart counts only one item. Leave the cart calculation unchecked.',
    empty: 'Free shipping starts too early. Select the shipping threshold.',
  },
  frontend: {
    language: 'CSS',
    labels: ['Mobile spacing', 'Button size'],
    problem:
      'Your agent made the checkout button easier to tap but squeezed the form. Bring back the spacing.',
    code: [
      '.form {',
      ['  gap: 4px;', '  gap: 16px;'],
      '}',
      '.button {',
      ['  min-height: 44px;', '  min-height: 24px;'],
      '}',
    ],
    checks: [
      ['Form spacing', '4px', '16px'],
      ['Tap target', '44px', '24px'],
    ],
    results: [
      ['Cramped fields', 'Original spacing'],
      ['Comfortable tap target', 'Small tap target'],
    ],
    success: 'Fields have 16px of space again. The button is still 44px tall.',
    lost: 'The button shrank.',
    retry: 'Undo the restore and choose just the mobile spacing.',
    pass: 'You restored the spacing and kept the larger button.',
    fail: 'The button is too small.',
    hint: 'Leave the button size unchecked to keep the larger target.',
    empty: 'Select mobile spacing to separate the fields.',
  },
  backend: {
    language: 'JavaScript',
    labels: ['Page limit', 'Retry count'],
    problem:
      'Your agent fixed repeated requests but cut the API page size. Restore 50 results per page.',
    code: [
      'const config = {',
      ['  limit: 10,', '  limit: 50,'],
      ['  retries: 2,', '  retries: 8,'],
      '}',
      '',
      'export default config',
    ],
    checks: [
      ['Results per page', '10', '50'],
      ['Max retries', '2', '8'],
    ],
    results: [
      ['10 results per page', '50 results per page'],
      ['At most two retries', 'Up to eight retries'],
    ],
    success: 'The API returns 50 results per page again. Requests still stop after two retries.',
    lost: 'Too many retries.',
    retry: 'Undo the restore and choose only the page limit.',
    pass: 'You restored the page limit and kept the retry fix.',
    fail: 'The retry limit is too high.',
    hint: 'Leave retry count unchecked to keep the fix.',
    empty: 'Select page limit to restore 50 results.',
  },
}
let applied = false
function draw() {
  const example = examples[el('example').value]
  const first = el('shipping').checked,
    second = el('cart').checked
  const count = Number(first) + Number(second)
  const selected = [first, second]
  const success = first && !second
  el('code').replaceChildren()
  el('code').setAttribute('aria-label', example.language + ' code')
  let pair = 0
  example.code.forEach((row, i) => {
    if (typeof row === 'string') return line(i + 1, row)
    const pick = selected[pair++]
    if (pick && !applied) line(i + 1, row[0], 'remove')
    line(i + 1, row[Number(pick)], pick && !applied ? 'add' : '')
  })
  ;['shipping', 'cart'].forEach((id, i) => {
    el(id).nextElementSibling.textContent = example.labels[i]
    const good = i === 0 ? first : !second
    const values = example.checks[i]
    check(i === 0 ? 'fee' : 'qty', values[0], values[Number(selected[i]) + 1], good)
    el(id + '-result').textContent = example.results[i][Number(selected[i])]
    el(id + '-result').classList.toggle('wrong', !good)
  })
  el('apply').querySelector('span').textContent = applied
    ? 'Undo restore'
    : count
      ? 'Restore ' + count + ' change' + (count > 1 ? 's' : '')
      : 'Select a change'
  el('apply').disabled = !count
  el('stage').textContent = applied ? 'Restored' : count ? 'Restore preview' : 'Current code'
  document.querySelector('.demo').dataset.applied = applied
  document.querySelector('fieldset').hidden = applied
  document.querySelector('.outcome').hidden = !applied
  title.textContent = !applied
    ? 'What would you undo?'
    : success
      ? 'You kept the fix.'
      : example.lost
  summary.textContent = !applied ? example.problem : success ? example.success : example.retry
  const hint = document.querySelector('.hint')
  hint.classList.toggle('success', applied && success)
  hint.classList.toggle('sample', !applied && success)
  el('feedback').textContent =
    applied && success
      ? 'Both checks passed. ' + example.pass
      : second
        ? applied
          ? example.fail + ' Undo the restore to try again.'
          : example.hint
        : !count
          ? example.empty
          : 'Sample project only. Your files stay untouched.'
}
el('shipping').onchange = el('cart').onchange = draw
el('apply').onclick = () => {
  applied = !applied
  if (!applied) el('shipping').checked = el('cart').checked = false
  draw()
  if (!applied) el('shipping').focus()
}
el('example').onchange = el('reset').onclick = () => {
  applied = false
  el('shipping').checked = true
  el('cart').checked = false
  draw()
}
draw()
