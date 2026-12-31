// Run after npm run build. No hosted database or provider is contacted.
const http = require('node:http')
const assert = require('node:assert/strict')
Object.assign(process.env, {
  NODE_ENV: 'production',
  LOCAL_DATABASE: '0',
  DATABASE_URL: '',
  POSTGRES_URL: '',
  SUPABASE_DB_URL: '',
  SUPABASE_POOLER_HOST: '',
  SUPABASE_DB_PASSWORD: '',
})
const app = require('next')({ dev: false, hostname: '127.0.0.1' })
const data = require('../data/store.json')
const first = data.products.find((p) => p.published)
async function checkGallery(origin) {
  const browser = await require('@playwright/test').chromium.launch({
    channel: 'chrome',
  })
  try {
    const errors = []
    const page = await browser.newPage()
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(12000)
    for (const width of [390, 1360, 320, 768]) {
      await page.setViewportSize({ width, height: 880 })
      for (const path of ['/', '/shop', '/product/' + first.id]) {
        await page.goto(origin + path, { waitUntil: 'networkidle' })
        const text = await page.locator('body').innerText()
        assert.doesNotMatch(
          text,
          /₹|add to cart|checkout|shopping bag|wishlist/i,
        )
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          true,
          path + ' overflow ' + width,
        )
        if (path === '/')
          assert.equal(await page.locator('#contact a').count(), 3)
        if (path === '/shop') {
          assert.equal(
            await page.locator('.cards article').count(),
            data.products.filter((p) => p.published).length,
          )
          assert.ok(text.includes(first.description))
          if (process.argv.includes('--screenshots'))
            await page.screenshot({ path: '.local/gallery-' + width + '.png' })
          await page.getByRole('searchbox').fill('unmatched-query-xyz')
          await page.getByText('Clear filters').click()
          await page.getByRole('searchbox').fill(first.description)
          assert(await page.locator('.cards h3').first().isVisible())
          if (width === 390 && data.settings.rememberCollection !== false) {
            const search = page.getByRole('searchbox')
            const sort = page.getByLabel('Sort', { exact: true })
            await search.fill(first.category)
            await page
              .getByLabel('Collection', { exact: true })
              .selectOption(first.category)
            await sort.selectOption('Name')
            for (const back of [false, true]) {
              const last = page.locator('.cards article a').last()
              await last.scrollIntoViewIfNeeded()
              const top = await page.evaluate(() => window.scrollY)
              await last.click()
              await page.waitForURL('**/product/*')
              const link = page.getByText('← Collection', { exact: true })
              await link.waitFor()
              if (back) await page.goBack()
              else await link.click()
              await search.waitFor()
              await page.waitForFunction(
                (y) => Math.abs(window.scrollY - y) < 5,
                top,
              )
              assert.equal(await search.inputValue(), first.category)
              assert.equal(await sort.inputValue(), 'Name')
              assert.equal(
                await page
                  .getByLabel('Collection', { exact: true })
                  .inputValue(),
                first.category,
              )
            }
          }
        }
        if (path.startsWith('/product/') && first.images.length > 1) {
          await page
            .getByRole('button', { name: 'View image 2', exact: true })
            .click()
          assert.equal(
            await page
              .locator('.product-views [aria-pressed=true]')
              .getAttribute('aria-label'),
            'View image 2',
          )
        }
      }
    }
    assert.deepEqual(errors, [])
    console.log('Responsive portfolio checks passed')
  } finally {
    await browser.close()
  }
}
async function check() {
  await app.prepare()
  const server = http.createServer(app.getRequestHandler())
  try {
    await new Promise((resolve, reject) =>
      server.once('error', reject).listen(0, '127.0.0.1', resolve),
    )
    const origin = 'http://127.0.0.1:' + server.address().port
    for (const path of ['/', '/shop', '/product/' + first.id]) {
      const res = await fetch(origin + path)
      const text = await res.text()
      assert.equal(res.status, 200)
      assert.equal(res.headers.get('x-frame-options'), 'DENY')
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
      assert.match(
        res.headers.get('content-security-policy') || '',
        /frame-ancestors 'none'/,
      )
      assert(!res.headers.has('x-powered-by'))
      if (path !== '/') assert(text.includes(first.name))
      assert.doesNotMatch(
        text,
        /Add to Cart|Razorpay|Shopping bag|Wishlist|compareAt|madeToOrder/i,
      )
      if (path === '/') assert(text.includes('Crochet portfolio'))
      for (const key of [
        'ADMIN_PASSWORD',
        'SUPABASE_SECRET_KEY',
        'SUPABASE_SERVICE_ROLE_KEY',
      ]) {
        if (process.env[key])
          assert(
            !text.includes(process.env[key]),
            'Unexpected server secret in page',
          )
      }
      console.log('Read-only production page passed', path)
    }
    if (process.argv.includes('--browser')) await checkGallery(origin)
  } finally {
    server.close()
    await app.close()
  }
}
check().then(
  () => process.exit(0),
  (e) => {
    console.error(e)
    process.exit(1)
  },
)
