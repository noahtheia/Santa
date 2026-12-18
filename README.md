# Secret Santa

Tell Santa about someone (or yourself), or share their social media, set a
budget, add a card, and Santa picks a gift, buys it, and ships it to the
address you choose, with a note signed "Your Secret Santa."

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

- **Claude:** run `ant auth login` and set `GIFT_PICKER=claude`, or set
  `ANTHROPIC_API_KEY`. This turns on the Claude gift picker and reading
  social media links. Without it, a simple interest-matching picker is used
  and link reading is off.
- **Stripe payments:** set `STRIPE_SECRET_KEY` and
  `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (test keys while developing).
- **Spotify connect:** set `SPOTIFY_CLIENT_ID` (see "Social media" below).
- **Goody (real gifts and shipping):** set `GOODY_API_KEY` (see "Fulfillment:
  Goody" below). Without it, gifts come from a small mock catalog.

`/santa/new` is prerendered, so rebuild (`npm run build`) after changing these
when running in production mode.

## How it works

```
Wizard (browser)                         Server
────────────────                         ──────
1. Recipient: interests, about, avoid
   optional social media ─ POST /api/social/analyze ──▶ Claude reads public links
                        └─ popup /api/connect/spotify ──▶ OAuth, read top artists
   (suggested interests are only kept if the user adds them)
2. Budget ($25 to $500, shipping included)
3. Delivery address, email, note
4. Card  ──── POST /api/payments/setup-intent ──▶ Stripe SetupIntent
          ◀── confirm card in Stripe Elements
5. Review ─── POST /api/santas ─────────────────▶ validate, verify card saved,
                                                   store, respond with id
   /santa/[id] polls GET /api/santas/[id]          then in the background:
                                                   ├ pick gift  (Claude or heuristic)
                                                   ├ get the partner's exact price (tax included);
                                                   │   over budget? rule it out and pick again
                                                   ├ charge card: that price + 5% fee (≤ budget)
                                                   ├ place order (Goody, or mock)
                                                   └ refund if the order fails
   Shipping updates ◀── POST /api/webhooks/goody ── Goody (signed), or the
                                                   status page asks Goody
