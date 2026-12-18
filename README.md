# Secret Santa

Tell Santa about someone (or yourself), set a budget, add a card, and Santa
picks a gift, buys it, and ships it to the address you choose, with a note
signed "Your Secret Santa."

## Quick start

```bash
npm install
npm run dev
```

Open http://localhost:3000. With no configuration the app runs in **test
mode**: gifts come from a mock catalog, nothing is charged, and orders are
simulated. That's enough to click through the whole flow.

Run the tests with `npm test`.

To turn on the real pieces, copy `.env.example` to `.env.local`:

- **Claude gift picker:** run `ant auth login` and set `GIFT_PICKER=claude`,
  or set `ANTHROPIC_API_KEY`. Without either, a simple interest-matching
  picker is used.
- **Stripe payments:** set `STRIPE_SECRET_KEY` and
  `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (test keys while developing).

## How it works

```
Wizard (browser)                         Server
────────────────                         ──────
1. Recipient: interests, about, avoid
2. Budget (min $1, shipping included)
3. Delivery address, email, note
4. Card  ──── POST /api/payments/setup-intent ──▶ Stripe SetupIntent
          ◀── confirm card in Stripe Elements
5. Review ─── POST /api/santas ─────────────────▶ validate, verify card saved,
                                                   store, respond with id
   /santa/[id] polls GET /api/santas/[id]          then in the background:
                                                   ├ pick gift  (Claude or heuristic)
                                                   ├ charge card: gift + shipping + 5% fee (≤ budget)
                                                   ├ place order (fulfillment provider)
                                                   └ refund if the order fails
```

The server never trusts the model or the browser with money: the gift must be
one of the in-budget catalog candidates, and the charge is recomputed on the
server and checked against the budget again before charging.

## Pricing

Customers pay what Santa spends on the gift (item + shipping) plus a **5%
service fee** (`SERVICE_FEE_BPS` in `src/lib/pricing.ts`; the UI copy follows
it). The budget is an all-in cap: item + shipping + fee never exceeds it, so
Santa shops with slightly less than the budget.

The whole charge lands in the Stripe account that owns `STRIPE_SECRET_KEY`.
Once a fulfillment partner is wired up, the gift cost is paid to them and the
fee is what stays. Each Stripe payment carries `itemCents`, `shippingCents`
and `serviceFeeCents` metadata for reconciliation. If an order fails, the full
charge, fee included, is refunded.

## Project layout

```
src/
  app/
    page.tsx                         Landing page
    santa/new/page.tsx               The wizard
    santa/[id]/page.tsx              Status page (polls while Santa shops)
    api/santas/route.ts              POST: create a Secret Santa, start shopping
    api/santas/[id]/route.ts         GET: public status (no street address or payment ids)
    api/payments/setup-intent/       POST: start saving a card with Stripe
  components/
    wizard/                          One file per step, plus draft.ts (state + validation)
    SantaStatusView.tsx              Shopping / ordered / failed states
  lib/
    schema.ts                        Zod schemas shared by client and server
    santa.ts                         The run: pick, charge, order, refund on failure
    gifts/catalog.ts                 GiftCatalog interface + mock catalog
    gifts/picker.ts                  Claude picker with heuristic fallback
    payments.ts                      Stripe SetupIntent + off-session charge (or mock)
    pricing.ts                       Service fee and budget math (tested in pricing.test.ts)
    fulfillment.ts                   FulfillmentProvider interface + mock
    social.ts                        Planned social connectors
    store.ts                         JSON-file store under .data/ (dev only)
```

## What's real and what's mocked

| Piece | Status |
| --- | --- |
| Wizard, validation, status page | Real |
| Gift picking | Real with Claude; heuristic fallback without a key |
| Payments | Real with Stripe keys; mock otherwise |
| Gift catalog | **Mock**: placeholder items and prices |
| Buying and shipping | **Mock**: no fulfillment partner yet |
| Social account connections | **Planned**: UI shows "coming soon" |
| Storage | JSON file, dev only |
| Accounts / auth | None yet; status pages are reachable by their random id |

## Before real money moves

- **Fulfillment partner.** Pick a service that can place orders by API, and
  implement `FulfillmentProvider` and `GiftCatalog` for it. Candidates worth
  evaluating include gifting APIs (some let the recipient enter their own
  address, which is great for privacy) and universal-checkout APIs that buy
  from existing retailers.
- **Database.** Replace `src/lib/store.ts` with Postgres or similar.
- **Durable jobs.** Shopping runs in `after()`, which is best-effort. Move it to
  a job queue so a crash mid-run is retried.
- **Auth.** Sign-in so people can see their own Secret Santas.
- **Sales tax.** The charge is currently item + shipping + service fee, with no tax.
- **Processing costs on small orders.** Stripe's own per-charge fee can exceed
  a 5% service fee on very small orders (see "About the $1 budget").

## About the $1 budget

A physical package costs several dollars to ship, so at very small budgets
Santa can only choose digital gifts (delivered by email), like a donation in
the recipient's name. The wizard warns about this, and if no email is given
the run fails with a clear message instead of overspending. With the 5% fee
included, a $1 budget leaves 95¢ for the gift.

Stripe charges its own processing fee on every payment, typically a
percentage plus a fixed amount per charge. On a ~$1 order that fixed part
alone is several times the 5% service fee, so tiny orders lose money unless
there's a minimum fee or a higher minimum budget.
