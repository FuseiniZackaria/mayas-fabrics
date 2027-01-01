import { useEffect, useState } from 'react'
import { getPaymentStatus, type PaymentStatus } from '../../lib/db'

/** Tells the owner when online payment is switched on but not ready, or only in test mode. Shows names of settings only. */
export default function PaymentNotice() {
  const [s, setS] = useState<PaymentStatus | null>(null)
  useEffect(() => { void getPaymentStatus().then(setS) }, [])
  if (!s) return null
  return (
    <>
      {s.problems.length > 0 && (
        <div role="alert" className="mb-3 rounded-md bg-[#fdecea] px-4 py-3 text-[#8c1d18]">
          <p className="font-semibold">Online payment is switched on, but it is not ready. Customers see “coming soon”.</p>
          <ul className="list-disc pl-5">{s.problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </div>
      )}
      {s.available && s.mode === 'test' && <p className="mb-3 rounded-md bg-gold px-4 py-3 font-semibold text-navy">Paystack is in test mode. No real money is taken, so do not send goods for orders marked TEST.</p>}
      {s.unmatched > 0 && <p className="mb-3 rounded-md bg-[#fdecea] px-4 py-3 font-semibold text-[#8c1d18]">{s.unmatched === 1 ? '1 Paystack payment or refund matches' : `${s.unmatched} Paystack payments or refunds match`} no order here. Look in your Paystack dashboard.</p>}
    </>
  )
}
