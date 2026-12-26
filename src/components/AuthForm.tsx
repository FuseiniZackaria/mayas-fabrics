import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useShop } from '../lib/shop'
import { ForgotForm, RegisterForm, SignInForm } from './auth/forms'
import { GoogleButton } from './auth/parts'

/** Sign in or create a customer account, inside the pop-up. Uses the same form parts as the full pages. */
export default function AuthForm({ start = 'in', done }: { start?: 'in' | 'new'; done?: () => void }) {
  const { keepForRedirect } = useShop()
  const loc = useLocation()
  const [mode, setMode] = useState<'in' | 'new' | 'forgot'>(start)
  const here = loc.pathname + loc.search
  const finish = () => done?.()
  const swap = (m: typeof mode) => () => setMode(m)
  return (
    <div>
      {mode !== 'forgot' && (
        <div role="group" aria-label="Sign in or create an account" className="mb-5 flex overflow-hidden rounded-full border-2 border-navy">
          {(['in', 'new'] as const).map((m) => <button key={m} type="button" aria-pressed={mode === m} onClick={swap(m)} className={`min-h-11 flex-1 font-semibold ${mode === m ? 'bg-navy text-white' : 'text-navy'}`}>{m === 'in' ? 'Sign in' : 'Create account'}</button>)}
        </div>
      )}
      {mode !== 'forgot' && <div className="mb-4"><GoogleButton next={here} before={keepForRedirect} /></div>}
      {mode === 'in' && <SignInForm done={finish} forgot={<button type="button" onClick={swap('forgot')} className="link">Forgot your password?</button>} />}
      {mode === 'new' && <RegisterForm next={here} done={finish} />}
      {mode === 'forgot' && <ForgotForm after={<button type="button" onClick={swap('in')} className="link">Back to sign in</button>} />}
    </div>
  )
}
