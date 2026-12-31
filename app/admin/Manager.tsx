'use client'
import {
  useState,
  useEffect,
  useReducer,
  createContext,
  useContext,
} from 'react'
import dynamic from 'next/dynamic'
import Arrange from './Arrange'
import {
  indiaDate,
  defaultPalette,
  pieceColours,
  weeklyBloom,
} from '@/lib/model'
import { editor, start, type Snapshot, type Change } from './editor'
import { request, message } from '@/lib/client'
import PasswordField from '@/components/PasswordField'
import {
  makingFields,
  makingKeys,
  type Product,
  type Store,
  type Revision,
} from '@/lib/model'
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
const Crop = dynamic(() => import('./Crop'))
const Preview = dynamic(() => import('./Preview'))
const UploadState = createContext((_busy: boolean) => {})
function mobileNumber(input: string) {
  const digits = input.replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2)
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1)
  return digits
}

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
  const label =
    name === 'shareWhatsApp'
      ? 'Enquire on WhatsApp'
      : name.replace(/([A-Z])/g, ' $1')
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
  const setUploading = useContext(UploadState)
  const uploading = note === 'Uploading…'
  const [cropping, crop] = useState(false)
  async function upload(file: File) {
    const data = new FormData()
    data.set('image', file)
    say('Uploading…')
    setUploading(true)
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
    } finally {
      setUploading(false)
    }
  }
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
      <div className="image-actions">
        {src && (
          <button
            type="button"
            className="text-link"
            onClick={() => crop(true)}
          >
            Crop
          </button>
        )}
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
              e.target.value = ''
              await upload(file)
            }}
          />
        </label>
      </div>
      {cropping && (
        <Crop
          src={src}
          label={label}
          cancel={() => crop(false)}
          apply={(file) => {
            crop(false)
            void upload(file)
          }}
        />
      )}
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
function Products({
  s,
  edit,
  selected,
  pick,
}: {
  s: Store
  edit: Change
  selected: string
  pick: (id: string) => void
}) {
  const [search, find] = useState('')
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
              action={(to) =>
                edit((s) => {
                  if (to < 0 && s.bloom?.piece === p.id) {
                    s.bloom.piece = ''
                    s.bloom.story = ''
                  }
                  move(s.products, i, to)
                })
              }
            />
          </div>
          <Fields
            row={p}
            exclude={['category', 'id', 'shareText']}
            on={(v) => change((x) => Object.assign(x, v))}
          />
          <Field
            name="category"
            value={p.category}
            options={s.categories.map((c) => c.name)}
            update={(v) => change((x) => (x.category = String(v)))}
          />
          <h3>Explore by colour</h3>
          <small>
            Choose all matching colours. Defaults use colour words in the piece
            name. Edit swatches under Colours.
          </small>
          <div className="row">
            {(s.palette ?? defaultPalette).map((c) => (
              <label key={c.id} className="check">
                <input
                  type="checkbox"
                  checked={pieceColours(
                    p,
                    s.palette ?? defaultPalette,
                  ).includes(c.id)}
                  onChange={(e) => {
                    const checked = e.target.checked
                    change((x) => {
                      const ids = pieceColours(x, s.palette ?? defaultPalette)
                      x.colours = checked
                        ? [...ids, c.id]
                        : ids.filter((id) => id !== c.id)
                    })
                  }}
                />
                <span className="yarn-dot" style={{ backgroundColor: c.hex }} />
                {c.name}
              </label>
            ))}
          </div>
          <label>
            Optional WhatsApp enquiry note
            <input
              value={p.shareText ?? ''}
              maxLength={240}
              placeholder="Add a note after the product link"
              onChange={(e) => {
                const text = e.target.value
                change((x) => (x.shareText = text))
              }}
            />
          </label>
          <small>
            The greeting, product name and link are added automatically.
            Manage the enquiry button in Settings.
          </small>
          <h3>Making details</h3>
          <small>
            Optional. Include units where appropriate. Blank details stay
            hidden.
          </small>
          <div className="fields">
            {makingKeys.map((k) => (
              <label key={k}>
                {makingFields[k]}
                <input
                  type="text"
                  maxLength={k === 'hook' || k === 'time' ? 80 : 120}
                  value={p.making?.[k] ?? ''}
                  placeholder={
                    {
                      yarn: 'Cotton',
                      hook: '3 mm',
                      dimensions: '18 × 25 cm',
                      time: '4 hours',
                    }[k]
                  }
                  onChange={(e) => {
                    const value = e.target.value
                    change((piece) => {
                      piece.making = { ...piece.making, [k]: value }
                    })
                  }}
                />
              </label>
            ))}
          </div>
          <h3>Yarn to Bloom</h3>
          <StitchesEditor s={s} edit={edit} pieceId={p.id} />
          <h3>Product photos</h3>
          <Arrange
            label="Photo order"
            items={p.images.map((image, i) => ({
              image,
              name: 'Photo ' + (i + 1),
            }))}
            reorder={(from, to) => change((x) => move(x.images, from, to))}
          />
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
          {p.images.length < 20 && (
            <ImageField
              label="Add a photo"
              src=""
              required={!p.images.length}
              update={(url) => change((x) => x.images.push(url))}
            />
          )}
        </div>
      )}
    </>
  )
}
type SectionProps = { s: Store; edit: Change }

