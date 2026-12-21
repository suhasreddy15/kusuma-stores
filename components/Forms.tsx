'use client'
import {
  useState,
  useEffect,
  useRef,
  useTransition,
  type FormEvent,
} from 'react'
import { useRouter } from 'next/navigation'
import {
  ChevronDown,
  Gift,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
} from 'lucide-react'
import DeliveryFields, { emptyAddress as empty } from './DeliveryFields'
import OrderTotals from './OrderTotals'
import { auth, message, request } from '@/lib/client'
import {
  Address,
  calculate,
  maxQuantity,
  money,
  Order,
  Profile,
  PublicStore,
  Quote,
} from '@/lib/model'
import Image from 'next/image'
import { useBag } from '@/lib/cart'
import Link from 'next/link'
import { PhoneCheck, Confirmation, type Receipt } from './Checkout'
import PasswordField from './PasswordField'
type Submit = FormEvent<HTMLFormElement>
function data(e: Submit) {
  e.preventDefault()
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<
    string,
    string
  >
}
function useAction() {
  const [busy, set] = useState(false),
    [note, say] = useState('')
  async function run(fn: () => Promise<string | void>) {
    set(true)
    say('')
    try {
      say((await fn()) || '')
    } catch (e) {
      say(message(e))
    } finally {
      set(false)
    }
  }
  return {
    busy,
    run,
    say,
    note: <output aria-live="polite">{busy ? 'One moment…' : note}</output>,
  }
}
export function Newsletter() {
  const { run, busy, note } = useAction()
  return (
    <form
      onSubmit={(e) => {
        const fields = data(e)
        run(async () => {
          await request('subscribe', fields)
          return 'Thank you for subscribing!'
        })
      }}
    >
      <span className="newsletter-star" aria-hidden="true">
        *
      </span>
      <input
        required
        type="email"
        name="email"
        aria-label="Newsletter email"
        placeholder="Enter your email address"
      />
      <button disabled={busy} className="pill">
        Subscribe
      </button>
      {note}
    </form>
  )
}
export function Enquiry({ custom }: { custom: boolean }) {
  const { run, busy, note } = useAction()
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        const fields = data(e),
          form = e.currentTarget
        run(async () => {
          await request('enquiry', { ...fields, custom })
          form.reset()
          return 'Thank you! We’ll reply by email.'
        })
      }}
    >
      <label>
        Full Name
        <input required name="name" autoComplete="name" maxLength={100} />
      </label>
      <label>
        Email
        <input required type="email" name="email" autoComplete="email" />
      </label>
      <label>
        {custom ? 'Bouquet details' : 'Message'}
        <textarea
          required
          name="body"
          maxLength={4000}
          placeholder={
            custom
              ? 'Tell us your flowers, colours, budget and delivery date…'
              : 'How can we help?'
          }
        />
      </label>
      <button className="pill" disabled={busy}>
        Send {custom ? 'request' : 'enquiry'}
      </button>
      {note}
    </form>
  )
}
export function ReviewForm({
  id,
  account,
}: {
  id: string
  account: () => void
}) {
  const { busy, note, run } = useAction()
  return (
    <details>
      <summary>Write a review</summary>
      <form
        className="stack mt-4"
        onSubmit={(e) => {
          const f = data(e)
          run(async () => {
            await request(
              'review',
              { product: id, body: f.body, rating: Number(f.rating) },
              true,
            )
            return 'Thank you. Your review is awaiting approval.'
          })
        }}
      >
        <p>
          <button type="button" onClick={account} className="underline">
            Sign in
          </button>{' '}
          with your purchase account to review a delivered order.
        </p>
        <label>
          Rating
          <select required name="rating">
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {'★'.repeat(n)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Review
          <textarea
            name="body"
            required
            maxLength={1500}
            placeholder="What did you think?"
          />
        </label>
        <button className="pill" disabled={busy}>
          Submit review
        </button>
        {note}
      </form>
    </details>
  )
}
type AccountData = { profile: Profile; orders: Order[] }
function Track() {
  const { run, busy, note } = useAction()
  const [order, set] =
    useState<Pick<Order, 'status' | 'tracking' | 'payment'>>()
  return (
    <details>
      <summary>Track a guest order</summary>
      <form
        className="stack mt-4"
        onSubmit={(e) => {
          const input = data(e)
          run(async () => {
            set(undefined)
            set(
              await request<Pick<Order, 'status' | 'tracking' | 'payment'>>(
                'track',
                input,
              ),
            )
          })
        }}
      >
        <label>
          Order number
          <input name="id" required />
        </label>
        <label>
          Checkout email
          <input name="email" type="email" required />
        </label>
        <button disabled={busy} className="pill">
          Track order
        </button>
        {note}
        {order && (
          <p>
            {order.status} · {order.payment}{' '}
            {order.tracking && (
              <a className="underline" href={order.tracking}>
                Track parcel
              </a>
            )}
          </p>
        )}
      </form>
    </details>
  )
}
export function Account() {
  const [email, setEmail] = useState(''),
    [profile, set] = useState<Profile>({ name: '', addresses: [] }),
    [orders, list] = useState<Order[]>([]),
    [signup, register] = useState(false),
    [ready, loaded] = useState(false)
  const { busy, run, note } = useAction()
  async function load() {
    const { data } = await auth!.getSession()
    if (!data.session) return
    const result = await request<AccountData>('account', {}, true)
    setEmail(data.session.user.email || '')
    set(result.profile)
    list(result.orders)
    loaded(true)
  }
  useEffect(() => {
    if (auth) run(load)
  }, [])
  return (
    <div className="stack">
      <Track />
      {!auth ? (
        <p>Account access requires Supabase configuration.</p>
      ) : ready ? (
        <>
          <p>{email}</p>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              run(async () => {
                await request('profile', profile, true)
                return 'Profile saved.'
              })
            }}
          >
            <label>
              Full Name
              <input
                required
                value={profile.name}
                onChange={(e) => set({ ...profile, name: e.target.value })}
              />
            </label>
            <h3>Saved addresses</h3>
            {profile.addresses.map((addr, i) => (
              <div className="saved-location" key={i}>
                <DeliveryFields
                  value={addr}
                  onChange={(v) =>
                    set({
                      ...profile,
                      addresses: profile.addresses.map((a, j) =>
                        i === j ? v : a,
                      ),
                    })
                  }
                />
                <button
                  type="button"
                  onClick={() =>
                    set({
                      ...profile,
                      addresses: profile.addresses.filter((_, j) => j !== i),
                    })
                  }
                >
                  Remove address
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                set({ ...profile, addresses: [...profile.addresses, empty] })
              }
            >
              + Add address
            </button>
            <button disabled={busy} className="pill">
              Save profile
            </button>
          </form>
          <h2>My orders</h2>
          {!orders.length && <p>You haven’t placed an order yet.</p>}
          {orders.map((o) => (
            <details key={o.id}>
              <summary>
                {new Date(o.created).toLocaleDateString('en-IN')} ·{' '}
                {money(o.quote.total)} · {o.status}
              </summary>
              <p>
                Order {o.id} · {o.payment}
              </p>
              {o.quote.items.map((it, i) => (
                <p key={i}>
                  {it.quantity} × {it.name} ({it.variant})
                </p>
              ))}
              {o.tracking && (
                <a className="underline" href={o.tracking}>
                  Track delivery
                </a>
              )}
            </details>
          ))}
          <button
            onClick={() =>
              run(async () => {
                await auth!.signOut()
                loaded(false)
                setEmail('')
                list([])
                set({ name: '', addresses: [] })
              })
            }
          >
            Sign out
          </button>
        </>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            const { email, password } = data(e)
            run(async () => {
              const result = signup
                ? await auth!.signUp({
                    email,
                    password,
                    options: { emailRedirectTo: location.origin + '/?account' },
                  })
                : await auth!.signInWithPassword({ email, password })
              if (result.error) throw result.error
              if (!result.data.session)
                return 'Check your inbox to confirm your email.'
              await load()
            })
          }}
        >
          <label>
            Email
            <input type="email" required name="email" autoComplete="email" />
          </label>
          <PasswordField
            key={signup ? 'signup' : 'login'}
            newPassword={signup}
            minLength={8}
          />
          <button className="pill" disabled={busy}>
            {signup ? 'Create account' : 'Sign in'}
          </button>
          <button type="button" onClick={() => register(!signup)}>
            {signup ? 'Already registered? Sign in' : 'Create an account'}
          </button>
        </form>
      )}
      {note}
    </div>
  )
}
type Gateway = { id: string; key: string; provider: string; amount: number }
async function gateway() {
  if (!('Razorpay' in window))
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://checkout.razorpay.com/v1/checkout.js'
      script.onload = () => resolve()
      script.onerror = () =>
        reject(Error('Could not load Razorpay. Please try again.'))
      document.head.append(script)
    })
  return (
    window as unknown as {
      Razorpay: new (opts: object) => { open: () => void }
    }
  ).Razorpay
}
export function Cart({
  stage,
  step,
  s,
  payments,
  notifications,
  otp,
  testMode,
  offline,
  close,
}: {
  stage: 'bag' | 'checkout'
  step: (stage: 'bag' | 'checkout') => void
  s: PublicStore
  payments: boolean
  notifications: boolean
  otp: boolean
  testMode: boolean
  offline: boolean
  close: () => void
}) {
  const { lines, change, clear } = useBag()
  const [code, coupon] = useState(''),
    [entry, type] = useState(''),
    [quote, price] = useState<Quote>(),
    [expanded, showAll] = useState(false),
    [giftOpen, setGiftOpen] = useState(false),
    [attempt, retry] = useState(0),
    [quoteError, setQuoteError] = useState(''),
    [gift, setGift] = useState(''),
    [whatsapp, setWhatsapp] = useState(false),
    [{ selected, address }, setDelivery] = useState({
      selected: -1,
      address: empty,
    }),
    [addresses, set] = useState<Address[]>([]),
    [email, contact] = useState(''),
    [done, finish] = useState<Receipt>(),
    [proof, setProof] = useState<{ phone: string; until: number }>()
  const verified = proof?.phone === address.phone && proof.until > Date.now()
  const smsRequired = otp || !(testMode && payments)
  const router = useRouter()
  const [refreshing, refresh] = useTransition()
  function reconnect() {
    refresh(() => {
      retry((n) => n + 1)
      router.refresh()
    })
  }
  useEffect(() => {
    if (!proof) return
    if (address.phone !== proof.phone) {
      setProof(undefined)
      return
    }
    const timer = setTimeout(
      () => setProof(undefined),
      Math.max(0, proof.until - Date.now()),
    )
    return () => clearTimeout(timer)
  }, [proof, address.phone])
  const { busy, note, run, say } = useAction()
  const content = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const dialog = content.current?.closest('dialog')
    if (dialog) dialog.scrollTop = 0
    content.current
      ?.querySelector<HTMLElement>('[data-title]')
      ?.focus({ preventScroll: true })
  }, [stage])
  useEffect(() => {
    let active = true
    price(undefined)
    setQuoteError('')
    say('')
    if (lines.length && !offline)
      request<Quote>('quote', { lines, code })
        .then((r) => {
          if (active) price(r)
        })
        .catch((e) => {
          if (active) setQuoteError(message(e))
        })
    return () => {
      active = false
    }
  }, [lines, code, offline, attempt, stage])
  useEffect(() => {
    if (offline) return
    auth
      ?.getSession()
      .then(async ({ data }) => {
        if (data.session) {
          contact((prev) => prev || data.session!.user.email || '')
          const { profile } = await request<AccountData>('account', {}, true)
          set(profile.addresses)
          setDelivery((prev) =>
            prev.address === empty && profile.addresses.length
              ? { selected: 0, address: profile.addresses[0] }
              : prev,
          )
        }
      })
      .catch((e) => say(message(e)))
  }, [offline])
  if (done) return <Confirmation order={done} close={close} />
  if (!lines.length)
    return (
      <div className="stack">
        Your bag is empty.
        <Link className="pill" href="/shop">
          Shop flowers
        </Link>
      </div>
    )
  let totals = offline ? undefined : quote
  let estimateError = ''
  if (!totals) {
    try {
      totals = calculate({ ...s, coupons: [] }, lines, '')
    } catch (error) {
      estimateError = message(error)
    }
  }
  const ready = !offline && payments && !!quote && !quoteError
  function purchase() {
    if (
      !ready ||
      !quote ||
      busy ||
      stage !== 'checkout' ||
      (smsRequired && !verified)
    )
      return
    run(async () => {
      const Razorpay = await gateway()
      const order = await request<Gateway>(
        'checkout',
        {
          email,
          address,
          lines,
          code,
          gift,
          whatsapp,
          total: quote.total,
        },
        true,
      ).finally(() => setProof(undefined))
      const dialog = document.querySelector('dialog')
      dialog?.close()
      try {
        await new Promise<void>((resolve, reject) => {
          let submitted = false
          new Razorpay({
            key: order.key,
            order_id: order.provider,
            amount: order.amount,
            currency: 'INR',
            name: 'Kusuma',
            description: testMode ? 'Test order' : 'Bloomed with Love',
            prefill: {
              email,
              name: address.name,
              contact: '+91' + address.phone,
            },
            theme: { color: '#641c31' },
            modal: {
              ondismiss: () => {
                if (!submitted)
                  reject(
                    Error(
                      'Checkout closed. Stock is held for up to 30 minutes.',
                    ),
                  )
              },
            },
            handler: async (response: object) => {
              submitted = true
              let confirmed = false
              try {
                await request('verify', { ...response, id: order.id })
                confirmed = true
              } catch {
                // Auto-capture or the signed webhook can arrive after Checkout closes.
                for (let retry = 0; retry < 4 && !confirmed; retry++) {
                  await new Promise((resolve) => setTimeout(resolve, 1500))
                  const state = await request<
                    Pick<Order, 'payment' | 'status'>
                  >('track', { id: order.id, email }).catch(() => null)
                  confirmed =
                    state?.payment === 'Paid' &&
                    ['Confirmed', 'Preparing', 'Shipped', 'Delivered'].includes(
                      state.status,
                    )
                }
              }
              finish({
                id: order.id,
                amount: order.amount,
                confirmed,
                test: testMode,
              })
              if (confirmed) clear()
              resolve()
            },
          }).open()
        })
      } finally {
        if (dialog?.isConnected) dialog.showModal()
      }
    })
  }
  const longOrder = stage === 'checkout' && lines.length > 3
  const visibleLines = longOrder && !expanded ? lines.slice(0, 2) : lines
  const order = (
    <div className={stage === 'checkout' ? 'stack checkout-summary' : 'stack'}>
      {stage === 'checkout' && (
        <div className="row justify-between">
          <h3 data-title tabIndex={-1}>
            <ShoppingBag aria-hidden="true" /> Your order
          </h3>
          <button
            type="button"
            className="text-link"
            disabled={busy}
            onClick={() => step('bag')}
          >
            Edit bag
          </button>
        </div>
      )}
      {visibleLines.map((l, i) => {
        const p = s.products.find((p) => p.id === l.id),
          v = p?.variants.find((x) => x.name === l.variant)
        const unitPrice = totals?.items[i]?.price ?? v?.price
        return (
          <div className="row bag-line" key={l.id + ':' + l.variant}>
            {p && <Image src={p.images[0]} width={58} height={58} alt="" />}
            <div className="flex-1">
              {totals?.items[i]?.name || p?.name || 'Removed product'}
              <small className="block">
                {l.variant} ·{' '}
                {unitPrice === undefined
                  ? 'No longer listed'
                  : money(unitPrice)}
                {stage === 'checkout' && ' × ' + l.quantity}
              </small>
            </div>
            {stage === 'checkout' ? (
              <strong>
                {unitPrice !== undefined && money(unitPrice * l.quantity)}
              </strong>
            ) : (
              <>
                <button
                  aria-label="Decrease"
                  onClick={() => change({ ...l, quantity: l.quantity - 1 })}
                >
                  <Minus />
                </button>
                {l.quantity}
                <button
                  aria-label="Increase"
                  disabled={!v || l.quantity >= maxQuantity(v)}
                  onClick={() => change({ ...l, quantity: l.quantity + 1 })}
                >
                  <Plus />
                </button>
                <button
                  aria-label="Remove"
                  onClick={() => change({ ...l, quantity: 0 })}
                >
                  <Trash2 />
                </button>
              </>
            )}
          </div>
        )
      })}
      {longOrder && (
        <button
          type="button"
          className="text-link"
          aria-expanded={expanded}
          onClick={() => showAll(!expanded)}
        >
          {expanded
            ? 'Show fewer items'
            : 'Show all ' + lines.length + ' items'}
        </button>
      )}
      {stage === 'bag' && (
        <form
          className="row coupon"
          onSubmit={(e) => {
            e.preventDefault()
            coupon(entry.trim().toUpperCase())
            if (offline) reconnect()
            else if (code === entry.trim().toUpperCase()) retry((n) => n + 1)
          }}
        >
          <input
            className="flex-1 min-w-0"
            aria-label="Coupon code"
            value={entry}
            maxLength={40}
            onChange={(e) => type(e.target.value)}
            placeholder="Coupon code"
          />
          <button disabled={!entry.trim() || refreshing}>Apply</button>
          {code && (
            <button
              className="text-link basis-full text-left"
              type="button"
              onClick={() => {
                coupon('')
                type('')
              }}
            >
              Remove {code}
            </button>
          )}
        </form>
      )}
      {totals && (
        <OrderTotals
          quote={totals}
          estimated={offline || !!quoteError}
          code={code}
        />
      )}
      {(quoteError || estimateError || (offline && code)) && (
        <output aria-live="polite">
          {quoteError ||
            estimateError ||
            'We’ll check your coupon when the store reconnects. No discount has been applied yet.'}
        </output>
      )}
    </div>
  )
  return (
    <div className="stack bag" ref={content}>
      {stage === 'bag' ? (
        <>
          {order}
          <button
            className="pill checkout-action"
            onClick={() => {
              step('checkout')
              if (offline) reconnect()
            }}
            disabled={!totals || refreshing}
          >
            Checkout
          </button>
        </>
      ) : (
        <form
          className="checkout-layout"
          onSubmit={(e) => {
            e.preventDefault()
            purchase()
          }}
        >
          {order}
          <div className="checkout-details">
            <DeliveryFields
              key={selected}
              value={address}
              onChange={(address) => setDelivery({ selected, address })}
              email={email}
              onEmail={contact}
            >
              {addresses.length > 0 && (
                <label>
                  Saved addresses
                  <select
                    value={selected}
                    onChange={(e) => {
                      const index = Number(e.target.value)
                      setDelivery({
                        selected: index,
                        address: addresses[index] || empty,
                      })
                    }}
                  >
                    {addresses.map((a, i) => (
                      <option key={i} value={i}>
                        {a.name} · {a.street}, {a.city} {a.pin}
                      </option>
                    ))}
                    <option value="-1">New address</option>
                  </select>
                </label>
              )}
            </DeliveryFields>
            <details
              className="gift-note"
              open={giftOpen}
              onToggle={(e) => setGiftOpen(e.currentTarget.open)}
            >
              <summary>
                <Gift aria-hidden="true" />
                {gift ? 'Edit gift message' : 'Add a gift message'}
                <small>{gift ? gift.length + ' / 500' : 'Optional'}</small>
                <ChevronDown aria-hidden="true" />
              </summary>
              <textarea
                name="gift"
                aria-label="Personalised gift message"
                maxLength={500}
                value={gift}
                onChange={(e) => setGift(e.target.value)}
                placeholder="Write a note for the person receiving your gift…"
              />
            </details>
            {notifications && (
              <label className="order-updates">
                <input
                  name="whatsapp"
                  type="checkbox"
                  checked={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.checked)}
                />
                Send order updates to this number on WhatsApp
              </label>
            )}
          </div>
          <div className="checkout-payment stack">
            {ready && smsRequired && (
              <h3>
                <ShieldCheck aria-hidden="true" />
                Mobile verification
              </h3>
            )}
            {testMode && payments && (
              <small>Razorpay test mode · No real money will be charged.</small>
            )}
            {ready && !busy && (
              <PhoneCheck
                enabled={otp}
                testing={!smsRequired}
                phone={address.phone}
                verified={verified}
                onVerified={(validFor) =>
                  setProof({
                    phone: address.phone,
                    until: Date.now() + validFor * 1000,
                  })
                }
              />
            )}
            {offline || quoteError || !payments ? (
              <div className="stack" role="status">
                <p>
                  {offline || quoteError
                    ? 'We need to confirm prices and stock before payment. Your bag is saved.'
                    : 'The store cannot accept payments right now. Your bag is saved.'}
                </p>
                <button
                  type="button"
                  className="pill checkout-action"
                  disabled={refreshing}
                  onClick={reconnect}
                >
                  {refreshing ? 'Checking…' : 'Retry checkout'}
                </button>
              </div>
            ) : (
              <button
                type="submit"
                className="pill checkout-action"
                disabled={!ready || busy || (smsRequired && !verified)}
              >
                {busy
                  ? 'Processing…'
                  : !quote
                    ? 'Checking total…'
                    : 'Proceed to payment · ' + money(quote.total)}
              </button>
            )}
            {note}
          </div>
        </form>
      )}
      {stage === 'bag' && note}
    </div>
  )
}
