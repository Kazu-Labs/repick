import assert from 'node:assert/strict'

export function delivery(subtotal) {
  return subtotal >= 75 ? 0 : 5
}

assert.equal(delivery(60), 5)
console.log('Shipping check passed')
