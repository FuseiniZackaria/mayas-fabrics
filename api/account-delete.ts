import { caller, db, json, limit, readJson, secondsSince } from './_shared.js'

/**
 * Deletes the caller's own account. They must have proved who they are in the last 10 minutes.
 * The login and favourites are removed. Orders stay for the shop's records, no longer linked to the account.
 * Ratings stay under the name the customer gave. The last owner cannot delete herself (the database refuses).
 */
export async function POST(request: Request): Promise<Response> {
  const body = await readJson<unknown>(request, 256)
  if (body instanceof Response) return body
  try {
    const sb = db()
    const who = await caller(sb, request)
    if (!who) return json({ error: 'Sign in again.' }, 401)
    const wait = await limit(sb, `delete:user:${who.user.id}`, 5, 3600)
    if (wait) return wait
    if (secondsSince(who) > 600) return json({ error: 'For your safety, confirm it is you again, then delete.', code: 'reauth' }, 403)

    const { data: me } = await sb.from('admins').select('role').eq('user_id', who.user.id).maybeSingle()
    if (me?.role === 'owner') {
      const { count } = await sb.from('admins').select('user_id', { count: 'exact', head: true }).eq('role', 'owner')
      if ((count ?? 0) <= 1) return json({ error: 'You are the shop’s only owner, so this account cannot be deleted. Make someone else an owner first.', code: 'last_owner' }, 409)
    }
    const { error } = await sb.auth.admin.deleteUser(who.user.id)
    if (error) {
      console.error('Account delete failed', error.code)
      return json({ error: /owner/i.test(error.message) ? 'The shop must always have an owner, so this account cannot be deleted.' : 'Your account could not be deleted. Try again.' }, 500)
    }
    return json({ ok: true })
  } catch (e) {
    console.error('Account delete failed', (e as Error).message)
    return json({ error: 'Your account could not be deleted. Try again.' }, 500)
  }
}
