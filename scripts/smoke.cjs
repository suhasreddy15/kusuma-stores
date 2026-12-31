const { chromium } = require('@playwright/test')
const assert = require('node:assert/strict')
const origin =
  (process.env.KUSUMA_PORT ? 'http://localhost:' : 'http://127.0.0.1:') +
  Number(process.env.KUSUMA_PORT || 3100)
process.loadEnvFile('.env.local')
assert.equal(process.env.LOCAL_DATABASE, '1')
assert(!process.env.DATABASE_URL)
assert(!process.env.SUPABASE_DB_PASSWORD)
assert(!process.env.POSTGRES_URL && !process.env.SUPABASE_DB_URL)
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 850 },
      reducedMotion: 'no-preference',
    })
    page.setDefaultTimeout(60000)
    page.on('pageerror', (e) => console.log(e.message.slice(0, 400)))
    page.on('response', async (r) => {
      if (r.url().startsWith(origin + '/api/'))
        console.log(
          r.url(),
          r.status(),
          r.ok() ? '' : (await r.text()).slice(0, 130),
        )
    })
    const btn = (name) =>
      page.getByRole('button', { name, exact: true }).first()
    const api = async (action, body = {}) =>
      page.request.post(origin + '/api/' + action, {
        headers: { Origin: origin },
        data: body,
      })
    assert.equal((await api('dashboard')).status(), 401)
    assert.equal((await api('history')).status(), 401)
    await page.goto(origin + '/admin', { waitUntil: 'networkidle' })
    await page.fill('[name=password]', process.env.ADMIN_PASSWORD)
    await btn('Sign in').click()
    await btn('Products').waitFor()
    await page.waitForLoadState('networkidle')
    await page.locator('.metrics section').first().waitFor()
    await page.getByText('Catalogue', { exact: true }).click()
    assert.equal(await btn('Products').isVisible(), false)
    await page.getByText('Catalogue', { exact: true }).click()
    await btn('Products').click()
    await page.locator('.product-grid img').first().waitFor()
    await page.locator('.product-grid button').first().click()
    await page.locator('.product-editor textarea').first().waitFor()
    const yarn = page.getByLabel('Yarn', { exact: true })
    const original = await yarn.inputValue()
    await yarn.fill('Test yarn for preview')
    await btn('Undo').click()
    assert.equal(await yarn.inputValue(), original)
    await btn('Redo').click()
    await btn('Preview').click()
    await page
      .locator('.admin-preview .making')
      .getByText('Test yarn for preview')
      .waitFor()
    await btn('Open full-screen gallery').click()
    await btn('Zoom in').click()
    assert.equal(await btn('Reset zoom').innerText(), '200%')
    await page.keyboard.press('Escape')
    await btn('Back to editor').click()
    await btn('Undo').click()
    await btn('All products').click()
    await btn('Homepage').click()
    await page.locator('.art-grid').scrollIntoViewIfNeeded()
    const picker = page.waitForEvent('filechooser')
    await page.locator('.art-grid .upload-button').first().click()
    const chooser = await picker
    const upload = page.waitForResponse(
      (r) => r.url() === origin + '/api/upload',
    )
    await chooser.setFiles('public/art/daisy.webp')
    const response = await upload
    assert(response.ok())
    const { url } = await response.json()
    assert(url.startsWith('/media/'))
    await page.getByText('Uploaded. Save to publish.').waitFor()
    assert((await page.request.get(origin + url)).ok())
    page.once('dialog', (d) => d.accept())
    await btn('Reload').click()
    await page.getByText('Updated successfully.').waitFor()
    assert((await api('media', { remove: url.split('/').pop() })).ok())
    assert.equal((await page.request.get(origin + url)).status(), 404)
    await page.setViewportSize({ width: 360, height: 800 })
    await page.locator('.admin-menu').click()
    await btn('Products').click()
    await page.locator('.admin-menu').click()
    await page
      .locator('#admin-links')
      .getByText('Overview', { exact: true })
      .click()
    const result = await api('dashboard')
    assert(result.ok())
    const d = await result.json()
    assert.equal(
      (
        await api('save', { version: d.version - 1, content: d.content })
      ).status(),
      400,
    )
    const session = (await page.context().cookies(origin)).find(
      (cookie) => cookie.name === 'kusuma-admin',
    )
    assert(session?.httpOnly && session.sameSite === 'Strict')
    await btn('Sign out').click()
    await btn('Sign in').waitFor()
    assert.equal((await api('dashboard')).status(), 401)
    // The previous session must be invalid even when another tab retained it.
    await page.context().addCookies([session])
    assert.equal((await api('dashboard')).status(), 401)
    await page.context().clearCookies()
    console.log('Browser checks passed')
  } finally {
    await browser.close()
  }
})()
