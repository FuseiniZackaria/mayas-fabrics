# Payments and security report

1 January 2027. Work is on the git branch `paystack`. It is not merged, and not on the live site.

## 1. Result

**Ready to merge with online payment switched off: yes.**

Everything was tested with a fake Paystack and a temporary database on this computer. **The real Paystack was not tested, because there is no account yet.** The live site, live database and live Supabase settings were not touched or checked.

## 2. What changed for payments

| File | What it does |
|---|---|
| `api/_paystack.ts` | Reads the settings, checks Paystack's signature, and makes the two calls to Paystack (start, check) |
| `api/_payments.ts` | The one shared place that decides whether an order is paid |
| `api/paystack-webhook.ts` | Receives Paystack's messages |
| `api/payment-start.ts`, `api/payment-check.ts` | "Pay" and "has it been paid?" for a customer's own order |
| `api/payments.ts` | Tells the site if online payment is available, and tells the owner which setting is missing |
| `api/checkout.ts`, `api/order.ts`, `api/_shared.ts`, `api/_validate.ts` | Paystack in place of Hubtel. `api/hubtel-callback.ts` is deleted |
| `supabase/migrations/0008_paystack.sql` | Payment records and rules. Old Hubtel orders stay valid |
| `src/pages/Checkout.tsx`, `Order.tsx`, `Legal.tsx`, `src/lib/db.ts`, `types.ts` | Checkout words, Pay button, privacy page and terms |
| `src/pages/admin/Orders.tsx`, `Admin.tsx`, `PaymentNotice.tsx` | "Needs checking" notes, test-mode bar, missing-setting warning |
| `dev/`, `tests/` | The fake Paystack, local test shop and tests. Never part of the live site |
| `.env.example`, `README.md`, other `docs/` | New settings and guides |

Where this differs from the original brief:

- **One extra setting, `PAYSTACK_MODE`** (`test` or `live`). Without it, the site could not tell that a test key was used on the real shop.
- **The fake Paystack runs with `npm run dev:payments`**, not `npm run dev`. Plain `npm run dev` uses your live database, which is not safe for tests.
- **If you switch payment off but leave the secrets in place**, payments already started are still confirmed, so no customer's money goes unnoticed.
- Paystack's documents confirm the new signing method. They ask for the amount as text holding a whole number of pesewas, so that is what we send.

## 3. Tests

| Test | Result |
|---|---|
| All automatic tests (`npm test`): 147, which include 104 checks inside the database | Passed |
| Type check and `npm run build` | Passed |
| Successful, failed, cancelled, late, repeated and simultaneous payments | Passed |
| Webhook first, customer first, both together (10 rounds), same message 5 times, message never arrives | Passed |
| GH₵ 0.01, 45.50 and 1,234.56 sent as 1, 4550 and 123456 | Passed |
| False, altered or old messages; wrong amount, currency, order or mode | Passed: all refused or marked "Needs checking" |
| Paystack slow, down or giving odd answers | Passed: clear message, stock returned |
| No keys: site builds and opens, shows "Online payment is coming soon.", never contacts Paystack | Passed |
| WhatsApp orders with payment on and off; old orders open | Passed |
| Visitor, customer A, customer B, staff, owner without code, owner with code: every table and server function | Passed |
| Last item bought by two people at once; double tap | Passed |
| Fake Paystack is not in the built site and refuses to run on Vercel | Passed |
| Built site in Chrome at 360 and 1280 px: home, shop, product, cart, checkout, order, account, sign-in, all admin pages | Passed: 126 checks. No errors, broken pictures or sideways scrolling |
| Known problems in the packages we use (`npm audit`) | None found |
| Real Paystack payments, mobile money, webhook, refund and payout | **Not run: no account yet** |
| Live Supabase settings, live database, live email, Google sign-in, the robot check | **Not run: needs your sign-in, or would touch the live shop** |
| Supabase's own sign-in limits and photo storage service | **Not run.** The local test copy has our rules, not Supabase's own protections |
| Phones other than Chrome's phone size (Safari, Android browsers) | **Not run** |

## 4. Security problems

No critical or high problem was found.

| Problem | How serious | What could happen | Where | Fixed | Proof |
|---|---|---|---|---|---|
| After a payment could not start, trying again reused the cancelled order and emptied the cart | Medium | A customer could think an order was placed when it was not | Checkout | Yes | `payments.test.ts` |
| Cancelling a failed online order could return stock even if it had been paid | Medium | Stock counts wrong, item sold twice | Old database function, now removed | Yes | `payments.test.ts` |
| Running database file 0004 again, as the checklist advised, would bring back the old payment rules | Medium | Online checkout would stop | `SETUP-CHECKLIST.md` | Yes, instructions corrected | `permissions.test.ts` |
| Anyone could read the internal account number behind a rating | Low | Ratings by one person could be linked together. No name or email was shown | `reviews` table | Yes, **once you run 0009** | `access.test.ts` |
| Notes for the owner were sent to the customer's order page | Low | A customer could read internal notes | `api/order.ts` | Mostly. The server no longer sends them, but a technical customer could still ask the database for the note on their own order | `payments.test.ts` |
| A copied sign-in pass can still read that person's own data for up to 1 hour after "Sign out on all devices" | Low | Someone who already stole the pass keeps a short view. Ordering and payment stop at once | How Supabase passes work | No. A shorter time is a Supabase setting | `access.test.ts` covers the server part |
| If the request counter itself breaks, requests are let through | Low | Limits stop working during a database fault | `api/_shared.ts` | No, on purpose: otherwise a small fault would close the shop | Read in code |
| An old public branch, `upload-temp`, is still on GitHub | Low | Clutter. No secret was found in it | GitHub | No, yours to delete | History search |

