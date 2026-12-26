import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import AccountSecurity from '../components/AccountSecurity'
import { getMyOrders } from '../lib/db'
import { useShop } from '../lib/shop'
import type { Order, OrderStatus } from '../lib/types'
import { money, plural, useTitle } from '../lib/util'

const names: Record<OrderStatus, string> = { new: 'Received', confirmed: 'Confirmed', ready: 'Ready', completed: 'Completed', cancelled: 'Cancelled' }

/** Only reached through RequireUser, so a signed-in customer is always here. */
export default function Account() {
  useTitle('Your account')
  const { user, favs } = useShop()
  const [orders, setOrders] = useState<Order[] | null>(null), [error, setError] = useState('')
  useEffect(() => { setOrders(null); if (user) getMyOrders(user).then(setOrders, () => setError('Your orders could not load. Refresh the page to try again.')) }, [user])
  if (!user) return null
  return (
    <div className="wrap pt-10">
      <div><h1 className="text-4xl sm:text-5xl">Hello, {user.name.split(' ')[0]}</h1><p className="mt-2 text-soft">{user.email}</p></div>
      <Link to="/favourites" className="link mt-8 inline-block text-lg">Your favourites ({favs.length})</Link>
      <h2 className="mt-10 text-3xl">Your orders</h2>
      {error && <p role="alert" className="mt-4 font-semibold text-[#b3261e]">{error}</p>}
      {orders && !orders.length && <><p className="mt-4 mb-6 text-lg">No orders yet.</p><Link to="/shop" className="btn-main">Start shopping</Link></>}
      <ul className="mt-6 grid gap-4 empty:hidden md:grid-cols-2">
        {orders?.map((o) => (
          <li key={o.id}>
            <Link to={`/order/${o.ref}`} className="block rounded-3xl border border-line p-5 hover:border-navy">
              <p className="flex justify-between gap-3 font-semibold text-navy"><span>{o.ref}</span><span>{names[o.status]}</span></p>
              <p className="text-sm text-soft">{new Date(o.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
              <ul className="mt-3 text-[.95rem]">{o.items.map((i, k) => <li key={k}>{i.name}{i.option && `, ${i.option}`}: {plural(i.qty, i.unit)}</li>)}</ul>
              <p className="mt-3 font-semibold">{o.items.some((i) => i.price === null) ? 'Total to be confirmed' : money(o.total)}</p>
            </Link>
          </li>
        ))}
      </ul>
      <AccountSecurity />
    </div>
  )
}
