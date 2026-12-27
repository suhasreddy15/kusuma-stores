import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import nextEnv from '@next/env'
import { pathToFileURL } from 'node:url'

export function checkAssets(root) {
  nextEnv.loadEnvConfig(process.cwd(), false)
  const privateNames = [
    'ADMIN_PASSWORD',
    'DATABASE_URL',
    'POSTGRES_URL',
    'SUPABASE_DB_URL',
    'SUPABASE_DB_PASSWORD',
    'SUPABASE_SECRET_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
    'RAZORPAY_KEY_SECRET',
    'RAZORPAY_WEBHOOK_SECRET',
    'CRON_SECRET',
    'RESEND_API_KEY',
    'WHATSAPP_TOKEN',
  ]
  const values = privateNames
    .map((name) => process.env[name])
    .filter((value) => value && value.length >= 8)
  const files = readdirSync(root, { recursive: true }).filter((file) =>
    /\.(?:m?js|map|css|json|html)$/.test(file),
  )
  if (!files.length)
    throw Error('Build the project before checking client assets.')
  for (const file of files) {
    const source = readFileSync(join(root, file), 'utf8')
    if (
      values.some((value) => source.includes(value)) ||
      /sb_secret_[\w-]{18,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(source)
    ) {
      throw Error(
        'Potential private credential in browser assets. Stop release and review the build locally.',
      )
    }
  }
  console.log(
    'Checked %d build files against %d configured private values and credential patterns.',
    files.length,
    values.length,
  )
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  checkAssets(join('.next', 'static'))
