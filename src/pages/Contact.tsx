import type { ReactNode } from 'react'
import { useShop } from '../lib/shop'
import { dayNames, listWords, nextDelivery, useTitle, waLink } from '../lib/util'

/** Contact and store details. This is where the old "Visit us" page lives now; /visit still opens it. */
export default function Contact() {
  useTitle('Contact us')
  const { settings: s } = useShop()
  const next = nextDelivery(s)
  const social = ([['Instagram', s.instagram], ['TikTok', s.tiktok], ['Facebook', s.facebook]] as const).filter(([, u]) => u)
  const place = `${s.address.replace(/\n/g, ', ')}, Accra, Ghana`
  const directions = s.map_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`
  return (
    <>
      <div className="wrap grid items-end gap-6 pt-10 pb-12 lg:grid-cols-[1fr_1.2fr] lg:gap-16">
        <div>
          <p className="mb-3 text-xs font-bold tracking-[.18em] text-orange uppercase">Contact</p>
          <h1 className="text-5xl leading-tight">Come and see us, or send a message</h1>
        </div>
        <div>
          <p className="text-lg leading-relaxed">Feel the fabric in our shop in Accra, or send us a photo of the style you want on WhatsApp and we will help you find a match.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href={`tel:${s.phone}`} className="btn-main">Call {s.phone}</a>
            <a href={waLink(s, 'Hello Maya’s Fabrics, I have a question.')} className="btn-line">Chat on WhatsApp</a>
          </div>
        </div>
      </div>

      <div className="wrap grid gap-5 md:grid-cols-2 lg:grid-cols-4">
        <Card title="Our shop">
          <p className="whitespace-pre-line">{s.address}</p>
          <a className="link mt-3 inline-block" href={directions} target="_blank" rel="noreferrer">Get directions</a>
        </Card>
        <Card title="Opening hours">
          <p>Open {s.hours}</p>
        </Card>
        <Card title="Talk to us">
          <ul className="space-y-1.5">
            <li><a className="link" href={`tel:${s.phone}`}>{s.phone}</a></li>
            <li><a className="link" href={waLink(s, 'Hello Maya’s Fabrics, I have a question.')}>WhatsApp</a></li>
            {social.map(([n, u]) => <li key={n}><a className="link" href={u}>{n}</a></li>)}
            {!social.length && s.handle && <li className="text-soft">{s.handle} on social media</li>}
          </ul>
        </Card>
        <Card title="Delivery">
          <p>{s.delivery_days.length ? `We deliver on ${listWords(s.delivery_days.map((d) => `${dayNames[d]}s`))}.` : 'Ask us about delivery.'}{next && ` Next: ${next}.`}</p>
          {s.zones.map((z) => <p key={z.name}>{z.name}: GH₵{z.fee}</p>)}
          {s.pickup && <p className="mt-2 text-soft">You can also collect from the shop.</p>}
        </Card>
      </div>

      <div className="wrap mt-10 grid gap-5 lg:grid-cols-[1fr_1.6fr]">
        <img src="/images/walk-sign.webp" alt="The front of Maya's Fabrics, with dressed mannequins in the window" loading="lazy" className="h-72 w-full rounded-2xl object-cover lg:h-[420px]" />
        <div className="overflow-hidden rounded-2xl border border-line bg-mist">
          <iframe title="Map to Maya's Fabrics" src={`https://maps.google.com/maps?q=${encodeURIComponent(place)}&z=16&output=embed`}
            loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="h-72 w-full lg:h-[420px]" />
        </div>
      </div>
    </>
  )
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line p-6 text-lg">
      <h2 className="mb-3 text-2xl">{title}</h2>
      {children}
    </section>
  )
}