function FeaturedEditor({ s, edit }: SectionProps) {
  const items = s.products.filter((p) => p.featured)
  return (
    <>
      <p>
        Mark pieces as featured in Products. Drafts stay hidden on the homepage.
      </p>
      <Arrange
        label="Featured order"
        items={items.map((p) => ({ name: p.name, image: p.images[0] }))}
        reorder={(from, to) =>
          edit((store) => {
            const featured = store.products.filter((p) => p.featured)
            move(featured, from, to)
            let i = 0
            store.products = store.products.map((p) =>
              p.featured ? featured[i++] : p,
            )
          })
        }
      />
      {items.length < 2 && <p>Feature at least two pieces to arrange them.</p>}
    </>
  )
}

function Banners({ s, edit }: SectionProps) {
  const banners = s.banners ?? []
  const today = indiaDate()
  return (
    <>
      <p>
        Both dates are inclusive in India (IST). The first enabled banner
        matching the date wins. Outside these dates your usual homepage appears.
        Preview a future date before saving.
      </p>
      {banners.map((banner, i) => {
        function update(fields: Partial<typeof banner>) {
          edit((store) => Object.assign(store.banners![i], fields))
        }
        return (
          <section className="stack" key={i}>
            <div className="row justify-between">
              <h3>
                Banner {i + 1} ·{' '}
                {!banner.enabled
                  ? 'Disabled'
                  : banner.start > today
                    ? 'Scheduled'
                    : banner.end < today
                      ? 'Ended'
                      : 'In date range'}
              </h3>
              <Controls
                i={i}
                count={banners.length}
                action={(to) => edit((store) => move(store.banners!, i, to))}
              />
            </div>
            <ImageField
              src={banner.image}
              label="Banner photo"
              required
              update={(image) => update({ image })}
            />
            <small>
              Use a wide image with the subject on the right. Blank subtitle and
              introduction use the homepage text.
            </small>
            <div className="fields">
              <label>
                Headline
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={banner.headline}
                  onChange={(e) => update({ headline: e.target.value })}
                />
              </label>
              <label>
                Subtitle
                <input
                  type="text"
                  maxLength={100}
                  value={banner.subtitle}
                  onChange={(e) => update({ subtitle: e.target.value })}
                />
              </label>
              <label>
                Introduction
                <textarea
                  maxLength={400}
                  value={banner.intro}
                  onChange={(e) => update({ intro: e.target.value })}
                />
              </label>
              <label>
                Starts
                <input
                  type="date"
                  required
                  value={banner.start}
                  onChange={(e) => update({ start: e.target.value })}
                />
              </label>
              <label>
                Ends
                <input
                  type="date"
                  min={banner.start}
                  required
                  value={banner.end}
                  onChange={(e) => update({ end: e.target.value })}
                />
              </label>
              <Field
                name="enabled"
                value={banner.enabled}
                update={(v) => update({ enabled: Boolean(v) })}
              />
            </div>
            {banner.end < banner.start && (
              <p role="alert">Choose an end date on or after the start date.</p>
            )}
          </section>
        )
      })}
      {banners.length < 24 && (
        <button
          className="pill"
          onClick={() =>
            edit((store) => {
              ;(store.banners ??= []).push({
                image: '',
                headline: '',
                subtitle: '',
                intro: '',
                start: today,
                end: today,
                enabled: true,
              })
            })
          }
        >
          Add banner
        </button>
      )}
    </>
  )
}

