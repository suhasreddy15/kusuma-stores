import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID, X509Certificate } from 'node:crypto'
import { postgresTls } from '../lib/postgres-tls.mjs'
import { projectOrigin } from '../lib/supabase-url'
import { databaseUrl, openPostgres } from '../lib/postgres'
import { embedded, readPublic, webhookSecret } from '../lib/db'
import { dashboard, manage } from '../lib/admin'
import {
  reserve,
  capture,
  changeStatus,
  deliverNotifications,
} from '../lib/orders'
import { POST } from '../app/api/[action]/route'

test('Supabase project URL strips the Data API suffix and rejects invalid endpoints', () => {
  const origin = 'https://example.supabase.co'
  for (const suffix of ['', '/', '/rest/v1', '/rest/v1/'])
    assert.equal(projectOrigin(origin + suffix), origin)
  for (const value of [
    undefined,
    'not-a-url',
    'http://example.supabase.co',
    origin + '/wrong',
    origin + '?key=example',
  ])
    assert.equal(projectOrigin(value), undefined)
})

test('pooler credentials select the project and safely encode the database password', () => {
  const env = {
    NODE_ENV: 'test' as const,
    NEXT_PUBLIC_SUPABASE_URL: 'https://demo.supabase.co/',
    SUPABASE_POOLER_HOST: 'aws-1-eu-west-1.pooler.supabase.com',
    SUPABASE_DB_PASSWORD: 'demo:/#@%?& +',
  }
  const pg = new URL(databaseUrl(env)!)
  assert.equal(pg.username, 'postgres.demo')
  assert.equal(pg.hostname, env.SUPABASE_POOLER_HOST)
  assert.equal(pg.port, '6543')
  assert.equal(pg.pathname, '/postgres')
  assert.equal(decodeURIComponent(pg.password), env.SUPABASE_DB_PASSWORD)
  assert.equal(databaseUrl({ ...env, SUPABASE_DB_PASSWORD: '' }), undefined)
  assert.equal(
    databaseUrl({ ...env, SUPABASE_POOLER_HOST: 'wrong.invalid' }),
    undefined,
  )
  assert.equal(
    databaseUrl({ ...env, NEXT_PUBLIC_SUPABASE_URL: 'https://wrong.invalid' }),
    undefined,
  )
})

test('a public webhook endpoint cannot be used as the signing secret', () => {
  const previous = process.env.RAZORPAY_WEBHOOK_SECRET
  try {
    process.env.RAZORPAY_WEBHOOK_SECRET = 'https://example.com/api/webhook'
    assert.equal(webhookSecret(), undefined)
  } finally {
    if (previous === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET
    else process.env.RAZORPAY_WEBHOOK_SECRET = previous
  }
})

test('pooler URL selection and connection options', async () => {
  const uri =
    'postgresql://postgres.example:placeholder@aws-0-example.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1'
  assert.equal(
    databaseUrl({ ...process.env, DATABASE_URL: ' ', POSTGRES_URL: uri }),
    uri,
  )
  const sql = openPostgres(uri)
  try {
    assert.equal(sql.options.prepare, false)
    assert.equal(sql.options.max_pipeline, 1)
    assert(sql.options.query_timeout > 0)
    const tls = postgresTls(new URL(uri))
    assert(typeof tls === 'object')
    assert.equal(tls.rejectUnauthorized, true)
    assert.equal(new X509Certificate(tls.ca).ca, true)
    assert.deepEqual(sql.options.ssl, tls)
    assert.equal(
      postgresTls(new URL('postgres://other.example.com/db')),
      'verify-full',
    )
    assert(!('pgbouncer' in sql.options.connection))
  } finally {
    await sql.end()
  }
})

test('admin sign-in fails closed when the rate limit database is offline', async (t) => {
  const shared = globalThis as typeof globalThis & { kusumaDB?: unknown }
  const previous = shared.kusumaDB
  t.after(() => {
    if (previous) shared.kusumaDB = previous
    else delete shared.kusumaDB
  })
  shared.kusumaDB = Promise.resolve({
    async query() {
      throw Error('internal connection details')
    },
  })
  const origin = process.env.SITE_URL || 'https://test.invalid'
  const response = await POST(
    new Request(new URL('/api/login', origin), {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'example' }),
    }),
    { params: Promise.resolve({ action: 'login' }) },
  )
  assert.equal(response.status, 503)
  assert.equal(response.headers.get('set-cookie'), null)
  const { error } = await response.json()
  assert.match(error, /password has not been checked/)
  assert.doesNotMatch(error, /internal connection details/)
})

