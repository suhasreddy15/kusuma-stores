'use client'
import Link from 'next/link'
import Image from 'next/image'
import { useEffect, useState, useRef } from 'react'
import {
  ArrowRight,
  ChevronDown,
  Mail,
  Menu,
  MessageCircle,
  Phone,
  Search,
  Star,
  X,
  Images,
} from 'lucide-react'
import type { Product, Store } from '@/lib/model'
import { useRouter } from 'next/navigation'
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
function Collection({ store: s, close }: { store: Store; close?: () => void }) {
  const [category, select] = useState(''),
    [query, search] = useState(''),
    [sort, setSort] = useState('Featured')
  const inPanel = !!close
  useEffect(() => {
    if (!inPanel)
      select(new URLSearchParams(location.search).get('category') || '')
  }, [inPanel])
  const term = query.toLowerCase().trim()
  const results = s.products
    .filter(
      (p) =>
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
    setSort('Featured')
  }
  return (
    <div className="catalog">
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
      <div className="gallery-summary">
        <span role="status">
          {results.length} {results.length === 1 ? 'piece' : 'pieces'}
          {category ? ' · ' + category : ''}
        </span>
        {(category || query || sort !== 'Featured') && (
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
export default function Portfolio({
  store: s,
  page,
  id,
  sampleTestimonials,
}: {
  store: Store
  page: string
  id?: string
  sampleTestimonials: boolean
}) {
  const { home: h, settings: t, images: a } = s
  const router = useRouter()
  const [panel, open] = useState(''),
    [nav, setNav] = useState(false),
    [photo, show] = useState(0)
  const product = s.products.find((p) => p.id === id)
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
    const refresh = () => {
      if (!document.hidden) router.refresh()
    }
    window.addEventListener('focus', refresh)
    const timer = setInterval(refresh, 60000)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [router])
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
                alt="Pink, white and violet crochet flowers in a woven pot"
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
              <h2>{h.collections}</h2>
              <Image unoptimized width={90} height={120} src={a.sprig} alt="" />
              <div>
                {s.categories.map((c) => (
                  <a
                    key={c.name}
                    href={'/shop?category=' + encodeURIComponent(c.name)}
                  >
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
                ))}
              </div>
              <Image unoptimized width={90} height={120} src={a.sprig} alt="" />
            </section>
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
            <Collection store={s} />
          </section>
        ) : (
          product && (
            <section className="inside">
              <Link href="/shop">← Collection</Link>
              <div className="detail">
                <div>
                  <Image
                    className="main-photo"
                    loading="eager"
                    sizes="(max-width: 760px) 92vw, (max-width: 1400px) 45vw, 630px"
                    width={600}
                    height={600}
                    alt={product.name}
                    src={product.images[photo] || product.images[0]}
                  />
                </div>
                <div className="stack relative">
                  <small>{product.category}</small>
                  <h1>{product.name}</h1>
                  <p className="catalogue-description">{product.description}</p>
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
