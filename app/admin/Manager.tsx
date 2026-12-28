'use client'
import { useState, useEffect } from 'react'
import { request, message } from '@/lib/client'
import PasswordField from '@/components/PasswordField'
import type { Product, Store } from '@/lib/model'
import {
  ArrowDown,
  ArrowUp,
  ArrowLeft,
  ChevronDown,
  ImagePlus,
  Menu,
  Trash2,
  Upload,
  Images,
  Flower2,
  ChartNoAxesColumn,
} from 'lucide-react'
type Snapshot = { localPreview: boolean; version: number; content: Store }
function mobileNumber(input: string) {
  const digits = input.replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2)
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1)
  return digits
}

type Change = (f: (s: Store) => void) => void
function Field({
  name,
  value,
  update,
  options,
}: {
  name: string
  value: string | number | boolean
  update: (v: string | number | boolean) => void
  options?: string[]
}) {
  const label = name.replace(/([A-Z])/g, ' $1')
  const mandatory = !['email', 'phone', 'whatsapp'].includes(name)
  if (name === 'phone' && typeof value === 'string')
    return (
      <label>
        Phone
        <input
          type="tel"
          autoComplete="tel"
          value={'+91 ' + value.replace(/^91/, '')}
          onChange={(e) => {
            const digits = mobileNumber(e.target.value.replace(/^\+91\s*/, ''))
            update(digits ? '91' + digits : '')
          }}
        />
      </label>
    )
  const type = typeof value === 'number' ? 'number' : 'text'
  if (typeof value === 'boolean')
    return (
      <label className="check">
        <input
          type="checkbox"
          checked={value}
          onChange={(e) => update(e.target.checked)}
        />{' '}
        {label}
      </label>
    )
  return (
    <label>
      {label}
      {options ? (
        <select
          required={mandatory}
          value={value}
          onChange={(e) => update(e.target.value)}
        >
          {options.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      ) : [
          'story',
          'description',
          'text',
          'thanks',
          'intro',
          'headline',
        ].includes(name) ? (
        <textarea
          required={mandatory}
          value={value}
          onChange={(e) => update(e.target.value)}
        />
      ) : (
        <input
          required={mandatory}
          type={type}
          min="0"
          value={value}
          onChange={(e) =>
            update(
              typeof value === 'number'
                ? Number(e.target.value)
                : e.target.value,
            )
          }
        />
      )}
    </label>
  )
}
function Fields<T extends object>({
  row,
  on,
  exclude = [],
}: {
  row: T
  on: (v: Partial<T>) => void
  exclude?: string[]
}) {
  return (
    <div className="fields">
      {Object.entries(row)
        .filter(
          ([k, v]) =>
            !exclude.includes(k) &&
            ['string', 'number', 'boolean'].includes(typeof v),
        )
        .map(([k, v]) => (
          <Field
            key={k}
            name={k}
            value={v}
            update={(value) => on({ [k]: value } as Partial<T>)}
          />
        ))}
    </div>
  )
}
function ImageField({
  src,
  update,
  label,
  required = false,
}: {
  src: string
  update: (s: string) => void
  label: string
  required?: boolean
}) {
  const [note, say] = useState('')
  const uploading = note === 'Uploading…'
  return (
    <div className="image-field">
      {src ? (
        <img alt={label} src={src} />
      ) : (
        <span className="empty-image">
          <ImagePlus />
        </span>
      )}
      <span className={required ? 'required-mark' : ''}>{label}</span>
      <label className="upload-button" aria-busy={uploading}>
        <Upload aria-hidden="true" />
        {uploading ? 'Uploading…' : 'Upload'}
        <input
          type="file"
          disabled={uploading}
          aria-label={'Upload ' + label}
          accept="image/png,image/jpeg,image/avif,image/webp"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            if (!file) return
            const data = new FormData()
            data.set('image', file)
            e.target.value = ''
            say('Uploading…')
            try {
              const res = await fetch('/api/upload', {
                method: 'POST',
                body: data,
              })
              const result = await res.json()
              if (!res.ok) throw Error(result.error)
              update(result.url)
              say('Uploaded. Save to publish.')
            } catch (e) {
              say(message(e))
            }
          }}
        />
      </label>
      <output aria-live="polite">{!uploading && note}</output>
    </div>
  )
}
function Controls({
  i,
  count,
  action,
}: {
  i: number
  count: number
  action: (to: number) => void
}) {
  return (
    <div className="row">
      <button aria-label="Move up" disabled={!i} onClick={() => action(i - 1)}>
        <ArrowUp />
      </button>
      <button
        aria-label="Move down"
        disabled={i === count - 1}
        onClick={() => action(i + 1)}
      >
        <ArrowDown />
      </button>
      <button
        aria-label="Delete"
        onClick={() => {
          if (confirm('Remove this entry? Save changes to publish.')) action(-1)
        }}
      >
        <Trash2 />
      </button>
    </div>
  )
}
function move<T>(items: T[], from: number, to: number) {
  const [item] = items.splice(from, 1)
  if (to >= 0) items.splice(to, 0, item)
}
function Products({ s, edit }: { s: Store; edit: Change }) {
  const [selected, pick] = useState(''),
    [search, find] = useState('')
  const i = s.products.findIndex((p) => p.id === selected),
    p = s.products[i]
  const change = (fn: (p: Product) => void) =>
    edit((s) => {
      const target = s.products.find((x) => x.id === selected)
      if (target) fn(target)
    })
  const visible = s.products.filter((x) =>
    x.name.toLowerCase().includes(search.trim().toLowerCase()),
  )
  return (
    <>
      {!p ? (
        <>
          <div className="row product-actions">
            <input
              type="search"
              aria-label="Find a product"
              value={search}
              onChange={(e) => find(e.target.value)}
              placeholder="Find a product"
            />
            <button
              className="pill"
              onClick={() => {
                const id = crypto.randomUUID()
                edit((s) =>
                  s.products.push({
                    id,
                    name: 'New product',
                    description: '',
                    category: s.categories[0]?.name || '',
                    images: [],
                    published: false,
                    featured: false,
                  }),
                )
                pick(id)
              }}
            >
              Add product
            </button>
          </div>
          <div className="product-grid">
            {visible.map((x) => (
              <button key={x.id} onClick={() => pick(x.id)}>
                {x.images[0] ? (
                  <img src={x.images[0]} alt="" loading="lazy" />
                ) : (
                  <span className="empty-image">
                    <ImagePlus />
                  </span>
                )}
                <span>{x.name || 'Untitled product'}</span>
                <span className="product-info">
                  <small data-live={x.published}>
                    {x.published ? 'Published' : 'Draft'}
                  </small>
                  <small>{x.category}</small>
                </span>
              </button>
            ))}
          </div>
          {!visible.length && (
            <p>
              {search
                ? 'No matching products.'
                : 'Add your first product to get started.'}
            </p>
          )}
        </>
      ) : (
        <div className="stack product-editor" key={p.id}>
          <div className="row justify-between">
            <button className="text-link" onClick={() => pick('')}>
              <ArrowLeft />
              All products
            </button>
            <Controls
              i={i}
              count={s.products.length}
              action={(to) => edit((s) => move(s.products, i, to))}
            />
          </div>
          <Fields
            row={p}
            exclude={['category', 'id']}
            on={(v) => change((x) => Object.assign(x, v))}
          />
          <Field
            name="category"
            value={p.category}
            options={s.categories.map((c) => c.name)}
            update={(v) => change((x) => (x.category = String(v)))}
          />
          <h3>Product photos</h3>
          {p.images.map((image, j) => (
            <div key={j} className="row">
              <ImageField
                label="Replace photo"
                src={image}
                update={(url) => change((x) => (x.images[j] = url))}
              />
              <Controls
                i={j}
                count={p.images.length}
                action={(to) => change((x) => move(x.images, j, to))}
              />
            </div>
          ))}
          <ImageField
            label="Add a photo"
            src=""
            required={!p.images.length}
            update={(url) => change((x) => x.images.push(url))}
          />
        </div>
      )}
    </>
  )
}
const templates = {
  categories: { name: '', image: '' },
  testimonials: { name: '', text: '', rating: 5, image: '' },
}
function Collection({
  group,
  s,
  edit,
}: {
  group: keyof typeof templates
  s: Store
  edit: Change
}) {
  type Entry = (typeof templates)[keyof typeof templates]
  return (
    <div className="stack">
      <h2>{group}</h2>
      {s[group].map((row, i) => (
        <section key={i}>
          <Fields
            row={row}
            exclude={['image']}
            on={(v) =>
              edit((store) => {
                if (group === 'categories' && 'name' in v)
                  for (const p of store.products)
                    if (p.category === store.categories[i].name)
                      p.category = v.name || ''
                Object.assign(store[group][i], v)
              })
            }
          />
          {'image' in row && (
            <ImageField
              src={row.image}
              label="Image"
              required={!row.image}
              update={(url) =>
                edit((s) => Object.assign(s[group][i], { image: url }))
              }
            />
          )}
          <Controls
            i={i}
            count={s[group].length}
            action={(to) => edit((s) => move<Entry>(s[group], i, to))}
          />
        </section>
      ))}
      <button
        className="pill"
        onClick={() =>
          edit((s) => (s[group] as Entry[]).push({ ...templates[group] }))
        }
      >
        Add entry
      </button>
    </div>
  )
}
function Overview({ data }: { data: Snapshot }) {
  const { products, categories, testimonials } = data.content
  return (
    <>
      <p>
        {data.localPreview
          ? 'Local preview · Changes stay on this computer.'
          : 'Portfolio connected to PostgreSQL.'}
      </p>
      <div className="metrics">
        {[
          ['Published pieces', products.filter((p) => p.published).length],
          ['Drafts', products.filter((p) => !p.published).length],
          ['Collections', categories.length],
          ['Testimonials', testimonials.length],
        ].map(([label, value]) => (
          <section key={label}>
            {label}
            <h2>{value}</h2>
          </section>
        ))}
      </div>
    </>
  )
}
type Asset = { name: string; src: string; used: boolean }
function Media({ dirty }: { dirty: boolean }) {
  const [items, set] = useState<Asset[]>(),
    [note, say] = useState('')
  async function load(remove?: string) {
    try {
      set(await request<Asset[]>('media', { remove }))
      say('')
    } catch (e) {
      say(message(e))
    }
  }
  useEffect(() => {
    load()
  }, [])
  return (
    <>
      <p>
        Uploaded images appear here. Remove photos from their products or
        replace them on the homepage and save before deleting unused files.
      </p>
      <output>{note}</output>
      {items?.length === 0 && <p>No uploads yet.</p>}
      <div className="fields">
        {items?.map((asset) => (
          <section key={asset.name}>
            <img alt="" src={asset.src} className="h-32 object-contain mb-4" />
            {asset.used ? (
              'In use'
            ) : (
              <button
                disabled={dirty}
                onClick={() => {
                  if (confirm('Permanently delete this unused image?'))
                    load(asset.name)
                }}
              >
                Delete unused file
              </button>
            )}
          </section>
        ))}
      </div>
    </>
  )
}
const groups = [
  {
    label: 'Catalogue',
    icon: Images,
    links: ['Products', 'Collections'],
  },
  {
    label: 'Website',
    icon: Flower2,
    links: ['Homepage', 'Media', 'Testimonials', 'Settings'],
  },
]
function Navigation({
  tab,
  select,
}: {
  tab: string
  select: (v: string) => void
}) {
  const [expanded, toggle] = useState(false)
  const visit = (name: string) => {
    select(name)
    toggle(false)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  return (
    <aside className="admin-nav" aria-label="Portfolio management">
      <button
        className="admin-menu"
        aria-expanded={expanded}
        aria-controls="admin-links"
        onClick={() => toggle(!expanded)}
      >
        <Menu />
        {tab}
        <ChevronDown />
      </button>
      <div id="admin-links" data-expanded={expanded}>
        <button
          data-active={tab === 'Overview'}
          onClick={() => visit('Overview')}
        >
          <ChartNoAxesColumn />
          Overview
        </button>
        {groups.map(({ label, icon: Icon, links }) => (
          <details key={label} open>
            <summary>
              <Icon />
              {label}
              <ChevronDown />
            </summary>
            {links.map((name) => (
              <button
                key={name}
                aria-current={tab === name ? 'page' : undefined}
                data-active={tab === name}
                onClick={() => visit(name)}
              >
                {name}
              </button>
            ))}
          </details>
        ))}
      </div>
    </aside>
  )
}
export default function Manager({ initial }: { initial: Snapshot | null }) {
  const [data, set] = useState(initial),
    [tab, select] = useState('Overview'),
    [dirty, changed] = useState(false),
    [busy, wait] = useState(false),
    [note, say] = useState('')
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  async function run(action: string, body: object) {
    if (
      dirty &&
      action !== 'save' &&
      !confirm('Discard unsaved edits and continue?')
    )
      return
    wait(true)
    say('')
    try {
      if (action === 'login' || action === 'logout') {
        await request(action, body)
        location.replace('/admin')
        return
      }
      set(await request<Snapshot>(action, body))
      changed(false)
      say('Updated successfully.')
    } catch (e) {
      say(message(e))
    } finally {
      wait(false)
    }
  }
  if (!data)
    return (
      <main className="centered px-4">
        <form
          className="stack w-full max-w-sm"
          onSubmit={(e) => {
            e.preventDefault()
            run('login', Object.fromEntries(new FormData(e.currentTarget)))
          }}
        >
          <h1>Kusuma</h1>
          <PasswordField label="Admin password" />
          <button className="pill" disabled={busy}>
            Sign in
          </button>
          <output>{note}</output>
          <a href="/">Back to the portfolio</a>
        </form>
      </main>
    )
  const s = data.content,
    edit: Change = (fn) => {
      set((current) => {
        if (!current) return null
        const content = structuredClone(current.content)
        fn(content)
        return { ...current, content }
      })
      changed(true)
      say('')
    }
  const group = (
    {
      Collections: 'categories',
      Testimonials: 'testimonials',
    } as const
  )[tab as 'Collections' | 'Testimonials']
  return (
    <main className="manager">
      <div className="row manager-header">
        <h1>Kusuma</h1>
        <a href="/" target="_blank">
          View portfolio ↗
        </a>
        <button onClick={() => run('logout', {})}>Sign out</button>
      </div>
      <Navigation tab={tab} select={select} />
      <div className="admin-content">
        <div className="toolbar row">
          <button
            className="pill"
            disabled={!dirty || busy}
            onClick={() => {
              if (s.settings.phone && !/^91\d{10}$/.test(s.settings.phone)) {
                select('Settings')
                say('Enter 10 phone digits after +91 or leave Phone empty.')
                return
              }
              run('save', { version: data.version, content: s })
            }}
          >
            Save changes
          </button>
          <button disabled={busy} onClick={() => run('dashboard', {})}>
            Reload
          </button>
          <output>
            {busy ? 'Working…' : note || (dirty ? 'Unsaved edits' : '')}
          </output>
        </div>
        <fieldset disabled={busy} className="stack" key={tab}>
          {!group && <h2>{tab}</h2>}
          {tab === 'Overview' && <Overview data={data} />}
          {tab === 'Products' && <Products s={s} edit={edit} />}
          {tab === 'Media' && <Media dirty={dirty} />}
          {group && <Collection group={group} s={s} edit={edit} />}
          {tab === 'Homepage' && (
            <>
              <Fields
                row={s.home}
                on={(v) => edit((s) => Object.assign(s.home, v))}
              />
              <h3>Photography and decoration</h3>
              <div className="art-grid">
                {Object.entries(s.images).map(([k, url]) => (
                  <ImageField
                    key={k}
                    label={k}
                    src={url}
                    update={(v) =>
                      edit((s) => (s.images[k as keyof Store['images']] = v))
                    }
                  />
                ))}
              </div>
            </>
          )}
          {tab === 'Settings' && (
            <>
              <p>
                Enter 10 digits for Phone. Include the country code for
                WhatsApp.
              </p>
              <Fields
                row={s.settings}
                on={(v) => edit((s) => Object.assign(s.settings, v))}
              />
            </>
          )}
        </fieldset>
      </div>
    </main>
  )
}
