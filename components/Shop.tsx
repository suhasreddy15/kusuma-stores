'use client'
import Link from 'next/link'
import Image from 'next/image'
import { useEffect, useState, useRef } from 'react'
import {
  ArrowRight,
  ChevronsLeftRight,
  ChevronDown,
  Mail,
  Menu,
  MessageCircle,
  Phone,
  Search,
  Star,
  X,
  Images,
  Expand,
  Copy,
  Check,
  Flower2,
} from 'lucide-react'
import {
  defaultPalette,
  pieceColours,
  makingFields,
  makingKeys,
  type Product,
  type Store,
} from '@/lib/model'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
const PhotoViewer = dynamic(() => import('./PhotoViewer'))

function Comparison({
  pair,
}: {
  pair: NonNullable<Store['comparisons']>[number]
}) {
  const [split, setSplit] = useState(50)
  return (
    <figure>
      <div className="comparison">
        {(['after', 'before'] as const).map((side) => (
          <div
            key={side}
            style={
              side === 'before'
                ? { clipPath: 'inset(0 ' + (100 - split) + '% 0 0)' }
                : undefined
            }
          >
            <Image
              src={pair[side]}
              alt={side + ' — ' + pair.caption}
              fill
              sizes="(max-width: 680px) 92vw, 540px"
            />
            <span>{side}</span>
          </div>
        ))}
        <div className="split-line" style={{ left: split + '%' }}>
          <ChevronsLeftRight />
        </div>
        <input
          type="range"
          min={0}
          max={100}
          aria-label={'Compare before and after — ' + pair.caption}
          aria-valuetext={split + '% before, ' + (100 - split) + '% after'}
          value={split}
          onChange={(e) => setSplit(Number(e.target.value))}
        />
      </div>
      <figcaption>{pair.caption}</figcaption>
    </figure>
  )
}