Also checked, with no problem found: scripts hidden in names or notes, database commands hidden in input, false redirects, requests from other websites, other websites reading our replies, browser safety headers, and wrong quantities.

### Private information: what, where and who

| What | Where | Who can read it | Protection |
|---|---|---|---|
| Passwords | Supabase sign-in system | Nobody | Stored only in scrambled form by Supabase. Never in our tables |
| Email and name | Supabase sign-in system | The customer; the owner sees staff emails | Encrypted on the way and on Supabase's disks |
| Name, phone, address, notes and items of orders | `orders` | That customer; staff and owner after their code | Row rules. **Plain text to staff and owner**, because they need it |
| Payment number, amount, channel, time | `payment_attempts`, `payment_events` | Owner after the code | Row rules. No card numbers, PINs or Paystack card codes |
| Favourites | `favourites` | That customer | Row rules |
| Cost prices, activity log | `product_costs`, `activity_log` | Owner after the code | Row rules. The log leaves out phones and order keys |
| Visitor addresses, for limits | `rate_limits` | Server only | Scrambled with `RATE_LIMIT_SALT` |
| Sign-in pass, cart | The customer's own browser | Anyone using that device | No cookies used. Strict page rules block outside scripts |
| Order number | Web address of the order page | Useless without signing in | Same "not found" answer for everyone else |
| Product photos | Supabase storage | Everyone, on purpose | Only the owner can add or delete; pictures only, 5 MB each |

More encryption is not needed. Staff must read addresses to deliver, and Supabase already encrypts its disks.

## 5. Did any secret get out?

- **Did any secret reach the browser? No.** All 523 files of the built site were searched. Only the Supabase address and its public key are there, and that key was confirmed to be the public kind (`anon`).
- **Did any secret reach git? No.** Every branch and every past change was searched. `.env` was never saved to git.

No key needs changing. Browser settings are `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_TURNSTILE_SITE_KEY`, `VITE_PAYSTACK_ENABLED` and `VITE_ALLOW_DEMO`. All are meant to be public.

## 6. How to improve

| When | What | Cost |
|---|---|---|
| Now | Turn on "Secure password change" in Supabase, if shown | Free |
| Now | Delete the old `upload-temp` branch on GitHub | Free |
| Now | Add two-step sign-in to your own GitHub, Vercel, Supabase and email accounts | Free |
| Before launch | Turn on the robot check (Turnstile). The code is ready; steps are in `SETUP-CHECKLIST.md` | Free |
| Before launch | A backup authenticator for the owner | Free |
| Before launch | Own domain and email sending, so real customers can confirm their accounts | Domain costs money; email services have free levels |
| Before launch | A weekly backup, or Supabase's paid plan with daily backups | Free by hand, or paid |
| Later | A limited Paystack key (begins `rk_`) that can only start and check payments, so a leaked key could not send refunds | Free |
| Later | Tell the owner in the shop manager when a customer disputes a card payment. Until then Paystack emails the owner | Free |
| Later | A shorter sign-in pass in Supabase, such as 15 minutes | Free |

## 7. What you must do, in order

**Now**

1. Look at the branch. To try it, run `npm run dev:payments`.
2. Make a database backup (`SECURITY.md`, "Backups").
3. In Supabase, run `supabase/migrations/0008_paystack.sql`. The current live site keeps working with it.
4. Merge `paystack` and let Vercel deploy. Check that checkout says "Online payment is coming soon." and place one WhatsApp order.
5. Run `supabase/migrations/0009_private_review_ids.sql`. Not earlier: the old code cannot show ratings after it.
6. In your own `.env` and in Vercel, delete the old lines that begin `HUBTEL_` and `VITE_HUBTEL_ENABLED`. They do nothing now.
7. Do the "Now" rows of section 6, and send the owner `PAYSTACK-OWNER-LIST.md`.

**When the Paystack account exists**

8. Follow `PAYSTACK-SWITCH-ON.md` from the top. It names each setting and where it goes.

## 8. What I need from the shop owner

- The papers and details in `PAYSTACK-OWNER-LIST.md`, entered by the owner in Paystack, not sent to you
- An invitation for you as **Developer Support**
- Three decisions: who pays the 1.95% fee, the refund rule, and who gets payment alerts
- Real prices for products still marked "Needs checking", because those cannot be paid for online

## 9. How to undo

- **Payment only:** set `VITE_PAYSTACK_ENABLED` to `false` in Vercel and redeploy.
- **The code:** in Vercel, open Deployments, choose the one before the merge, and press **Instant Rollback**. Or undo the merge in git.
- **The database:** each new file ends with its own undo notes. Undo `0009` if you go back to the old code, or ratings will not show. `0008` can stay: WhatsApp orders work with both versions.
