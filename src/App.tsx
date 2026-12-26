import { lazy, Suspense, useEffect } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation, Link } from 'react-router-dom'
import Intro from './components/Intro'
import Header from './components/Header'
import Footer from './components/Footer'
import BackBar from './components/BackBar'
import Cart from './components/Cart'
import AuthDialog from './components/AuthDialog'
import QuickAdd from './components/QuickAdd'
import Home from './pages/Home'
import Shop from './pages/Shop'
import ProductPage from './pages/Product'
import CloseUps from './pages/CloseUps'
import Checkout from './pages/Checkout'
import OrderPage from './pages/Order'
import Favourites from './pages/Favourites'
import Account from './pages/Account'
import About from './pages/About'
import Contact from './pages/Contact'
import { AuthCallback, ForgotPassword, Login, Register, RequireUser, ResetPassword, VerifyEmail } from './pages/auth/AuthPages'
import { Privacy, Terms } from './pages/Legal'
import { setupError } from './lib/db'
import { useShop } from './lib/shop'
import { useTitle } from './lib/util'

const Admin = lazy(() => import('./pages/admin/Admin'))

function ScrollUp() {
  const { pathname, hash } = useLocation()
  useEffect(() => { if (!hash) window.scrollTo({ top: 0, behavior: 'instant' }) }, [pathname, hash])
  return null
}

function Storefront() {
  const { error, note } = useShop()
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">Skip to the shop</a>
      <Intro />
      <Header />
      {error && <p role="alert" className="bg-gold px-5 py-3 text-center font-semibold text-navy">{error}</p>}
      <main id="main" className="min-h-[60vh]"><BackBar /><Outlet /></main>
      <Footer />
      <Cart />
      <QuickAdd />
      <AuthDialog />
      <p role="status" className={`pointer-events-none fixed inset-x-0 bottom-6 z-50 mx-auto w-fit max-w-[90vw] rounded-full bg-ink px-5 py-3 font-semibold text-white shadow-xl transition-opacity duration-300 ${note ? 'opacity-100' : 'opacity-0'}`}>{note}</p>
    </>
  )
}

function NotFound() {
  useTitle('Page not found')
  return (
    <div className="wrap py-24">
      <h1 className="text-4xl">This page is not here</h1>
      <p className="mt-4 mb-8">The link may be old, or the product may have sold out.</p>
      <Link to="/shop" className="btn-main">Go to the shop</Link>
    </div>
  )
}

/** A live build without its database keys says so plainly, instead of quietly running as a demo. */
function SetupError() {
  return (
    <main className="grid min-h-dvh place-items-center bg-mist p-6">
      <div className="max-w-lg rounded-3xl bg-white p-8">
        <img src="/images/logo.webp" alt="Maya's Fabrics" className="h-20" />
        <h1 className="mt-5 text-3xl">We will be back soon</h1>
        <p className="mt-3 text-lg">{setupError}</p>
      </div>
    </main>
  )
}

export default function App() {
  if (setupError) return <SetupError />
  return (
    <>
      <ScrollUp />
      <Routes>
        <Route element={<Storefront />}>
          <Route index element={<Home />} />
          <Route path="shop" element={<Shop />} />
          <Route path="shop/:slug" element={<ProductPage />} />
          <Route path="fabrics/:who" element={<CloseUps />} />
          <Route path="checkout" element={<RequireUser><Checkout /></RequireUser>} />
          <Route path="order/:ref" element={<RequireUser><OrderPage /></RequireUser>} />
          <Route path="favourites" element={<RequireUser><Favourites /></RequireUser>} />
          <Route path="account" element={<RequireUser><Account /></RequireUser>} />
          <Route path="login" element={<Login />} />
          <Route path="register" element={<Register />} />
          <Route path="verify-email" element={<VerifyEmail />} />
          <Route path="forgot-password" element={<ForgotPassword />} />
          <Route path="reset-password" element={<ResetPassword />} />
          <Route path="auth/callback" element={<AuthCallback />} />
          <Route path="privacy" element={<Privacy />} />
          <Route path="terms" element={<Terms />} />
          <Route path="about" element={<About />} />
          <Route path="contact" element={<Contact />} />
          {/* Old links and shared addresses still work */}
          <Route path="visit" element={<Navigate to="/contact" replace />} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route path="admin/*" element={<Suspense fallback={<p className="p-10">Opening the shop manager…</p>}><Admin /></Suspense>} />
      </Routes>
    </>
  )
}
