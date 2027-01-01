/** Everything in /dev is for a developer's own computer. It refuses to run anywhere that looks like the live site. */
export function onlyLocal() {
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') throw new Error('The files in /dev are for local work and tests only.')
}
