import postgres from 'postgres'
import { projectOrigin } from './supabase-url'
import { postgresTls } from './postgres-tls.mjs'

export function databaseUrl(env: NodeJS.ProcessEnv = process.env) {
  const uri = [env.DATABASE_URL, env.POSTGRES_URL, env.SUPABASE_DB_URL]
    .map((value) => value?.trim())
    .find(Boolean)
  if (uri) return uri
  const host = env.SUPABASE_POOLER_HOST?.trim()
  const password = env.SUPABASE_DB_PASSWORD
  if (!host || !password) return undefined
  const origin = projectOrigin(env.NEXT_PUBLIC_SUPABASE_URL)
  const project = origin?.match(/^https:\/\/([a-z0-9]+)\.supabase\.co$/)?.[1]
  if (!project || !/^[a-z0-9-]+\.pooler\.supabase\.com$/.test(host))
    return undefined
  return `postgresql://postgres.${project}:${encodeURIComponent(password)}@${host}:6543/postgres`
}

export function openPostgres(connection: string) {
  const url = new URL(connection)
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname) {
    throw Error('Invalid PostgreSQL URL')
  }
  // These are client options for other ORMs, not PostgreSQL session settings.
  for (const key of [
    'pgbouncer',
    'connection_limit',
    'pool_timeout',
    'schema',
  ]) {
    url.searchParams.delete(key)
  }
  return postgres(url.href, {
    prepare: false,
    // Supavisor transaction pooling needs one query at a time per connection.
    max_pipeline: 1,
    // The catalogue uses built-in scalar and JSONB types only.
    fetch_types: false,
    queue_timeout: 16,
    query_timeout: 25,
    max: 4,
    ssl: postgresTls(url),
    connect_timeout: 15,
    idle_timeout: 20,
  })
}
