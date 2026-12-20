import { readFile } from 'node:fs/promises'
import type { Query } from '../lib/db'
import { catalog } from '../lib/schema'
import seed from '../data/store.json'

// The caller runs the complete installation and validation in one transaction.
export async function installStore(
  q: Query,
  execute: (sql: string) => Promise<unknown>,
) {
  async function apply(name: string) {
    await execute(
      await readFile('supabase/migrations/' + name + '.sql', 'utf8'),
    )
  }
  await q("select pg_advisory_xact_lock(hashtext('kusuma-initial-setup'))")
  const [state] = await q("select to_regclass('boutique.store') as name")
  if (!state.name) await apply('001_store')
  await apply('002_storage')
  await apply('003_phone')
  await q(
    'insert into boutique.store(id,content) values(1,$1::text::jsonb) on conflict(id) do nothing',
    [JSON.stringify(catalog.parse(seed))],
  )
}
