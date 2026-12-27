import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createBuilder } from 'vite'
import { checkAssets } from './check-browser-secrets.mjs'

process.env.KUSUMA_WORKER = '1'
process.env.CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV = 'false'
process.env.WRANGLER_LOG_PATH ??= '.wrangler/build.log'
// vinext rewrites this tracked Next.js file when it discovers the app.
const types = 'next-env.d.ts'
const original = existsSync(types) && readFileSync(types)
try {
  const builder = await createBuilder({})
  await builder.buildApp()
  checkAssets('dist')
} finally {
  if (original) writeFileSync(types, original)
}
