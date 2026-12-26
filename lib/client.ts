import { createClient } from '@supabase/supabase-js'
import { supabaseUrl } from './supabase-url'
const publicKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
export const auth =
  supabaseUrl && publicKey ? createClient(supabaseUrl, publicKey).auth : null

export async function googleSignInAvailable(signal: AbortSignal) {
  if (!supabaseUrl || !publicKey) return false
  try {
    const response = await fetch(supabaseUrl + '/auth/v1/settings', {
      headers: { apikey: publicKey },
      redirect: 'error',
      signal,
    })
    return response.ok && (await response.json()).external?.google === true
  } catch {
    return false
  }
}
export async function request<T = unknown>(
  action: string,
  body: unknown = {},
  personal = false,
): Promise<T> {
  const token = personal
    ? (await auth?.getSession())?.data.session?.access_token
    : null
  const response = await fetch('/api/' + action, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(body),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result)
    throw Error(
      result?.error ||
        'The store is temporarily unavailable. Please try again.',
    )
  return result
}
export const message = (error: unknown) =>
  error instanceof Error ? error.message : 'Please try again.'