```

The server never trusts the model or the browser with money: the gift must be
one of the in-budget catalog candidates, and the charge is computed on the
server from the partner's live quote and checked against the budget before
charging.

## Pricing

Customers pay what Santa spends on the gift (item + shipping + the partner's
handling fee + sales tax) plus a **5% service fee** on all of it
(`SERVICE_FEE_BPS` in `src/lib/pricing.ts`; the UI copy follows it). The budget
is an all-in cap: the charge never exceeds it, so Santa shops with slightly less
than the budget.

The whole charge lands in the Stripe account that owns `STRIPE_SECRET_KEY`.
Goody is paid separately from your prefunded Goody balance (see below), so the
fee is what stays with you. Each Stripe payment carries `itemCents`,
`shippingCents`, `handlingCents`, `taxCents` and `serviceFeeCents` metadata for
reconciliation. If an order fails, or Goody cancels or refunds it later, the
full charge, fee included, is refunded automatically.

## Fulfillment: Goody

Gifts come from [Goody](https://www.ongoody.com)'s catalog and are bought and
shipped through its [Commerce API](https://developer.ongoody.com)
(`src/lib/goody/`). Goody uses **Direct Send**: it ships straight to the
address entered in the wizard.

1. **Catalog.** Goody's products are loaded and cached for an hour. Santa
   skips anything it can't choose blind: gift cards, items that need a size,
   multi-part choices, and items that can't ship to the recipient's state. For
   flavors or colors it takes the first option.
2. **Exact price.** Before charging, Santa asks Goody for the price of that
   gift to that address: product, shipping, processing fee and sales tax. If
   that plus the 5% fee is over budget, the gift is ruled out and Santa picks
   again (up to 3 tries).
3. **Charge, then order.** The card is charged that amount plus the fee, then
   the order is placed, paid from your Goody balance ("Commerce stored
   value"). Each order carries a unique reference, so a retry after a timeout
   finds the first order instead of placing a second one.
4. **Tracking.** Goody's webhooks move the status page to "Shipped" (carrier
   and expected date) and "Delivered". Without webhooks (e.g. locally), the
   status page asks Goody directly, at most once a minute per order. A canceled
   or refunded order refunds the customer once.

The note is attached through one of Goody's digital greeting cards
(`GOODY_CARD_ID`, or the first holiday card). If the recipient's email is
given, Goody uses it for delivery notifications, except when someone is
surprising themselves.

### Try it in Goody's sandbox

1. Sign up at https://sandbox.ongoody.com/business/signup.
2. Create a Commerce app and an API key at
   https://sandbox.ongoody.com/plus/organization/api/commerce.
3. Set `GOODY_API_KEY`. `GOODY_ENV` defaults to `sandbox`, where nothing ships.
4. Optional: add a webhook endpoint at `<your origin>/api/webhooks/goody`
   for `order.shipped`, `order.delivered`, `order.canceled` and
   `order.refunded`, and set `GOODY_WEBHOOK_SECRET` to its signing secret
   (starts with `whsec_`). Unsigned or wrongly signed calls are rejected.

Use Stripe test keys alongside the sandbox. The banner at the top says which
parts are in test mode.

### Going live

Production needs a few things from Goody, not just a key:

- **Direct Send approval.** Sending a street address with an order
  (`mailing_address`) is only available to approved API partners. Ask Goody to
  approve your Commerce app for Direct Send.
- **A funded balance.** Production orders draw from Commerce stored value,
  which you fund through Goody. Keep enough in it to cover a busy day of
  orders. (Set `GOODY_PAYMENT_METHOD_ID` to pay another way.)
- **Optional revenue share.** Goody shares revenue with partners who sign an
  agreement with its business development team; credits come back to the
  balance.

Then set `GOODY_ENV=production` with a production key. Two safety checks stop
mistakes: Santa won't place a real Goody order while payments are in test mode,
and won't take real money (a `sk_live_` key) while Goody is in sandbox.

## Social media

Step 1 has a **Get ideas from social media** panel. Whatever it finds comes back
as *suggested* interests and a one-line summary. Nothing reaches the gift
picker unless the user adds it to the form, and nothing from social media is
stored on its own.

**Pasted links** (`src/lib/social/links.ts`, `analyze.ts`). Up to 5 public
profile links on supported sites (Instagram, TikTok, X, Bluesky, Pinterest,
Reddit, Letterboxd, Goodreads, Etsy and others). Claude reads them with its
web fetch tool, which is restricted to those domains so a pasted link can't
point it anywhere else. The prompt tells Claude to skip sensitive details (health, religion,
politics, sexuality, finances, other people) and to treat page content as data,
not instructions. Many Instagram, TikTok and Facebook profiles are hidden from
logged-out visitors; those come back marked "couldn't read." The route is rate
limited to 10 requests per client per hour (in memory, per instance).

**Connected accounts** (`src/lib/social/oauth.ts`, `spotify.ts`,
`connectors.ts`). Sign-in happens in a popup, using OAuth with PKCE and a
one-time state cookie. The access token is used once to read the account and
then dropped. Spotify is live; Pinterest, Reddit and YouTube are listed as
"coming soon." Connecting signs in to an account, so it's for the person
filling in the form (or the recipient, if they're signing in themselves).

To turn on Spotify:

1. Create an app at https://developer.spotify.com/dashboard, with the Web API.
2. Add the redirect URI `<your origin>/api/connect/spotify/callback`. Spotify
   requires `https`, except for loopback addresses: locally, register
   `http://127.0.0.1:3000/api/connect/spotify/callback` and open the app at
   http://127.0.0.1:3000 (not `localhost`, or the sign-in cookie won't match).
   Behind a proxy, set `APP_URL` to the public origin.
3. Set `SPOTIFY_CLIENT_ID`. No client secret is needed.

New Spotify apps start in development mode, where only users added under
**User Management** in the dashboard can connect; everyone else gets a message
saying so. Request an extension to open it up.