test('catalogue, coupons, subscriptions, enquiries, order tracking and review moderation', async (t) => {
  const db = await embedded()
  const shared = globalThis as typeof globalThis & {
    kusumaDB?: Promise<typeof db>
  }
  shared.kusumaDB = Promise.resolve(db)
  t.after(() => {
    delete shared.kusumaDB
  })
  const origin = 'https://test.invalid'
  process.env.SITE_URL = origin
  const post = async (action: string, body: unknown, source = origin) =>
    POST(
      new Request(origin + '/api/' + action, {
        method: 'POST',
        headers: { origin: source, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ action }) },
    )
  const email = 'customer@example.com'
  const lines = [{ id: 'tulip', variant: 'Standard', quantity: 1 }]
  const snapshot = await dashboard()
  snapshot.content.coupons.push({
    code: 'FLOWER',
    minimum: 100,
    active: true,
    expires: '',
    percent: 10,
  })
  snapshot.content.home.announcement = 'New collection'
  await manage('save', snapshot)
  const data = await readPublic()
  assert.equal(data.store.home.announcement, 'New collection')
  assert(!('coupons' in data.store))
  const quote = await post('quote', { lines, code: 'flower' })
  assert.equal((await quote.json()).total, 708.1)
  assert.equal(
    (await post('subscribe', { email }, 'https://another.invalid')).status,
    403,
  )
  for (let i = 0; i < 2; i++)
    assert.equal((await post('subscribe', { email })).status, 200)
  assert.equal(
    (
      await post('enquiry', {
        name: 'Test',
        email,
        body: 'Pink bouquet please',
        custom: true,
      })
    ).status,
    200,
  )
  const current = await dashboard()
  assert.equal(current.subscriptions.length, 1)
  assert.equal(current.enquiries.length, 1)
  const updated = await manage('resolve', { id: current.enquiries[0].id })
  assert.equal(updated.enquiries[0].resolved, true)
  assert.equal((await post('account', {})).status, 401)
  const customer = randomUUID()
  await db.query(
    'insert into boutique.profiles(id,email,name) values($1,$2,$3)',
    [customer, email, 'Test'],
  )
  const address = {
    name: 'Test',
    street: 'Test street',
    city: 'Udupi',
    state: 'Karnataka',
    pin: '576101',
    phone: '9000000000',
  }
  const order = await db.transaction((q) =>
    reserve(
      q,
      {
        lines,
        code: 'FLOWER',
        email,
        address,
        gift: 'With love',
        total: 708.1,
        whatsapp: false,
      },
      customer,
    ),
  )
  const id = order.id
  await db.query(
    "update boutique.orders set provider='order_test' where id=$1",
    [id],
  )
  await db.transaction((q) =>
    capture(q, id, {
      id: 'pay_test',
      order_id: 'order_test',
      status: 'captured',
      currency: 'INR',
      amount: 70810,
    }),
  )
  for (const status of ['Preparing', 'Shipped', 'Delivered']) {
    await db.transaction((q) =>
      changeStatus(
        q,
        id,
        status,
        status === 'Shipped' ? 'https://tracking.example.com/parcel' : '',
      ),
    )
  }
  assert.equal(
    (await post('track', { id, email: 'wrong@example.com' })).status,
    400,
  )
  const tracking = await (await post('track', { id, email })).json()
  assert.equal(tracking.status, 'Delivered')
  assert.equal(tracking.tracking, 'https://tracking.example.com/parcel')
  assert(!('address' in tracking))
  process.env.RESEND_API_KEY = ''
  process.env.WHATSAPP_TOKEN = ''
  const sent = new Set<string>()
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://api.resend.com/emails')
    assert.deepEqual(JSON.parse(String(init.body)).to, [email])
    const key = new Headers(init.headers).get('idempotency-key')
    assert(key)
    sent.add(key)
    return Response.json({ ok: true })
  })
  assert.equal(await deliverNotifications(), 0)
  assert.equal(
    (await db.query('select * from boutique.outbox where attempts>0')).length,
    0,
  )
  process.env.RESEND_API_KEY = 'test'
  process.env.RESEND_FROM = 'sender@example.com'
  assert.equal(await deliverNotifications(), 4)
  assert.equal(sent.size, 4)
  assert.equal(await deliverNotifications(), 0)
  assert.equal(
    (await db.query('select * from boutique.outbox where sent is null')).length,
    0,
  )
  const review = randomUUID()
  await db.query(
    "insert into boutique.reviews(id,product,customer,name,rating,body) values($1,'tulip',$2,'Test',5,'Beautiful flowers')",
    [review, customer],
  )
  assert.equal((await readPublic()).reviews.length, 0)
  await manage('moderate', { id: review, approved: true, reply: 'Thank you' })
  assert.equal((await readPublic()).reviews[0].reply, 'Thank you')
  await manage('moderate', { id: review, approved: false, reply: '' })
  assert.equal((await readPublic()).reviews.length, 0)
})
