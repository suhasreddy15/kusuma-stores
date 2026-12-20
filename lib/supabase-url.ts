// Supabase's client appends its own auth, REST and storage paths.
export function projectOrigin(value: string | undefined) {
  if (!value?.trim()) return undefined
  try {
    const url = new URL(value.trim())
    if (url.username || url.password || url.search || url.hash) return undefined
    if (!/^\/(?:rest\/v1\/?)?$/.test(url.pathname)) return undefined
    if (
      url.protocol !== 'https:' &&
      !(
        url.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      )
    )
      return undefined
    return url.origin
  } catch {
    return undefined
  }
}

export const supabaseUrl = projectOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL)
