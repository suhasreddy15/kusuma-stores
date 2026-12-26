import { Problem } from './model'

export function sameOrigin(req: Request) {
  const origin = req.headers.get('origin')
  const site = req.headers.get('sec-fetch-site')
  if (!origin || (site && site !== 'same-origin')) return false
  const configured = process.env.SITE_URL?.trim()
  const hosted = process.env.VERCEL === '1'
  const host = req.headers.get('host')
  const target =
    configured ||
    (hosted && host
      ? 'https://' + host
      : process.env.NODE_ENV === 'development' && host
        ? 'http://' + host
        : new URL(req.url).origin)
  if (!URL.canParse(target)) return false
  const url = new URL(target)
  if (
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  )
    return false
  const local =
    !hosted && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  return (
    (url.protocol === 'https:' || (local && url.protocol === 'http:')) &&
    origin === url.origin &&
    (!host || host.toLowerCase() === url.host)
  )
}

export class BodyTooLarge extends Problem {
  constructor() {
    super('Request too large.')
  }
}

// Enforce the actual bytes read, including requests without a Content-Length.
export async function readBody(req: Request, max: number) {
  if (Number(req.headers.get('content-length')) > max) throw new BodyTooLarge()
  const reader = req.body?.getReader()
  if (!reader) throw new Problem('Missing request data.')
  const parts: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > max) {
        await reader.cancel().catch(() => {})
        throw new BodyTooLarge()
      }
      parts.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  return Buffer.concat(parts, size)
}
