import { ArrowLeft, Boxes, Calculator, NotebookPen, ReceiptText, ShoppingCart, Wallet } from "lucide-react";

// Phase 1 placeholder. Phase 2 replaces this with the bilingual landing page (pricing, feature preview).
const modules = [
  { icon: ShoppingCart, en: "Counter POS", bn: "কাউন্টার পিওএস" },
  { icon: Boxes, en: "Stock", bn: "স্টক" },
  { icon: ReceiptText, en: "Invoices & dues", bn: "ইনভয়েস ও বাকি" },
  { icon: NotebookPen, en: "Expenses", bn: "খরচ" },
  { icon: Wallet, en: "Cash flow", bn: "ক্যাশ ফ্লো" },
  { icon: Calculator, en: "Daily closing", bn: "ক্যাশ মিলানো" },
] as const;

export default function LandingPlaceholder() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col px-6 py-6">
      <a
        href="https://rupantorsoft.com/saas"
        className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft aria-hidden className="size-4" />
        Rupantorsoft SaaS
      </a>

      <section className="flex flex-1 flex-col justify-center gap-6 py-16">
        <p className="w-fit rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
          Coming soon · <span lang="bn">শীঘ্রই আসছে</span>
        </p>
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
          BazarOS <span className="text-primary">by Rupantorsoft</span>
        </h1>
        <p className="max-w-xl text-lg text-muted-foreground">
          POS, stock, invoices, dues, expenses and cash flow for Bangladeshi shops and service businesses.
        </p>
        <p lang="bn" className="max-w-xl text-lg text-muted-foreground">
          দোকান ও সার্ভিস ব্যবসার জন্য পিওএস, স্টক, ইনভয়েস, বাকি খাতা, খরচ আর ক্যাশ ফ্লো, এক জায়গায়।
        </p>
        <ul className="grid grid-cols-2 gap-3 pt-4 sm:grid-cols-3">
          {modules.map(({ icon: Icon, en, bn }) => (
            <li key={en} className="flex items-center gap-3 rounded-lg border bg-card p-3">
              <Icon aria-hidden className="size-5 text-primary" />
              <span className="flex flex-col leading-tight">
                <span className="text-sm font-medium">{en}</span>
                <span lang="bn" className="text-xs text-muted-foreground">{bn}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <footer className="text-xs text-muted-foreground">© Rupantorsoft · ৳ BDT</footer>
    </main>
  );
}
