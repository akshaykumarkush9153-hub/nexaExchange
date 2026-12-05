import type { ReactNode } from "react";
import { Calculator, ShieldCheck, TrendingUp, Wallet } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { APP_TAGLINE } from "@/lib/constants";

const FEATURES = [
  { icon: Calculator, text: "Instant NPR → INR math with percentage commission" },
  { icon: Wallet, text: "Separate NPR and INR cash balances, reconciled daily" },
  { icon: TrendingUp, text: "Daily, monthly and lifetime profit you can trust" },
  { icon: ShieldCheck, text: "Secure single-owner account with isolated records" },
];

export function AuthShell({
  children,
  heading,
  subheading,
  footer,
}: {
  children: ReactNode;
  heading: string;
  subheading: string;
  footer?: ReactNode;
}) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside
        className="relative hidden overflow-hidden bg-[#04211a] px-10 py-12 text-white lg:flex lg:flex-col lg:justify-between xl:px-16"
        style={{
          backgroundImage:
            "radial-gradient(720px 420px at 85% -10%, rgba(16,185,129,0.22), transparent 60%), radial-gradient(520px 360px at -10% 110%, rgba(16,185,129,0.12), transparent 65%)",
        }}
      >
        <div>
          <Logo size={44} tagline idSuffix="auth" className="text-white" />
          <h1 className="mt-14 max-w-[30rem] text-[2.1rem] font-extrabold leading-[1.15] tracking-tight xl:text-[2.5rem]">
            The daily ledger for Nepal → India currency exchange.
          </h1>
          <p className="mt-4 max-w-[27rem] text-sm leading-relaxed text-emerald-50/70">
            {APP_TAGLINE} Calculate commission, pay customers, record receipts and watch profit
            update in real time.
          </p>
          <ul className="mt-10 space-y-4">
            {FEATURES.map((feature) => (
              <li key={feature.text} className="flex items-start gap-3 text-sm text-emerald-50/85">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-emerald-200/20 bg-white/[0.06] text-emerald-200">
                  <feature.icon size={15} />
                </span>
                <span className="pt-1.5 leading-snug">{feature.text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-10 text-[0.7rem] uppercase tracking-[0.22em] text-emerald-100/35">
          NPR ↔ INR · Kathmandu, Nepal
        </p>
      </aside>

      <main className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center justify-between lg:hidden">
            <Logo size={38} tagline idSuffix="auth-m" />
          </div>
          <h2 className="text-2xl font-extrabold tracking-tight text-ink">{heading}</h2>
          <p className="mt-1.5 text-sm text-ink-soft">{subheading}</p>
          <div className="mt-7">{children}</div>
          {footer ? <div className="mt-6 text-center text-xs text-ink-soft">{footer}</div> : null}
        </div>
      </main>
    </div>
  );
}