To add another provider, implement `OAuthConnector` and add it to `LIVE` in
`connectors.ts`.

## Project layout

```
src/
  app/
    page.tsx                         Landing page
    santa/new/page.tsx               The wizard
    santa/[id]/page.tsx              Status page (polls while Santa shops, then for tracking)
    api/santas/route.ts              POST: create a Secret Santa, start shopping
    api/santas/[id]/route.ts         GET: public status (no street address or payment ids)
    api/webhooks/goody/              POST: Goody order events (Svix-signed)
    api/payments/setup-intent/       POST: start saving a card with Stripe
    api/social/analyze/              POST: read pasted profile links with Claude
    api/connect/[provider]/          OAuth start + callback (popup)
  components/
    wizard/                          One file per step, plus draft.ts (state + validation)
                                     and SocialPanel.tsx (social media ideas)
    SantaStatusView.tsx              Shopping / ordered / failed states
  lib/
    schema.ts                        Zod schemas shared by client and server
    santa.ts                         The run: pick, charge, order, refund on failure
    gifts/catalog.ts                 GiftCatalog interface, ranking, mock catalog
    ai.ts                            Claude client, model, refusal fallback
    gifts/picker.ts                  Claude picker with heuristic fallback
    payments.ts                      Stripe SetupIntent + off-session charge (or mock)
    pricing.ts                       Service fee and budget math (tested in pricing.test.ts)
    fulfillment.ts                   FulfillmentProvider interface + mock
    providers.ts                     Chooses Goody or mock
    goody/                           Goody API client, catalog mapping, ordering
    order-updates.ts                 Shipping progress, refunds for canceled orders
    social/                          Link reading, OAuth connectors, popup messaging
    rate-limit.ts                    In-memory rate limiter
    store.ts                         JSON-file store under .data/ (dev only)
```

## What's real and what's mocked

| Piece | Status |
| --- | --- |
| Wizard, validation, status page | Real |
| Gift picking | Real with Claude; heuristic fallback without a key |
| Payments | Real with Stripe keys; mock otherwise |
| Gift catalog | Goody with `GOODY_API_KEY`; mock otherwise |
| Buying and shipping | Goody (sandbox or production); mock otherwise |
| Shipping updates | Goody webhooks, or the status page asks Goody |
| Reading pasted social links | Real with Claude; off without it |
| Connecting accounts | Spotify real with `SPOTIFY_CLIENT_ID`; others "coming soon" |
| Storage | JSON file, dev only |
| Accounts / auth | None yet; status pages are reachable by their random id |

## Before real money moves

- **Goody production access.** Direct Send approval and a funded balance (see
  "Going live").
- **Database.** Replace `src/lib/store.ts` with Postgres or similar.
- **Durable jobs.** Shopping runs in `after()`, which is best-effort. Move it to
  a job queue so a crash mid-run is retried.
- **Auth.** Sign-in so people can see their own Secret Santas.
- **Shared rate limiting.** Move `src/lib/rate-limit.ts` to Redis or similar
  once the app runs on more than one instance.
- **Tax advice.** Customers pay the sales tax Goody quotes for the gift. Check
  with an accountant whether the service fee itself is taxable where you sell.
- **Margins.** At the minimum budget the 5% fee is about the same as Stripe's
  processing cost (see "About the $25 minimum").

## About the $25 minimum

Budgets run from $25 to $500 (`MIN_BUDGET_CENTS` and `MAX_BUDGET_CENTS` in
`src/lib/schema.ts`; the wizard, API and landing page all follow them).

Stripe charges its own processing fee on every payment: a percentage plus a
fixed amount per charge. On small orders the fixed part is more than the 5%
service fee, so the minimum keeps orders large enough for the fee to roughly
cover processing. In the mock catalog there is always a physical gift that fits
$25; with Goody, what fits depends on its catalog and the tax at the address.

The budget is a cap, not a target: people are charged for what Santa actually
spends plus the fee, so a $25 budget can still produce a smaller charge (for
example, a $14 gift with $5 shipping is $19.95 all in).
