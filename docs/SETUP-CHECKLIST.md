# Setup checklist

Do these in order. Tick each one off. You do not need to be a security expert: copy exactly what is written.
Replace `YOUR-SITE` with your live address (for now, your `something.vercel.app` address).

---

## 1. Database files and the owner

In Supabase, open **SQL Editor > New query**. Paste each file's whole contents, press **Run**, and wait for "Success" before moving on.

**For your current database** (`setup.sql` and `seed.sql` have already been run), run these files in order:
1. `supabase/migrations/0001_roles_and_mfa.sql`
2. `supabase/migrations/0002_activity_log.sql`
3. `supabase/migrations/0003_rate_limits.sql`
4. `supabase/migrations/0004_orders_and_stock.sql`
5. `supabase/migrations/0005_team.sql`
   Then `supabase/migrations/0007_product_costs.sql` (cost and profit on the dashboard).
6. **Do not run `0006` yet.** It comes in step 6.

**For a brand-new database**, run `setup.sql`, then the migrations 0001 to 0005 and 0007, then `seed.sql`.

Then make the owner. In **Authentication > Users**, add her email with a strong password and tick **Auto Confirm User**.
In a new SQL query, with her real email in place of the example:

```sql
insert into public.admins (user_id, role)
select id, 'owner' from auth.users where email = 'owner@example.com'
on conflict (user_id) do update set role = 'owner';
```

It should say "1 row". Every database file can be run again safely, if you are unsure whether it ran.

## 2. Addresses (Authentication > URL Configuration)

- **Site URL:** `https://YOUR-SITE`
- **Redirect URLs:** add each of these:
  - `https://YOUR-SITE/auth/callback**`
  - `http://localhost:5173/auth/callback**` (only on a test project; remove it from the live project before launch)

Then open **Authentication > Emails > Templates** and change each link so it works on any device:

| Template | Link to use |
|---|---|
| Confirm signup | `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=signup` |
| Reset password | `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery` |
| Change email address | `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email_change` |
| Invite user | `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=invite&next=/admin` |

Keep "Reauthentication" as it is: it sends a code, not a link.

## 3. Sign-in rules (Authentication > Sign In / Providers > Email)

- **Confirm email:** ON. Never turn it off.
- **Minimum password length:** 8.
- **Secure email change:** ON.
- Leave "Leaked password protection" as it is. It needs a paid plan, so the site does this check itself.
- **Authentication > Rate Limits:** keep the defaults, or lower "sign-ins and sign-ups" to about 30 per 5 minutes per IP.

## 4. Google sign-in

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project, then **APIs & Services > OAuth consent screen**. Choose External, enter the shop's name and email, and publish it.
2. Go to **Credentials > Create credentials > OAuth client ID** and choose "Web application".
   - **Authorised JavaScript origins:** `https://YOUR-SITE`
   - **Authorised redirect URIs:** copy the "Callback URL" shown in Supabase > Authentication > Sign In / Providers > Google. It looks like `https://YOUR-PROJECT.supabase.co/auth/v1/callback`.
3. Paste the Client ID and Client Secret into that Supabase Google page, then switch Google **on**.
4. Test it: sign up with email and a password, confirm the email, then sign out and use "Continue with Google" with the same Gmail address. You should land in the **same** account: the same orders and favourites. Supabase joins the two because Google has confirmed the email. Write down the result.

## 5. Turnstile (robot check)

1. In Cloudflare, go to **Turnstile > Add widget**. Name it "Maya's Fabrics", add your site's address as the hostname, and choose **Managed**.
2. Put the **Site key** in Vercel as `VITE_TURNSTILE_SITE_KEY`, then redeploy.
3. Check that the robot check appears on `/login`, `/register`, `/forgot-password`, `/verify-email` and `/admin`.
4. **Only after that**, in Supabase > **Authentication > Attack Protection**, turn on CAPTCHA, choose Cloudflare Turnstile, and paste the **Secret key**. If you turn it on before the site shows the widget, nobody can sign in.

