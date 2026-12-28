import { readPublic } from '@/lib/db'
import Portfolio from '@/components/Shop'
import seed from '@/data/store.json'
import { notFound } from 'next/navigation'
import { cache } from 'react'
export const dynamic = 'force-dynamic'
const data = cache(readPublic)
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
  const store = { ...result.store }
  let sampleTestimonials = false
  if (path.length) {
    store.testimonials = []
  } else {
    const original = store.testimonials.filter(
      (entry) =>
        !seed.testimonials.some((sample) => sample.text === entry.text),
    )
    if (original.length) {
      store.testimonials = original
    } else {
      sampleTestimonials = true
    }
  }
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
