'use client'
import { useEffect, useRef, useState } from 'react'
import Portfolio from '@/components/Shop'
import {
  indiaDate,
  scheduledHome,
  testimonialSelection,
  type Store,
} from '@/lib/model'

export default function Preview({
  store,
  initial,
  sampleTexts,
  close,
}: {
  store: Store
  initial: string
  sampleTexts: string[]
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [target, setTarget] = useState(initial)
  const [day, setDay] = useState(() => indiaDate())
  const [category, setCategory] = useState('')
  useEffect(() => {
    const modal = ref.current!
    // Keep the native modal layer free for the full-screen viewer and search.
    modal.show()
    return () => modal.close()
  }, [])
  const pieces = store.products
    .filter((p) => p.images.length)
    .map((p) => ({ ...p, journey: p.journey?.filter((step) => step.image) }))
  const piece = pieces.find((p) => '/product/' + p.id === target)
  const { testimonials, sampleTestimonials } = testimonialSelection(
    store,
    sampleTexts,
  )
  const view = {
    ...scheduledHome(
      {
        ...store,
        diaries: store.diaries?.filter((d) => d.image),
        banners: store.banners?.filter((b) => b.image),
      },
      day,
    ),
    comparisons: store.comparisons?.filter((c) => c.before && c.after),
    categories: store.categories.filter((c) => c.image),
    products: pieces.filter((p) => p.published || p === piece),
    testimonials: testimonials.filter(
      (t) =>
        t.image && Number.isInteger(t.rating) && t.rating > 0 && t.rating <= 5,
    ),
    stitches: store.stitches?.filter((step) => step.image),
  }
  function go(path: string, category = '') {
    setTarget(path)
    setCategory(category)
    ref.current?.scrollTo(0, 0)
  }
  return (
    <dialog
      ref={ref}
      aria-label="Portfolio preview"
      className="admin-preview"
      aria-modal="true"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !document.querySelector('dialog:modal'))
          close()
      }}
    >
      <div className="preview-bar">
        <strong>Private preview</strong>
        <select
          aria-label="Preview page"
          value={target}
          onChange={(e) => go(e.target.value)}
        >
          <option value="/">Homepage</option>
          <option value="/shop">Collection</option>
          {pieces.map((p) => (
            <option key={p.id} value={'/product/' + p.id}>
              {p.name}
              {!p.published ? ' (draft)' : ''}
            </option>
          ))}
        </select>
        {target === '/' &&
          (!!store.banners?.length || store.bloom?.enabled !== false) && (
            <label>
              Preview date (IST){' '}
              <input
                type="date"
                value={day}
                onChange={(e) => setDay(e.target.value)}
              />
            </label>
          )}
        <button className="pill" onClick={close}>
          Back to editor
        </button>
      </div>
      <div
        onClickCapture={(e) => {
          const link = (e.target as Element).closest('a')
          if (!link) return
          e.preventDefault()
          e.stopPropagation()
          const url = new URL(link.href)
          if (url.origin !== location.origin) return
          if (url.hash === '#contact' || url.hash === '#about') {
            if (url.hash === '#about') go('/')
            requestAnimationFrame(() =>
              ref.current?.querySelector(url.hash)?.scrollIntoView(),
            )
          } else go(url.pathname, url.searchParams.get('category') || '')
        }}
      >
        <Portfolio
          key={target + category}
          preview
          initialCategory={category}
          store={view}
          sampleTestimonials={sampleTestimonials}
          page={piece ? 'product' : target === '/shop' ? 'shop' : 'home'}
          id={piece?.id}
        />
      </div>
    </dialog>
  )
}
