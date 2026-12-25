const el = (id) => document.getElementById(id)
document.documentElement.classList.toggle(
  'dark',
  matchMedia('(prefers-color-scheme: dark)').matches,
)
el('theme').onclick = () => document.documentElement.classList.toggle('dark')
el('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(document.querySelector('.install code').textContent)
    el('copy').textContent = 'Copied'
  } catch {
    const range = document.createRange()
    range.selectNodeContents(document.querySelector('.install code'))
    getSelection().removeAllRanges()
    getSelection().addRange(range)
    el('copy').textContent = 'Selected'
  }
}
let applied = false
function draw() {
  const fee = el('shipping').checked,
    qty = !el('cart').checked
  const threshold = fee ? 75 : 50
  const subtotal = [{ price: 10, quantity: 3 }].reduce(
    (sum, i) => sum + i.price * (qty ? i.quantity : 1),
    0,
  )
  el('limit').textContent = '    if subtotal >= ' + threshold + ': return 0'
  el('amount').textContent =
    '    return sum(i.price' + (qty ? ' * i.quantity' : '') + ' for i in items)'
  for (const [code, status, valid, msg] of [
    ['limit', 'fee', 60 < threshold, 'Shipping on $60'],
    ['amount', 'qty', subtotal === 30, 'Three items at $10'],
  ]) {
    el(code).className = el(status).className = valid ? 'good' : 'bad'
    el(status).textContent =
      (valid ? '✓ ' : '× ') +
      msg +
      ' · $' +
      (status === 'fee' ? (60 < threshold ? 5 : 0) : subtotal)
  }
  el('apply').textContent = applied ? 'Undo' : 'Apply selection'
  el('apply').disabled = !applied && !fee && qty
  el('shipping').disabled = el('cart').disabled = applied
  el('stage').textContent = applied ? 'Restored' : 'Preview'
  el('feedback').textContent = applied
    ? fee && qty
      ? 'Both checks pass. Cart quantities still work.'
      : 'A check failed. Undo and restore only shipping.'
    : 'Nothing touches your files.'
}
el('shipping').onchange = el('cart').onchange = draw
el('apply').onclick = () => {
  applied = !applied
  if (!applied) {
    el('shipping').checked = false
    el('cart').checked = false
  }
  draw()
}
draw()
