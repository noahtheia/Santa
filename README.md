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
    santa/[id]/page.tsx              Status page (polls while Santa shops)
    api/santas/route.ts              POST: create a Secret Santa, start shopping
    api/santas/[id]/route.ts         GET: public status (no street address or payment ids)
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
    gifts/catalog.ts                 GiftCatalog interface + mock catalog
    ai.ts                            Claude client, model, refusal fallback
    gifts/picker.ts                  Claude picker with heuristic fallback
    payments.ts                      Stripe SetupIntent + off-session charge (or mock)
    pricing.ts                       Service fee and budget math (tested in pricing.test.ts)
    fulfillment.ts                   FulfillmentProvider interface + mock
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
| Gift catalog | **Mock**: placeholder items and prices |
| Buying and shipping | **Mock**: no fulfillment partner yet |
| Reading pasted social links | Real with Claude; off without it |
| Connecting accounts | Spotify real with `SPOTIFY_CLIENT_ID`; others "coming soon" |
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
- **Shared rate limiting.** Move `src/lib/rate-limit.ts` to Redis or similar
  once the app runs on more than one instance.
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
