import { Link } from 'react-router-dom'
import HeroVideo from '../components/HeroVideo'
import Hangers from '../components/Hangers'
import ProductCard from '../components/ProductCard'
import LoopVideo from '../components/LoopVideo'
import Scents from '../components/Scents'
import { isFabric } from '../lib/fabrics'
import { useShop } from '../lib/shop'
import { dayNames, listWords, nextDelivery, useTitle, waLink } from '../lib/util'

/** Category pictures where another product shows the range better than the first one */
const coverFor: Record<string, string> = { 'White beaded lace': '/images/worn/white-floral-bridal-lace.webp', 'Coloured beaded lace': '/images/worn/royal-purple-beaded-lace.webp' }

export default function Home() {
  useTitle('')
  const { products, settings: s } = useShop()
  const shown = products.filter((p) => p.published && p.featured && p.stock !== 0).slice(0, 10)
  // One tile for each fabric category that has something in it
  const tiles = s.categories.flatMap((name) => {
    const inside = products.filter((p) => p.published && p.category === name && isFabric(p))
    const lead = inside.find((p) => p.display && p.stock !== 0) ?? inside[0]
    return lead ? [{ name, n: inside.length, img: coverFor[name] ?? (lead.display || lead.images[0]) }] : []
  })
  const next = nextDelivery(s)
  return (
    <>
      <section className="relative h-svh min-h-[600px] overflow-hidden bg-mist">
        <div className="absolute inset-0"><HeroVideo /></div>
        <div className="wrap pointer-events-none relative z-10 flex h-full items-end pb-[max(5.5rem,14svh)] lg:items-center lg:pt-24 lg:pb-[8svh]">
          <div className="pointer-events-auto max-w-xl text-white">
            <h1 className="text-[2.6rem] leading-[1.06] text-white sm:text-6xl lg:text-[clamp(3rem,4.9vw,5.2rem)]">Fabric to wear, fragrance to remember</h1>
            <p className="mt-5 max-w-md text-lg leading-relaxed lg:mt-6 lg:text-xl">Lace, African prints, satin and suiting by the yard, with perfume and diffusers to match. Choose here or in our Accra shop.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link to="/shop" className="btn-sun">Shop now</Link>
              <a href={waLink(s, 'Hello Maya’s Fabrics, I am looking for a fabric.')} className="btn border-2 border-white text-white hover:bg-white hover:text-navy">Chat on WhatsApp</a>
            </div>
          </div>
        </div>
      </section>

      <Hangers />

      <section aria-labelledby="cats" className="wrap pt-16">
        <h2 id="cats" className="max-w-xl text-4xl leading-tight sm:text-5xl">Start with what you are sewing</h2>
        <p className="mt-3 max-w-xl text-lg">Every fabric we sell, on the hanger and folded.</p>
        <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-5">
          {tiles.map((t) => (
            <li key={t.name} className="unfold">
              <Link to={`/shop?category=${encodeURIComponent(t.name)}`} className="group block text-center">
                <img src={t.img} alt="" loading="lazy" className="aspect-square w-full rounded-full object-cover shadow-md transition-transform duration-300 group-hover:scale-[1.03]" />
                <span className="mt-2.5 block font-display text-lg leading-tight text-navy group-hover:underline sm:text-xl">{t.name}</span>
                <span className="text-soft">{t.n} {t.n === 1 ? 'fabric' : 'fabrics'}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="picks" className="wrap pt-24">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="picks" className="text-4xl sm:text-5xl">On the shelf now</h2>
          <Link to="/shop" className="link">See all products</Link>
        </div>
        <div className="cards mt-9">{shown.map((p) => <ProductCard key={p.id} p={p} />)}</div>
      </section>

      <Scents />
      <div className="lace text-navy" aria-hidden="true" />

      <section aria-labelledby="visit" className="wrap grid gap-10 pt-16 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
        <div className="relative aspect-video overflow-hidden rounded-3xl bg-mist"><LoopVideo name="walk" label="A walk through the shop, past the lace wall to the perfume and diffusers" className="h-full w-full object-cover" /></div>
        <div className="self-center">
          <h2 id="visit" className="text-4xl leading-tight">Come and feel it, or have it brought to you</h2>
          <dl className="mt-7 space-y-5 text-lg">
            <div><dt className="font-semibold text-navy">Shop</dt><dd className="whitespace-pre-line">{s.address}{'\n'}Open {s.hours}</dd></div>
            {!!s.delivery_days.length && <div><dt className="font-semibold text-navy">Delivery</dt><dd>We deliver on {listWords(s.delivery_days.map((d) => `${dayNames[d]}s`))}.{next && ` The next delivery day is ${next}.`}</dd></div>}
          </dl>
          <Link to="/about" className="link mt-7 inline-block">About the shop</Link>
        </div>
      </section>
    </>
  )
}
