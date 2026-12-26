import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import type { Query } from '../lib/db'

test('Supabase setup preserves store edits and keeps all nine commerce tables private', async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://auth.example.invalid/rest/v1/'
  const { installStore } = await import('../scripts/install-store')
  const db = new PGlite()
  t.after(() => db.close())
  await db.exec(`create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[]);`)
  const setup = () =>
    db.transaction(async (tx) => {
      const q: Query = async <T>(sql: string, params: unknown[] = []) =>
        (await tx.query<T>(sql, params)).rows
      await installStore(q, (sql) => tx.exec(sql))
    })
  await setup()
  await db.exec(`update boutique.store set version=5,
    content=jsonb_set(content,'{home,announcement}','"Custom announcement"')`)
  await setup()
  const store = await db.query(
    "select version,content->'home'->>'announcement' as value from boutique.store",
  )
  assert.deepEqual(store.rows, [{ version: 5, value: 'Custom announcement' }])
  const tables =
    await db.query(`select count(*)::int as total, bool_and(relrowsecurity) as private
    from pg_class where relnamespace='boutique'::regnamespace and relkind='r'`)
  assert.deepEqual(tables.rows, [{ total: 9, private: true }])
  const bucket = await db.query('select id,public from storage.buckets')
  assert.deepEqual(bucket.rows, [{ id: 'kusuma', public: true }])
})

test('admin includes pending and confirmed registrations without exposing Auth fields or duplicating profiles', async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://auth.example.invalid'
  const { customerDirectory } = await import('../lib/admin')
  const { embedded } = await import('../lib/db')
  const db = await embedded()
  const pending = randomUUID(),
    confirmed = randomUUID()
  await db.query('create schema auth')
  await db.query(`create table auth.users (
    id uuid primary key, email text, email_confirmed_at timestamptz,
    created_at timestamptz default now(), deleted_at timestamptz,
    is_anonymous boolean default false, raw_app_meta_data jsonb, encrypted_password text
  )`)
  await db.query(
    `insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data)
    values ($1,'pending@example.invalid',null,'{"provider":"email"}'),
    ($2,'confirmed@example.invalid',now(),'{"provider":"google"}')`,
    [pending, confirmed],
  )
  const directory = await customerDirectory(db.query)
  assert(directory.registrationsAvailable)
  assert.equal(directory.customers.length, 2)
  assert.equal(
    directory.customers.find((c) => c.id === pending)?.verification,
    'Awaiting confirmation',
  )
  assert.equal(
    directory.customers.find((c) => c.id === confirmed)?.provider,
    'Google',
  )
  assert(
    directory.customers.every(
      (c) => !('encrypted_password' in c) && !('raw_app_meta_data' in c),
    ),
  )
  await db.query(
    "insert into boutique.profiles(id,email,name) values($1,'confirmed@example.invalid','Customer')",
    [confirmed],
  )
  await db.query('update auth.users set email_confirmed_at=now() where id=$1', [
    pending,
  ])
  const updated = await customerDirectory(db.query)
  assert.equal(updated.customers.length, 2)
  assert.equal(
    updated.customers.find((c) => c.id === confirmed)?.name,
    'Customer',
  )
  assert(updated.customers.every((c) => c.verification === 'Email confirmed'))
})

test('verified customers see only their own addresses and orders and can review a delivery once', async (t) => {
  const origin = 'https://store.example.invalid'
  const project = 'https://auth.example.invalid'
  process.env.SITE_URL = origin
  process.env.NEXT_PUBLIC_SUPABASE_URL = project + '/rest/v1/'
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'test-public'
  const { POST } = await import('../app/api/[action]/route')
  const { embedded } = await import('../lib/db')
  const db = await embedded()
  const shared = globalThis as typeof globalThis & {
    kusumaDB?: Promise<typeof db>
  }
  shared.kusumaDB = Promise.resolve(db)
  t.after(() => {
    delete shared.kusumaDB
  })
  const owner = randomUUID(),
    other = randomUUID()
  t.mock.method(
    globalThis,
    'fetch',
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input, init)
      assert.equal(req.url, project + '/auth/v1/user')
      const token = req.headers.get('authorization')
      const id = token === 'Bearer owner' ? owner : other
      return Response.json({
        id,
        email: id + '@example.com',
        email_confirmed_at:
          token === 'Bearer pending' ? null : new Date().toISOString(),
      })
    },
  )
  const post = (action: string, token: string, data: unknown = {}) =>
    POST(
      new Request(origin + '/api/' + action, {
        method: 'POST',
        headers: {
          origin,
          'content-type': 'application/json',
          authorization: 'Bearer ' + token,
        },
        body: JSON.stringify(data),
      }),
      { params: Promise.resolve({ action }) },
    )
  const address = {
    name: 'Person',
    street: 'Test street',
    city: 'Udupi',
    state: 'Karnataka',
    phone: '9000000000',
    pin: '576101',
  }
  const profile = { name: 'Person', addresses: [address] }
  assert.equal((await post('profile', 'pending', profile)).status, 401)
  assert.equal((await post('profile', 'owner', profile)).status, 200)
  const review = { product: 'tulip', rating: 5, body: 'Lovely' }
  assert.equal((await post('review', 'owner', review)).status, 400)
  const orderId = randomUUID()
  await db.query(
    `insert into boutique.orders(id,customer,email,address,gift,whatsapp,quote,code,status,payment)
    values($1,$2,'test@example.com','{}','',false,'{"items":[{"id":"tulip"}]}','','Delivered','Paid')`,
    [orderId, owner],
  )
  const account = await (await post('account', 'owner')).json()
  assert.deepEqual(account.profile, profile)
  assert.equal(account.orders[0].id, orderId)
  const stranger = await (await post('account', 'other')).json()
  assert.deepEqual(stranger.profile.addresses, [])
  assert.deepEqual(stranger.orders, [])
  assert.equal((await post('review', 'other', review)).status, 400)
  assert.equal((await post('review', 'owner', review)).status, 200)
  assert.equal((await post('review', 'owner', review)).status, 400)
})
