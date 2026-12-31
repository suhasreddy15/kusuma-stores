import { z } from 'zod'
import {
  admin,
  limit,
  login,
  logout,
  AuthError,
  RateLimitError,
} from '@/lib/security'
import { BodyTooLarge, readBody, sameOrigin } from '@/lib/request'
import { manage, upload, media } from '@/lib/admin'
import { Problem } from '@/lib/model'
import { database, rawStore } from '@/lib/db'
import { invalidatePortfolio } from '@/lib/portfolio-cache'
type Context = { params: Promise<{ action: string }> }
const json = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      ...(status === 429 ? { 'Retry-After': '600' } : {}),
    },
  })
const protectedActions = new Set([
  'dashboard',
  'save',
  'media',
  'upload',
  'history',
])
export async function POST(req: Request, ctx: Context) {
  try {
    const { action } = await ctx.params
    if (!sameOrigin(req)) return json({ error: 'Invalid origin' }, 403)
    const restricted = protectedActions.has(action)
    if (!restricted && action !== 'login' && action !== 'logout')
      return json({ error: 'Not found' }, 404)
    if (restricted && !(await admin()))
      return json({ error: 'Your session ended. Sign in again.' }, 401)
    if (action === 'upload') {
      await limit(req, action, 100)
      return json(await upload(req))
    }
    if (
      req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !==
      'application/json'
    )
      return json({ error: 'Expected JSON' }, 415)
    const body = JSON.parse(
      (await readBody(req, action === 'save' ? 3000000 : 65536)).toString(
        'utf8',
      ),
    )
    if (action === 'login') {
      try {
        await limit(req, action, 8)
      } catch (error) {
        if (error instanceof RateLimitError) throw error
        // Never skip the login limit or expose database details during an outage.
        console.error('Admin sign-in could not reach the rate limit store.')
        return json(
          {
            error:
              'Admin sign-in is temporarily unavailable. Your password has not been checked.',
          },
          503,
        )
      }
      await login(
        z.object({ password: z.string().max(1024) }).parse(body).password,
      )
    } else if (action === 'logout') await logout()
    else if (restricted) {
      if (action === 'media') return json(await media(body))
      if (action === 'history') {
        const { content } = await rawStore((await database()).query)
        return json(content._history ?? [])
      }
      const result = await manage(action, body)
      if (action === 'save') invalidatePortfolio()
      return json(result)
    }
    return json({ ok: true })
  } catch (e) {
    if (e instanceof z.ZodError) {
      const i = e.issues[0]
      return json({ error: i.path.join(' › ') + ' — ' + i.message }, 400)
    }
    if (e instanceof SyntaxError)
      return json({ error: 'Invalid request.' }, 400)
    if (e instanceof BodyTooLarge) return json({ error: e.message }, 413)
    if (e instanceof AuthError) return json({ error: e.message }, 401)
    if (e instanceof RateLimitError) return json({ error: e.message }, 429)
    if (e instanceof Problem) return json({ error: e.message }, 400)
    console.error(
      'Portfolio request failed',
      e instanceof Error ? e.name : 'unknown',
    )
    return json(
      {
        error:
          'The portfolio could not complete your request. Please try again.',
      },
      500,
    )
  }
}
