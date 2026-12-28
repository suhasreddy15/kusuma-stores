import {
  createHmac,
  timingSafeEqual,
  createHash,
  randomBytes,
} from 'node:crypto'
import { isIP } from 'node:net'
import { cookies } from 'next/headers'
import { Problem } from './model'
import { database } from './db'
function sign(value: string, key: string) {
  return createHmac('sha256', key).update(value).digest('hex')
}
function hash(v: string) {
  return createHash('sha256').update(v).digest()
}
function same(a: string, b: string) {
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
    await q('delete from boutique.limits where expires < now()')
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
async function limitBucket(identity: string, max: number, seconds = 600) {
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