function MakingDetails({ piece }: { piece: Product }) {
  const entries = makingKeys.filter((k) => piece.making?.[k]?.trim())
  if (!entries.length) return null
  return (
    <section className="making">
      <h2>Making details</h2>
      <dl>
        {entries.map((k) => (
          <div key={k}>
            <dt>{makingFields[k]}</dt>
            <dd>{piece.making?.[k]}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function Stitches({
  steps,
  title = 'Behind the Stitches',
  section = 'stitches',
}: {
  steps: NonNullable<Store['stitches']>
  title?: string
  section?: string
}) {
  const [index, select] = useState<number | null>(null)
  return (
    <section
      className="stitches"
      id={section}
      aria-labelledby={section + '-heading'}
    >
      <h2 className="rule" id={section + '-heading'}>
        {title}
      </h2>
      <div className="stitch-grid">
        {steps.map((step, i) => (
          <figure key={i}>
            <button
              aria-label={
                (section === 'diaries'
                  ? 'Enlarge diary photo '
                  : 'Enlarge step ') +
                (i + 1)
              }
              onClick={() => select(i)}
            >
              <Image
                src={step.image}
                alt={step.caption}
                width={640}
                height={480}
                sizes="(max-width: 620px) 92vw, 30vw"
              />
              <Expand aria-hidden="true" />
            </button>
            <figcaption>
              {section !== 'diaries' ? (
                <span>{String(i + 1).padStart(2, '0')}</span>
              ) : (
                <Flower2 aria-hidden="true" />
              )}
              {step.caption}
            </figcaption>
          </figure>
        ))}
      </div>
      {index !== null && (
        <PhotoViewer
          pictures={steps.map((step) => ({
            src: step.image,
            label: step.caption,
          }))}
          index={index}
          select={select}
          close={() => select(null)}
        />
      )}
    </section>
  )
}
function Stars({ value }: { value: number }) {
  return (
    <span className="stars" aria-label={value + ' out of 5'}>
      {Array.from({ length: value }, (_, i) => (
        <Star key={i} fill="currentColor" />
      ))}
    </span>
  )
}
function Panel({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      aria-label={title}
    >
      <div className="panel">
        <div className="flex justify-between items-center mb-5">
          <h2 className="flex-1">{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
function openWhatsApp(
  event: import('react').MouseEvent<HTMLAnchorElement>,
  phone: string,
) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
  )
    return
  event.preventDefault()
  const encodedPhone = encodeURIComponent(phone)
  const fallback = window.setTimeout(
    () =>
      window.location.assign(
        'https://web.whatsapp.com/send?phone=' + encodedPhone,
      ),
    3000,
  )
  window.addEventListener('blur', () => window.clearTimeout(fallback), {
    once: true,
  })
  window.location.assign('whatsapp://send?phone=' + encodedPhone)
}

function CollectionStrip({
  categories,
  title,
}: {
  categories: Store['categories']
  title: string
}) {
  const track = useRef<HTMLDivElement>(null)
  const sliding = categories.length > 5

  function advance() {
    const row = track.current
    if (!row) return
    const step = row.clientWidth / 5
    const last = Math.round((row.scrollWidth - row.clientWidth) / step)
    const next = Math.round(row.scrollLeft / step) + 1
    row.scrollTo({ left: (next > last ? 0 : next) * step })
  }

  useEffect(() => {
    if (!sliding) return
    const timer = window.setInterval(() => {
      const row = track.current
      if (
        !row ||
        document.hidden ||
        row.closest('.collections')?.matches(':hover, :focus-within') ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        return
      const bounds = row.getBoundingClientRect()
      if (bounds.bottom > 0 && bounds.top < window.innerHeight) advance()
    }, 4500)
    return () => window.clearInterval(timer)
  }, [sliding])

  const links = categories.map((c) => (
    <a key={c.name} href={'/shop?category=' + encodeURIComponent(c.name)}>
      <span>
        <Image
          src={c.image}
          sizes="(max-width: 760px) 15vw, (max-width: 1600px) 10vw, 160px"
          alt=""
          width={220}
          height={220}
        />
      </span>
      {c.name}
    </a>
  ))
  if (!sliding)
    return (
      <>
        <h2>{title}</h2>
        <div>{links}</div>
      </>
    )
  return (
    <>
      <div className="category-title">
        <h2>{title}</h2>
      </div>
      <div className="category-track" ref={track}>
        {links}
      </div>
    </>
  )
}

function Gallery({
  pieces,
  compact = false,
  close,
}: {
  pieces: Product[]
  compact?: boolean
  close?: () => void
}) {
  return (
    <div className={compact ? 'cards compact' : 'cards'}>
      {pieces.map((p) => (
        <article key={p.id}>
          <Link href={'/product/' + p.id} prefetch={false} onClick={close}>
            <div className="product-photo">
              <Image
                sizes={
                  compact
                    ? '(max-width:350px) 92vw, (max-width:1119px) 44vw, 22vw'
                    : '(max-width:350px) 92vw, (max-width:1119px) 44vw, (max-width:1500px) 30vw, 450px'
                }
                width={480}
                height={480}
                src={p.images[0]}
                alt={p.name}
              />
              {p.images.length > 1 && (
                <span aria-label={p.images.length + ' photos'}>
                  <Images aria-hidden="true" />
                  {p.images.length}
                </span>
              )}
            </div>
            <div className="piece-copy">
              <small>{p.category}</small>
              <h3>{p.name}</h3>
              <p>{p.description}</p>
              <span>
                View details <ArrowRight aria-hidden="true" />
              </span>
            </div>
          </Link>
        </article>
      ))}
    </div>
  )
}
const browsingKey = 'kusuma-collection'
function Collection({
  store: s,
  close,
  initialCategory,
}: {
  store: Store
  close?: () => void
  initialCategory?: string
}) {
  const [category, select] = useState(initialCategory ?? ''),
    [query, search] = useState(''),
    [sort, setSort] = useState('Featured')
  const [colour, setColour] = useState('')
  const palette = s.palette ?? defaultPalette
  const used = new Set(s.products.flatMap((p) => pieceColours(p, palette)))
  const choices = palette.filter((c) => used.has(c.id))
  const inPanel = !!close
  const [restoreTop, restore] = useState<number | null>(null)
  useEffect(() => {
    if (inPanel || initialCategory !== undefined) return
    const fromUrl = new URLSearchParams(location.search).get('category') || ''
    select(fromUrl)
    if (s.settings.rememberCollection === false) return
    try {
      const saved = JSON.parse(sessionStorage.getItem(browsingKey) || 'null')
      if (
        !saved ||
        (location.hash !== '#resume' &&
          history.state?.kusumaVisit !== saved.visit)
      )
        return
      if (
        saved.category &&
        !s.categories.some((c) => c.name === saved.category)
      )
        return
      if (palette.some((c) => c.id === saved.colour) && used.has(saved.colour))
        setColour(saved.colour)
      select(saved.category)
      search(saved.query)
      setSort(saved.sort)
      const url = new URL(location.href)
      url.hash = ''
      if (saved.category) url.searchParams.set('category', saved.category)
      else url.searchParams.delete('category')
      history.replaceState(
        { ...history.state, kusumaVisit: saved.visit },
        '',
        url,
      )
      restore(saved.top)
    } catch {
      // Browsing still works when storage is disabled.
    }
  }, [inPanel, initialCategory, s.settings.rememberCollection, s.categories])
  // Apply after the filtered cards are mounted and route focus has settled.
  useEffect(() => {
    if (restoreTop === null) return
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: restoreTop, behavior: 'instant' })
      restore(null)
    })
    return () => cancelAnimationFrame(frame)
  }, [restoreTop])
  function remember(e: React.MouseEvent) {
    if (
      inPanel ||
      initialCategory !== undefined ||
      s.settings.rememberCollection === false ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey
    )
      return
    const link = (e.target as Element).closest('article a')
    if (!link) return
    try {
      const visit = Date.now()
      sessionStorage.setItem(
        browsingKey,
        JSON.stringify({
          visit,
          category,
          colour,
          query,
          sort,
          top: window.scrollY,
        }),
      )
      history.replaceState({ ...history.state, kusumaVisit: visit }, '')
    } catch {
      /* Optional per-tab storage. */
    }
  }
  const term = query.toLowerCase().trim()
  const results = s.products
    .filter(
      (p) =>
        (!colour || pieceColours(p, palette).includes(colour)) &&
        (!category || category === p.category) &&
        [p.name, p.category, p.description]
          .join(' ')
          .toLowerCase()
          .includes(term),
    )
    .sort((x, y) =>
      sort === 'Name'
        ? x.name.localeCompare(y.name)
        : Number(y.featured) - Number(x.featured),
    )
  const reset = () => {
    select('')
    search('')
    setColour('')
    setSort('Featured')
  }
  return (
    <div className="catalog" onClickCapture={remember}>
      <div className="filters">
        <input
          type="search"
          placeholder="Search the collection"
          aria-label="Search collection"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Collection"
          value={category}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">All collections</option>
          {s.categories.map((c) => (
            <option key={c.name}>{c.name}</option>
          ))}
        </select>
        <select
          aria-label="Sort"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option>Featured</option>
          <option>Name</option>
        </select>
      </div>
      {choices.length > 0 && (
        <div
          className="colour-choices"
          role="group"
          aria-label="Explore by colour"
        >
          <strong>Explore by colour</strong>
          <button aria-pressed={!colour} onClick={() => setColour('')}>
            All
          </button>
          {choices.map((c) => (
            <button
              key={c.id}
              aria-pressed={colour === c.id}
              onClick={() => setColour(colour === c.id ? '' : c.id)}
            >
              <span className="yarn-dot" style={{ backgroundColor: c.hex }} />
              {c.name}
            </button>
          ))}
        </div>
      )}
      <div className="gallery-summary">
        <span role="status">
          {results.length} {results.length === 1 ? 'piece' : 'pieces'}
          {category ? ' · ' + category : ''}
        </span>
        {(colour || category || query || sort !== 'Featured') && (
          <button className="text-link" onClick={reset}>
            Clear filters
          </button>
        )}
      </div>
      {results.length ? (
        <Gallery pieces={results} close={close} />
      ) : (
        <p className="text-center py-6">
          No pieces found. Try another collection or search term.
        </p>
      )}
    </div>
  )
}
function SharePiece({
  piece,
  settings,
  preview,
}: {
  piece: Product
  settings: Store['settings']
  preview: boolean
}) {
  const [state, setState] = useState('')
  const canShare = settings.shareWhatsApp !== false && !!settings.whatsapp
  if (!canShare && settings.copyLink === false) return null
  function link() {
    return new URL('/product/' + piece.id, window.location.origin).href
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link())
      setState('Copied')
    } catch {
      setState(link())
    }
  }
  function send() {
    const text = [
      'Hi Kusuma, I am interested in this product.',
      piece.name,
      link(),
      piece.shareText?.trim(),
    ]
      .filter(Boolean)
      .join('\n')
    window.open(
      'https://wa.me/' + settings.whatsapp + '?text=' + encodeURIComponent(text),
      '_blank',
      'noopener,noreferrer',
    )
  }
  return (
    <div className="share-piece">
      {canShare && (
        <button disabled={preview} onClick={send}>
          <MessageCircle /> Enquire on WhatsApp
        </button>
      )}
      {settings.copyLink !== false && (
        <button disabled={preview} onClick={copy}>
          {state === 'Copied' ? <Check /> : <Copy />}
          <span aria-live="polite">
            {state === 'Copied' ? 'Copied' : 'Copy link'}
          </span>
        </button>
      )}
      {state.startsWith('http') && (
        <input
          readOnly
          aria-label="Piece link"
          onFocus={(e) => e.target.select()}
          value={state}
        />
      )}
    </div>
  )
}
export default function Portfolio({
  store: s,
  page,
  id,
  sampleTestimonials,
  preview = false,
  initialCategory,
}: {
  store: Store
  page: string
  id?: string
  sampleTestimonials: boolean
  preview?: boolean
  initialCategory?: string
}) {
  const { home: h, settings: t, images: a } = s
  const router = useRouter()
  const [panel, open] = useState(''),
    [nav, setNav] = useState(false),
    [photo, show] = useState(0),
    [enlarged, enlarge] = useState(false)
  const product = s.products.find((p) => p.id === id)
  const bloom = s.products.find((p) => p.id === s.bloom?.piece)
  const featured = s.products.filter((p) => p.featured)
  const related = product
    ? s.products
        .filter((p) => p.id !== id)
        .sort(
          (x, y) =>
            Number(y.category === product.category) -
            Number(x.category === product.category),
        )
        .slice(0, 4)
    : []
  useEffect(() => {
    if (preview || typeof BroadcastChannel === 'undefined') return
    const channel = new BroadcastChannel('kusuma-published')
    channel.onmessage = () => router.refresh()
    return () => channel.close()
  }, [router, preview])
  const contact = (
    <a href="#contact" onClick={() => setNav(false)}>
      Contact
    </a>
  )
  const links = (
    <>
      <Link href="/">Home</Link>
      <Link href="/shop">Collection</Link>
      <a href="/#about">About</a>
      {contact}
    </>
  )

  return (
    <div className="store">
      <div className="announcement">
        <div>{h.announcement} · Crochet portfolio</div>
      </div>
      <header>
        <Link href="/">
          <Image
            unoptimized
            src={a.logo}
            alt="Kusuma — Bloomed with Love"
            width={286}
            height={92}
            loading="eager"
          />
        </Link>
        <nav className={nav ? 'expanded' : ''}>
          <Link href="/">Home</Link>
          <div className="menu">
            <Link href="/shop">Collection</Link>
            <button
              aria-label="Collection menu"
              onClick={() => open('Collections')}
            >
              <ChevronDown />
            </button>
            <div>
              <Link href="/shop">View all</Link>
              {s.categories.map((c) => (
                <a
                  key={c.name}
                  href={'/shop?category=' + encodeURIComponent(c.name)}
                >
                  {c.name}
                </a>
              ))}
            </div>
          </div>
          <a href="/#about" onClick={() => setNav(false)}>
            About
          </a>
          {contact}
        </nav>
        <div className="tools">
          <button
            aria-label="Search"
            onClick={() => {
              setNav(false)
              open('Search')
            }}
          >
            <Search />
          </button>
          <button
            className="mobile"
            aria-label="Menu"
            onClick={() => setNav(!nav)}
          >
            {nav ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      <main>
        {page === 'home' ? (
          <>
            <section className="hero">
              <Image
                src={a.hero}
                alt=""
                fill
                loading="eager"
                fetchPriority="high"
                quality={90}
                sizes="100vw"
              />
              <div>
                <h1>{h.headline}</h1>
                <h2>{h.subtitle}</h2>
                <p>{h.intro}</p>
                <Link className="pill" href="/shop">
                  View collection <ArrowRight />
                </Link>
              </div>
            </section>
            <section className="collections">
              <Image unoptimized width={90} height={120} src={a.sprig} alt="" />
              <CollectionStrip
                categories={s.categories}
                title={h.collections}
              />
              <Image unoptimized width={90} height={120} src={a.sprig} alt="" />
            </section>
            {bloom && (
              <section className="weekly-bloom" aria-labelledby="bloom-title">
                <Link
                  href={'/product/' + bloom.id}
                  aria-label={'View ' + bloom.name}
                >
                  <Image
                    width={760}
                    height={600}
                    src={bloom.images[0]}
                    alt={bloom.name}
                    sizes="(max-width: 650px) 88vw, 40vw"
                  />
                </Link>
                <div>
                  <h2 id="bloom-title">
                    <Flower2 aria-hidden="true" /> Bloom of the Week
                  </h2>
                  <h3>{bloom.name}</h3>
                  <p className={s.bloom?.story ? undefined : 'bloom-excerpt'}>
                    {s.bloom?.story || bloom.description}
                  </p>
                  <Link href={'/product/' + bloom.id} className="text-link">
                    Explore this piece <ArrowRight />
                  </Link>
                </div>
              </section>
            )}
            {featured.length > 0 && (
              <section className="featured">
                <h2 className="rule">
                  <span>Featured pieces</span>
                </h2>

                <Gallery pieces={featured} compact />
                <Link href="/shop" className="text-link explore">
                  View full collection <ArrowRight />
                </Link>
              </section>
            )}
            {!!s.comparisons?.length && (
              <section className="stitches" aria-labelledby="compare-heading">
                <h2 className="rule" id="compare-heading">
                  Before &amp; After
                </h2>
                <div className="comparisons">
                  {s.comparisons.map((pair, i) => (
                    <Comparison key={i} pair={pair} />
                  ))}
                </div>
              </section>
            )}
            {!!s.stitches?.length && <Stitches steps={s.stitches} />}
            {!!s.diaries?.length && (
              <Stitches
                section="diaries"
                title="Customer Diaries"
                steps={s.diaries}
              />
            )}
            {s.testimonials.length > 0 && (
              <section id="reviews" aria-labelledby="testimonials-heading">
                <h2 id="testimonials-heading" className="rule">
                  {sampleTestimonials ? 'Happy Customers' : h.reviews}
                </h2>
                <div className="praise">
                  {s.testimonials.map((r, i) => (
                    <figure key={i}>
                      <Image
                        unoptimized
                        src={r.image}
                        alt=""
                        width={120}
                        height={120}
                      />
                      <figcaption>
                        “{r.text}”
                        <cite>
                          – {r.name}
                          {sampleTestimonials && <small> · Sample</small>}
                        </cite>
                        <Stars value={r.rating} />
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </section>
            )}
            <section id="about" className="about">
              <Image
                src={a.about}
                alt="A pair of handmade crochet arrangements"
                sizes="(max-width: 760px) 38vw, (max-width: 1600px) 33vw, 540px"
                width={1000}
                height={667}
              />
              <div>
                <h2>{h.about}</h2>

                <p>{h.story}</p>
              </div>
            </section>
          </>
        ) : page === 'shop' ? (
          <section className="inside portfolio-collection">
            <h1 className="rule">{h.collections}</h1>
            <Collection store={s} initialCategory={initialCategory} />
          </section>
        ) : (
          product && (
            <section className="inside">
              <Link
                scroll={preview || t.rememberCollection === false}
                href={
                  preview || t.rememberCollection === false
                    ? '/shop'
                    : '/shop#resume'
                }
              >
                ← Collection
              </Link>
              <div className="detail">
                <div>
                  <button
                    className="show-photo"
                    aria-label="Open full-screen gallery"
                    onClick={() => enlarge(true)}
                  >
                    <Image
                      className="main-photo"
                      loading="eager"
                      sizes="(max-width: 760px) 92vw, (max-width: 1400px) 45vw, 630px"
                      width={600}
                      height={600}
                      alt={product.name}
                      src={product.images[photo] || product.images[0]}
                    />
                    <Expand aria-hidden="true" />
                  </button>
                  {enlarged && (
                    <PhotoViewer
                      pictures={product.images.map((src, i) => ({
                        src,
                        label: product.name + ' · ' + (i + 1),
                      }))}
                      index={product.images[photo] ? photo : 0}
                      select={show}
                      close={() => enlarge(false)}
                    />
                  )}
                </div>
                <div className="stack relative">
                  <small>{product.category}</small>
                  <h1>{product.name}</h1>
                  <p className="catalogue-description">{product.description}</p>
                  <MakingDetails piece={product} />
                  <SharePiece piece={product} settings={t} preview={preview} />
                  {product.images.length > 1 && (
                    <div className="product-views">
                      <small>More views</small>
                      <div>
                        {product.images.map((src, i) => (
                          <button
                            type="button"
                            key={i}
                            onClick={() => show(i)}
                            aria-label={'View image ' + (i + 1)}
                            aria-pressed={photo === i}
                          >
                            <Image src={src} width={112} height={112} alt="" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
              {!!product.journey?.length && (
                <Stitches
                  section="journey"
                  title="Yarn to Bloom"
                  steps={product.journey}
                />
              )}
              {related.length > 0 && (
                <section className="related">
                  <h2 className="rule">More pieces</h2>
                  <Gallery pieces={related} compact />
                </section>
              )}
            </section>
          )
        )}
      </main>
      <footer className="portfolio-footer">
        <Link href="/">
          <Image
            unoptimized
            src={a.foot}
            alt="Kusuma"
            width={362}
            height={184}
          />
        </Link>
        <div>
          <h3>Quick Links</h3>
          {links}
        </div>
        <div id="contact">
          <h3>Contact</h3>
          {t.whatsapp && (
            <a
              className="footer-contact"
              href={'https://wa.me/' + t.whatsapp}
              onClick={(event) => openWhatsApp(event, t.whatsapp)}
              aria-label={'Contact us on WhatsApp at +' + t.whatsapp}
            >
              <MessageCircle aria-hidden="true" /> WhatsApp: +{t.whatsapp}
            </a>
          )}
          {t.email && (
            <a className="footer-contact" href={'mailto:' + t.email}>
              <Mail aria-hidden="true" />
              <span>
                {t.email.endsWith('@gmail.com') ? 'Gmail' : 'Email'}:{' '}
                {t.email.slice(0, t.email.lastIndexOf('@') + 1)}
                <wbr />
                {t.email.slice(t.email.lastIndexOf('@') + 1)}
              </span>
            </a>
          )}
          {t.phone && (
            <a className="footer-contact" href={'tel:+' + t.phone}>
              <Phone aria-hidden="true" /> Phone: +{t.phone}
            </a>
          )}
        </div>
        <p>{h.thanks}</p>
      </footer>
      <div className="copyright">
        © {new Date().getFullYear()} Kusuma. All rights reserved. &nbsp; |
        &nbsp; Handmade with love ♡
      </div>

      {panel && (
        <Panel title={panel} close={() => open('')}>
          {panel === 'Search' ? (
            <Collection store={s} close={() => open('')} />
          ) : (
            <div className="stack">
              <Link href="/shop" onClick={() => open('')}>
                View all
              </Link>{' '}
              {s.categories.map((c) => (
                <a
                  key={c.name}
                  href={'/shop?category=' + encodeURIComponent(c.name)}
                >
                  {c.name}
                </a>
              ))}
            </div>
          )}
        </Panel>
      )}
    </div>
  )
}
