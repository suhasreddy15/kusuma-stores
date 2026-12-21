import { money, type Quote } from '@/lib/model'

export default function OrderTotals({
  quote,
  estimated = false,
  code,
}: {
  quote: Quote
  estimated?: boolean
  code?: string
}) {
  return (
    <div className="bag-totals" aria-live="polite">
      <div>
        <span>Subtotal</span>
        <span>{money(quote.subtotal)}</span>
      </div>
      <div>
        <span>Delivery</span>
        <span>{quote.shipping ? money(quote.shipping) : 'Free'}</span>
      </div>
      {quote.discount > 0 && (
        <div className="text-green-800">
          <span>Coupon savings{code && ` · ${code}`}</span>
          <span>−{money(quote.discount)}</span>
        </div>
      )}
      <h3>
        <span>{estimated ? 'Estimated total' : 'Total'}</span>
        <strong>{money(quote.total)}</strong>
      </h3>
    </div>
  )
}
