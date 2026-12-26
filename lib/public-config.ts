// Run before Next.js substitutes NEXT_PUBLIC_* variables in browser code.
export function validatePublicConfig(env: NodeJS.ProcessEnv) {
  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith('NEXT_PUBLIC_') || !value) continue
    if (
      /(?:SECRET|PASSWORD|SERVICE_ROLE|PRIVATE_KEY|DATABASE_URL)/i.test(name) ||
      /^\s*(?:sb_secret_|postgres(?:ql)?:\/\/)/i.test(value)
    ) {
      throw Error(
        'A private setting has a NEXT_PUBLIC_ prefix. Move it to server-only configuration.',
      )
    }
  }
  for (const key of [
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  ]) {
    if (!key || /^sb_publishable_[\w-]+$/.test(key)) continue
    // Legacy Supabase anon keys use a JWT. This is a configuration check only.
    const parts = key.split('.')
    try {
      if (
        parts.length === 3 &&
        JSON.parse(Buffer.from(parts[1], 'base64url').toString()).role ===
          'anon'
      )
        continue
    } catch {
      /* Invalid public key. Do not log its contents. */
    }
    throw Error(
      'Use a Supabase publishable key or legacy anon key in the browser.',
    )
  }
  if (env.VERCEL === '1' && env.SITE_URL) {
    const site = URL.canParse(env.SITE_URL) ? new URL(env.SITE_URL) : null
    if (
      !site ||
      site.protocol !== 'https:' ||
      site.origin !== env.SITE_URL.replace(/\/$/, '')
    )
      throw Error('SITE_URL must be the public HTTPS origin on Vercel.')
  }
}
