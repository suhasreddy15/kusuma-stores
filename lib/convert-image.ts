import sharp from 'sharp'
import { Problem } from './model'
export async function convertImage(file: File) {
  const img = sharp(Buffer.from(await file.arrayBuffer()), {
    limitInputPixels: 25000000,
  })
  const meta = await img.metadata().catch(() => null)
  const format =
    meta?.format === 'heif' && meta.compression === 'av1'
      ? 'avif'
      : meta?.format
  if (
    !meta ||
    !format ||
    !['png', 'jpeg', 'webp', 'avif'].includes(format) ||
    file.type !== 'image/' + format ||
    (meta.pages ?? 1) > 1
  )
    throw new Problem('Choose a valid PNG, JPEG, AVIF or WebP.')
  const bytes = await img
    .rotate()
    .resize({
      width: 2400,
      height: 2400,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: 90 })
    .toBuffer()
    .catch(() => null)
  if (!bytes || bytes.length > 5242880)
    throw new Problem(
      'Could not convert this image. Try a smaller, undamaged file.',
    )
  return bytes
}
