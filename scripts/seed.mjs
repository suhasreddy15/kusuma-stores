import postgres from 'postgres'
import { postgresTls } from '../lib/postgres-tls.mjs'
import fs from 'node:fs/promises'
if (!process.env.DATABASE_URL) throw Error('Set DATABASE_URL')
const sql = postgres(process.env.DATABASE_URL, {
  ssl: postgresTls(new URL(process.env.DATABASE_URL)),
  prepare: false,
})
try {
  const data = JSON.parse(await fs.readFile('data/store.json', 'utf8'))
  const rows = await sql.unsafe(
    'insert into boutique.store(id,content) values (1,$1::text::jsonb) on conflict do nothing returning id',
    [JSON.stringify(data)],
  )
  console.log(
    rows.length ? 'Starter store installed' : 'Existing store preserved',
  )
} finally {
  await sql.end()
}
