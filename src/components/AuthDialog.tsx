import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { useShop } from '../lib/shop'
import AuthForm from './AuthForm'

/** Opens when someone who is not signed in tries to save, buy or rate. Afterwards it finishes what they were doing. */
export default function AuthDialog() {
  const { asking, cancelAsk, finishAsk } = useShop()
  const ref = useRef<HTMLDialogElement>(null)
  const { pathname } = useLocation(), was = useRef(pathname)
  useEffect(() => {
    const d = ref.current!
    if (asking && !d.open) d.showModal()
    if (!asking && d.open) d.close()
  }, [asking])
  // Moving to another page (for example "check your email") closes the pop-up.
  useEffect(() => { if (was.current !== pathname && asking) cancelAsk(); was.current = pathname }, [pathname, asking, cancelAsk])
  return (
    <dialog ref={ref} onClose={cancelAsk} onClick={(e) => e.target === e.currentTarget && cancelAsk()} aria-labelledby="auth" className="max-h-[92dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-3xl bg-white text-ink">
      {asking && (
        <div className="p-6 sm:p-7">
          <div className="mb-5 flex items-start justify-between gap-4">
            <h2 id="auth" className="text-2xl leading-tight">Sign in {asking.why}</h2>
            <button type="button" onClick={cancelAsk} className="min-h-11 shrink-0 px-1 font-semibold text-navy">Close</button>
          </div>
          <AuthForm done={finishAsk} />
        </div>
      )}
    </dialog>
  )
}
