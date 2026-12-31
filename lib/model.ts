import type { z } from 'zod'
import type { catalog } from './schema'
export type Store = z.infer<typeof catalog>
export type Product = Store['products'][number]
export type Revision = { version: number; archivedAt: string; content: Store }
export const makingFields = {
  yarn: 'Yarn',
  hook: 'Hook size',
  dimensions: 'Dimensions',
  time: 'Time spent',
} as const
export const makingKeys = Object.keys(
  makingFields,
) as (keyof typeof makingFields)[]
export function testimonialSelection(store: Store, sampleTexts: string[]) {
  const original = store.testimonials.filter(
    (entry) => !sampleTexts.includes(entry.text),
  )
  return original.length
    ? { testimonials: original, sampleTestimonials: false }
    : { testimonials: store.testimonials, sampleTestimonials: true }
}
export class Problem extends Error {}

export function indiaDate(now = Date.now()) {
  return new Date(now + 330 * 60000).toISOString().slice(0, 10)
}

// Resolve on every request, outside the public data cache. Never send the schedule to visitors.
export function scheduledHome(store: Store, day = indiaDate()) {
  const { banners, ...rest } = store
  const base = {
    ...rest,
    diaries: store.diaries?.filter((d) => d.approved),
    bloom: weeklyBloom(store, day),
  }
  const active = banners?.find(
    (b) => b.enabled && b.start <= day && day <= b.end,
  )
  if (!active) return base
  return {
    ...base,
    images: { ...base.images, hero: active.image },
    home: {
      ...base.home,
      headline: active.headline,
      subtitle: active.subtitle || base.home.subtitle,
      intro: active.intro || base.home.intro,
    },
  }
}

export const defaultPalette = [
  { id: 'pink', name: 'Pink', hex: '#f2b8c6' },
  { id: 'blush', name: 'Blush', hex: '#f6d6cd' },
  { id: 'red', name: 'Red', hex: '#b64b5b' },
  { id: 'yellow', name: 'Yellow', hex: '#f4ce6b' },
  { id: 'green', name: 'Green', hex: '#96b697' },
  { id: 'blue', name: 'Blue', hex: '#a2c6e1' },
  { id: 'lavender', name: 'Lavender', hex: '#c0abdc' },
  { id: 'white', name: 'White', hex: '#ffffff' },
  { id: 'cream', name: 'Cream', hex: '#f5ebce' },
]
export function pieceColours(piece: Product, palette: typeof defaultPalette) {
  if (piece.colours) return piece.colours
  const words = piece.name.toLowerCase().split(/[^a-z]+/)
  return palette
    .filter((c) => words.includes(c.name.toLowerCase()))
    .map((c) => c.id)
}

export function weeklyBloom(store: Store, day: string) {
  if (store.bloom?.enabled === false) return
  const pieces = store.products.filter((p) => p.published && p.images.length)
  const selected = store.bloom
  const ms = Date.parse(day)
  if (!Number.isFinite(ms)) return
  if (selected?.piece && pieces.some((p) => p.id === selected.piece)) {
    const elapsed = ms - Date.parse(selected.start)
    if (elapsed >= 0 && elapsed < 7 * 86400000) return selected
  }
  const featured = pieces.filter((p) => p.featured)
  const pool = featured.length ? featured : pieces
  if (!pool.length) return
  const week = Math.floor((ms / 86400000 + 3) / 7)
  const piece = pool[week % pool.length]
  if (piece) return { enabled: true, piece: piece.id, start: day, story: '' }
}