function Comparisons({ s, edit }: SectionProps) {
  const pairs = s.comparisons ?? []
  return (
    <>
      <p>
        Choose matching 4:3 photos for the homepage slider. Remove all pairs to
        hide this gallery.
      </p>
      <Arrange
        label="Comparison order"
        items={pairs.map((pair) => ({ image: pair.after, name: pair.caption }))}
        reorder={(from, to) =>
          edit((store) => move(store.comparisons!, from, to))
        }
      />
      {pairs.map((pair, i) => (
        <section className="stack" key={i}>
          <div className="row justify-between">
            <h3>Pair {i + 1}</h3>
            <Controls
              i={i}
              count={pairs.length}
              action={(to) => edit((store) => move(store.comparisons!, i, to))}
            />
          </div>
          {(['before', 'after'] as const).map((side) => (
            <ImageField
              key={side}
              label={side + ' photo'}
              src={pair[side]}
              required
              update={(url) =>
                edit((store) => {
                  store.comparisons![i][side] = url
                })
              }
            />
          ))}
          <label>
            Caption
            <input
              type="text"
              required
              maxLength={240}
              value={pair.caption}
              onChange={(e) => {
                const value = e.target.value
                edit((store) => {
                  store.comparisons![i].caption = value
                })
              }}
            />
          </label>
        </section>
      ))}
      {pairs.length < 12 && (
        <button
          className="pill"
          onClick={() =>
            edit((store) => {
              ;(store.comparisons ??= []).push({
                before: '',
                after: '',
                caption: '',
              })
            })
          }
        >
          Add comparison
        </button>
      )}
    </>
  )
}
function StitchesEditor({
  s,
  edit,
  pieceId,
  diary = false,
}: SectionProps & { pieceId?: string; diary?: boolean }) {
  type Step = NonNullable<Store['stitches']>[number] & { approved?: boolean }
  const steps: Step[] =
    (diary
      ? s.diaries
      : pieceId
        ? s.products.find((p) => p.id === pieceId)?.journey
        : s.stitches) ?? []
  function modify(change: (items: Step[]) => void) {
    edit((store) => {
      if (diary) {
        change((store.diaries ??= []))
        return
      }
      if (pieceId) {
        const piece = store.products.find((p) => p.id === pieceId)
        if (piece) change((piece.journey ??= []))
      } else change((store.stitches ??= []))
    })
  }
  const photo = diary
    ? 'diary photo'
    : pieceId
      ? 'journey photo'
      : 'process photo'
  return (
    <>
      <p>
        {diary
          ? 'Get permission before uploading. Anyone with the uploaded photo link can open it. Check each entry to show it on the homepage. Use the caption for the story and any approved credit.'
          : pieceId
            ? 'Add the making steps for this piece. Each photo and caption appears on its detail page.'
            : 'Tell the story of a piece from the first stitch to the finished work. Photos appear in this order on the homepage.'}{' '}
        Remove all photos to hide this section.
      </p>
      <Arrange
        label={photo + ' order'}
        items={steps.map((step, i) => ({
          image: step.image,
          name: step.caption || 'Step ' + (i + 1),
        }))}
        reorder={(from, to) => modify((items) => move(items, from, to))}
      />
      {steps.map((step, i) => (
        <section className="stack" key={i}>
          <div className="row justify-between">
            <h3>
              {diary ? 'Entry' : 'Step'} {i + 1}
            </h3>
            <Controls
              i={i}
              count={steps.length}
              action={(to) => modify((items) => move(items, i, to))}
            />
          </div>
          <ImageField
            label={'Replace ' + photo}
            src={step.image}
            update={(url) =>
              modify((items) => {
                items[i].image = url
                if (diary) items[i].approved = false
              })
            }
          />
          {diary && (
            <label className="check">
              <input
                type="checkbox"
                checked={!!step.approved}
                onChange={(e) => {
                  const checked = e.target.checked
                  modify((items) => (items[i].approved = checked))
                }}
              />
              Permission confirmed · Publish this entry
            </label>
          )}
          <label>
            Caption
            <textarea
              required
              maxLength={240}
              value={step.caption}
              onChange={(e) => {
                const caption = e.target.value
                modify((items) => {
                  items[i].caption = caption
                })
              }}
            />
          </label>
        </section>
      ))}
      {steps.length < 12 && (
        <ImageField
          label={'Add ' + photo}
          src=""
          update={(image) =>
            modify((items) =>
              items.push({
                image,
                caption: '',
                ...(diary ? { approved: false } : {}),
              }),
            )
          }
        />
      )}
    </>
  )
}
function BloomEditor({ s, edit }: SectionProps) {
  const today = indiaDate()
  const bloom = s.bloom ?? { enabled: true, piece: '', start: today, story: '' }
  const update = (patch: Partial<typeof bloom>) =>
    edit((x) => {
      x.bloom = { ...bloom, ...patch }
    })
  const current = weeklyBloom(s, today)
  return (
    <>
      <label className="check">
        <input
          type="checkbox"
          checked={bloom.enabled}
          onChange={(e) => update({ enabled: e.target.checked })}
        />
        Show Bloom of the Week
      </label>
      <p>
        Each Monday in India a published featured piece takes the spotlight. If
        none are featured, all published pieces rotate. Choose one below to
        feature it for seven days, then resume rotation.
      </p>
      <strong>
        Today ·{' '}
        {s.products.find((p) => p.id === current?.piece)?.name ?? 'Hidden'}
      </strong>
      <label>
        Seven-day spotlight
        <select
          value={bloom.piece}
          onChange={(e) =>
            update({ piece: e.target.value, story: '', start: today })
          }
        >
          <option value="">Automatic rotation</option>
          {s.products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {!p.published ? ' (draft)' : ''}
            </option>
          ))}
        </select>
      </label>
      {bloom.piece && (
        <>
          <label>
            Start date (IST)
            <input
              type="date"
              value={bloom.start}
              onChange={(e) => update({ start: e.target.value })}
            />
          </label>
          <label>
            Spotlight story
            <textarea
              maxLength={600}
              placeholder="Leave blank to use the piece description"
              value={bloom.story}
              onChange={(e) => update({ story: e.target.value })}
            />
          </label>
        </>
      )}
      <small>
        The first product photo is used. Drafts stay hidden. Check a future week
        in Preview.
      </small>
    </>
  )
}
function PaletteEditor({ s, edit }: SectionProps) {
  const colours = s.palette ?? defaultPalette
  function change(fn: (items: typeof defaultPalette) => void) {
    edit((store) => {
      const palette = (store.palette ??= structuredClone(defaultPalette))
      for (const product of store.products)
        product.colours ??= pieceColours(product, palette)
      fn(palette)
      for (const product of store.products)
        product.colours = product.colours?.filter((id) =>
          palette.some((c) => c.id === id),
        )
    })
  }
  return (
    <>
      <p>
        Assign one or more colours in Products. Only colours used by published
        pieces appear in the collection. Deleting a colour removes it from all
        pieces.
      </p>
      {colours.map((c, i) => (
        <section className="row palette-row" key={c.id}>
          <input
            type="color"
            value={c.hex}
            aria-label={'Swatch ' + (i + 1)}
            onChange={(e) => {
              const hex = e.target.value
              change((items) => (items[i].hex = hex))
            }}
          />
          <input
            aria-label={'Colour name ' + (i + 1)}
            value={c.name}
            maxLength={32}
            onChange={(e) => {
              const name = e.target.value
              change((items) => (items[i].name = name))
            }}
          />
          <Controls
            i={i}
            count={colours.length}
            action={(to) => change((items) => move(items, i, to))}
          />
        </section>
      ))}
      {colours.length < 40 && (
        <button
          className="pill"
          onClick={() => {
            const id = crypto.randomUUID()
            change((items) => items.push({ id, name: '', hex: '#e7bac7' }))
          }}
        >
          Add colour
        </button>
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
      <Arrange
        label={
          group === 'categories' ? 'Collection order' : 'Testimonial order'
        }
        items={s[group]}
        reorder={(from, to) =>
          edit((store) => move<Entry>(store[group], from, to))
        }
      />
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
    links: ['Products', 'Collections', 'Colours', 'Featured pieces'],
  },
  {
    label: 'Website',
    icon: Flower2,
    links: [
      'Homepage',
      'Bloom of the Week',
      'Customer Diaries',
      'Seasonal banners',
      'Before and after',
      'Behind the Stitches',
      'Media',
      'Testimonials',
      'Settings',
    ],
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
export default function Manager({
  initial,
  sampleTexts,
}: {
  initial: Snapshot | null
  sampleTexts: string[]
}) {
  const [state, dispatch] = useReducer(editor, initial, start),
    [tab, select] = useState('Overview'),
    [selected, pick] = useState(''),
    [preview, showPreview] = useState(''),
    [history, versions] = useState<Revision[] | null>(null),
    [pending, wait] = useState(false),
    [uploading, setUploading] = useState(false),
    [note, say] = useState('')
  const busy = pending || uploading
  const dirty = !!state.saved && state.current !== state.saved.content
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
      const snapshot = await request<Snapshot>(action, body)
      dispatch({ type: 'reset', snapshot })
      versions(null)
      if (action === 'save' && typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel('kusuma-published')
        channel.postMessage(snapshot.version)
        channel.close()
      }
      say('Updated successfully.')
    } catch (e) {
      say(message(e))
    } finally {
      wait(false)
    }
  }
  async function loadHistory() {
    if (history) {
      versions(null)
      return
    }
    wait(true)
    try {
      versions(await request<Revision[]>('history'))
    } catch (e) {
      say(message(e))
    } finally {
      wait(false)
    }
  }
  if (!state.saved || !state.current)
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
  const s = state.current,
    data = { ...state.saved, content: s },
    edit: Change = (fn) => {
      const input = document.activeElement
      const field = input?.matches(
        'textarea,input[type=text],input[type=tel],input[type=number]',
      )
        ? input
        : null
      dispatch({ type: 'edit', apply: fn, field, timestamp: Date.now() })
      say('')
    }
  const group = (
    {
      Collections: 'categories',
      Testimonials: 'testimonials',
    } as const
  )[tab as 'Collections' | 'Testimonials']
  return (
    <UploadState.Provider value={setUploading}>
      <main className="manager" inert={!!preview}>
        <div className="row manager-header">
          <h1>Kusuma</h1>
          <a href="/" target="_blank">
            View portfolio ↗
          </a>
          <button disabled={busy} onClick={() => run('logout', {})}>
            Sign out
          </button>
        </div>
        <Navigation
          tab={tab}
          select={(name) => {
            if (!busy) {
              select(name)
              pick('')
            }
          }}
        />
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
            <button
              disabled={busy}
              onClick={() => {
                const piece =
                  tab === 'Products' &&
                  s.products.find((p) => p.id === selected)
                if (piece && !piece.images.length) {
                  say('Add a photo to preview this piece.')
                  return
                }
                showPreview(
                  piece
                    ? '/product/' + piece.id
                    : ['Products', 'Collections', 'Colours'].includes(tab)
                      ? '/shop'
                      : '/',
                )
              }}
            >
              Preview
            </button>
            <button
              disabled={busy || !state.past.length}
              onClick={() => {
                dispatch({ type: 'undo' })
                say('')
              }}
            >
              Undo
            </button>
            <button
              disabled={busy || !state.future.length}
              onClick={() => {
                dispatch({ type: 'redo' })
                say('')
              }}
            >
              Redo
            </button>
            <button
              disabled={busy}
              aria-expanded={!!history}
              onClick={loadHistory}
            >
              History
            </button>
            <button disabled={busy} onClick={() => run('dashboard', {})}>
              Reload
            </button>
            <output>
              {uploading
                ? 'Uploading…'
                : pending
                  ? 'Working…'
                  : note || (dirty ? 'Unsaved edits' : '')}
            </output>
          </div>
          {history && (
            <section className="stack">
              <h2>Previous versions</h2>
              <p>
                Restore a version to the editor, then preview and save to
                publish. Up to five previous saves are kept.
              </p>
              {!history.length && <p>No previous versions yet.</p>}
              {history.map((entry) => (
                <div className="row" key={entry.version}>
                  <strong>Version {entry.version}</strong>
                  <span>
                    Archived {new Date(entry.archivedAt).toLocaleString()}
                  </span>
                  <button
                    disabled={busy}
                    className="text-link"
                    onClick={() => {
                      dispatch({ type: 'restore', content: entry.content })
                      versions(null)
                      pick('')
                      say(
                        'Version ' +
                          entry.version +
                          ' restored to the editor. Save to publish.',
                      )
                    }}
                  >
                    Restore to editor
                  </button>
                </div>
              ))}
            </section>
          )}
          <fieldset disabled={busy} className="stack" key={tab}>
            {!group && <h2>{tab}</h2>}
            {tab === 'Overview' && <Overview data={data} />}
            {tab === 'Products' && (
              <Products s={s} edit={edit} selected={selected} pick={pick} />
            )}
            {tab === 'Colours' && <PaletteEditor s={s} edit={edit} />}
            {tab === 'Bloom of the Week' && <BloomEditor s={s} edit={edit} />}
            {tab === 'Customer Diaries' && (
              <StitchesEditor s={s} edit={edit} diary />
            )}
            {tab === 'Featured pieces' && <FeaturedEditor s={s} edit={edit} />}
            {tab === 'Seasonal banners' && <Banners s={s} edit={edit} />}
            {tab === 'Before and after' && <Comparisons s={s} edit={edit} />}
            {tab === 'Behind the Stitches' && (
              <StitchesEditor s={s} edit={edit} />
            )}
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
                  WhatsApp. Remember collection restores visitors’ filters and
                  position in the same tab after opening a piece.
                </p>
                <Fields
                  row={{
                    ...s.settings,
                    rememberCollection: s.settings.rememberCollection ?? true,
                    shareWhatsApp: s.settings.shareWhatsApp ?? true,
                    copyLink: s.settings.copyLink ?? true,
                  }}
                  on={(v) => edit((s) => Object.assign(s.settings, v))}
                />
              </>
            )}
          </fieldset>
        </div>
      </main>
      {preview && (
        <Preview
          initial={preview}
          store={s}
          sampleTexts={sampleTexts}
          close={() => showPreview('')}
        />
      )}
    </UploadState.Provider>
  )
}
