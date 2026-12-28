import '@fontsource-variable/dm-sans/wght.css'
import '@fontsource-variable/lora/wght.css'
import '@fontsource-variable/lora/wght-italic.css'
import '@fontsource/great-vibes/latin-400.css'
import './style.css'
import { Metadata } from 'next'
export const metadata: Metadata = {
  robots:
    process.env.CATALOGUE_PREVIEW === '1'
      ? { index: false, follow: false }
      : undefined,
  metadataBase: new URL(process.env.SITE_URL || 'http://127.0.0.1:3100'),
  title: 'Kusuma — Bloomed with Love',
  description:
    process.env.CATALOGUE_PREVIEW === '1'
      ? 'Explore the Kusuma collection of handmade crochet flowers and keepsakes.'
      : 'Shop handmade crochet flowers, personalised bouquets, keepsakes and gifts from Kusuma.',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  // Browser tools can change root attributes before React attaches.
  return (
    <html lang="en-IN" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  )
}
