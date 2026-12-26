import test from 'node:test'
import assert from 'node:assert/strict'
import {
  canPay,
  embedded,
  missingCheckoutSettings,
  readPublic,
} from '../lib/db'
import { calculate } from '../lib/model'
import { sign } from '../lib/security'
import { lockOrder, place, verify, webhook } from '../lib/orders'
import { checkout } from '../lib/schema'

const shared = globalThis as typeof globalThis & {
  kusumaDB?: ReturnType<typeof embedded>
}
test('hosted checkout reports missing settings without exposing any values', (t) => {
  const original = process.env
  process.env = {
    ...original,
    LOCAL_DATABASE: '0',
    RAZORPAY_KEY_ID: 'rzp_test_example',
    RAZORPAY_KEY_SECRET: 'private',
    RAZORPAY_WEBHOOK_SECRET: '',
    CRON_SECRET: '',
  }
  t.after(() => {
    process.env = original
  })
  assert.equal(canPay(), false)
  assert.deepEqual(
    missingCheckoutSettings().filter((key) => key !== 'PostgreSQL connection'),
    ['RAZORPAY_WEBHOOK_SECRET', 'CRON_SECRET'],
  )
  process.env.LOCAL_DATABASE = '1'
  process.env.RAZORPAY_WEBHOOK_SECRET = 'fixture'
  process.env.SUPABASE_DB_PASSWORD = ''
  assert.equal(canPay(), true)
  process.env.RAZORPAY_KEY_ID = 'rzp_live_example'
  assert.equal(canPay(), false)
})
test('database failure still gives a public catalogue without payment or coupon data', async (t) => {
  const unavailable = async (): Promise<never> => {
    throw Error('unreachable')
  }
  shared.kusumaDB = Promise.resolve({
    query: unavailable,
    transaction: unavailable,
  })
  t.after(() => {
    delete shared.kusumaDB
  })
  const data = await readPublic()
  assert(data.offline && !data.payments && !data.notifications)
  assert(
    data.store.products.length > 0 &&
      data.store.products.every((p) => p.published),
  )
  assert(!('coupons' in data.store))
  const estimate = calculate(
    { ...data.store, coupons: [] },
    [
      { id: 'rose', variant: 'Standard', quantity: 1 },
      { id: 'sun', variant: 'Standard', quantity: 1 },
    ],
    '',
  )
  assert.equal(estimate.total, 1398)
  assert.equal(estimate.shipping, 0)
})

test('a reviews outage leaves the catalogue connected', async (t) => {
  const db = await embedded()
  shared.kusumaDB = Promise.resolve(db)
  t.after(() => {
    delete shared.kusumaDB
  })
  await db.query('drop table boutique.reviews')
  const data = await readPublic()
  assert(!data.offline)
  assert.deepEqual(data.reviews, [])
})

test('checkout requires two matching mobile entries and discards the confirmation', () => {
  const body = {
    lines: [{ id: 'tulip', variant: 'Standard', quantity: 1 }],
    code: '',
    gift: '',
    whatsapp: false,
    email: 'test@example.com',
    total: 778,
    address: {
      name: 'Test',
      street: 'Test',
      city: 'Udupi',
      state: 'Karnataka',
      pin: '576101',
      phone: '9000000000',
    },
  }
  for (const confirmPhone of [undefined, '', '9000000001', '900000000']) {
    const result = checkout.safeParse({ ...body, confirmPhone })
    assert(!result.success)
    assert.equal(result.error.issues[0].path[0], 'confirmPhone')
  }
  assert.deepEqual(
    checkout.parse({ ...body, confirmPhone: body.address.phone }),
    body,
  )
})

test('checkout checks the signature and captured payment, then deduplicates the webhook', async (t) => {
  const db = await embedded()
  shared.kusumaDB = Promise.resolve(db)
  const key = 'test-signature-secret'
  const settings = {
    RAZORPAY_KEY_SECRET: key,
    RAZORPAY_WEBHOOK_SECRET: 'webhook-test',
    RAZORPAY_KEY_ID: 'rzp_test_example',
    LOCAL_DATABASE: '1',
    CRON_SECRET: 'test',
  }
  Object.assign(process.env, settings)
  t.after(() => {
    delete shared.kusumaDB
    for (const name of Object.keys(settings)) delete process.env[name]
  })
  const input = checkout.parse({
    confirmPhone: '9000000000',
    lines: [{ id: 'tulip', variant: 'Standard', quantity: 1 }],
    total: 778,
    code: '',
    gift: '',
    whatsapp: false,
    email: 'test@example.com',
    address: {
      name: 'Test',
      street: 'Test',
      city: 'Udupi',
      state: 'Karnataka',
      pin: '576101',
      phone: '9000000000',
    },
  })
  const provider = t.mock.method(
    globalThis,
    'fetch',
    async (url: string, options: RequestInit) => {
      assert.equal(url, 'https://api.razorpay.com/v1/orders')
      const data = JSON.parse(String(options.body))
      assert.equal(data.amount, 77800)
      assert.equal(data.currency, 'INR')
      return Response.json({ ...data, id: 'order_TEST' })
    },
  )
  const { id, amount } = await place(input, null, crypto.randomUUID())
  assert.equal(provider.mock.callCount(), 1)
  provider.mock.restore()
  const payment = {
    id: 'pay_TEST',
    order_id: 'order_TEST',
    status: 'authorized',
    amount,
    currency: 'INR',
  }
  const api = t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, 'https://api.razorpay.com/v1/payments/pay_TEST')
    return Response.json(payment)
  })
  const signature = sign('order_TEST|pay_TEST', key)
  await assert.rejects(verify(id, payment.id, 'invalid'), /signature/)
  assert.equal(api.mock.callCount(), 0)
  await assert.rejects(verify(id, payment.id, signature), /not been confirmed/)
  payment.status = 'captured'
  await verify(id, payment.id, signature)
  const event = JSON.stringify({
    event: 'order.paid',
    payload: { payment: { entity: payment } },
  })
  await webhook(event, sign(event, 'webhook-test'))
  assert.equal((await lockOrder(db.query, id)).status, 'Confirmed')
  assert.equal((await db.query('select * from boutique.outbox')).length, 1)
})
