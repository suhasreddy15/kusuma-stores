import { admin } from '@/lib/security'
import { dashboard } from '@/lib/admin'
import Manager from './Manager'
import seed from '@/data/store.json'
import './admin.css'
export const metadata = {
  title: 'Kusuma | Portfolio management',
  robots: { index: false, follow: false },
}
export default async function Admin() {
  const signedIn = await admin()
  return (
    <Manager
      sampleTexts={signedIn ? seed.testimonials.map((item) => item.text) : []}
      initial={signedIn ? JSON.parse(JSON.stringify(await dashboard())) : null}
    />
  )
}
