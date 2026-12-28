'use client'
import { Flower2 } from 'lucide-react'
import { money } from '@/lib/model'

export type Receipt = {
  id: string
  amount: number
  confirmed: boolean
  test: boolean
  review?: boolean
}
export function Confirmation({
  order,
  close,
  check,
  busy,
  note,
}: {
  order: Receipt
  close: () => void
  check: () => void
  busy: boolean
  note: React.ReactNode
}) {
  return (
    <section className="order-confirmation stack" role="status">
      {order.confirmed && (
        <div className="celebrate" aria-hidden="true">
          {Array.from({ length: 30 }, (_, i) => {
            const angle = ((i % 15) * 2 * Math.PI) / 15
            const distance = i < 15 ? 78 : 116
            return (
              <i
                key={i}
                style={{
                  background: ['#cf446f', '#df9a26', '#944679', '#698249'][
                    i % 4
                  ],
                  transform: `translate(${Math.cos(angle) * distance}px, ${Math.sin(angle) * distance * 0.66}px) rotate(${angle * 100}deg)`,
                  animationDelay: i < 15 ? '120ms' : '380ms',
                }}
              />
            )
          })}
          <div>
            <Flower2 />
          </div>
        </div>
      )}
      <h2>
        {order.confirmed
          ? order.test
            ? 'Test order confirmed!'
            : 'Order confirmed!'
          : order.review
            ? 'Payment needs review'
            : 'Payment verification pending'}
      </h2>
      <p>
        {order.confirmed
          ? order.test
            ? 'Razorpay test mode. No money was charged.'
            : 'Thank you for choosing Kusuma. Your payment has been received.'
          : order.review
            ? 'Contact the store with this order number. Please do not pay again.'
            : 'Please check your payment status before trying again.'}
      </p>
      <strong>{money(order.amount / 100)}</strong>
      <p>
        Order number
        <br />
        <code>{order.id}</code>
      </p>
      {!order.confirmed && !order.review && (
        <>
          <button
            type="button"
            className="pill"
            disabled={busy}
            onClick={check}
          >
            Check payment status
          </button>
          {note}
        </>
      )}
      <button type="button" className="pill" onClick={close}>
        Continue shopping
      </button>
    </section>
  )
}
