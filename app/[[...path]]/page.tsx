import { publicPortfolio } from '@/lib/portfolio-cache'
import Portfolio from '@/components/Shop'
import seed from '@/data/store.json'
import { scheduledHome, testimonialSelection } from '@/lib/model'
import { notFound } from 'next/navigation'
import { cache } from 'react'
export const dynamic = 'force-dynamic'
const data = cache(publicPortfolio)
type Props = { params: Promise<{ path?: string[] }> }
export async function generateMetadata({ params }: Props) {
  const { path = [] } = await params
  const { store } = await data()
  const p = store.products.find(
    (p) => path[0] === 'product' && p.id === path[1],
  )
  if (p)
    return {
      title: p.name + ' | Kusuma',
      description: p.description,
      openGraph: { images: [p.images[0]] },
    }
  return {
    title:
      path[0] === 'shop'
        ? 'Crochet collection | Kusuma'
        : 'Kusuma — Bloomed with Love',
  }
}
export default async function Page({ params }: Props) {
  const { path = [] } = await params
  const result = await data()
  if (
    path.length &&
    !(
      (path.length === 1 && path[0] === 'shop') ||
      (path.length === 2 &&
        path[0] === 'product' &&
        result.store.products.some((p) => p.id === path[1]))
    )
  )
    notFound()
  const store = scheduledHome(result.store)
  let sampleTestimonials = false
  if (path.length) {
    store.testimonials = []
    delete store.diaries
    delete store.bloom
    delete store.stitches
    delete store.comparisons
  } else {
    const selected = testimonialSelection(
      store,
      seed.testimonials.map((item) => item.text),
    )
    store.testimonials = selected.testimonials
    sampleTestimonials = selected.sampleTestimonials
  }
  store.products = store.products.map(({ journey, shareText, ...piece }) =>
    path[0] === 'product' && piece.id === path[1]
      ? { ...piece, journey, shareText }
      : piece,
  )
  return (
    <Portfolio
      key={path.join('/')}
      store={store}
      sampleTestimonials={sampleTestimonials}
      page={path[0] || 'home'}
      id={path[1]}
    />
  )
}
