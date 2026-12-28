import { databaseUrl, openPostgres } from './postgres'
import type { PGlite } from '@electric-sql/pglite'
import { mkdir, readFile } from 'node:fs/promises'
import seed from '@/data/store.json'
import type { Review, Store } from './model'
export type Query = <T = Record<string, unknown>>(
  text: string,
  values?: unknown[],
) => Promise<T[]>
type Database = {
  query: Query
  transaction: <T>(fn: (q: Query) => Promise<T>) => Promise<T>
}
const globalDB = globalThis as typeof globalThis & {
  kusumaDB?: Promise<Database>
}
export function local() {
  return (
    !databaseUrl() &&
    !process.env.SUPABASE_DB_PASSWORD &&
    process.env.LOCAL_DATABASE === '1' &&
    process.env.NODE_ENV !== 'production'
  )
}
export async function embedded(path?: string): Promise<Database> {
  const { PGlite } = await import('@electric-sql/pglite')
  const db = new PGlite(path)
  const wrap =
    (conn: Pick<PGlite, 'query'>): Query =>
    async <T>(text: string, values: unknown[] = []) =>
      (await conn.query<T>(text, values)).rows
  const query = wrap(db)
  if (!(await query("select to_regclass('boutique.store') as name"))[0].name) {
    await db.exec(
      await readFile(
        process.cwd() + '/supabase/migrations/001_store.sql',
        'utf8',
      ),
    )
    await query('insert into boutique.store(id,content) values(1,$1)', [
      JSON.stringify(seed),
    ])
  }
  await db.exec(
    await readFile(
      process.cwd() + '/supabase/migrations/003_phone.sql',
      'utf8',
    ),
  )
  return { query, transaction: (fn) => db.transaction((tx) => fn(wrap(tx))) }
}
async function connect(): Promise<Database & { close?: () => Promise<void> }> {
  if (local()) {
    await mkdir('.local', { recursive: true })
    return embedded('./.local/postgres')
  }
  const connectionString = databaseUrl()
  if (!connectionString) throw Error('DATABASE_URL is required')
  const sql = openPostgres(connectionString)
  const wrap =
    (conn: Pick<typeof sql, 'unsafe'>): Query =>
    async <T>(text: string, params: unknown[] = []) =>
      (await conn.unsafe(text, params as never[])) as unknown as T[]
  return {
    query: wrap(sql),
    close: () => sql.end({ timeout: 2 }),
    transaction: <T>(fn: (q: Query) => Promise<T>) =>
      sql.begin((tx) => fn(wrap(tx))) as Promise<T>,
  }
}
// Worker sockets must never be reused by a different request. Keep each
// transaction on one connection and release it before returning.
async function withConnection<T>(run: (db: Database) => Promise<T>) {
  const db = await connect()
  try {
    return await run(db)
  } finally {
    await db.close?.()
  }
}
const workerDb: Database = {
  query: <T>(text: string, params?: unknown[]) =>
    withConnection((db) => db.query<T>(text, params)),
  transaction: <T>(fn: (q: Query) => Promise<T>) =>
    withConnection((db) => db.transaction(fn)),
}
export function database() {
  if (process.env.KUSUMA_WORKER === '1') return Promise.resolve(workerDb)
  return (globalDB.kusumaDB ??= connect().catch((e) => {
    delete globalDB.kusumaDB
    throw e
  }))
}
export async function readStore(q: Query, lock = false) {
  const [result] = await q<{ version: number; content: Store }>(
    'select * from boutique.store where id=1' + (lock ? ' for update' : ''),
  )
  if (!result) throw Error('Store needs initial seed')
  const settings = result.content.settings
  const useSeedContacts =
    !Object.hasOwn(settings, 'phone') ||
    !(settings.email || settings.phone || settings.whatsapp)
  return {
    ...result,
    content: {
      ...result.content,
      settings: {
        ...settings,
        email: settings.email || (useSeedContacts ? seed.settings.email : ''),
        phone: settings.phone || (useSeedContacts ? seed.settings.phone : ''),
        whatsapp:
          settings.whatsapp || (useSeedContacts ? seed.settings.whatsapp : ''),
      },
    },
  }
}
export async function writeStore(q: Query, store: Store) {
  await q(
    'update boutique.store set content=$1::text::jsonb,version=version+1 where id=1',
    [JSON.stringify(store)],
  )
}
export async function readPublic({ includeReviews = true } = {}) {
  let content: Store = seed,
    reviews: Review[] = [],
    offline = false
  try {
    const { query } = await database()
    content = (await readStore(query)).content
    if (includeReviews) {
      try {
        reviews = await query<Review>(
          'select id,product,name,rating,body,reply,approved from boutique.reviews where approved order by created desc',
        )
      } catch {
        console.error(
          'Could not load customer reviews. Check the reviews migration.',
        )
      }
    }
  } catch (error) {
    offline = true
    console.error(
      'Read-only storefront. Check the PostgreSQL connection, migrations and seed.',
      databaseUrl() || local()
        ? ((error as { code?: string })?.code ?? 'Database unavailable')
        : 'Missing DATABASE_URL',
    )
  }
  const { coupons, products, ...rest } = content
  return {
    reviews,
    store: { ...rest, products: products.filter((p) => p.published) },
    offline,
    payments: !offline && canPay(),
    testMode: testMode(),
    notifications: !offline && canNotify(),
  }
}
export function testMode() {
  return process.env.RAZORPAY_KEY_ID?.startsWith('rzp_test_') ?? false
}
export function webhookSecret() {
  const value = process.env.RAZORPAY_WEBHOOK_SECRET
  return value?.trim() &&
    value !== process.env.RAZORPAY_KEY_SECRET &&
    !/^https?:\/\//i.test(value.trim())
    ? value
    : undefined
}
// Only the authenticated dashboard receives the setting names.
export function missingCheckoutSettings() {
  const missing: string[] = []
  if (
    !testMode() &&
    (local() || !process.env.RAZORPAY_KEY_ID?.startsWith('rzp_live_'))
  )
    missing.push('RAZORPAY_KEY_ID')
  if (!process.env.RAZORPAY_KEY_SECRET?.trim())
    missing.push('RAZORPAY_KEY_SECRET')
  if (!webhookSecret()) missing.push('RAZORPAY_WEBHOOK_SECRET')
  if (!local()) {
    if (!databaseUrl()) missing.push('PostgreSQL connection')
    if (!process.env.CRON_SECRET?.trim()) missing.push('CRON_SECRET')
  }
  return missing
}
export function canPay() {
  return missingCheckoutSettings().length === 0
}
export function canNotify() {
  return Boolean(
    process.env.WHATSAPP_TOKEN &&
    process.env.WHATSAPP_PHONE_ID &&
    process.env.WHATSAPP_TEMPLATE &&
    process.env.WHATSAPP_VERSION,
  )
}
