# Maya's Fabrics website

React, TypeScript and Tailwind CSS, with real 3D (Three.js). Needs **Node.js 22.12 or newer** (check with `node -v`).

## 1. Run it in VS Code

Open this folder in VS Code, open the terminal, then:

```
npm install
npm run dev
```

Open http://localhost:5173. The shop manager is at http://localhost:5173/admin.

With no `.env` file the site runs in **demo mode**: everything works, but products and orders are kept only in your own browser and `/admin` needs no password.

### Prices and stock to check

Prices and stock without a shelf tag are placeholders. In `/admin/products`, choose **Needs checking**, put in the real numbers and press **Confirm**. Online payment stays off for a product until it is confirmed. WhatsApp orders still work.

## 2. Make it real with Supabase

1. Create a project at supabase.com.
2. In **SQL Editor**, run `supabase/setup.sql`, then `supabase/seed.sql`. If you already ran an older `setup.sql`, run `supabase/update.sql`, then `supabase/seed.sql`.
3. In **Authentication > Users**, add the owner's email and a strong password (tick auto-confirm).
4. Follow **[docs/SETUP-CHECKLIST.md](docs/SETUP-CHECKLIST.md)** for the database files in `supabase/migrations/`, sign-in addresses, email templates, Google, Turnstile, MFA and email sending. **[docs/SECURITY.md](docs/SECURITY.md)** explains who can do what and what to do if something goes wrong.
5. Make her the owner (step 1 of the checklist), then she sets up her authenticator app at `/admin`.
6. Copy `.env.example` to `.env`, fill in the three Supabase values, and restart `npm run dev`.

## 3. Go live on Vercel

1. Push this folder to GitHub and import it in Vercel (it detects Vite by itself).
2. Add every value from `.env` under **Settings > Environment Variables**, with `SITE_URL` set to the live address.
3. Deploy. If you change a variable later, redeploy.

## 4. Online payment (Paystack)

Built and switched off. Checkout shows "Online payment is coming soon." until it is turned on. No new code is needed.

- **[docs/PAYSTACK-OWNER-LIST.md](docs/PAYSTACK-OWNER-LIST.md)**: what the shop owner prepares.
- **[docs/PAYSTACK-SWITCH-ON.md](docs/PAYSTACK-SWITCH-ON.md)**: how to turn it on, test it and turn it off again.

To try it now with a fake Paystack and a temporary database, on your own computer only:

```
npm run dev:payments
```

## 5. Check everything

```
npm test                       every test, with a temporary database and a fake Paystack
npm run build                  type check and build
npm run check:pages -- off shop     opens the built site in a real browser (also: off admin, on shop, on admin)
```

None of these use the live database. Plain `npm run dev` does, when `.env` names it.

## Where things are

| What | Where |
| --- | --- |
| Starting products and shop details | `src/lib/seed.ts` (after Supabase is on, use `/admin`) |
| 3D hangers, perfume, diffusers and room sprays | `src/three` |
| Shop pages | `src/pages` |
| Owner pages | `src/pages/admin` |
| Paystack payments | `api/_paystack.ts`, `api/_payments.ts`, `api/paystack-webhook.ts` |
| Local test shop and fake Paystack | `dev` (never part of the live site) |
| Database rules | `supabase/setup.sql` |
| Photos and video | `public` |
