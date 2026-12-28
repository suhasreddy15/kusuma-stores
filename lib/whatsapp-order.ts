import { money, type Quote } from './model'

export function whatsappOrderUrl(number: string, quote: Quote, code: string) {
  if (!/^[1-9]\d{8,14}$/.test(number) || !quote.items.length) return
  const message = [
    'Hi Kusuma! I’d like to order:',
    '',
    ...quote.items.map(
      ({ name, variant, quantity, price }, i) =>
        `${i + 1}. ${name} (${variant})\n${quantity} × ${money(price)} = ${money(quantity * price)}`,
    ),
    '',
    'Subtotal: ' + money(quote.subtotal),
    ...(quote.discount
      ? [`Discount (${code}): −${money(quote.discount)}`]
      : []),
    'Delivery: ' + (quote.shipping ? money(quote.shipping) : 'Free'),
    '*Total: ' + money(quote.total) + '*',
    '',
    'Please confirm availability and the final amount, then send your payment QR code or UPI number.',
  ].join('\n')
  return 'https://wa.me/' + number + '?text=' + encodeURIComponent(message)
}
