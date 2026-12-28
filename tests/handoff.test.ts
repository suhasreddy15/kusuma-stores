import assert from 'node:assert/strict'
import test from 'node:test'
import { X509Certificate } from 'node:crypto'
import { postgresTls } from '../lib/postgres-tls.mjs'
import { projectOrigin } from '../lib/supabase-url'
import { databaseUrl, openPostgres } from '../lib/postgres'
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
