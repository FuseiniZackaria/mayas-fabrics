import { useEffect } from 'react'
import type { Settings } from './types'

export const money = (n: number) =>
  `GH₵${n.toLocaleString('en-GH', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`

export const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`

export const waLink = (s: Settings, text: string) => `https://wa.me/${s.whatsapp}?text=${encodeURIComponent(text)}`

export const slugify = (t: string) =>
  t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const dayNames = DAYS

export const listWords = (w: string[]) => (w.length < 2 ? w.join('') : `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}`)

/** The first delivery day after today, skipping dates the owner has blocked. Ghana is on UTC all year. */
export function nextDelivery(s: Settings, from = new Date()): string | null {
  for (let i = 1; i <= 60; i++) {
    const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate() + i))
    if (s.delivery_days.includes(d.getUTCDay()) && !s.no_delivery_dates.includes(d.toISOString().slice(0, 10)))
      return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
  }
  return null
}

export function useTitle(title: string) {
  useEffect(() => { document.title = title ? `${title} | Maya's Fabrics` : "Maya's Fabrics: lace, African prints and fragrance in Accra" }, [title])
}

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
