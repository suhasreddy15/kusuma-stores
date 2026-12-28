import { money, type Address, type Quote } from './model'

export function whatsappOrderUrl(
  number: string,
  quote: Quote,
  code: string,
  address: Address,
) {
  if (!/^[1-9]\d{8,14}$/.test(number) || !quote.items.length) return
  const { name, phone, street, city, state, pin } = address
  if (
    ![name, street, city, state].every((value) => value.trim()) ||
    !/^[6-9]\d{9}$/.test(phone) ||
    !/^[1-9]\d{5}$/.test(pin)
  )
    return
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
    '*Delivery details*',
    'Name: ' + name.trim(),
    'Mobile: +91 ' + phone,
    'Address: ' + street.trim(),
    `${city.trim()}, ${state.trim()} – ${pin}`,
    '',
    'Please confirm availability and the final amount, then send your payment QR code or UPI number.',
  ].join('\n')
  return 'https://wa.me/' + number + '?text=' + encodeURIComponent(message)
}
