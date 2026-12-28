import assert from 'node:assert/strict'
import test from 'node:test'
import { whatsappOrderUrl } from '../lib/whatsapp-order'
import { calculate } from '../lib/model'
import store from '../data/store.json'

const quote = calculate(
  store,
  [
    { id: 'tulip', variant: 'Standard', quantity: 2 },
    { id: 'tulip', variant: 'With gift wrap', quantity: 1 },
  ],
  '',
)

test('WhatsApp includes every variant, quantity, price and final amount', () => {
  const url = new URL(whatsappOrderUrl('919876543210', quote, '')!)
  assert.equal(url.origin + url.pathname, 'https://wa.me/919876543210')
  const text = url.searchParams.get('text')!
  assert.match(text, /Pink Tulip Bouquet \(Standard\)\n2 × ₹699 = ₹1,398/)
  assert.match(text, /With gift wrap\)\n1 × ₹769 = ₹769/)
  assert.match(text, /Delivery: Free\n\*Total: ₹2,167\*/)
  assert.match(text, /QR code or UPI number/)
})

test('WhatsApp encodes special characters and shows discounts and delivery', () => {
  const discounted = {
    ...quote,
    items: [{ ...quote.items[0], name: 'Rose & Lily #1 🌷', quantity: 1 }],
    subtotal: 699,
    discount: 69.9,
    shipping: 79,
    total: 708.1,
  }
  const url = new URL(whatsappOrderUrl('919876543210', discounted, 'SAVE+10')!)
  const text = url.searchParams.get('text')!
  assert.ok(text.includes('Rose & Lily #1 🌷'))
  assert.ok(text.includes('Discount (SAVE+10): −₹69.90'))
  assert.ok(text.includes('Delivery: ₹79\n*Total: ₹708.10*'))
  assert.equal(whatsappOrderUrl('', quote, ''), undefined)
  assert.equal(
    whatsappOrderUrl('919876543210', { ...quote, items: [] }, ''),
    undefined,
  )
})
