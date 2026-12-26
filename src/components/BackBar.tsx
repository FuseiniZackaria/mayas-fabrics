import { useLocation, useNavigate } from 'react-router-dom'

/** Back button under the header on every page but Home. Goes to the page the shopper came from. */
export default function BackBar() {
  const { pathname, key } = useLocation()
  const go = useNavigate()
  if (pathname === '/') return null
  const back = () => {
    // After an order there is no use going back to the checkout form.
    if (pathname.startsWith('/order/')) go('/shop')
    // "default" means they landed here first, from a shared link, so there is no page behind this one.
    else if (key === 'default') go(/^\/shop\/|^\/checkout/.test(pathname) ? '/shop' : '/')
    else go(-1)
  }
  return (
    <div className="border-b border-line bg-white">
      <div className="wrap py-1.5">
        <button type="button" onClick={back} className="-ml-3 inline-flex min-h-11 items-center gap-2 rounded-md px-3 font-semibold text-navy hover:bg-mist">
          <svg viewBox="0 0 20 20" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12.500 4 6.500 10l6 6" /></svg>
          Back
        </button>
      </div>
    </div>
  )
}
