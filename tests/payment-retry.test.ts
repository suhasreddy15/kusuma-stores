import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { embedded, readStore } from '../lib/db'
import { checkout } from '../lib/schema'
import {
  place,
  lockOrder,
  webhook,
  refund,
  changeStatus,
  maintain,
  paymentStatus,
} from '../lib/orders'
import { sign } from '../lib/security'
import { z } from 'zod'

const input = checkout.parse({
  lines: [{ id: 'tulip', variant: 'Standard', quantity: 1 }],
  code: '',
  gift: '',
  whatsapp: false,
  total: 778,
  confirmPhone: '9000000000',
  email: 'guest@example.invalid',
  address: {
    name: 'Guest',
    street: 'Test',
    city: 'Udupi',
    state: 'Karnataka',
    phone: '9000000000',
    pin: '576101',
  },
})

async function fixture(t: TestContext) {
  const db = await embedded()
  const shared = globalThis as typeof globalThis & {
    kusumaDB?: Promise<typeof db>
  }
  shared.kusumaDB = Promise.resolve(db)
  const names = [
    'RAZORPAY_KEY_ID',
    'RAZORPAY_KEY_SECRET',
    'RAZORPAY_WEBHOOK_SECRET',
    'LOCAL_DATABASE',
    'SUPABASE_DB_PASSWORD',
    'RESEND_API_KEY',
    'WHATSAPP_TOKEN',
  ]
  const old = names.map((k) => process.env[k])
  Object.assign(process.env, {
    RAZORPAY_KEY_ID: 'rzp_test_fixture',
    RAZORPAY_KEY_SECRET: 'test-provider',
    RAZORPAY_WEBHOOK_SECRET: 'test-hook',
    LOCAL_DATABASE: '1',
    SUPABASE_DB_PASSWORD: '',
    RESEND_API_KEY: '',
    WHATSAPP_TOKEN: '',
  })
  t.after(() => {
    delete shared.kusumaDB
    names.forEach((k, i) => {
      if (old[i] === undefined) delete process.env[k]
      else process.env[k] = old[i]
    })
  })
  const stock = async () =>
    (await readStore(db.query)).content.products[0].variants[0].stock
  const payment = {
    id: 'pay_Test',
    order_id: 'order_Test',
    amount: 77800,
    currency: 'INR',
    status: 'failed',
  }
  const result = {
    id: 'rfnd_Test',
    payment_id: payment.id,
    amount: 77800,
    currency: 'INR',
    status: 'pending',
  }
  const counts = { create: 0, refund: 0, refundLookup: 0 }
  const attempts = { invalid: false, timeout: false }
  const keys: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert(url.startsWith('https://api.razorpay.com/v1/'))
    if (url.endsWith('/orders')) {
      counts.create++
      const order = JSON.parse(String(init.body))
      assert.equal(order.amount, 77800)
      assert.equal(order.currency, 'INR')
      return Response.json({
        ...order,
        id: payment.order_id,
        receipt: attempts.invalid ? 'wrong' : order.receipt,
      })
    }
    if (url.endsWith('/orders/order_Test/payments'))
      return Response.json({ items: [payment] })
    if (url.endsWith('/payments/pay_Test/refund')) {
      counts.refund++
      keys.push(new Headers(init.headers).get('X-Refund-Idempotency')!)
      if (attempts.timeout) throw Error('simulated timeout')
      return Response.json(result)
    }
    if (url.endsWith('/refunds/rfnd_Test')) {
      counts.refundLookup++
      return Response.json(result)
    }
    throw Error('Unexpected request')
  })
  const event = async (name: string, entity: object) => {
    const raw = JSON.stringify({
      event: name,
      payload: {
        [name.startsWith('refund') ? 'refund' : 'payment']: { entity },
      },
    })
    await webhook(raw, sign(raw, 'test-hook'))
  }
  return { db, stock, payment, result, counts, attempts, event, keys }
}

