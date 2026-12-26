import { createHash, randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import {
  canNotify,
  canPay,
  database,
  Query,
  readStore,
  writeStore,
  local,
  webhookSecret,
} from './db'
import { calculate, Order, Problem, Quote, Store, money } from './model'
import { same, sign } from './security'
import type { checkout } from './schema'
import { z } from 'zod'
const env = process.env
async function razor(path: string, body?: object, key?: string) {
  const authorization =
    'Basic ' +
    Buffer.from(env.RAZORPAY_KEY_ID + ':' + env.RAZORPAY_KEY_SECRET).toString(
      'base64',
    )
  const res = await fetch('https://api.razorpay.com/v1/' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: authorization,
      'Content-Type': 'application/json',
      ...(key ? { 'X-Refund-Idempotency': key } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12000),
    redirect: 'error',
    cache: 'no-store',
  })
  if (!res.ok)
    throw new Problem(
      'Razorpay could not process this request. Check the payment dashboard.',
    )
  return res.json()
}
export function adjust(store: Store, quote: Quote, direction: 1 | -1) {
  for (const item of quote.items) {
    const v = store.products
      .find((p) => p.id === item.id)
      ?.variants.find((v) => v.name === item.variant)
    if (v && !item.custom) v.stock += direction * item.quantity
  }
}
export async function reserve(
  q: Query,
  input: z.infer<typeof checkout>,
  customer: string | null,
  id: string = randomUUID(),
) {
  const { content } = await readStore(q, true)
  const quote = calculate(content, input.lines, input.code)
  if (quote.total !== input.total || quote.total < 1)
    throw new Problem('Pricing changed. Please reopen your bag.')
  adjust(content, quote, -1)
  await writeStore(q, content)
  await q(
    'insert into boutique.orders(id,customer,email,address,gift,whatsapp,quote,code) values($1,$2,$3,$4::text::jsonb,$5,$6,$7::text::jsonb,$8)',
    [
      id,
      customer,
      input.email,
      JSON.stringify(input.address),
      input.gift,
      input.whatsapp && canNotify(),
      JSON.stringify(quote),
      input.code,
    ],
  )
  return { id, amount: Math.round(quote.total * 100) }
}
// The browser keeps a random private retry key. Only its UUIDv8 digest is
// visible on receipts. The orders primary key serializes concurrent inserts.
function receiptId(attempt: string) {
  const bytes = createHash('sha256').update(z.uuidv4().parse(attempt)).digest()
  bytes[6] = (bytes[6] & 15) | 128
  bytes[8] = (bytes[8] & 63) | 128
  const hex = bytes.subarray(0, 16).toString('hex')
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-')
}

export type PaymentState =
  'ready' | 'confirmed' | 'pending' | 'closed' | 'review'
function stateOf(o: Order): PaymentState {
  if (
    o.payment === 'Paid' &&
    ['Confirmed', 'Preparing', 'Shipped', 'Delivered'].includes(o.status)
  )
    return 'confirmed'
  if (o.payment !== 'Pending') return 'review'
  if (o.status !== 'Awaiting payment') return 'closed'
  return o.provider ? 'ready' : 'pending'
}

async function reconcile(o: Order, expiring = false): Promise<PaymentState> {
  const state = stateOf(o)
  if (state !== 'ready') return state
  const db = await database()
  const result = await razor('orders/' + o.provider + '/payments')
  const { items } = z
    .object({
      items: z.array(
        z.object({
          id: z.string().regex(/^pay_[A-Za-z0-9]+$/),
          order_id: z.literal(o.provider),
          amount: z.number().int(),
          currency: z.string(),
          status: z.string(),
        }),
      ),
    })
    .parse(result)
  const paid = items.find((p) => p.status === 'captured')
  if (paid)
    return (await db.transaction((q) => capture(q, o.id, paid)))
      ? 'confirmed'
      : 'review'
  if (
    items.some(
      (p) => p.status !== 'failed' && !(expiring && p.status === 'created'),
    )
  )
    return 'pending'
  // Recheck after the provider round trip in case a webhook or cancellation won.
  const [current] = await db.query<Order>(
    'select * from boutique.orders where id=$1',
    [o.id],
  )
  return stateOf(current)
}

export async function paymentStatus(attempt: string) {
  const db = await database()
  const [order] = await db.query<Order>(
    'select * from boutique.orders where id=$1',
    [receiptId(attempt)],
  )
  if (!order) throw new Problem('Order not found.')
  return { state: await reconcile(order) }
}

