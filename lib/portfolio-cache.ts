import { unstable_cache, revalidateTag } from 'next/cache'
import { loadPublished, readPublic } from './db'

// Only cache successful public projections. Admin reads and offline fallbacks
// must stay outside the shared cache.
const tag = 'kusuma-portfolio-v1'
const cached = unstable_cache(loadPublished, [tag], {
  tags: [tag],
  revalidate: 300,
})

export function publicPortfolio() {
  return readPublic(process.env.KUSUMA_WORKER === '1' ? loadPublished : cached)
}

export function invalidatePortfolio() {
  if (process.env.KUSUMA_WORKER !== '1') revalidateTag(tag, { expire: 0 })
}