test('simultaneous and failed retries reserve once and recover an already captured payment', async (t) => {
  const { db, stock, payment, counts, event } = await fixture(t)
  const key = randomUUID()
  await assert.rejects(
    place({ ...input, total: 1 }, null, key),
    /Pricing changed/,
  )
  const start = () => place(input, null, key)
  const attempts = await Promise.allSettled([start(), start()])
  assert(attempts.some((a) => a.status === 'fulfilled'))
  const order = await start()
  assert.equal(order.state, 'ready')
  assert(z.uuid().safeParse(order.id).success)
  assert.notEqual(order.id, key)
  assert.equal(counts.create, 1)
  assert.equal((await db.query('select id from boutique.orders')).length, 1)
  assert.equal(await stock(), 9)
  await assert.rejects(
    place({ ...input, gift: 'changed' }, null, key),
    /details changed/,
  )
  await assert.rejects(place(input, randomUUID(), key), /details changed/)
  await event('payment.failed', payment)
  assert.equal((await start()).state, 'ready')
  payment.status = 'authorized'
  assert.equal((await start()).state, 'pending')
  payment.status = 'captured'
  await assert.rejects(
    event('payment.captured', { ...payment, currency: 'USD' }),
  )
  await assert.rejects(event('payment.captured', { ...payment, amount: 1 }))
  assert.equal((await lockOrder(db.query, order.id)).payment, 'Pending')
  assert.equal((await paymentStatus(key)).state, 'confirmed')
  await event('payment.failed', { ...payment, status: 'failed' })
  await event('payment.captured', payment)
  assert.equal((await start()).state, 'confirmed')
  assert.equal((await db.query('select id from boutique.outbox')).length, 1)
  assert.equal(await stock(), 9)
  assert.equal(counts.create, 1)
})

test('mismatched order response releases stock once and closed attempts cannot be reused', async (t) => {
  const { stock, counts, attempts } = await fixture(t)
  attempts.invalid = true
  const key = randomUUID()
  assert.equal((await place(input, null, key)).state, 'closed')
  assert.equal((await place(input, null, key)).state, 'closed')
  assert.equal(await stock(), 10)
  attempts.invalid = false
  assert.equal((await place(input, null, randomUUID())).state, 'ready')
  assert.equal(counts.create, 2)
  assert.equal(await stock(), 9)
})

test('missed payment webhook reconciles before expiry, refund retries keep identity and delivery history', async (t) => {
  const { db, stock, payment, result, counts, attempts, event, keys } =
    await fixture(t)
  const { id } = await place(input, null, randomUUID())
  await db.query(
    "update boutique.orders set created=now()-interval '31 minutes' where id=$1",
    [id],
  )
  payment.status = 'captured'
  assert.equal((await maintain()).expired, 0)
  assert.equal((await lockOrder(db.query, id)).status, 'Confirmed')
  for (const step of ['Preparing', 'Shipped', 'Delivered'])
    await db.transaction((q) =>
      changeStatus(
        q,
        id,
        step,
        step === 'Shipped' ? 'https://tracking.example.invalid/parcel' : '',
      ),
    )
  attempts.timeout = true
  await assert.rejects(refund(id))
  attempts.timeout = false
  await refund(id)
  assert.deepEqual(keys, [id, id])
  assert.equal((await lockOrder(db.query, id)).payment, 'Refund requested')
  result.status = 'processed'
  await refund(id)
  assert.equal(counts.refund, 2)
  assert.equal(counts.refundLookup, 1)
  await event('refund.processed', result)
  await event('refund.failed', { ...result, status: 'failed' })
  const complete = await lockOrder(db.query, id)
  assert.equal(complete.status, 'Delivered')
  assert.equal(complete.payment, 'Refunded')
  assert.equal(await stock(), 9)
  await assert.rejects(refund(id))
})

test('a pending authorization keeps its hold and a failed attempt expires exactly once', async (t) => {
  const { db, payment, stock } = await fixture(t)
  const key = randomUUID()
  const { id } = await place(input, null, key)
  await db.query(
    "update boutique.orders set created=now()-interval '31 minutes' where id=$1",
    [id],
  )
  payment.status = 'authorized'
  assert.equal((await maintain()).expired, 0)
  assert.equal(await stock(), 9)
  payment.status = 'failed'
  assert.equal((await maintain()).expired, 1)
  assert.equal((await maintain()).expired, 0)
  assert.equal((await place(input, null, key)).state, 'closed')
  assert.equal(await stock(), 10)
})

test('refund failure never restocks an open order and status checks never start a second refund', async (t) => {
  const { db, payment, stock, result, event, counts } = await fixture(t)
  const { id } = await place(input, null, randomUUID())
  payment.status = 'captured'
  await event('payment.captured', payment)
  result.status = 'failed'
  await refund(id)
  assert.equal((await lockOrder(db.query, id)).payment, 'Refund failed')
  assert.equal(await stock(), 9)
  result.status = 'processed'
  await refund(id)
  await event('refund.processed', result)
  assert.equal(counts.refund, 1)
  assert.equal(counts.refundLookup, 1)
  assert.equal((await lockOrder(db.query, id)).status, 'Cancelled')
  assert.equal(await stock(), 10)
})
