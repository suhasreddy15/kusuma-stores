import assert from 'node:assert/strict'

const site = new URL(
  process.argv[2] || 'https://kusuma-stores.bykusuma-in.workers.dev',
)
const local = ['localhost', '127.0.0.1'].includes(site.hostname)
async function read(path, expected = 200) {
  const response = await fetch(new URL(path, site), {
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  })
  assert.equal(response.status, expected, path)
  return response.text()
}

for (const path of ['/', '/shop']) {
  const html = await read(path)
  assert.match(html, /Crochet portfolio/)
  assert.doesNotMatch(html, /Add to Cart|Checkout/i)
}
assert.match(await read('/admin'), /Sign in/i)
const sitemap = await read('/sitemap.xml')
if (!local) assert.ok(sitemap.includes('<loc>' + site.origin + '/shop</loc>'))
console.log('Portfolio, collection, admin and sitemap passed on', site.origin)