export async function place(
  input: z.infer<typeof checkout>,
  customer: string | null,
  attempt: string,
) {
  if (!canPay()) throw new Problem('Online payments are unavailable.')
  const db = await database()
  const id = receiptId(attempt)
  if (local()) await expireAbandoned()
  const reservation = await db.transaction(async (q) => {
    // Recheck under the same lock used to reserve stock. A simultaneous
    // submission must see the first reservation even for the final unit.
    await q('select id from boutique.store where id=1 for update')
    const [prior] = await q<Order>(
      'select * from boutique.orders where id=$1',
      [id],
    )
    if (prior)
      return {
        existing: prior,
        id,
        amount: Math.round(prior.quote.total * 100),
      }
    return { existing: null, ...(await reserve(q, input, customer, id)) }
  })
  const { existing, ...order } = reservation
  if (existing) {
    if (
      existing.customer !== customer ||
      existing.email !== input.email ||
      existing.gift !== input.gift ||
      existing.code !== input.code ||
      existing.quote.total !== input.total ||
      existing.whatsapp !== (input.whatsapp && canNotify()) ||
      !isDeepStrictEqual(existing.address, input.address) ||
      !isDeepStrictEqual(
        existing.quote.items.map(({ id, variant, quantity }) => ({
          id,
          variant,
          quantity,
        })),
        input.lines,
      )
    )
      throw new Problem('Checkout details changed. Please reopen your bag.')
    if (existing.status === 'Awaiting payment' && !existing.provider)
      throw new Problem(
        'Your order is still being created. Please wait a moment before retrying.',
      )
    let state = await reconcile(existing)
    if (
      state === 'ready' &&
      new Date(existing.created).getTime() < Date.now() - 30 * 60 * 1000
    ) {
      await db.transaction((q) => expire(q, id))
      state = stateOf(await lockOrder(db.query, id))
    }
    if (state !== 'ready') return { ...order, state }
    return {
      ...order,
      state,
      key: env.RAZORPAY_KEY_ID,
      provider: existing.provider,
    }
  }
  try {
    const provider = await razor('orders', {
      amount: order.amount,
      currency: 'INR',
      receipt: order.id,
    })
    if (
      typeof provider.id !== 'string' ||
      !/^order_[A-Za-z0-9]+$/.test(provider.id) ||
      provider.amount !== order.amount ||
      provider.currency !== 'INR' ||
      provider.receipt !== order.id
    )
      throw Error('Order mismatch')
    const linked = await db.query(
      "update boutique.orders set provider=$1 where id=$2 and status='Awaiting payment' and provider is null returning id",
      [provider.id, order.id],
    )
    if (!linked.length) throw new Problem('This checkout has closed.')
    return {
      ...order,
      state: 'ready',
      key: env.RAZORPAY_KEY_ID,
      provider: provider.id,
    }
  } catch {
    console.error('Razorpay order setup did not complete', id)
    await db.transaction((q) => expire(q, order.id))
    return { ...order, state: 'closed' }
  }
}
async function notify(q: Query, o: Order, event: string) {
  for (const channel of ['email', ...(o.whatsapp ? ['whatsapp'] : [])]) {
    await q(
      'insert into boutique.outbox(order_id,channel,event) values($1,$2,$3) on conflict do nothing',
      [o.id, channel, event],
    )
  }
}
export async function lockOrder(q: Query, id: string) {
  const [o] = await q<Order>(
    'select * from boutique.orders where id=$1 for update',
    [id],
  )
  if (!o) throw new Problem('Order not found.')
  return o
}
async function release(q: Query, o: Order) {
  const { content } = await readStore(q, true)
  adjust(content, o.quote, 1)
  await writeStore(q, content)
}
export async function expire(q: Query, id: string) {
  const o = await lockOrder(q, id)
  if (o.status !== 'Awaiting payment') return
  await release(q, o)
  await q("update boutique.orders set status='Expired' where id=$1", [id])
}
type Payment = {
  id: string
  order_id: string
  amount: number
  currency: string
  status: string
}
export async function capture(q: Query, id: string, payment: Payment) {
  const o = await lockOrder(q, id)
  if (
    !o.provider ||
    !/^pay_[a-zA-Z0-9]+$/.test(payment.id) ||
    payment.order_id !== o.provider ||
    payment.amount !== Math.round(o.quote.total * 100) ||
    payment.currency !== 'INR' ||
    payment.status !== 'captured'
  )
    throw new Problem('Payment has not been confirmed.')
  if (o.payment_id === payment.id)
    return (
      o.payment === 'Paid' &&
      ['Confirmed', 'Preparing', 'Shipped', 'Delivered'].includes(o.status)
    )
  if (o.payment_id) throw new Problem('Payment conflict.')
  const status =
    o.status === 'Awaiting payment' ? 'Confirmed' : 'Payment exception'
  await q(
    "update boutique.orders set status=$1,payment='Paid',payment_id=$2 where id=$3",
    [status, payment.id, id],
  )
  await notify(q, o, status)
  return status === 'Confirmed'
}
export async function verify(id: string, payment: string, signature: string) {
  const db = await database()
  const [o] = await db.query<Order>(
    'select * from boutique.orders where id=$1',
    [id],
  )
  if (
    !o?.provider ||
    !env.RAZORPAY_KEY_SECRET ||
    !same(sign(o.provider + '|' + payment, env.RAZORPAY_KEY_SECRET), signature)
  )
    throw new Problem('Invalid payment signature.')
  if (o.payment_id && o.payment_id === payment && stateOf(o) === 'confirmed')
    return
  const result = await razor('payments/' + payment)
  if (result.id !== payment) throw new Problem('Payment mismatch.')
  const confirmed = await db.transaction((q) => capture(q, id, result))
  if (!confirmed) throw new Problem('Payment needs manual review.')
}
export async function webhook(raw: string, signature: string) {
  const secret = webhookSecret()
  if (!secret || !same(sign(raw, secret), signature))
    throw new Problem('Signature rejected.')
  const { event, payload } = z
      .object({
        event: z.string(),
        payload: z.object({
          payment: z.object({ entity: z.unknown() }).optional(),
          refund: z.object({ entity: z.unknown() }).optional(),
        }),
      })
      .parse(JSON.parse(raw)),
    db = await database()
  if (event === 'payment.captured' || event === 'order.paid') {
    const p = z
      .object({
        id: z.string().regex(/^pay_[a-zA-Z0-9]+$/),
        order_id: z.string().regex(/^order_[a-zA-Z0-9]+$/),
        amount: z.int().positive(),
        currency: z.string(),
        status: z.string(),
      })
      .parse(payload.payment?.entity)
    const [o] = await db.query<Order>(
      'select id from boutique.orders where provider=$1',
      [p.order_id],
    )
    if (o) await db.transaction((q) => capture(q, o.id, p))
  }
  if (event === 'refund.processed' || event === 'refund.failed') {
    await applyRefund(
      payload.refund?.entity,
      event === 'refund.processed' ? 'processed' : 'failed',
    )
  }
}
const refundEntity = z.object({
  id: z.string().regex(/^rfnd_[a-zA-Z0-9]+$/),
  payment_id: z.string().regex(/^pay_[a-zA-Z0-9]+$/),
  amount: z.int().positive(),
  currency: z.literal('INR').optional(),
  status: z.enum(['processed', 'failed', 'pending']).optional(),
})
async function applyRefund(
  entity: unknown,
  status: 'processed' | 'failed' | 'pending',
) {
  const refund = refundEntity.parse(entity)
  if (refund.status && refund.status !== status)
    throw new Problem('Refund status mismatch.')
  const db = await database()
  await db.transaction(async (q) => {
    const [o] = await q<Order>(
      'select * from boutique.orders where payment_id=$1 for update',
      [refund.payment_id],
    )
    if (
      !o ||
      o.payment === 'Refunded' ||
      refund.amount !== Math.round(o.quote.total * 100)
    )
      return
    if (status === 'pending') {
      await q(
        "update boutique.orders set refund_id=$1 where id=$2 and payment='Refund requested' and refund_id is null",
        [refund.id, o.id],
      )
      return
    }
    if (status === 'failed' && o.refund_id && refund.id !== o.refund_id) return
    const state = status === 'processed' ? 'Refunded' : 'Refund failed'
    if (
      state === 'Refunded' &&
      ![
        'Cancelled',
        'Expired',
        'Payment exception',
        'Delivered',
        'Shipped',
      ].includes(o.status)
    )
      await release(q, o)
    await q(
      "update boutique.orders set payment=$1,refund_id=$2,status=case when $1='Refunded' and status in ('Confirmed','Preparing') then 'Cancelled' else status end where id=$3",
      [state, refund.id, o.id],
    )
    await notify(q, o, state)
  })
}
export async function refund(id: string) {
  const db = await database()
  const o = await db.transaction(async (q) => {
    const o = await lockOrder(q, id)
    if (
      !o.payment_id ||
      !['Paid', 'Refund requested', 'Refund failed'].includes(o.payment)
    )
      throw new Problem(
        'Only captured payments can be refunded. Check failed refunds with Razorpay.',
      )
    if (o.refund_id) return o
    if (o.payment === 'Refund failed')
      throw new Problem('Check this refund in Razorpay before retrying.')
    await q(
      "update boutique.orders set payment='Refund requested' where id=$1",
      [id],
    )
    return o
  })
  const r = refundEntity
    .extend({
      status: z.enum(['pending', 'processed', 'failed']),
      currency: z.literal('INR'),
    })
    .parse(
      o.refund_id
        ? await razor('refunds/' + o.refund_id)
        : await razor(
            'payments/' + o.payment_id + '/refund',
            { amount: Math.round(o.quote.total * 100), speed: 'normal' },
            id,
          ),
    )
  if (
    r.payment_id !== o.payment_id ||
    r.amount !== Math.round(o.quote.total * 100) ||
    (o.refund_id && r.id !== o.refund_id)
  )
    throw new Problem(
      'Refund details did not match. Check the Razorpay dashboard.',
    )
  await applyRefund(r, r.status)
}
export async function changeStatus(
  q: Query,
  id: string,
  next: string,
  tracking: string,
) {
  const o = await lockOrder(q, id)
  const transitions: Record<string, string[]> = {
    'Awaiting payment': ['Cancelled'],
    Confirmed: ['Preparing', 'Cancelled'],
    Preparing: ['Shipped', 'Cancelled'],
    Shipped: ['Delivered'],
  }
  if (
    !transitions[o.status]?.includes(next) ||
    o.payment === 'Refund requested'
  )
    throw new Problem('This order cannot move to that status.')
  if (next === 'Shipped' && !tracking)
    throw new Problem('Enter a tracking URL.')
  if (next === 'Cancelled') await release(q, o)
  await q('update boutique.orders set status=$1,tracking=$2 where id=$3', [
    next,
    tracking || o.tracking,
    id,
  ])
  await notify(q, o, next)
}
async function expireAbandoned() {
  const db = await database()
  const expired = await db.query<Order>(
    "select * from boutique.orders where status='Awaiting payment' and created<now()-interval '30 minutes' order by random() limit 8",
  )
  let released = 0
  // Sample outstanding reservations so a few unresolved payments cannot
  // block every subsequent batch. Never hold a stock lock during a network call.
  for (let i = 0; i < expired.length; i += 4) {
    await Promise.all(
      expired.slice(i, i + 4).map(async (o) => {
        if (o.provider) {
          if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return
          const state = await reconcile(o, true).catch(() => {
            console.error('Payment reconciliation needs review', o.id)
            return 'review'
          })
          if (state !== 'ready') return
        }
        await db.transaction((q) => expire(q, o.id))
        released++
      }),
    )
  }
  return released
}
export async function maintain() {
  const db = await database()
  await db.query('delete from boutique.limits where expires<now()')
  await db.query('delete from boutique.phone_checks where expires<now()')
  const expired = await expireAbandoned()
  return { expired, attempted: await deliverNotifications() }
}
export async function deliverNotifications() {
  const emailReady = Boolean(env.RESEND_API_KEY && env.RESEND_FROM)
  const whatsappReady = canNotify()
  if (!emailReady && !whatsappReady) return 0
  const db = await database()
  const jobs = await db.query<{
    id: string
    order_id: string
    event: string
    channel: string
  }>(
    `update boutique.outbox set attempts=attempts+1,due=now()+interval '5 minutes' where id in
    (select id from boutique.outbox where sent is null and due<=now() and attempts<10
    and ((channel='email' and $1::boolean) or (channel='whatsapp' and $2::boolean))
    order by due limit 20 for update skip locked) returning *`,
    [emailReady, whatsappReady],
  )
  await Promise.all(
    jobs.map(async (job) => {
      try {
        const [o] = await db.query<Order>(
          'select * from boutique.orders where id=$1',
          [job.order_id],
        )
        const info = [
          o.id,
          job.event,
          money(o.quote.total),
          o.tracking || 'No tracking link yet',
        ]
        const email = job.channel === 'email'
        const url = email
          ? 'https://api.resend.com/emails'
          : 'https://graph.facebook.com/' +
            env.WHATSAPP_VERSION +
            '/' +
            env.WHATSAPP_PHONE_ID +
            '/messages'
        const body = email
          ? {
              from: env.RESEND_FROM,
              to: [o.email],
              subject: 'Kusuma order • ' + job.event,
              text:
                'Order ' +
                info.join('\n') +
                '\n' +
                o.quote.items
                  .map((i) => i.quantity + ' × ' + i.name + ' — ' + i.variant)
                  .join('\n'),
            }
          : {
              messaging_product: 'whatsapp',
              to: '91' + o.address.phone,
              type: 'template',
              template: {
                name: env.WHATSAPP_TEMPLATE,
                language: { code: env.WHATSAPP_LANGUAGE || 'en' },
                components: [
                  {
                    type: 'body',
                    parameters: info.map((text) => ({ type: 'text', text })),
                  },
                ],
              },
            }
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization:
              'Bearer ' + (email ? env.RESEND_API_KEY : env.WHATSAPP_TOKEN),
            'Content-Type': 'application/json',
            ...(email ? { 'Idempotency-Key': job.id } : {}),
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(10000),
        })
        if (response.ok)
          await db.query('update boutique.outbox set sent=now() where id=$1', [
            job.id,
          ])
      } catch {
        console.error('Notification delivery failed', job.id)
      }
    }),
  )
  return jobs.length
}
