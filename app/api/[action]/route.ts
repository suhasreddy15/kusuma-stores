import { z } from 'zod'
import {
  admin,
  limit,
  login,
  logout,
  same,
  user,
  AuthError,
  RateLimitError,
} from '@/lib/security'
import { BodyTooLarge, readBody, sameOrigin } from '@/lib/request'
import { manage, upload, media } from '@/lib/admin'
import { database, readStore } from '@/lib/db'
import { calculate, Problem } from '@/lib/model'
import * as schema from '@/lib/schema'
import {
  maintain,
  place,
  paymentStatus,
  verify,
  webhook,
  deliverNotifications,
} from '@/lib/orders'
import { after } from 'next/server'
function deliverAfterResponse() {
  after(async () => {
    await deliverNotifications().catch(() =>
      console.error('Notification processing unavailable'),
    )
  })
}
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
  'moderate',
  'order',
  'refund',
  'resolve',
  'retry',
  'media',
  'upload',
])
const storeActions = new Set([
  'login',
  'logout',
  'track',
  'subscribe',
  'enquiry',
  'account',
  'profile',
  'review',
  'quote',
  'checkout',
  'verify',
  'payment-status',
])
export async function GET(req: Request, ctx: Context) {
  const key = process.env.CRON_SECRET
  if (
    (await ctx.params).action !== 'maintenance' ||
    !key ||
    !same(req.headers.get('authorization') || '', 'Bearer ' + key)
  )
    return json({ error: 'Unauthorized' }, 401)
  try {
    return json(await maintain())
  } catch {
    return json({ error: 'Maintenance failed' }, 500)
  }
}
export async function POST(req: Request, ctx: Context) {
  try {
    const { action } = await ctx.params
    if (
      process.env.CATALOGUE_PREVIEW === '1' &&
      !protectedActions.has(action) &&
      action !== 'login' &&
      action !== 'logout'
    ) {
      return json({ error: 'This catalogue is for preview only.' }, 403)
    }
    if (action === 'webhook') {
      await webhook(
        (await readBody(req, 3000000)).toString('utf8'),
        req.headers.get('x-razorpay-signature') || '',
      )
      deliverAfterResponse()
      return json({ ok: true })
    }
    if (!sameOrigin(req)) return json({ error: 'Invalid origin' }, 403)
    const restricted = protectedActions.has(action)
    if (!restricted && !storeActions.has(action))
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
      const updated = await manage(action, body)
      if (action === 'order' || action === 'refund') deliverAfterResponse()
      return json(updated)
    } else {
      await limit(
        req,
        action,
        action === 'quote'
          ? 240
          : [
                'subscribe',
                'checkout',
                'enquiry',
                'track',
                'payment-status',
              ].includes(action)
            ? 10
            : 60,
      )
      const { query: q } = await database()
      switch (action) {
        case 'track': {
          const { id, email } = z
            .object({ id: z.uuid(), email: schema.email })
            .parse(body)
          const [order] = await q(
            'select status,payment,tracking from boutique.orders where id=$1 and email=$2',
            [id, email],
          )
          if (!order)
            throw new Problem('Check the order number and email address.')
          return json(order)
        }
        case 'subscribe':
          await q(
            'insert into boutique.subscriptions(email) values($1) on conflict do nothing',
            [schema.email.parse(body?.email)],
          )
          break
        case 'enquiry': {
          const e = schema.enquiry.parse(body)
          await q(
            'insert into boutique.enquiries(name,email,body,custom) values($1,$2,$3,$4)',
            [e.name, e.email, e.body, e.custom],
          )
          break
        }
        case 'account': {
          const id = await user(req)
          return json({
            profile: (
              await q(
                'select name,addresses from boutique.profiles where id=$1',
                [id],
              )
            )[0],
            orders: await q(
              'select id,quote,created,status,payment,tracking from boutique.orders where customer=$1 order by created desc',
              [id],
            ),
          })
        }
        case 'profile': {
          const p = schema.profile.parse(body)
          await q(
            'update boutique.profiles set name=$1,addresses=$2::text::jsonb where id=$3',
            [p.name, JSON.stringify(p.addresses), await user(req)],
          )
          break
        }
        case 'review': {
          const id = await user(req),
            r = schema.review.parse(body)
          const rows = await q(
            `insert into boutique.reviews(product,rating,body,customer,name)
select $1,$2,$3,id,name from boutique.profiles where id=$4 and exists(
select 1 from boutique.orders o, jsonb_array_elements(o.quote->'items') it
where customer=$4 and status='Delivered' and payment='Paid' and it->>'id'=$1)
on conflict do nothing returning id`,
            [r.product, r.rating, r.body, id],
          )
          if (!rows.length)
            throw new Problem(
              'One review is allowed for each product delivered to your account.',
            )
          break
        }
        case 'quote': {
          const { lines, code } = schema.quote.parse(body)
          return json(calculate((await readStore(q)).content, lines, code))
        }
        case 'payment-status': {
          const result = await paymentStatus(z.uuidv4().parse(body?.attemptId))
          if (result.state === 'confirmed') deliverAfterResponse()
          return json(result)
        }
        case 'checkout': {
          const result = await place(
            schema.checkout.parse(body),
            req.headers.has('authorization') ? await user(req) : null,
            z.uuidv4().parse(body?.attemptId),
          )
          if (result.state === 'confirmed') deliverAfterResponse()
          return json(result)
        }
        case 'verify': {
          const v = z
            .object({
              id: z.uuid(),
              razorpay_payment_id: z.string().regex(/^pay_[a-zA-Z0-9]+$/),
              razorpay_signature: z.string().max(128),
            })
            .parse(body)
          await verify(v.id, v.razorpay_payment_id, v.razorpay_signature)
          deliverAfterResponse()
          break
        }
        default:
          return json({ error: 'Not found' }, 404)
      }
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
      'Store request failed',
      e instanceof Error ? e.name : 'unknown',
    )
    return json(
      { error: 'The store could not complete your request. Please try again.' },
      500,
    )
  }
}
