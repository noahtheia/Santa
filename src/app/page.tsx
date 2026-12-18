import Link from "next/link";
import { GiftIcon } from "@/components/ui";
import { SERVICE_FEE_LABEL } from "@/lib/pricing";
import { MIN_BUDGET_CENTS } from "@/lib/schema";

const STEPS = [
  {
    title: "Tell Santa about them",
    body: "Share a few interests, or connect accounts so Santa can learn what they love. It can even be for you.",
  },
  {
    title: "Set a budget",
    body: `Budgets start at $${MIN_BUDGET_CENTS / 100}. You're never charged more than you set, with shipping and our ${SERVICE_FEE_LABEL} service fee included.`,
  },
  {
    title: "Add a card",
    body: `Your card is saved securely and charged only for the gift Santa buys, plus the ${SERVICE_FEE_LABEL} fee.`,
  },
  {
    title: "Santa shops and ships",
    body: "A gift is picked, bought, and sent to the address you chose, with a note signed “Your Secret Santa.”",
  },
];

export default function Home() {
  return (
    <div className="mx-auto w-full max-w-5xl px-6">
      <section className="flex flex-col items-start gap-6 py-16 sm:py-24">
        <span className="rounded-full bg-pine-light px-3 py-1 text-sm font-medium text-pine">
          A surprise gift, without the shopping
        </span>
        <h1 className="max-w-2xl text-4xl font-bold leading-tight tracking-tight text-ink sm:text-6xl">
          You set the budget. <span className="text-santa-red">Santa</span> picks the gift.
        </h1>
        <p className="max-w-xl text-lg leading-8 text-ink-muted">
          Tell us about someone (or yourself), set a budget, and add a card. Santa chooses a gift that
          fits, buys it, and sends it to any address you pick, completely anonymously.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/santa/new"
            className="inline-flex items-center gap-2 rounded-full bg-santa-red px-6 py-3 font-semibold text-white shadow-sm transition-colors hover:bg-santa-red-dark"
          >
            <GiftIcon className="h-5 w-5" />
            Start a Secret Santa
          </Link>
        </div>
      </section>

      <section aria-labelledby="how" className="pb-20">
        <h2 id="how" className="mb-6 text-sm font-semibold uppercase tracking-widest text-ink-muted">
          How it works
        </h2>
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, i) => (
            <li key={step.title} className="rounded-3xl border border-ink/10 bg-white p-6">
              <span className="mb-4 flex h-8 w-8 items-center justify-center rounded-full bg-pine text-sm font-bold text-white">
                {i + 1}
              </span>
              <h3 className="mb-2 font-semibold text-ink">{step.title}</h3>
              <p className="text-sm leading-6 text-ink-muted">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
