import test from 'node:test'
import assert from 'node:assert/strict'
import seed from '../data/store.json'
import { catalog } from '../lib/schema'
import { embedded, readStore, readPublic } from '../lib/db'
import { dashboard, manage } from '../lib/admin'

test('portfolio data rejects unsafe images and missing collections', () => {
  assert.deepEqual(catalog.parse(seed), seed)
  const content = structuredClone(seed)
  content.products[0].category = 'unknown'
  assert.equal(catalog.safeParse(content).success, false)
  content.products[0].category = seed.categories[0].name
  content.products[0].images = ['javascript:alert(1)']
  assert.equal(catalog.safeParse(content).success, false)
})

test('portfolio projects legacy records, saves descriptions and excludes drafts', async (t) => {
  const shared = globalThis as typeof globalThis & {
    kusumaDB?: ReturnType<typeof embedded>
  }
  const db = await embedded()
  shared.kusumaDB = Promise.resolve(db)
  t.after(() => {
    delete shared.kusumaDB
  })
  const legacy = {
    ...seed,
    coupons: [{ code: 'legacy' }],
    products: seed.products.map((p) => ({ ...p, variants: [{ price: 1 }] })),
  }
  await db.query('update boutique.store set content=$1 where id=1', [
    JSON.stringify(legacy),
  ])
  const current = await dashboard()
  assert.deepEqual(current.content, seed)
  current.content.products[0].description = 'An edited description'
  current.content.products[1].published = false
  const updated = await manage('save', current)
  assert.equal(updated.version, current.version + 1)
  await assert.rejects(manage('save', current), /changed/)
  const { store } = await readPublic()
  assert.equal(store.products[0].description, 'An edited description')
  assert.ok(!store.products.some((p) => p.id === seed.products[1].id))
  assert.doesNotMatch(JSON.stringify(store), /variants|coupons|price/)
  const [row] = await db.query<{ content: typeof legacy }>(
    'select content from boutique.store where id=1',
  )
  assert.deepEqual(row.content.coupons, legacy.coupons)
  assert.deepEqual(
    row.content.products[0].variants,
    legacy.products[0].variants,
  )
})
test('loads existing stores with blank contact settings from the seed', async () => {
  const db = await embedded()
  const settings: typeof seed.settings = {
    ...seed.settings,
    email: '',
    phone: '',
    whatsapp: '',
  }
  await db.query('update boutique.store set content=$1 where id=1', [
    JSON.stringify({ ...seed, settings }),
  ])
  const loaded = (await readStore(db.query)).content.settings
  assert.equal(loaded.email, seed.settings.email)
  assert.equal(loaded.phone, seed.settings.phone)
  assert.equal(loaded.whatsapp, seed.settings.whatsapp)
})
