import { z } from 'zod'
import { supabaseUrl } from './supabase-url'
const required = z.string().trim().min(1)
const name = required.max(100),
  text = required.max(4000)
export const email = z.email().max(254).toLowerCase()
const mediaPrefix =
  supabaseUrl && supabaseUrl + '/storage/v1/object/public/kusuma/'
const image = required
  .max(1000)
  .refine(
    (x) =>
      /^\/art\/[\w-]+\.webp$/.test(x) ||
      (process.env.NODE_ENV === 'development' &&
        process.env.LOCAL_DATABASE === '1' &&
        !process.env.DATABASE_URL &&
        !process.env.POSTGRES_URL &&
        !process.env.SUPABASE_DB_URL &&
        !process.env.SUPABASE_DB_PASSWORD &&
        /^\/media\/[a-f0-9-]{36}\.webp$/.test(x)) ||
      (!!mediaPrefix &&
        x.startsWith(mediaPrefix) &&
        /^[\w-]+\.webp$/.test(x.slice(mediaPrefix.length))),
    'Upload an image first',
  )
const id = required.regex(/^[a-z0-9-]{1,64}$/)
const unique = (rows: { name: string }[]) =>
  new Set(rows.map((x) => x.name.toLowerCase())).size === rows.length
const photo = z.object({ image, caption: required.max(240) })
const product = z.object({
  journey: z.array(photo).max(12).optional(),
  colours: z.array(id).max(40).optional(),
  shareText: z.string().trim().max(240).optional(),
  id,
  name,
  description: text,
  category: name,
  published: z.boolean(),
  featured: z.boolean(),
  images: z.array(image).min(1).max(20),
  making: z
    .object({
      yarn: z.string().trim().max(120).optional(),
      hook: z.string().trim().max(80).optional(),
      dimensions: z.string().trim().max(120).optional(),
      time: z.string().trim().max(80).optional(),
    })
    .optional(),
})
export const catalog = z
  .object({
    bloom: z
      .object({
        enabled: z.boolean(),
        piece: id.or(z.literal('')),
        start: z.iso.date(),
        story: z.string().trim().max(600),
      })
      .optional(),
    palette: z
      .array(
        z.object({
          id,
          name: required.max(32),
          hex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
        }),
      )
      .max(40)
      .refine(unique, 'Use different colour names')
      .refine((rows) => new Set(rows.map((c) => c.id)).size === rows.length)
      .optional(),
    diaries: z
      .array(photo.extend({ approved: z.boolean() }))
      .max(12)
      .optional(),
    banners: z
      .array(
        z
          .object({
            image,
            headline: name,
            subtitle: z.string().trim().max(100),
            intro: z.string().trim().max(400),
            start: z.iso.date(),
            end: z.iso.date(),
            enabled: z.boolean(),
          })
          .refine(
            (b) => b.end >= b.start,
            'End date must be on or after the start date',
          ),
      )
      .max(24)
      .optional(),
    comparisons: z
      .array(
        z.object({
          before: image,
          after: image,
          caption: required.max(240),
        }),
      )
      .max(12)
      .optional(),
    home: z.object({
      announcement: name,
      headline: name,
      subtitle: name,
      intro: text,
      collections: name,
      reviews: name,
      about: name,
      story: text,
      thanks: text,
    }),
    images: z.object({
      hero: image,
      about: image,
      logo: image,
      foot: image,
      sprig: image,
    }),
    settings: z.object({
      shareWhatsApp: z.boolean().optional(),
      copyLink: z.boolean().optional(),
      rememberCollection: z.boolean().optional(),
      email: email.or(z.literal('')),
      phone: z
        .string()
        .regex(/^([1-9]\d{8,14})?$/, 'Use country code and digits only')
        .default(''),
      whatsapp: z
        .string()
        .regex(/^([1-9]\d{8,14})?$/, 'Use country code and digits only'),
    }),
    testimonials: z
      .array(z.object({ name, text, image, rating: z.int().min(1).max(5) }))
      .max(30),
    stitches: z.array(photo).max(12).optional(),
    categories: z
      .array(z.object({ name, image }))
      .min(1)
      .max(50)
      .refine(unique, 'Use different category names'),
    products: z
      .array(product)
      .max(2000)
      .refine((arr) => new Set(arr.map((x) => x.id)).size === arr.length),
  })
  .refine(
    (s) =>
      s.products.every((p) => s.categories.some((c) => c.name === p.category)),
    'Assign every product to an existing collection',
  )
