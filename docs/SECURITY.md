# Maya's Fabrics: security guide

For the shop owner and whoever looks after the website. Keep this file up to date.

## Who can do what

The database enforces every rule below. Hiding a button on screen is only a convenience.
"With MFA" means the person entered a code from their authenticator app in this sign-in session.

| Action | Visitor | Customer | Staff (with MFA) | Owner (with MFA) |
|---|---|---|---|---|
| See published products, prices, ratings | Yes | Yes | Yes | Yes |
| See hidden products | No | No | Yes | Yes |
| Add, change or delete products, prices, stock, photos | No | No | No | Yes |
| Change shop details | No | No | No | Yes |
| Send a rating | No | Yes, own | Yes, own | Yes |
| Approve, add or delete ratings | No | No | No | Yes |
| Save favourites | No | Own only | Own only | Own only |
| Place an order | No | Yes, after confirming email | Yes | Yes |
| See an order | No | Own only | All | All |
| Move an order to confirmed, ready, completed | No | No | Yes | Yes |
| Cancel an order, or move it back to new | No | No | No | Yes |
| Mark a WhatsApp order as paid | No | No | No | Yes |
| Mark an online order as paid | No | No | No | No. Only Paystack's answer to our server. |
| Clear a "Needs checking" note | No | No | No | Yes |
| See payment records | No | No | No | Yes |
| See or manage staff | No | No | No | Yes, with a fresh code |
| See the activity log | No | No | No | Yes |
| Edit or delete the activity log | No | No | No | No |

A team member who signed in with only a password (no MFA code) sees no admin data once migration
`0006_require_admin_mfa.sql` has been run.

Where the rules live:
- `supabase/migrations/0001_roles_and_mfa.sql`: roles, `my_role()`, `is_owner()`, `is_team()`, the last-owner rule, and the row rules.
- `supabase/migrations/0002_activity_log.sql`: the activity log.
- `supabase/migrations/0004_orders_and_stock.sql`: orders and stock.
- `supabase/migrations/0008_paystack.sql`: `create_order`, `set_order_status`, and every payment rule.
- `supabase/migrations/0009_private_review_ids.sql`: hides which account wrote a rating.
- `api/*.ts`: the server functions. Each one checks the person's session again.

## If the owner loses her phone

1. If she added a backup authenticator (Shop manager > Your security), she signs in with the backup, removes the lost one, and adds the new phone.
2. If there is no backup, the person who controls the Supabase project:
   1. Opens Supabase > Authentication > Users and finds the owner's email.
   2. Confirms it really is her: in person, or by a phone call to a number you already know. Never accept an email or WhatsApp message alone.
   3. Deletes her MFA factors for that user (on the user's page, or in the SQL Editor:
      `delete from auth.mfa_factors where user_id = (select id from auth.users where email = 'OWNER@EMAIL');`).
   4. She signs in to `/admin` again. She will be asked to set up a new authenticator app straight away.
   5. She adds a backup authenticator this time.

## Removing staff

Shop manager > Staff > Remove (owner only, needs a fresh code). Their access ends at once, even if they still have the
page open, because the database checks the team list on every request. To be thorough, also ask them to sign out.
If they may know a password or a key, see "If a key leaks" below.

## If a key leaks

Change the key first, then look for damage.

- **Supabase service role key** (`SUPABASE_SERVICE_ROLE_KEY`): this one is the most dangerous. In Supabase, go to Project Settings > API keys and create a new secret key or roll the JWT secret.
  Put the new value in Vercel (Settings > Environment Variables, Production) and in your own `.env`, then redeploy.
  Rolling the JWT secret signs everyone out, which is fine.
- **Supabase anon key**: this one is public by design. You only need to change it if you roll the JWT secret.
- **Paystack secret key** (`PAYSTACK_SECRET_KEY`): someone with it could look at payments and send refunds. In Paystack, open Developers, create a new key, put it in Vercel, redeploy, then remove the old key in Paystack.
- **Paystack signing secret** (`PAYSTACK_WEBHOOK_SECRET`): in Paystack, open Developers > API configuration, rotate the signing secret, put the new one in Vercel and redeploy.
- **Turnstile secret**: rotate it in Cloudflare and paste the new secret into Supabase > Authentication > Attack Protection.
- **RATE_LIMIT_SALT**: change it to any new random text in Vercel and redeploy.

Afterwards, read the Activity page and the Orders page for anything you did not do.

## Backups on the Free plan

The Free plan does not give you backups you can download and restore yourself. Do this at least weekly, and before
running any new database file:
1. In Supabase > Table Editor, export `products`, `settings`, `orders` and `reviews` as CSV. Store them somewhere private.
2. Better: ask the developer to run `npx supabase db dump --data-only` against the project's connection string and keep the file safe.

Never email these files. They hold customer names, phones and addresses.

## If an account is stolen

**A customer's account:** in Supabase > Authentication > Users, find the user and sign them out of all sessions, or
send a password reset. Then ask them to change their password and use "Sign out on all devices".

**A staff account:** remove them from the team first (Shop manager > Staff). Then deal with the account as above.

**The owner's account:**
1. Sign in and use "Sign out on all devices" from the account page, then change the password.
2. If you cannot sign in, the person who controls the Supabase project sends a password reset, and if needed removes the MFA factors as described above.
3. Check the Activity page for changes you did not make, and undo them.
4. If keys may have been seen, rotate them (see "If a key leaks").

## Things to know

- Sessions live in the browser. The site never puts user content into the page as raw HTML, and the Content Security Policy blocks scripts from other websites.
- Sign-in attempts are limited by Supabase itself (Authentication > Rate Limits). Accounts are never locked completely, so a stranger cannot lock out a real customer.
- Our own server functions have their own limits, kept in the database: checkout 5 per 10 minutes per customer, order lookups 60 per minute, staff invites 10 per day,
  payment start 10 per 10 minutes, payment checks 30 per 5 minutes.
- An online order is marked paid only when Paystack itself tells our server "success", for our own reference, in Ghana cedis, for the full amount, in the right mode (test or live). Coming back to our site from Paystack is never taken as proof. Anything that does not match is kept and shown as "Needs checking".
- We keep the payment reference, Paystack's transaction number, amount, currency, status, channel and time. We never receive card numbers or PINs, and never save card details from Paystack.
- After "Sign out on all devices", a copied sign-in pass can still read that person's own data for up to one hour, because the database trusts a pass until it runs out. Ordering and payment stop at once. Removed staff lose access at once.
