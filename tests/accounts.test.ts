import assert from 'node:assert/strict'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import type { Query } from '../lib/db'

test('Supabase setup preserves store edits and keeps both portfolio tables private', async (t) => {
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
    content=jsonb_set(content,'{home,headline}','"Custom headline"')`)
  await setup()
  const store = await db.query(
    "select version,content->'home'->>'headline' as value from boutique.store",
  )
  assert.deepEqual(store.rows, [{ version: 5, value: 'Custom headline' }])
  const tables =
    await db.query(`select count(*)::int as total, bool_and(relrowsecurity) as private
    from pg_class where relnamespace='boutique'::regnamespace and relkind='r'`)
  assert.deepEqual(tables.rows, [{ total: 2, private: true }])
  const bucket = await db.query('select id,public from storage.buckets')
  assert.deepEqual(bucket.rows, [{ id: 'kusuma', public: true }])
})
