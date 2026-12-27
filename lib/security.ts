import {
  createHmac,
  timingSafeEqual,
  createHash,
  randomBytes,
} from 'node:crypto'
import { isIP } from 'node:net'
import { cookies } from 'next/headers'
import { createClient } from '@supabase/supabase-js'
import { Problem } from './model'
import { database } from './db'
import { supabaseUrl } from './supabase-url'
export function sign(value: string, key: string) {
  return createHmac('sha256', key).update(value).digest('hex')
}
function hash(v: string) {
  return createHash('sha256').update(v).digest()
}
export function same(a: string, b: string) {
  return timingSafeEqual(hash(a), hash(b))
}
const secure = process.env.NODE_ENV === 'production'
const cookieName = secure ? '__Host-kusuma-admin' : 'kusuma-admin'
const lifetime = 8 * 3600

// Reuse the existing expiring key store. The prefix separates sessions from
// rate counters. Only the random token goes to the browser, never the digest.
function sessionBucket(token: string | undefined) {
  const key = process.env.ADMIN_PASSWORD
  if (!key || key.length < 16 || !token || !/^[a-f0-9]{64}$/.test(token))
    return null
  return 'admin:' + sign(token, key)
}
export async function admin() {
  const bucket = sessionBucket((await cookies()).get(cookieName)?.value)
  if (!bucket) return false
  const { query } = await database()
  const rows = await query(
    'select 1 from boutique.limits where bucket=$1 and expires>now()',
    [bucket],
  )
  return rows.length === 1
}
export async function login(password: string) {
  const key = process.env.ADMIN_PASSWORD
  if (!key || key.length < 16 || !same(password, key))
    throw new AuthError('Sign-in failed. Check your password.')
  const jar = await cookies()
  const previous = sessionBucket(jar.get(cookieName)?.value)
  const token = randomBytes(32).toString('hex')
  const db = await database()
  await db.transaction(async (q) => {
    if (previous)
      await q('delete from boutique.limits where bucket=$1', [previous])
    await q(
      'insert into boutique.limits(bucket,attempts,expires) values($1,0,now()+make_interval(secs => $2))',
      [sessionBucket(token), lifetime],
    )
  })
  jar.set(cookieName, token, {
    secure,
    httpOnly: true,
    sameSite: 'strict',
    path: '/',
    maxAge: lifetime,
  })
}
export async function logout() {
  const jar = await cookies()
  const bucket = sessionBucket(jar.get(cookieName)?.value)
  if (bucket) {
    const { query } = await database()
    await query('delete from boutique.limits where bucket=$1', [bucket])
  }
  jar.set(cookieName, '', {
    secure,
    httpOnly: true,
    sameSite: 'strict',
    path: '/',
    maxAge: 0,
  })
}
export class AuthError extends Problem {}
export class RateLimitError extends Problem {}
export async function limit(req: Request, action: string, max: number) {
  const address =
    process.env.KUSUMA_WORKER === '1'
      ? req.headers.get('cf-connecting-ip')
      : process.env.VERCEL === '1'
        ? req.headers.get('x-vercel-forwarded-for') ||
          req.headers.get('x-forwarded-for')
        : process.env.TRUST_PROXY === '1'
          ? req.headers.get('x-real-ip')
          : null
  const value = address?.split(',')[0].trim()
  const ip = value && isIP(value) ? value : 'local'
  await limitBucket(ip + ':' + action, max)
}
export async function limitBucket(
  identity: string,
  max: number,
  seconds = 600,
) {
  const { query } = await database()
  const [row] = await query<{ attempts: number }>(
    `insert into boutique.limits as l values($1,1,now()+make_interval(secs => $2))
on conflict(bucket) do update set attempts=case when l.expires<now() then 1 else l.attempts+1 end,
expires=case when l.expires<now() then excluded.expires else l.expires end returning attempts`,
    [hash(identity).toString('hex'), seconds],
  )
  if (row.attempts > max)
    throw new RateLimitError(
      'Too many requests. Please try again in 10 minutes.',
    )
}
export async function user(req: Request) {
  const token = req.headers
    .get('authorization')
    ?.match(/^Bearer (\S{1,8192})$/i)?.[1]
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!token || !supabaseUrl || !key)
    throw new AuthError('Please sign in to continue.')
  const {
    data: { user },
  } = await createClient(supabaseUrl, key, {
    auth: { persistSession: false },
  }).auth.getUser(token)
  if (!user?.email || !user.email_confirmed_at)
    throw new AuthError('Please verify your email and sign in again.')
  const { query } = await database()
  await query(
    'insert into boutique.profiles(id,email,name) values($1,$2,$3) on conflict(id) do update set email=excluded.email',
    [user.id, user.email, user.email.split('@')[0]],
  )
  return user.id
}
