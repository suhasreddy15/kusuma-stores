import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Trust Supabase's published database CA only on its own PostgreSQL endpoints.
// Other databases keep the driver's normal hostname and CA verification.
/** @param {URL} url */
export function postgresTls(url) {
  if (
    !url.searchParams.has('sslrootcert') &&
    (/^[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) ||
      /^db\.[a-z0-9]+\.supabase\.co$/.test(url.hostname))
  ) {
    return {
      ca: readFileSync(
        join(process.cwd(), 'supabase', 'prod-ca-2021.crt'),
        'utf8',
      ),
      rejectUnauthorized: true,
    }
  }
  return 'verify-full'
}
