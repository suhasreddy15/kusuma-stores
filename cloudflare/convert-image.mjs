import { env } from 'cloudflare:workers'
import { Problem } from '../lib/model'

export async function convertImage(file) {
  const info = await env.IMAGES.info(file.stream()).catch(() => null)
  if (
    !info ||
    !['image/png', 'image/jpeg', 'image/avif', 'image/webp'].includes(
      info.format,
    ) ||
    info.format !== file.type ||
    !info.width ||
    !info.height ||
    info.width * info.height > 25000000 ||
    info.anim
  ) {
    throw new Problem(
      'Choose a still PNG, JPEG, AVIF or WebP up to 25 megapixels.',
    )
  }
  const output = await env.IMAGES.input(file.stream())
    .transform({ width: 2400, height: 2400, fit: 'scale-down', anim: false })
    .output({ format: 'image/webp', quality: 90 })
  const bytes = Buffer.from(await output.response().arrayBuffer())
  if (!bytes.length || bytes.length > 5242880)
    throw new Problem('Try a smaller image.')
  return bytes
}
