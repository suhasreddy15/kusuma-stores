// Run with node --import tsx scripts/check-orders.cjs while next dev is stopped.
const assert = require('node:assert/strict')
const http = require('node:http')
const { randomUUID } = require('node:crypto')
const { mkdir } = require('node:fs/promises')
const { chromium } = require('@playwright/test')

Object.assign(process.env, {
  NODE_ENV: 'development',
  DATABASE_URL: '',
  POSTGRES_URL: '',
  SUPABASE_DB_URL: '',
  SUPABASE_DB_PASSWORD: '',
  LOCAL_DATABASE: '1',
  SITE_URL: '',
  ADMIN_PASSWORD: randomUUID(),
  NEXT_PUBLIC_SUPABASE_URL: '',
  SUPABASE_SECRET_KEY: '',
  RAZORPAY_KEY_ID: 'rzp_test_fixture',
  RAZORPAY_KEY_SECRET: 'fixture',
  RAZORPAY_WEBHOOK_SECRET: 'fixture-webhook',
  WHATSAPP_TOKEN: 'fixture',
  WHATSAPP_PHONE_ID: 'fixture',
  WHATSAPP_VERSION: 'fixture',
  WHATSAPP_TEMPLATE: 'fixture',
})
const { embedded, local } = require('../lib/db.ts')
const app = require('next')({ dev: true, webpack: true, hostname: '127.0.0.1' })
const address = {
  name: 'Ananya Rao',
  phone: '9000000000',
  street: '24, Jasmine Lane, Indiranagar',
  city: 'Bengaluru',
  pin: '560038',
  state: 'Karnataka',
}
const email = 'ananya@example.com'
const gift = 'Happy birthday!\nLove, Ananya'

