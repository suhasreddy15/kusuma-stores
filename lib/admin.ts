import { database, local, rawStore, readStore, writeStore } from './db'
import { mkdir, writeFile, readdir, unlink } from 'node:fs/promises'
import { catalog } from './schema'
import { Problem } from './model'
import { z } from 'zod'
import { convertImage } from './convert-image'
import { createClient } from '@supabase/supabase-js'
import { supabaseUrl as url } from './supabase-url'
import { randomUUID } from 'node:crypto'
import { readBody } from './request'

export async function dashboard() {
  return {
    localPreview: local(),
    ...(await readStore((await database()).query)),
  }
}
export async function manage(action: string, body: unknown) {
  const db = await database()
  if (action === 'save') {
    const { content, version } = z
      .object({ content: catalog, version: z.int() })
      .parse(body)
    await db.transaction(async (q) => {
      const current = await rawStore(q, true)
      if (current.version !== version)
        throw new Problem(
          'Portfolio content changed. Reload and reapply your edits.',
        )
      await writeStore(q, content, current.content)
    })
  }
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
  return convertImage(file)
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
      const { content } = await rawStore(q, true)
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
  const content = JSON.stringify((await rawStore(db.query)).content)
  return names
    .filter((n) => /^[a-f0-9-]{36}\.webp$/.test(n))
    .map((name) => ({
      name,
      used: content.includes(name),
      src: bucket ? bucket.getPublicUrl(name).data.publicUrl : '/media/' + name,
    }))
}
