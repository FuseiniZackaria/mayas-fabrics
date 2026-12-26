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

Prices and stock without a shelf tag are placeholders. In `/admin/products`, choose **Needs checking**, put in the real numbers and press **Confirm**. Hubtel payment stays off for a product until it is confirmed. WhatsApp orders still work.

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

## 4. Switch on Hubtel

Needs an approved Hubtel merchant account with Online Checkout.

1. Put `HUBTEL_API_ID`, `HUBTEL_API_KEY` and `HUBTEL_MERCHANT_ACCOUNT` in Vercel (and your own `.env`). Never put them in the code or a chat.
2. Set `VITE_HUBTEL_ENABLED=true` and redeploy.
3. Make one small real payment on the live site. The order should turn to **Paid** in `/admin/orders`. Hubtel cannot confirm payments to `localhost`, so test this step live.

If it stays on "Waiting for payment", read the note on the order in `/admin/orders` and check the payment in Hubtel before sending goods.

## Where things are

| What | Where |
| --- | --- |
| Starting products and shop details | `src/lib/seed.ts` (after Supabase is on, use `/admin`) |
| 3D mannequins, perfume, diffusers and room sprays | `src/three` |
| Shop pages | `src/pages` |
| Owner pages | `src/pages/admin` |
| Hubtel payments | `api` |
| Database rules | `supabase/setup.sql` |
| Photos and video | `public` |
