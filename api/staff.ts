import { caller, db, json, limit, readJson, secondsSince, siteUrl, teamRole, type Caller } from './_shared.js'
import type { SupabaseClient } from '@supabase/supabase-js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Only the owner, in a session that passed MFA. Changes also need an authenticator code from the last 5 minutes. */
async function owner(sb: SupabaseClient, req: Request, change: boolean): Promise<Caller | Response> {
  const who = await caller(sb, req)
  if (!who) return json({ error: 'Sign in again.' }, 401)
  if ((await teamRole(sb, who)) !== 'owner') return json({ error: 'Only the owner can manage staff.' }, 403)
  if (change && secondsSince(who, 'totp') > 300) return json({ error: 'Enter a fresh code from your authenticator app, then try again.', code: 'fresh_mfa' }, 403)
  return who
}

export async function GET(request: Request): Promise<Response> {
  try {
    const sb = db()
    const who = await owner(sb, request, false)
    if (who instanceof Response) return who
    const { data, error } = await sb.rpc('list_team')
    if (error) throw error
    return json({ team: data })
  } catch (e) {
    console.error('Team list failed', (e as Error).message)
    return json({ error: 'The team list could not load.' }, 500)
  }
}

/** Adds staff. Until email sending is set up, the person must already have a confirmed account. */
export async function POST(request: Request): Promise<Response> {
  const body = await readJson<{ email?: unknown }>(request, 2_048)
  if (body instanceof Response) return body
  try {
    const sb = db()
    const who = await owner(sb, request, true)
    if (who instanceof Response) return who
    const wait = await limit(sb, `staff:user:${who.user.id}`, 10, 86_400)
    if (wait) return wait
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json({ error: 'Enter a full email address.' }, 400)

    const { data: found } = await sb.rpc('find_user_by_email', { p_email: email })
    let person = (found as { id: string; confirmed: boolean }[] | null)?.[0]
    if (person && !person.confirmed) return json({ error: 'That person has not confirmed their email yet. Ask them to open the link we sent them, then try again.' }, 400)
    if (!person) {
      if (process.env.EMAIL_SENDING_READY !== 'true') return json({ error: 'No confirmed account uses that email yet. Ask them to create an account on the shop and confirm their email, then add them again.' }, 400)
      const { data, error } = await sb.auth.admin.inviteUserByEmail(email, { redirectTo: `${siteUrl(request)}/auth/callback?next=${encodeURIComponent('/admin')}` })
      if (error || !data.user) { console.error('Invite failed', error?.code); return json({ error: 'The invitation could not be sent. Try again later.' }, 502) }
      person = { id: data.user.id, confirmed: false }
    }
    if (person.id === who.user.id) return json({ error: 'You are already the owner.' }, 400)
    const { data: result, error } = await sb.rpc('add_team_member', { p_user: person.id, p_actor: who.user.id })
    if (error) throw error
    return json({ message: result === 'already' ? 'That person is already on the team.' : person.confirmed ? 'Added. They can sign in to /admin now and set up their authenticator app.' : 'Invitation sent. They must open the email, choose a password, then set up their authenticator app at /admin.' })
  } catch (e) {
    console.error('Add staff failed', (e as Error).message)
    return json({ error: 'That person could not be added. Try again.' }, 500)
  }
}

/** Removes staff. Their access ends at once, even if they are still signed in, because the database checks each time. */
export async function DELETE(request: Request): Promise<Response> {
  const body = await readJson<{ userId?: unknown }>(request, 1_024)
  if (body instanceof Response) return body
  try {
    const sb = db()
    const who = await owner(sb, request, true)
    if (who instanceof Response) return who
    const id = typeof body.userId === 'string' && UUID.test(body.userId) ? body.userId : ''
    if (!id) return json({ error: 'Choose who to remove.' }, 400)
    if (id === who.user.id) return json({ error: 'You cannot remove yourself. The shop must always have an owner.' }, 400)
    const { data: result, error } = await sb.rpc('remove_team_member', { p_user: id, p_actor: who.user.id })
    if (error) throw error
    if (result !== 'removed') return json({ error: 'Only staff can be removed here.' }, 400)
    return json({ ok: true })
  } catch (e) {
    console.error('Remove staff failed', (e as Error).message)
    return json({ error: 'That person could not be removed. Try again.' }, 500)
  }
}