## 6. MFA for the owner, then the database rule

1. The owner opens `https://YOUR-SITE/admin`, signs in, and follows the screen to set up an authenticator app (scan the QR code, enter the 6-digit code).
2. She opens **Your security** and adds a **backup authenticator** on a second device.
3. Now run `supabase/migrations/0006_require_admin_mfa.sql` in the SQL Editor.
4. Check: sign out and sign in again. Admin pages work only after the code is entered.
5. Optional: under **Database > Extensions**, turn on `pg_cron`, then run `0004_orders_and_stock.sql` again. Expired stock holds will then be released every 5 minutes. Without it, they are released whenever the next order is placed.

## 7. Email sending (required before real customers)

Supabase's built-in email is for testing only. It sends a handful of emails an hour, and only to your project's team members.
Real customers cannot receive confirmation or reset emails until this step is done.

1. Buy the shop's domain name and connect it to Vercel.
2. Sign up with an email service that supports SMTP, such as Resend, Brevo, Postmark or Amazon SES. Add your domain and the DNS records they give you (SPF, DKIM).
3. In Supabase, go to **Authentication > Emails > SMTP Settings**, turn on custom SMTP, and enter the host, port, user and password from that service. Use a sender like `shop@yourdomain`.
4. In Vercel, set `EMAIL_SENDING_READY=true` and redeploy.
5. Update **Site URL**, the **Redirect URLs** and Google's **origins** to the new domain. Also update `SITE_URL` in Vercel.

Do not turn off email confirmation to work around this.

## 8. Vercel settings

In Vercel, go to **Project > Settings > Environment Variables**. Fill in **Production** and **Preview** separately.
For Preview, use a separate Supabase test project, not the live one.

| Name | Production | Preview |
|---|---|---|
| `VITE_SUPABASE_URL` | live project URL | test project URL |
| `VITE_SUPABASE_ANON_KEY` | live anon key | test anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | live service key (secret) | test service key |
| `VITE_TURNSTILE_SITE_KEY` | real site key | `1x00000000000000000000AA` |
| `RATE_LIMIT_SALT` | long random text | different random text |
| `SITE_URL` | `https://YOUR-SITE` | leave empty |
| `HUBTEL_API_ID`, `HUBTEL_API_KEY`, `HUBTEL_MERCHANT_ACCOUNT` | from Hubtel | leave empty |
| `VITE_HUBTEL_ENABLED` | `true` once Hubtel works | `false` |
| `HUBTEL_STATUS_CHECK` | `off` (see below) | `off` |
| `EMAIL_SENDING_READY` | `true` after step 7 | `false` |

Never put `VITE_` in front of a secret. Redeploy after every change.

**The Supabase address in `vercel.json`:** the security headers name your exact Supabase project. If you move to a different
project, ask the developer to update `vercel.json` (and run `npm test`, which checks it).

### Hubtel status check

Hubtel's Transaction Status service only answers servers whose IP address Hubtel has approved (up to 4 addresses).
Vercel's normal plans do not give a fixed address, so this check stays **off**. The callback checks (secret key, order
reference, amount) still protect every payment. To switch it on later:
1. Get a fixed outgoing IP address for the server (for example Vercel's Secure Compute, or a small proxy).
2. Ask Hubtel: *"Please whitelist IP address X.X.X.X for the Transaction Status Check API
   (api-txnstatus.hubtel.com) for collection account [your number]. Please also confirm which API ID and key to use
   for Basic authentication on that endpoint."*
3. When they confirm, set `HUBTEL_STATUS_CHECK=on` and redeploy.

## Before opening to real customers

- [ ] Steps 1 to 8 done
- [ ] Custom email sending works: register a new account with a real address and receive the email
- [ ] The privacy policy and terms (`/privacy`, `/terms`) have been reviewed and the "draft" notes removed
- [ ] A test order through Hubtel shows "Paid" in the shop manager
- [ ] Remove `localhost` from the live project's Redirect URLs
