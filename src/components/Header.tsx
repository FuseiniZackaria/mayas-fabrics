import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useShop } from '../lib/shop'
import { waLink } from '../lib/util'
import { HeartIcon } from './Heart'
import LiveLogo from './LiveLogo'

/** Everything under "Shop". Every old menu link is still here, just grouped. */
const shopMenu = [
  {
    name: 'Fabrics',
    links: [
      ['/shop?group=fabric', 'All fabrics', 'Every lace, print and material'],
      ['/fabrics/women', 'Women', 'Close-ups, draped on a mannequin'],
      ['/fabrics/men', 'Men', 'Suiting, brocade and prints'],
      ['/shop?group=lace', 'Lace', 'Beaded, cord, Chantilly and more'],
      ['/shop?category=African+prints', 'African print', 'Bold wax prints by the yard'],
    ],
  },
  {
    name: 'Fragrances',
    links: [['/shop?group=fragrance', 'All fragrances', 'Perfume, body splash, diffusers and room sprays']],
  },
] as const

const main = [['/', 'Home'], ['/about', 'About'], ['/contact', 'Contact']] as const

const Icon = ({ children, className = 'h-[22px] w-[22px]' }: { children: ReactNode; className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={`pointer-events-none ${className}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
)
const SearchIcon = () => <Icon><circle cx="11" cy="11" r="6.500" /><path d="m20 20-4.300-4.300" /></Icon>
const UserIcon = () => <Icon><circle cx="12" cy="8.500" r="4" /><path d="M4.500 20.500c1.200-3.600 4-5.500 7.500-5.500s6.300 1.900 7.500 5.500" /></Icon>
const BagIcon = () => <Icon><path d="M2.500 3.500h3l2.500 12h10.500l2.500-8.500H6.500" /><circle cx="9" cy="19.500" r="1.300" /><circle cx="17.500" cy="19.500" r="1.300" /></Icon>
const Chevron = ({ open }: { open: boolean }) => (
  <Icon className={`h-4 w-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}><path d="m6 9 6 6 6-6" /></Icon>
)
const Badge = ({ n }: { n: number }) =>
  n ? <span aria-hidden="true" className="absolute top-0.5 right-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-orange px-1 text-[11px] leading-none font-bold text-navy">{n}</span> : null

export default function Header() {
  const { count, setCartOpen, settings, favs, user, need } = useShop()
  const loc = useLocation(), go = useNavigate()
  const [menu, setMenu] = useState(false) // phone menu
  const [shop, setShop] = useState(false) // desktop Shop panel
  const [shopList, setShopList] = useState(false) // Shop section inside the phone menu
  const [search, setSearch] = useState(false)
  const [find, setFind] = useState('')
  const shopBtn = useRef<HTMLButtonElement>(null), findBox = useRef<HTMLInputElement>(null), leave = useRef(0)
  const panelId = useId()

  // Close everything when the page changes.
  useEffect(() => { setMenu(false); setShop(false); setSearch(false) }, [loc])

  // On the home page the menu sits on the video until you scroll past it.
  const [past, setPast] = useState(false)
  useEffect(() => {
    const check = () => setPast(window.scrollY > window.innerHeight - 110)
    check()
    window.addEventListener('scroll', check, { passive: true })
    window.addEventListener('resize', check)
    return () => { window.removeEventListener('scroll', check); window.removeEventListener('resize', check) }
  }, [])

  // Escape closes whatever is open. The page behind the phone menu stays still.
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (shop) { setShop(false); shopBtn.current?.focus() }
      setSearch(false); setMenu(false)
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [shop])
  useEffect(() => {
    if (!menu) return
    const was = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = was }
  }, [menu])
  useEffect(() => { if (search) findBox.current?.focus() }, [search])

  const home = loc.pathname === '/'
  const clear = home && !past && !menu && !shop && !search
  const here = loc.pathname + loc.search
  const on = (to: string) => to === '/' ? home : to === '/contact' ? /^\/(contact|visit)/.test(loc.pathname) : loc.pathname.startsWith(to)
  const shopOn = /^\/(shop|fabrics)/.test(loc.pathname)

  const hoverOpen = () => { clearTimeout(leave.current); setShop(true) }
  const hoverClose = () => { leave.current = window.setTimeout(() => setShop(false), 160) }
  const signIn = () => need('or create an account', () => {})
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const q = find.trim()
    go(q ? `/shop?find=${encodeURIComponent(q)}` : '/shop')
    setFind('')
  }

  const navText = `relative py-2 text-[15px] font-medium tracking-wide transition-colors after:absolute after:inset-x-0 after:bottom-0.5 after:h-[2px] after:origin-left after:rounded-full after:bg-orange after:transition-transform after:duration-300`
  const underline = (active: boolean) => (active ? 'after:scale-x-100' : 'after:scale-x-0 hover:after:scale-x-100')
  const iconBtn = `relative grid h-11 w-11 place-items-center rounded-full transition-colors ${clear ? 'hover:bg-white/15' : 'hover:bg-navy/[.06]'}`

  return (
    <header className={`${home ? 'fixed inset-x-0' : 'sticky'} top-0 z-40 transition-colors duration-300 ${clear ? 'text-white' : 'bg-white/98 text-navy backdrop-blur-md'}`}>
      <div className="kente" />
      <div className={`border-b transition-colors ${clear ? 'border-transparent' : 'border-line'}`}>
        <div className="wrap grid h-[76px] grid-cols-[1fr_auto] items-center gap-4 lg:h-[88px] lg:grid-cols-[1fr_auto_1fr]">
          <Link to="/" aria-label="Maya's Fabrics, home" className="w-fit shrink-0"><LiveLogo light={clear} /></Link>

          {/* Desktop menu */}
          <nav aria-label="Main" className="hidden lg:block">
            <ul className="flex items-center gap-9 xl:gap-11">
              <li><Link to="/" aria-current={home ? 'page' : undefined} className={`${navText} ${underline(home)}`}>Home</Link></li>
              <li onMouseEnter={hoverOpen} onMouseLeave={hoverClose}>
                <button ref={shopBtn} type="button" aria-expanded={shop} aria-controls={panelId} onClick={() => setShop(!shop)}
                  className={`${navText} ${underline(shopOn || shop)} flex items-center gap-1.5`}>
                  Shop <Chevron open={shop} />
                </button>
              </li>
              {main.slice(1).map(([to, name]) => (
                <li key={to}><Link to={to} aria-current={on(to) ? 'page' : undefined} className={`${navText} ${underline(on(to))}`}>{name}</Link></li>
              ))}
            </ul>
          </nav>

          {/* Icons */}
          <div className="-mr-2 flex items-center justify-self-end sm:gap-1">
            <button type="button" onClick={() => setSearch(!search)} aria-expanded={search} aria-label="Search the shop" className={iconBtn}><SearchIcon /></button>
            {user
              ? <Link to="/account" aria-label={`Your account, ${user.name}`} title="Your account" className={`${iconBtn} max-sm:hidden`}>
                  <span className={`grid h-7 w-7 place-items-center rounded-full text-[13px] font-bold ${clear ? 'bg-white text-navy' : 'bg-navy text-white'}`}>{user.name.trim()[0]?.toUpperCase() || <UserIcon />}</span>
                </Link>
              : <button type="button" onClick={signIn} aria-label="Sign in or create an account" title="Sign in" className={`${iconBtn} max-sm:hidden`}><UserIcon /></button>}
            <Link to="/favourites" aria-label={`Wish list, ${favs.length} saved`} title="Wish list" className={iconBtn}>
              <HeartIcon className="h-[22px] w-[22px]" /><Badge n={favs.length} />
            </Link>
            <button type="button" onClick={() => setCartOpen(true)} aria-label={`Cart, ${count} ${count === 1 ? 'item' : 'items'}`} title="Cart" className={iconBtn}>
              <BagIcon /><Badge n={count} />
            </button>
            <button type="button" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-controls="menu" aria-label={menu ? 'Close menu' : 'Open menu'} className={`${iconBtn} lg:hidden`}>
              <span aria-hidden="true" className="relative block h-3.5 w-5">
                {[0, 1, 2].map((i) => (
                  <span key={i} className={`absolute left-0 block h-[2px] w-5 rounded-full bg-current transition-all duration-300 ${
                    i === 0 ? (menu ? 'top-1.5 rotate-45' : 'top-0') : i === 1 ? (menu ? 'top-1.5 opacity-0' : 'top-1.5') : (menu ? 'top-1.5 -rotate-45' : 'top-3')}`} />
                ))}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Search bar */}
      {search && (
        <div className="absolute inset-x-0 top-full border-b border-line bg-white text-ink shadow-[0_18px_40px_rgb(9_38_96/0.12)]">
          <form role="search" onSubmit={submit} className="wrap flex items-center gap-3 py-4">
            <span className="text-soft"><SearchIcon /></span>
            <input ref={findBox} type="search" value={find} onChange={(e) => setFind(e.target.value)} aria-label="Search products"
              placeholder="Search by colour, scent or fabric" className="min-h-12 flex-1 bg-transparent text-lg outline-none placeholder:text-soft" />
            <button type="submit" className="btn-main max-sm:hidden">Search</button>
            <button type="button" onClick={() => setSearch(false)} aria-label="Close search" className="grid h-11 w-11 place-items-center rounded-full text-navy hover:bg-mist">
              <Icon><path d="M6 6l12 12M18 6 6 18" /></Icon>
            </button>
          </form>
        </div>
      )}

      {/* Desktop Shop panel */}
      <div id={panelId} inert={!shop} onMouseEnter={hoverOpen} onMouseLeave={hoverClose}
        className={`absolute inset-x-0 top-full hidden border-b border-line bg-white text-ink shadow-[0_24px_48px_rgb(9_38_96/0.14)] transition duration-200 lg:block ${shop ? 'visible translate-y-0 opacity-100' : 'invisible -translate-y-2 opacity-0'}`}>
        <div className="wrap grid grid-cols-[1fr_1fr_1.15fr] gap-12 py-10">
          {shopMenu.map((g) => (
            <div key={g.name}>
              <p className="mb-4 text-xs font-bold tracking-[.18em] text-soft uppercase">{g.name}</p>
              <ul className="space-y-1">
                {g.links.map(([to, name, note]) => (
                  <li key={to}>
                    <Link to={to} aria-current={here === to ? 'page' : undefined} className="group -mx-3 block rounded-lg px-3 py-2.5 transition-colors hover:bg-mist">
                      <span className="flex items-center gap-2 font-semibold text-navy">
                        {name}
                        <Icon className="h-4 w-4 -translate-x-1 text-orange opacity-0 transition duration-200 group-hover:translate-x-0 group-hover:opacity-100"><path d="M5 12h14M13 6l6 6-6 6" /></Icon>
                      </span>
                      <span className="mt-0.5 block text-sm text-soft">{note}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              {g.name === 'Fragrances' && (
                <Link to="/shop?group=fragrance" tabIndex={-1} aria-hidden="true" className="group mt-5 block overflow-hidden rounded-2xl">
                  <img src="/images/perfume-shelf.webp" alt="" loading="lazy" className="h-40 w-full object-cover transition-transform duration-700 group-hover:scale-105" />
                </Link>
              )}
            </div>
          ))}
          <Link to="/shop" className="group relative isolate flex min-h-60 flex-col justify-end overflow-hidden rounded-2xl p-6 text-white">
            <img src="/images/shop.webp" alt="" loading="lazy" className="absolute inset-0 -z-10 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
            <span className="absolute inset-0 -z-10 bg-gradient-to-t from-navy/90 via-navy/35 to-transparent" />
            <span className="text-xs font-bold tracking-[.18em] text-gold uppercase">Shop all</span>
            <span className="mt-1 font-display text-2xl">Every product in the store</span>
            <span className="mt-3 inline-flex items-center gap-2 text-sm font-semibold">
              Browse everything
              <Icon className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"><path d="M5 12h14M13 6l6 6-6 6" /></Icon>
            </span>
          </Link>
        </div>
      </div>

      {/* Phone menu */}
      {menu && (
        <nav id="menu" aria-label="Main" className="absolute inset-x-0 top-full h-[calc(100dvh-84px)] overflow-y-auto border-t border-line bg-white text-ink lg:hidden">
          <ul className="wrap pt-2 pb-4">
            <li><Link to="/" className="flex min-h-14 items-center border-b border-line font-display text-2xl text-navy">Home</Link></li>
            <li className="border-b border-line">
              <button type="button" onClick={() => setShopList(!shopList)} aria-expanded={shopList} aria-controls="menu-shop"
                className="flex min-h-14 w-full items-center justify-between font-display text-2xl text-navy">
                Shop <Chevron open={shopList} />
              </button>
              <div id="menu-shop" className={`grid transition-[grid-template-rows] duration-300 ${shopList ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                <div className="overflow-hidden" inert={!shopList}>
                  <Link to="/shop" className="mb-4 flex min-h-12 items-center justify-between rounded-xl bg-navy px-4 font-semibold text-white">
                    Shop all products <Icon className="h-4 w-4"><path d="M5 12h14M13 6l6 6-6 6" /></Icon>
                  </Link>
                  {shopMenu.map((g) => (
                    <div key={g.name} className="mb-4">
                      <p className="mb-1 px-1 text-xs font-bold tracking-[.18em] text-soft uppercase">{g.name}</p>
                      <ul>
                        {g.links.map(([to, name]) => (
                          <li key={to}><Link to={to} className="flex min-h-12 items-center rounded-lg px-3 text-lg font-medium text-navy hover:bg-mist">{name}</Link></li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            </li>
            {main.slice(1).map(([to, name]) => (
              <li key={to}><Link to={to} className="flex min-h-14 items-center border-b border-line font-display text-2xl text-navy">{name}</Link></li>
            ))}
          </ul>
          <div className="wrap space-y-3 pb-10">
            {user
              ? <Link to="/account" className="btn-main w-full"><UserIcon /> Your account</Link>
              : <button type="button" onClick={() => { setMenu(false); signIn() }} className="btn-main w-full"><UserIcon /> Sign in or create account</button>}
            <a href={waLink(settings, 'Hello Maya’s Fabrics, I have a question.')} className="btn-sun w-full">Chat on WhatsApp</a>
          </div>
        </nav>
      )}
    </header>
  )
}
