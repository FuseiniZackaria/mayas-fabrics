import { Link } from 'react-router-dom'
import { useShop } from '../lib/shop'
import { dayNames, listWords, waLink } from '../lib/util'

export default function Footer() {
  const { settings: s } = useShop()
  const social = ([['Instagram', s.instagram], ['TikTok', s.tiktok], ['Facebook', s.facebook]] as const).filter(([, u]) => u)
  return (
    <footer className="mt-24 bg-navy text-white">
      <div className="kente" />
      <div className="wrap grid gap-12 py-14 md:grid-cols-[1.3fr_1fr_1fr]">
        <div>
          <img src="/images/logo-light.webp" alt="Maya's Fabrics" width={820} height={440} className="h-32 w-auto" loading="lazy" />
        </div>
        <div>
          <h2 className="mb-3 text-xl text-white">Come and see us</h2>
          <p className="whitespace-pre-line text-white/85">{s.address}</p>
          <p className="mt-3 text-white/85">Open {s.hours}</p>
          {!!s.delivery_days.length && <p className="text-white/85">Deliveries on {listWords(s.delivery_days.map((d) => `${dayNames[d]}s`))}</p>}
        </div>
        <div>
          <h2 className="mb-3 text-xl text-white">Talk to us</h2>
          <ul className="space-y-2">
            <li><a className="underline decoration-orange underline-offset-4" href={`tel:${s.phone}`}>Call {s.phone}</a></li>
            <li><a className="underline decoration-orange underline-offset-4" href={waLink(s, 'Hello Maya’s Fabrics, I have a question.')}>Chat on WhatsApp</a></li>
            {social.map(([n, u]) => <li key={n}><a className="underline decoration-orange underline-offset-4" href={u}>{n}</a></li>)}
            {!social.length && s.handle && <li className="text-white/85">{s.handle} on social media</li>}
          </ul>
        </div>
      </div>
      <div className="wrap flex flex-wrap justify-between gap-3 border-t border-white/20 py-6 text-sm text-white/80">
        <p>© {new Date().getFullYear()} Maya's Fabrics</p>
        <p className="flex flex-wrap gap-x-5 gap-y-2">
          <Link to="/privacy" className="hover:underline">Privacy</Link>
          <Link to="/terms" className="hover:underline">Terms</Link>
          <Link to="/admin" className="hover:underline">Shop team sign in</Link>
        </p>
        <p>Developed by <a className="font-semibold underline underline-offset-4" href="https://codecraft-wheat.vercel.app/">CodeCraft GH</a></p>
      </div>
    </footer>
  )
}
