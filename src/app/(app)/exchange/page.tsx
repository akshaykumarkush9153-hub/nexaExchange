import Link from "next/link";
import type { Metadata } from "next";
import { ArrowUpRight, Calculator, Globe2, ReceiptText, Sparkles } from "lucide-react";
import { ExchangeForm } from "@/components/transactions/exchange-form";
import { listCustomerOptions } from "@/lib/services/customers";
import { getCalculatorContext } from "@/lib/services/rates";
import { requireUserWithSettings } from "@/lib/services/auth";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "New exchange" };

export default async function NewExchangePage({
  searchParams,
}: {
  searchParams: Promise<{ customer?: string; from?: string; to?: string }>;
}) {
  const { user, settings } = await requireUserWithSettings();
  const { customer, from, to } = await searchParams;
  const [customers, context] = await Promise.all([
    listCustomerOptions(user.id),
    getCalculatorContext(user.id, { autoRefresh: true }),
  ]);

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-3xl border border-[#0b4b38] bg-gradient-to-br from-[#0a4a37] via-[#063528] to-[#031c14] p-5 text-white shadow-lift sm:p-6">
        <div
          className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full bg-emerald-300/20 blur-3xl"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -bottom-28 left-1/4 h-64 w-64 rounded-full bg-[#5ddfab]/12 blur-3xl"
          aria-hidden
        />
        <div className="hero-dots pointer-events-none absolute inset-0" aria-hidden />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[0.7rem] font-bold uppercase tracking-[0.16em] text-emerald-100/75">
              <Calculator size={13} /> New exchange
            </p>
            <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">
              Currency exchange calculator
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-emerald-50/70">
              Pick any currency pair, enter the amount received and adjust the market and customer
              rates — every figure recalculates instantly with decimal-safe precision.
            </p>
            <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[0.68rem] font-semibold text-emerald-50/85">
                <Sparkles size={11} className="text-[#9AF0C8]" /> Any currency pair
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[0.68rem] font-semibold text-emerald-50/85">
                Instant batta breakdown
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[0.68rem] font-semibold text-emerald-50/85">
                Printable receipt
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/rates"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-[#9AF0C8] to-[#5ddfab] px-4 text-sm font-extrabold text-[#04241c] shadow-[0_12px_24px_-14px_rgba(154,240,200,0.9)] transition hover:brightness-[1.04]"
            >
              <Globe2 size={15} /> Global rates
            </Link>
            <Link
              href="/transactions"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 text-sm font-semibold text-white transition hover:bg-white/10"
            >
              <ReceiptText size={15} /> Transactions
            </Link>
          </div>
        </div>

        <div className="relative mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-white/10 pt-3.5 text-xs text-emerald-50/70">
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-100">
            <span
              className={
                context.status.connected
                  ? "pulse-dot inline-block h-1.5 w-1.5 rounded-full bg-[#5ddfab]"
                  : "inline-block h-1.5 w-1.5 rounded-full bg-amber-300"
              }
            />
            {context.status.connected
              ? `Live market rates · ${context.status.source}`
              : "Reference rates saved — provider unavailable"}
          </span>
          {context.status.lastUpdated ? (
            <span>Updated {formatDateTime(context.status.lastUpdated)}</span>
          ) : null}
          <span className="ml-auto inline-flex items-center gap-1 font-bold text-[#9AF0C8]">
            Rates never change saved exchanges
          </span>
        </div>
      </section>

      <ExchangeForm
        mode="create"
        context={context}
        initialFrom={from}
        initialTo={to}
        defaults={{
          rate: settings.default_rate,
          customerRate: settings.default_customer_rate,
          paymentMethod: settings.default_payment_method,
          rounding: settings.rounding_mode,
          precision: settings.currency_precision,
          commissionMethod: settings.default_commission_method,
          commissionPercent: settings.default_commission_percent,
          favouriteCurrencies: (settings.favourite_currencies ?? "")
            .split(",")
            .map((code) => code.trim().toUpperCase())
            .filter(Boolean),
        }}
        customers={customers}
        preselectedCustomerId={customer}
      />
      <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-mute">
        Defaults come from settings and global rates; historical transactions never change.
        <Link href="/settings" className="inline-flex items-center gap-0.5 font-semibold text-brand-dark hover:underline">
          Update defaults <ArrowUpRight size={12} />
        </Link>
      </p>
    </div>
  );
}
