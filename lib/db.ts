import { databaseUrl, openPostgres } from './postgres'
import type { PGlite } from '@electric-sql/pglite'
import { mkdir, readFile } from 'node:fs/promises'
import seed from '@/data/store.json'
import { catalog } from './schema'
import type { Store, Revision } from './model'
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
type RecordContent = Store & { _history?: Revision[] }
export async function rawStore(q: Query, lock = false, includeHistory = true) {
  const projection = includeHistory
    ? 'content'
    : "content - '_history' as content"
  const [result] = await q<{ version: number; content: RecordContent }>(
    'select version, ' +
      projection +
      ' from boutique.store where id=1' +
      (lock ? ' for update' : ''),
  )
  if (!result) throw Error('Store needs initial seed')
  return result
}
export async function readStore(q: Query) {
  const result = await rawStore(q, false, false)
  return { version: result.version, content: portfolioFields(result.content) }
}
function portfolioFields(content: Store) {
  const settings = content.settings
  const useSeedContacts =
    !Object.hasOwn(settings, 'phone') ||
    !(settings.email || settings.phone || settings.whatsapp)
  return catalog.parse({
    ...content,
    settings: {
      ...settings,
      email: settings.email || (useSeedContacts ? seed.settings.email : ''),
      phone: settings.phone || (useSeedContacts ? seed.settings.phone : ''),
      whatsapp:
        settings.whatsapp || (useSeedContacts ? seed.settings.whatsapp : ''),
    },
  })
}
export async function writeStore(
  q: Query,
  store: Store,
  current: { version: number; content: RecordContent },
) {
  const previous = current.content
  // Preserve unrelated fields in existing shared records, but never send them to clients.
  const existing = new Map(previous.products.map((p) => [p.id, p]))
  const content = {
    ...previous,
    ...store,
    // Optional fields must also clear when restoring an older version.
    bloom: store.bloom,
    diaries: store.diaries,
    palette: store.palette,
    stitches: store.stitches,
    banners: store.banners,
    comparisons: store.comparisons,
    _history: [
      {
        version: current.version,
        archivedAt: new Date().toISOString(),
        content: portfolioFields(previous),
      },
      ...(previous._history ?? []),
    ].slice(0, 5),
    home: { ...previous.home, ...store.home },
    images: { ...previous.images, ...store.images },
    settings: {
      ...previous.settings,
      ...store.settings,
      shareWhatsApp: store.settings.shareWhatsApp,
      copyLink: store.settings.copyLink,
      rememberCollection: store.settings.rememberCollection,
    },
    products: store.products.map((p) => ({
      ...existing.get(p.id),
      ...p,
      journey: p.journey,
      colours: p.colours,
      shareText: p.shareText,
      making: p.making,
    })),
  }
  await q(
    'update boutique.store set content=$1::text::jsonb,version=version+1 where id=1',
    [JSON.stringify(content)],
  )
}
export async function loadPublished() {
  const { content: store } = await readStore((await database()).query)
  return {
    store: { ...store, products: store.products.filter((p) => p.published) },
  }
}
export async function readPublic(load = loadPublished) {
  try {
    return await load()
  } catch {
    console.error('Portfolio unavailable. Using the bundled collection.')
    const store = catalog.parse(seed)
    return {
      store: { ...store, products: store.products.filter((p) => p.published) },
    }
  }
}
