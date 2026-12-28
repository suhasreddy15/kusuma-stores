import { createClient } from '@supabase/supabase-js'
import { supabaseUrl } from '../lib/supabase-url'
import { databaseUrl, openPostgres } from '../lib/postgres'
import { catalog } from '../lib/schema'
import { readStore, type Query } from '../lib/db'
import { installStore } from './install-store'

const env = process.env
const setup = process.argv.includes('--setup')
const key =
  env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const secret = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY
const connection = databaseUrl()

function check(ok: unknown, label: string) {
  console.log(ok ? 'PASS' : 'FAIL', label)
  if (!ok) process.exitCode = 1
  return Boolean(ok)
}

async function storageCheck(url: string) {
  if (!check(secret && secret !== key, 'Separate server key configured')) return
  try {
    const storage = createClient(url, secret!, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }).storage
    const { data, error } = await storage.getBucket('kusuma')
    if (
      !check(
        !error && data?.public,
        'Public kusuma Storage bucket accessible to server',
      )
    )
      return
    check(
      data?.allowed_mime_types?.length === 1 &&
        data.allowed_mime_types[0] === 'image/webp' &&
        Number(data.file_size_limit) > 0 &&
        Number(data.file_size_limit) <= 5242880,
      'Catalogue media restricted to WebP up to 5 MiB',
    )
    const files = await storage.from('kusuma').list('', { limit: 1 })
    check(!files.error, 'Server can list product media')
  } catch {
    check(false, 'Storage service reachable')
  }
}

async function dbCheck() {
  if (!connection) {
    check(
      false,
      env.SUPABASE_POOLER_HOST
        ? 'Check SUPABASE_DB_PASSWORD, SUPABASE_POOLER_HOST and the project URL.'
        : 'Missing DATABASE_URL. Copy the transaction pooler URI from Supabase Connect.',
    )
    return
  }
  let sql: ReturnType<typeof openPostgres> | undefined
  try {
    const pg = new URL(connection)
    if (
      pg.hostname.endsWith('.pooler.supabase.com') ||
      pg.hostname.endsWith('.supabase.co')
    ) {
      const ref = new URL(supabaseUrl!).hostname.split('.')[0]
      if (
        !check(
          pg.hostname === 'db.' + ref + '.supabase.co' ||
            (pg.hostname.endsWith('.pooler.supabase.com') &&
              pg.username.endsWith('.' + ref)),
          'PostgreSQL and Storage project references match',
        )
      )
        return
    }
    sql = openPostgres(connection)
    await sql.begin(async (tx) => {
      await tx.unsafe("set local statement_timeout = '15s'")
      if (!setup) await tx.unsafe('set transaction read only')
      const q: Query = async <T>(statement: string, params: unknown[] = []) =>
        (await tx.unsafe(statement, params as never[])) as unknown as T[]
      if (setup)
        await installStore(q, async (source) => tx.unsafe(source).simple())
      const tables = await q<{ name: string; rls: boolean; exposed: boolean }>(`
        select relname as name, relrowsecurity as rls,
          exists(select 1 from pg_roles r where r.rolname in ('anon','authenticated')
            and has_schema_privilege(r.oid,n.oid,'USAGE')
            and has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE')) as exposed
        from pg_class c join pg_namespace n on c.relnamespace=n.oid
        where n.nspname='boutique' and relkind in ('r','p')`)
      const required = ['store', 'limits']
      const missing = required.filter(
        (name) => !tables.some((t) => t.name === name),
      )
      if (
        !check(
          !missing.length,
          missing.length
            ? 'Missing tables: ' + missing.join(', ')
            : 'All store tables installed',
        )
      ) {
        if (setup) throw Error('incomplete')
        return
      }
      if (
        !check(
          tables.every((t) => t.rls && !t.exposed),
          'RLS enabled and portfolio tables private',
        )
      )
        throw Error('access')
      if (!setup) {
        const [access] = await q(`
          select
            (select count(*) from storage.buckets) as buckets,
            (select count(*) from pg_policies where schemaname='storage'
              and tablename in ('objects','buckets') and permissive='PERMISSIVE'
              and roles && array['public','anon','authenticated']::name[]) as client_policies,
            (select bool_and(relrowsecurity) from pg_class where relnamespace='storage'::regnamespace
              and relname in ('objects','buckets')) as storage_rls,
            (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
              where n.nspname='public' and c.relkind in ('r','p','v','m','f')
              and exists(select 1 from pg_roles r where r.rolname in ('anon','authenticated')
                and has_schema_privilege(r.oid,n.oid,'USAGE')
                and has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE'))) as public_relations`)
        check(
          Number(access.buckets) === 1,
          'Only the expected store bucket is configured',
        )
        check(
          access.storage_rls && Number(access.client_policies) === 0,
          'Storage tables have RLS and no direct public or customer policies',
        )
        check(
          Number(access.public_relations) === 0,
          'No additional public-schema tables or views with client grants',
        )
      }
      const { content } = await readStore(q)
      if (
        !check(
          catalog.safeParse(content).success,
          'Stored catalogue passes validation',
        )
      )
        throw Error('catalogue')
      check(
        content.products.some((p) => p.published),
        'Published products available',
      )
      const [perms] =
        await q(`select bool_and(has_table_privilege(c.oid,'SELECT')
        and has_table_privilege(c.oid,'INSERT') and has_table_privilege(c.oid,'UPDATE')
        and has_table_privilege(c.oid,'DELETE')) as ok from pg_class c
        where c.relnamespace='boutique'::regnamespace and c.relname in ('store','limits') and c.relkind='r'`)
      if (!check(perms.ok, 'Server database role has store access'))
        throw Error('access')
    })
    if (setup)
      console.log('Database setup completed. Existing records were preserved.')
  } catch (error) {
    const code = String((error as { code?: string })?.code || '')
    check(
      false,
      'Check the PostgreSQL URI, TLS, migrations and seed.' +
        (/^[A-Z0-9_]{4,42}$/.test(code) ? ' Error ' + code : ''),
    )
  } finally {
    await sql?.end({ timeout: 2 })
  }
}
async function main() {
  if (!supabaseUrl) {
    check(false, 'Set NEXT_PUBLIC_SUPABASE_URL to the HTTPS project origin.')
    return
  }
  check((env.ADMIN_PASSWORD?.length ?? 0) >= 16, 'Admin password configured')
  if (!setup || !process.exitCode) await dbCheck()
  await storageCheck(supabaseUrl)
}
main().catch(() => check(false, 'Supabase checks did not complete.'))
