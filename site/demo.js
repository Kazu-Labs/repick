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
  for (const token of text.split(/(\b(?:def|return|if|else|shipping|subtotal|\d+)\b)/)) {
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
  result.textContent = '$' + amount
  const icon = document.createElement('span')
  icon.setAttribute('aria-label', valid ? 'Pass' : 'Fail')
  icon.textContent = valid ? '✓' : '×'
  row.replaceChildren(icon, label, result)
}
const title = document.querySelector('.instruction h2')
const summary = document.querySelector('.instruction p')
const initial = [title.textContent, summary.textContent]
let applied = false
function draw() {
  const shipping = el('shipping').checked
  const cart = el('cart').checked
  const count = Number(shipping) + Number(cart)
  const threshold = shipping ? 75 : 50
  const subtotal = cart ? 20 : 20 * 3
  const fee = 60 >= threshold ? 0 : 5
  const shippingLine = (limit) => '    return 0 if total >= ' + limit + ' else 5'
  const cartLine = '    return price * qty'
  el('code').replaceChildren()
  line(1, 'def shipping(total):')
  if (shipping && !applied) line(2, shippingLine(50), 'remove')
  line(2, shippingLine(threshold), shipping && !applied ? 'add' : '')
  line(3, '')
  line(4, 'def subtotal(price, qty):')
  if (cart && !applied) line(5, cartLine, 'remove')
  line(5, cart ? '    return price' : cartLine, cart && !applied ? 'add' : '')
  check('fee', 'Shipping on a $60 order', fee, fee === 5)
  check('qty', '3 items at $20 each', subtotal, subtotal === 60)
  el('apply').querySelector('span').textContent = applied
    ? 'Undo restore'
    : count
      ? 'Restore ' + count + ' change' + (count > 1 ? 's' : '')
      : 'Select a change'
  el('apply').disabled = !count
  el('stage').textContent = applied ? 'Restored' : count ? 'Restore preview' : 'Current code'
  const success = shipping && !cart
  document.querySelector('.demo').dataset.applied = applied
  document.querySelector('fieldset').hidden = applied
  document.querySelector('.outcome').hidden = !applied
  title.textContent = !applied
    ? initial[0]
    : success
      ? 'You kept the fix.'
      : 'The cart fix is gone.'
  summary.textContent = !applied
    ? initial[1]
    : success
      ? 'Free shipping starts at $75 again. Three $20 items still add up to $60.'
      : 'The cart counts just one item. Undo the restore and select only shipping.'
  el('shipping-result').textContent = 'Free shipping from $' + threshold
  el('shipping-result').classList.toggle('wrong', !shipping)
  el('cart-result').textContent = 'Cart subtotal of $' + subtotal
  el('cart-result').classList.toggle('wrong', cart)
  const hint = document.querySelector('.hint')
  hint.classList.toggle('success', applied && success)
  hint.classList.toggle('sample', !applied && success)
  el('feedback').textContent =
    applied && success
      ? 'Both checks passed. You restored just the shipping rule.'
      : cart
        ? applied
          ? 'The cart check failed. Undo the restore to try again.'
          : 'The cart counts only one item. Leave the cart calculation unchecked.'
        : !count
          ? 'Free shipping starts too early. Select the shipping threshold.'
          : 'Sample project only. Your files stay untouched.'
}
el('shipping').onchange = el('cart').onchange = draw
el('apply').onclick = () => {
  applied = !applied
  if (!applied) el('shipping').checked = el('cart').checked = false
  draw()
  if (!applied) el('shipping').focus()
}
el('reset').onclick = () => {
  applied = false
  el('shipping').checked = true
  el('cart').checked = false
  draw()
}
draw()
