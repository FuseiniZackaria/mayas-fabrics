# Switching on Paystack

Everything is built. You only add settings, put one address into Paystack, and test. No new code.
Menu names were checked in January 2027. Paystack sometimes moves things.

In this guide, replace `YOUR-SITE` with the shop's real address, exactly as it shows in the browser (with `www.` if it has it).

## Before you start

- [ ] The new website code is live, and these ran in Supabase (SQL Editor), in this order: `supabase/migrations/0008_paystack.sql`, then, once the new code is live, `0009_private_review_ids.sql`. Make a backup first (see SECURITY.md).
- [ ] In Vercel, `SITE_URL` is `https://YOUR-SITE`, with no slash at the end.
- [ ] At least one product has a confirmed price. In the shop manager, Products > **Needs checking** shows the others. Customers cannot pay online for those yet.

## 1. The owner creates the account and invites you

1. The owner goes to paystack.com, chooses **Ghana**, and creates the account. [PAYSTACK-OWNER-LIST.md](PAYSTACK-OWNER-LIST.md) is the list to have ready.
2. The owner fills in the business details and waits for approval. Test mode works before approval, so you can do steps 2 to 6 now.
3. The owner opens **Settings > Team > Invite Team Member**, enters your email and chooses the role **Developer Support**. That role can manage keys and webhooks, but cannot see sales figures or payout accounts.
4. Ask the owner to leave **"pass fees to customers" off** (Settings > Preferences). With it on, customers pay more than the order total, and every order will say "Needs checking".

## 2. Find the two test values

In the Paystack dashboard, switch to **Test mode** first. Then:

| What | Where in Paystack | Begins with |
|---|---|---|
| Test secret key | Developers (overview) | `sk_test_` |
| Webhook signing secret | Developers > API configuration | `whsec_` |

You do not need the public key (`pk_`).
If the account shows no signing secret, use the **secret key** for both values. The website then uses Paystack's older method.

Copy each one straight into Vercel. Never put them in a chat, an email or the code.

## 3. Put them in Vercel

Vercel > the project > **Settings > Environment Variables** > **Production**:

| Name | Value for testing |
|---|---|
| `PAYSTACK_SECRET_KEY` | the `sk_test_` key. Mark it **Sensitive**. |
| `PAYSTACK_WEBHOOK_SECRET` | the `whsec_` secret. Mark it **Sensitive**. |
| `PAYSTACK_MODE` | `test` |
| `VITE_PAYSTACK_ENABLED` | `false` for now |

Never add `VITE_` to the first three names. That would show them to everyone.
Settings take effect only after a redeploy: **Deployments > the latest one > ⋯ > Redeploy**.

## 4. Put one address in Paystack

In Paystack, still in Test mode, open **Developers** and set the **webhook URL** (the address Paystack sends payment news to):

```
https://YOUR-SITE/api/paystack-webhook
```

It must be the final address. If `YOUR-SITE` jumps to `www.YOUR-SITE`, use the `www` one, because Paystack does not follow the jump.

## 5. Turn on test mode at a quiet time

While test mode is on, a visitor could also "pay" with a test card. So do this late in the evening, and finish in one sitting.
Such orders say **TEST payment, no real money** in the shop manager. Never send goods for them.

1. Set `VITE_PAYSTACK_ENABLED` to `true` and redeploy.
2. Open the shop manager. A yellow bar should say **Paystack is in test mode**. A red box means a setting is wrong, and names it.

## 6. Make the test payments

Sign in to the shop as a customer, put a cheap item in the cart, choose **Mobile money or card**, and press **Pay**.

| Test | Use | Shop shows | Shop manager shows | Paystack (Test mode) shows |
|---|---|---|---|---|
| Paid by card | `4084 0840 8408 4081`, any future date, CVV `408` | The order is paid | **Paid**, with "TEST payment" and the payment number | Success, same amount |
| Mobile money | MTN, `055 123 498 7` | The order is paid | **Paid**, with "TEST payment" | Success |
| Failed | `4084 0800 0000 5408`, any future date, CVV `001` | The payment did not go through, with a **Pay** button | **Payment failed** | Failed |
| Cancelled | Close the Paystack page without paying, then open the order again | Not paid yet, with a **Pay** button for 30 minutes | **Waiting for payment** | Abandoned, or nothing |

Then check:

- [ ] The amount in Paystack is exactly the order total.
- [ ] The item's stock went down by one for each paid order, and came back for an unpaid one after 30 minutes. (It may wait until the next order is placed.)
- [ ] In Paystack, the webhook log shows **200** for our address. If it does not, orders are still confirmed when the customer comes back to the order page, but fix it before going live. **401** means the signing secret is wrong. **503** means a setting is missing.
- [ ] Cancel the test orders in the shop manager, so their stock comes back and they do not count as sales.

Stop here if anything is different. Turn it off (step 8) and keep the order number for the developer.

## 7. Go live

Only after Paystack has approved the business.

1. In Paystack, switch to **Live mode**. Copy the **live** secret key (`sk_live_`) and the **live** signing secret (`whsec_`). They are different from the test ones.
2. Still in Live mode, set the webhook URL again: `https://YOUR-SITE/api/paystack-webhook`. Live mode has its own.
3. In Vercel (Production), change **all three together**, then redeploy:
   - `PAYSTACK_SECRET_KEY`: the `sk_live_` key
   - `PAYSTACK_WEBHOOK_SECRET`: the live `whsec_` secret
   - `PAYSTACK_MODE`: `live`
4. The yellow bar in the shop manager is gone. If the key and the mode do not match, online payment stays off and a red box says so.
5. Buy something small with real money, from your own phone. Check that it says **Paid** and has no "TEST".
6. In Paystack, open that payment and **refund** it. The order in the shop manager then shows a refund note. The money can take up to 10 working days to come back.
7. The next working day, the owner checks that the payout reached the bank account.

## 8. Switch it off quickly

1. In Vercel, set `VITE_PAYSTACK_ENABLED` to `false` and redeploy. This takes about two minutes.
2. Checkout shows "Online payment is coming soon." again. WhatsApp orders carry on.

Leave the two secret values in place. Payments that customers already started are then still confirmed. If a secret may have
leaked, replace it in Paystack straight away instead (see SECURITY.md).

## When an order says "Needs checking"

Do not send the goods yet. The note says what is wrong: a different amount, paid twice, paid too late, or paid after it was
cancelled. Find the payment number in Paystack, refund it or agree with the customer, then press **I have checked this**.
