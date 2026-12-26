'use client'
import { Flower2 } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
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
  const reduced = useReducedMotion()
  return (
    <section className="order-confirmation stack" role="status">
      {order.confirmed && (
        <div className="celebrate" aria-hidden="true">
          {!reduced &&
            Array.from({ length: 30 }, (_, i) => {
              const angle = ((i % 15) * 2 * Math.PI) / 15
              const distance = i < 15 ? 78 : 116
              return (
                <motion.i
                  key={i}
                  style={{
                    background: ['#cf446f', '#df9a26', '#944679', '#698249'][
                      i % 4
                    ],
                  }}
                  initial={{ x: 0, y: 0, rotate: 0, scale: 0, opacity: 0 }}
                  animate={{
                    x: Math.cos(angle) * distance,
                    y: Math.sin(angle) * distance * 0.66,
                    rotate: angle * 100,
                    scale: [0, 1.15, 1, 0.4],
                    opacity: [0, 1, 1, 0],
                  }}
                  transition={{
                    duration: 1.45,
                    delay: i < 15 ? 0.12 : 0.38,
                    ease: 'easeOut',
                  }}
                />
              )
            })}
          <motion.div
            initial={reduced ? false : { scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', bounce: 0.56, duration: 0.7 }}
          >
            <Flower2 />
          </motion.div>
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
