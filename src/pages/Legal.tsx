import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useShop } from '../lib/shop'
import { useTitle } from '../lib/util'

const UPDATED = '26 December 2026'

function Page({ title, children }: { title: string; children: ReactNode }) {
  useTitle(title)
  return (
    <article className="wrap max-w-3xl pt-10 text-lg leading-relaxed [&_h2]:mt-10 [&_h2]:mb-3 [&_h2]:text-2xl [&_li]:mt-1.5 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-6">
      <p className="rounded-md bg-gold/40 px-4 py-3 text-base font-semibold text-navy">
        Draft for the owner to review. This is a plain-language starting point, not legal advice. Please have it checked before the shop opens to real customers.
      </p>
      <h1 className="mt-8 text-4xl sm:text-5xl">{title}</h1>
      <p className="text-soft">Last updated {UPDATED}</p>
      {children}
    </article>
  )
}

export function Privacy() {
  const { settings: s } = useShop()
  return (
    <Page title="Privacy policy">
      <p>Maya’s Fabrics (“we”) runs this website and our shop at {s.address.replace(/\n/g, ', ')}, Accra, Ghana. This page explains what we collect about you, why, who helps us, and your rights. We follow Ghana’s Data Protection Act, 2012 (Act 843).</p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Your account:</strong> your name, email address and password. Your password is stored scrambled (hashed) by our sign-in provider. We can never see it.</li>
        <li><strong>If you use Google to sign in:</strong> your name and email address from Google. We do not get your Google password.</li>
        <li><strong>Your orders:</strong> your name, phone number, delivery area and address, any note you add, what you bought, prices, and whether it is paid.</li>
        <li><strong>Ratings:</strong> the name you choose to show, your stars and your comment.</li>
        <li><strong>Favourites:</strong> the products you save.</li>
        <li><strong>Security records:</strong> when you sign in, and which changes our staff make to orders and products. We keep a shortened, scrambled form of your internet address for a short time to stop abuse, such as too many orders in a few minutes.</li>
        <li><strong>On your device:</strong> your cart and your sign-in session are kept in your browser’s storage. We do not use advertising or tracking cookies.</li>
      </ul>

      <h2>Why we use it</h2>
      <ul>
        <li>To run your account, take your order, deliver it or have it ready for pickup, and contact you about it.</li>
        <li>To take payment and check that it arrived.</li>
        <li>To keep the shop safe: to stop fake accounts, stolen passwords and fraud.</li>
        <li>To keep sales records, as the law requires.</li>
      </ul>
      <p>We do not sell your information, and we do not use it for advertising.</p>

      <h2>Who helps us</h2>
      <ul>
        <li><strong>Supabase</strong> stores the shop’s database, accounts and photos.</li>
        <li><strong>Vercel</strong> hosts the website.</li>
        <li><strong>Paystack</strong> handles mobile money and card payments. When you pay online, Paystack receives your email address, order number and the amount from us. Your card or mobile money details go to Paystack, not to us. We keep only the payment number, amount, time and whether you paid by card or mobile money.</li>
        <li><strong>Google</strong>, only if you choose “Continue with Google”.</li>
        <li><strong>Cloudflare Turnstile</strong> checks that a real person is signing in. It may look at your browser and internet address.</li>
        <li><strong>Have I Been Pwned</strong> helps us warn you when a new password has appeared in a data leak elsewhere. Only the first 5 characters of a scrambled form of the password are sent, never the password itself.</li>
        <li><strong>WhatsApp</strong>, only if you choose to message us there.</li>
        <li><strong>Our email provider</strong> sends account emails, such as confirmation and password reset links.</li>
      </ul>
      <p>Some of these companies store information outside Ghana. We choose providers that protect it with encryption and access controls.</p>

      <h2>How long we keep it</h2>
      <ul>
        <li>Your account and favourites: until you delete your account.</li>
        <li>Orders: kept for our business and tax records, for as long as Ghanaian law requires. If you delete your account, they stay, but no longer linked to it.</li>
        <li>Ratings: until you or we remove them. If you delete your account, they stay under the name you gave.</li>
        <li>Abuse-prevention records: a few days.</li>
      </ul>

      <h2>Your rights</h2>
      <p>You can ask to see the information we hold about you, ask us to correct it, or ask us to delete it, unless we must keep it by law. You can change your name, email and password, and delete your account, on your <Link to="/account" className="link">account page</Link>. For anything else, contact us on {s.phone} or WhatsApp. You can also complain to Ghana’s Data Protection Commission.</p>

      <h2>Keeping it safe</h2>
      <p>All connections to this site are encrypted. Only the owner and approved staff can see orders, and they must use a second step (an authenticator app) to sign in. Every change to an order or product is recorded.</p>

      <h2>Changes</h2>
      <p>If we change this policy, we will update this page and the date at the top.</p>
    </Page>
  )
}

export function Terms() {
  const { settings: s } = useShop()
  return (
    <Page title="Terms of use">
      <p>These terms apply when you use this website or buy from Maya’s Fabrics. By creating an account or placing an order, you agree to them.</p>

      <h2>Your account</h2>
      <ul>
        <li>Give us your real name and an email address you can open. You must confirm your email before you can order.</li>
        <li>Keep your password to yourself. Tell us at once if you think someone else used your account.</li>
        <li>We may close an account that is used for fraud or abuse.</li>
      </ul>

      <h2>Products and prices</h2>
      <ul>
        <li>Photos show the real fabric, but colours can look a little different on screens.</li>
        <li>Prices are in Ghana cedis (GH₵). Some items say “price on request”: we confirm those with you on WhatsApp before you pay.</li>
        <li>If a price changes while it is in your cart, we show you the new total before you order. You are never charged a different amount without being told.</li>
        <li>We hold the stock for your order while you pay: 30 minutes for online payment, or 24 hours for orders we confirm on WhatsApp. After that, the stock may go to someone else.</li>
      </ul>

      <h2>Payment</h2>
      <ul>
        <li>Online payments, when available, go through Paystack. An order is paid only when Paystack confirms it to us.</li>
        <li>For WhatsApp orders, we agree payment with you in the chat.</li>
      </ul>

      <h2>Delivery and pickup</h2>
      <p>We deliver on the days shown at checkout. The delivery fee depends on your area; if your area is not listed, we agree the fee with you. You can also collect from our shop, open {s.hours}.</p>

      <h2>Returns and problems</h2>
      <p>Fabric cut to your length cannot usually be returned unless it is faulty. If something is wrong with your order, contact us within 3 days on {s.phone} or WhatsApp, and we will sort it out with you. This does not affect your rights under Ghanaian law.</p>

      <h2>Using the site fairly</h2>
      <p>Do not try to break, overload or get around the security of this site, or place orders you do not mean to pay for.</p>

      <h2>Privacy</h2>
      <p>Our <Link to="/privacy" className="link">privacy policy</Link> explains how we use your information.</p>

      <h2>Contact</h2>
      <p>Maya’s Fabrics, {s.address.replace(/\n/g, ', ')}, Accra. Phone {s.phone}.</p>
    </Page>
  )
}