async function check() {
  assert(local())
  await mkdir('.local', { recursive: true })
  const db = await embedded()
  globalThis.kusumaDB = Promise.resolve(db)
  await app.prepare()
  const { reserve } = require('../lib/orders.ts')
  const order = await db.transaction((q) =>
    reserve(
      q,
      {
        address,
        email,
        lines: [{ id: 'tulip', variant: 'Standard', quantity: 2 }],
        total: 1398,
        code: '',
        gift,
        whatsapp: true,
      },
      null,
    ),
  )
  await db.query(
    "update boutique.orders set status='Confirmed',payment='Paid' where id=$1",
    [order.id],
  )
  const server = http.createServer(app.getRequestHandler())
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  const origin = 'http://127.0.0.1:' + server.address().port
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 880 },
      reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(12000)
    page.setDefaultNavigationTimeout(45000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const button = (name) =>
      page.getByRole('button', { name, exact: true }).first()
    const field = (name) => page.locator('dialog [name=' + name + ']')
    page.on('request', (request) => {
      if (
        request.url().includes('/api/otp-') ||
        request.url().includes('msg91.com')
      )
        errors.push('Unexpected SMS request')
    })
    await page.route('**/api/checkout', (route) => route.abort())
    await page.route('https://checkout.razorpay.com/**', (route) =>
      route.abort(),
    )
    await page.goto(origin, { waitUntil: 'networkidle' })
    await button('Add to Cart').click()
    await button('Add to Cart').click()
    await button('Open shopping bag, 2 items').click()
    await button('Checkout').click()
    await field('confirmPhone').waitFor()
    assert.equal(
      await page.getByText(/cash on delivery|generate otp/i).count(),
      0,
    )
    const pay = page.getByRole('button', { name: /Proceed to payment/ })
    assert(await pay.isDisabled())
    await field('phone').fill('99')
    await field('pin').fill('123')
    await field('pin').blur()
    assert.equal(
      await page.locator('dialog input[aria-invalid=true]').count(),
      2,
    )
    for (const [name, value] of Object.entries({
      ...address,
      phone: '+91 90000 00000',
      email,
    })) {
      await field(name).fill(value)
    }
    assert.equal(await field('phone').inputValue(), address.phone)
    await field('confirmPhone').fill('9000000001')
    await page.getByText(/Mobile numbers do not match/).waitFor()
    assert(await pay.isDisabled())
    await field('confirmPhone').fill('+91 90000 00000')
    await page.getByText('Mobile numbers match.').waitFor()
    assert(await pay.isEnabled())
    assert(
      await page
        .locator('.checkout-layout')
        .evaluate((form) => form.checkValidity()),
    )
    const capture = async (width, name) => {
      await page.setViewportSize({ width, height: 880 })
      await page.evaluate(() => document.fonts.ready)
      for (const el of await page
        .locator('dialog[open], .checkout-layout, .manager, .purchase')
        .all()) {
        assert(
          await el.evaluate((x) => x.scrollWidth <= x.clientWidth + 1),
          'Horizontal overflow at ' + width,
        )
      }
      if (name)
        await page.screenshot({
          path: '.local/' + name + '.png',
          fullPage: name.startsWith('order-'),
        })
    }
    await capture(1280, 'checkout-desktop')
    await capture(820)
    await capture(768)
    await capture(320)
    await capture(390, 'checkout-mobile')
    await page.locator('.gift-note summary').click()
    await field('gift').fill(gift)
    await button('Edit bag').click()
    await button('Checkout').click()
    assert.equal(await field('gift').inputValue(), gift)
    for (const [key, value] of Object.entries({ ...address, email }))
      assert.equal(await field(key).inputValue(), value)
    await field('confirmPhone').waitFor()
    assert.equal(await field('confirmPhone').inputValue(), address.phone)
    assert(await pay.isEnabled())
    await pay.scrollIntoViewIfNeeded()
    await capture(390, 'checkout-verification')
    await field('phone').fill('9000000001')
    assert.equal(await field('confirmPhone').inputValue(), '')
    assert(await pay.isDisabled())
    await page
      .locator('dialog')
      .getByRole('button', { name: 'Close', exact: true })
      .click()
    for (const index of [1, 2, 3]) {
      await page
        .getByRole('button', { name: 'Add to Cart', exact: true })
        .nth(index)
        .click()
    }
    await button('Open shopping bag, 5 items').click()
    assert.equal(await page.locator('.bag-line').count(), 4)
    await button('Checkout').click()
    await button('Show all 4 items').waitFor()
    assert.equal(await page.locator('.bag-line').count(), 2)
    const total = await page.locator('.bag-totals strong').textContent()
    await button('Show all 4 items').click()
    assert.equal(await page.locator('.bag-line').count(), 4)
    assert.equal(await page.locator('.bag-totals strong').textContent(), total)
    await button('Show fewer items').click()
    await capture(320)
    // A connected store missing a provider should never prompt for a retry.
    process.env.RAZORPAY_WEBHOOK_SECRET = ''
    await page.reload({ waitUntil: 'networkidle' })
    await button('Open shopping bag, 5 items').click()
    await button('Checkout').click()
    await button('Contact Kusuma').waitFor()
    assert.equal(await button('Retry checkout').count(), 0)
    assert.equal(await field('phone').count(), 0)
    assert.equal(await pay.count(), 0)
    assert.equal(await page.getByText('RAZORPAY_WEBHOOK_SECRET').count(), 0)
    await capture(390, 'checkout-paused')
    await button('Contact Kusuma').click()
    await button('Send enquiry').waitFor()
    await button('Close').click()
    await button('Open shopping bag, 5 items').waitFor()
    await page.goto(origin + '/admin', { waitUntil: 'networkidle' })
    await page.fill('[name=password]', process.env.ADMIN_PASSWORD)
    await button('Sign in').click()
    await page.locator('.admin-menu').waitFor()
    await page.waitForLoadState('networkidle')
    await page.getByText('RAZORPAY_WEBHOOK_SECRET', { exact: true }).waitFor()
    await page.locator('.admin-menu').click()
    await button('Orders').click()
    const search = page.getByLabel('Find an order')
    await search.fill('missing')
    await page.getByText('No matching orders.').waitFor()
    for (const value of [address.name, email, order.id, '+91 90000 00000']) {
      await search.fill(value)
      await page.locator('.purchase').waitFor()
    }
    await search.fill('')
    await page.locator('.purchase summary').click()
    assert.equal(
      await page.locator('.order-contact a').first().getAttribute('href'),
      'tel:+91' + address.phone,
    )
    assert.equal(
      await page.locator('.order-breakdown .bag-totals strong').textContent(),
      '₹1,398',
    )
    await capture(390, 'order-mobile')
    await capture(320)
    await capture(1280, 'order-desktop')
    assert.deepEqual(errors, [])
    console.log('Checkout and order management checks passed')
  } finally {
    await browser.close()
    server.close()
    await app.close()
  }
}
check().then(
  () => process.exit(0),
  (err) => {
    console.error(err)
    process.exit(1)
  },
)
