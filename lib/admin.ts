import {
  database,
  local,
  missingCheckoutSettings,
  readStore,
  testMode,
  writeStore,
  type Query,
} from './db'
import { mkdir, writeFile, readdir, unlink } from 'node:fs/promises'
import { catalog, link } from './schema'
import { Order, Problem } from './model'
import { changeStatus, refund } from './orders'
import { z } from 'zod'
import sharp from 'sharp'
import { createClient } from '@supabase/supabase-js'
import { supabaseUrl as url } from './supabase-url'
import { randomUUID } from 'node:crypto'
import { readBody } from './request'

// Registrations exist in Supabase before the customer's first store visit.
// Join only by user ID. A matching email must never grant access to an order.
export async function customerDirectory(q: Query) {
  if (url && !local()) {
    try {
      const customers = await q(`
        select coalesce(u.id,p.id) as id, coalesce(u.email,p.email) as email,
          coalesce(nullif(p.name,''),split_part(u.email,'@',1),'Customer') as name,
          coalesce(p.addresses,'[]'::jsonb) as addresses,
          coalesce(u.created_at,p.created) as created,
          case when u.id is null then 'Profile only'
               when u.email_confirmed_at is null then 'Awaiting confirmation'
               else 'Email confirmed' end as verification,
          case when u.raw_app_meta_data->>'provider'='google' then 'Google'
               when u.id is not null then 'Email' end as provider
        from auth.users u full join boutique.profiles p on p.id=u.id
        where u.id is null or (u.deleted_at is null and u.email is not null
          and u.is_anonymous is not true)
        order by coalesce(u.created_at,p.created) desc`)
      return { customers, registrationsAvailable: true }
    } catch {
      console.warn(
        'Registration directory unavailable. Showing store profiles only.',
      )
    }
  }
  const customers = await q(`select id,email,name,addresses,created,
    'Profile only' as verification from boutique.profiles order by created desc`)
  return { customers, registrationsAvailable: false }
}
export async function dashboard() {
  const { query: q } = await database()
  const [
    { version, content },
    orders,
    directory,
    reviews,
    enquiries,
    subscriptions,
    failed,
  ] = await Promise.all([
    readStore(q),
    q<Order>('select * from boutique.orders order by created desc'),
    customerDirectory(q),
    q('select * from boutique.reviews order by created desc'),
    q('select * from boutique.enquiries order by created desc'),
    q('select * from boutique.subscriptions order by created desc'),
    q('select * from boutique.outbox where sent is null and attempts>=10'),
  ])
  return {
    localPreview: local(),
    checkout: { missing: missingCheckoutSettings(), testMode: testMode() },
    version,
    content,
    orders,
    ...directory,
    reviews,
    enquiries,
    subscriptions,
    failed,
  }
}
export async function manage(action: string, body: unknown) {
  const db = await database()
  if (action === 'save') {
    const { content, version } = z
      .object({ content: catalog, version: z.int() })
      .parse(body)
    await db.transaction(async (q) => {
      const current = await readStore(q, true)
      if (current.version !== version)
        throw new Problem(
          'Inventory or content changed. Reload and reapply your edits.',
        )
      const pending = await q<Order>(
        "select quote from boutique.orders where status in ('Awaiting payment','Confirmed','Preparing')",
      )
      for (const o of pending)
        for (const item of o.quote.items) {
          if (
            !content.products
              .find((p) => p.id === item.id)
              ?.variants.some((v) => v.name === item.variant)
          )
            throw new Problem(
              'An open order still needs ' +
                item.name +
                ' / ' +
                item.variant +
                '. Unpublish it instead.',
            )
        }
      await writeStore(q, content)
    })
  } else if (action === 'moderate') {
    const { id, reply, approved } = z
      .object({
        id: z.uuid(),
        reply: z.string().max(2000),
        approved: z.boolean(),
      })
      .parse(body)
    await db.query(
      'update boutique.reviews set reply=$1,approved=$2 where id=$3',
      [reply, approved, id],
    )
  } else if (action === 'order') {
    const { id, status, tracking } = z
      .object({ id: z.uuid(), status: z.string(), tracking: link })
      .parse(body)
    await db.transaction((q) => changeStatus(q, id, status, tracking))
  } else if (action === 'refund')
    await refund(z.object({ id: z.uuid() }).parse(body).id)
  else if (action === 'resolve')
    await db.query(
      'update boutique.enquiries set resolved=not resolved where id=$1',
      [z.object({ id: z.uuid() }).parse(body).id],
    )
  else if (action === 'retry')
    await db.query(
      'update boutique.outbox set attempts=0,due=now() where id=$1 and sent is null',
      [z.object({ id: z.uuid() }).parse(body).id],
    )
  else if (action !== 'dashboard') throw new Problem('Unknown operation.')
  return dashboard()
}
export async function prepareImage(req: Request) {
  const type = req.headers.get('content-type') || ''
  if (!/^multipart\/form-data\s*;/i.test(type))
    throw new Problem('Choose an image to upload.')
  const payload = await readBody(req, 4100000)
  const data = await new Response(new Uint8Array(payload), {
    headers: { 'content-type': type },
  })
    .formData()
    .catch(() => null)
  const file = data?.get('image')
  if (
    !(file instanceof File) ||
    !file.size ||
    file.size > 4000000 ||
    data?.getAll('image').length !== 1
  )
    throw new Problem('Choose an image below 4 MB.')
  const img = sharp(Buffer.from(await file.arrayBuffer()), {
    limitInputPixels: 25000000,
  })
  const meta = await img.metadata().catch(() => null)
  const format =
    meta?.format === 'heif' && meta.compression === 'av1'
      ? 'avif'
      : meta?.format
  if (
    !meta ||
    !format ||
    !['png', 'jpeg', 'webp', 'avif'].includes(format) ||
    file.type !== 'image/' + format ||
    (meta.pages ?? 1) > 1
  )
    throw new Problem('Choose a valid PNG, JPEG, AVIF or WebP.')
  const bytes = await img
    .rotate()
    .resize({
      width: 2400,
      height: 2400,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: 90 })
    .toBuffer()
    .catch(() => null)
  if (!bytes || bytes.length > 5242880)
    throw new Problem(
      'Could not convert this image. Try a smaller, undamaged file.',
    )
  return bytes
}
export async function upload(req: Request) {
  const secret =
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  const bytes = await prepareImage(req)
  if (local()) {
    const filename = randomUUID() + '.webp'
    await mkdir('.local/uploads', { recursive: true })
    await writeFile('.local/uploads/' + filename, bytes, { flag: 'wx' })
    return { url: '/media/' + filename }
  }
  if (!url || !secret)
    throw new Problem('Configure Supabase Storage to upload images.')
  const bucket = createClient(url, secret, {
    auth: { persistSession: false },
  }).storage.from('kusuma')
  const { data, error } = await bucket.upload(randomUUID() + '.webp', bytes, {
    contentType: 'image/webp',
  })
  if (error)
    throw new Problem(
      'Storage upload failed. Check the bucket and server credentials.',
    )
  return { url: bucket.getPublicUrl(data.path).data.publicUrl }
}
export async function media(body: unknown) {
  const { remove } = z
    .object({
      remove: z
        .string()
        .regex(/^[a-f0-9-]{36}\.webp$/)
        .optional(),
    })
    .parse(body)
  const secret =
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  const bucket =
    !local() && url && secret
      ? createClient(url, secret, {
          auth: { persistSession: false },
        }).storage.from('kusuma')
      : null
  if (!local() && !bucket)
    throw new Problem('Configure Supabase Storage first.')
  const db = await database()
  if (remove)
    await db.transaction(async (q) => {
      const { content } = await readStore(q, true)
      if (JSON.stringify(content).includes(remove))
        throw new Problem(
          'This image is still in use. Replace or remove it first.',
        )
      if (bucket) {
        const result = await bucket.remove([remove])
        if (result.error) throw new Problem('Could not remove the image.')
      } else await unlink('.local/uploads/' + remove)
    })
  let names: string[] = []
  if (bucket) {
    for (let offset = 0; ; offset += 100) {
      const result = await bucket.list('', { limit: 100, offset })
      if (result.error) throw new Problem('Could not load the media library.')
      names.push(...result.data.map((x) => x.name))
      if (result.data.length < 100) break
    }
  } else names = await readdir('.local/uploads').catch(() => [] as string[])
  const content = JSON.stringify((await readStore(db.query)).content)
  return names
    .filter((n) => /^[a-f0-9-]{36}\.webp$/.test(n))
    .map((name) => ({
      name,
      used: content.includes(name),
      src: bucket ? bucket.getPublicUrl(name).data.publicUrl : '/media/' + name,
    }))
}
