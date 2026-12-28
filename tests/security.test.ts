import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { prepareImage } from '../lib/admin'
import { validatePublicConfig } from '../lib/public-config'
import { sameOrigin } from '../lib/request'
import { embedded } from '../lib/db'
import { POST } from '../app/api/[action]/route'

const origin = 'https://store.example.invalid'
function send(
  action: string,
  body = '{}',
  type = 'application/json',
  source = origin,
) {
  return POST(
    new Request(origin + '/api/' + action, {
      method: 'POST',
      headers: { origin: source, 'content-type': type },
      body,
    }),
    { params: Promise.resolve({ action }) },
  )
}

test('public build settings allow publishable and legacy anon keys only', () => {
  const config = (value: string) =>
    validatePublicConfig({
      NODE_ENV: 'production',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: value,
    })
  const legacy = (role: string) =>
    'header.' +
    Buffer.from(JSON.stringify({ role })).toString('base64url') +
    '.signature'
  config('sb_publishable_fixture')
  config(legacy('anon'))
  for (const key of [
    'sb_secret_fixture',
    legacy('service_role'),
    randomUUID(),
  ]) {
    assert.throws(
      () => config(key),
      (error: Error) => !error.message.includes(key),
    )
  }
  assert.throws(() =>
    validatePublicConfig({
      NODE_ENV: 'production',
      VERCEL: '1',
      SITE_URL: 'http://store.example.invalid',
    }),
  )
})

test('browser requests require a matching trusted origin, fetch context and host', (t) => {
  const original = process.env
  process.env = { ...original, SITE_URL: origin + '/' }
  t.after(() => {
    process.env = original
  })
  const check = (headers: Record<string, string>) =>
    sameOrigin(new Request(origin, { headers }))
  assert(check({ origin }))
  assert(!check({}))
  assert(!check({ origin, host: 'other.invalid' }))
  assert(!check({ origin, 'sec-fetch-site': 'cross-site' }))
  assert(!check({ origin: 'https://other.invalid' }))
})

test('API rejects oversized bodies and malformed input before database access', async () => {
  assert.equal((await send('login', 'x'.repeat(65537))).status, 413)
  assert.equal((await send('login', '{')).status, 400)
  assert.equal((await send('login', '{}', 'text/plain')).status, 415)
  assert.equal(
    (await send('login', '{}', 'application/json', 'https://other.invalid'))
      .status,
    403,
  )
  assert.equal((await send('unknown')).status, 404)
  for (const action of [
    'checkout',
    'quote',
    'webhook',
    'payment-status',
    'verify',
    'order',
    'refund',
    'track',
    'account',
    'profile',
    'enquiry',
    'review',
    'subscribe',
    'maintenance',
  ]) {
    const res = await send(action)
    assert.equal(res.status, 404, action)
    assert.match(res.headers.get('cache-control') || '', /no-store/)
  }
})

test('image upload verifies actual format, rejects invalid files and strips metadata', async () => {
  const data = await sharp({
    create: { width: 12, height: 12, channels: 3, background: 'white' },
  })
    .withMetadata()
    .png()
    .toBuffer()
  function image(bytes: Uint8Array, type: string) {
    const form = new FormData()
    form.append(
      'image',
      new Blob([new Uint8Array(bytes)], { type }),
      'sample.png',
    )
    return prepareImage(new Request(origin, { method: 'POST', body: form }))
  }
  const output = await sharp(await image(data, 'image/png')).metadata()
  assert.equal(output.format, 'webp')
  assert(!output.exif)
  await assert.rejects(image(data, 'image/jpeg'), /valid PNG/)
  await assert.rejects(
    image(new Uint8Array([1, 2, 3]), 'image/png'),
    /valid PNG/,
  )
  await assert.rejects(image(new Uint8Array(4000001), 'image/png'), /4 MB/)
})

test('rate limiting returns a retry interval and generic responses on infrastructure failure', async (t) => {
  const shared = globalThis as typeof globalThis & {
    kusumaDB?: ReturnType<typeof embedded>
  }
  const db = await embedded()
  shared.kusumaDB = Promise.resolve(db)
  const original = process.env
  process.env = { ...original, SITE_URL: origin }
  t.after(() => {
    delete shared.kusumaDB
    process.env = original
  })
  for (let i = 0; i < 8; i++) assert.equal((await send('login')).status, 400)
  const limited = await send('login')
  assert.equal(limited.status, 429)
  assert.equal(limited.headers.get('retry-after'), '600')
  const privateDetail = randomUUID()
  const unavailable = async (): Promise<never> => {
    throw new Error(privateDetail)
  }
  shared.kusumaDB = Promise.resolve({
    query: unavailable,
    transaction: unavailable,
  })
  const failed = await send('login')
  assert.equal(failed.status, 503)
  assert(!(await failed.text()).includes(privateDetail))
})
