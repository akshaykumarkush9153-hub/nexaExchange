import { LogoMark } from "@/components/brand/logo";
import { StatusBadge } from "@/components/ui/primitives";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { pairRateText } from "@/lib/rates";
import { commissionLabel, transactionDisplay } from "@/lib/transaction-display";
import type { SettingsRow, TransactionRow } from "@/lib/types";

export function ReceiptDocument({
  settings,
  txn,
}: {
  settings: SettingsRow;
  txn: TransactionRow;
}) {
  const precision = settings.currency_precision;
  const d = transactionDisplay(txn);
  const isPercentage = d.commissionMethod === "percentage";
  const commissionSign =
    d.fromCurrency === "INR" && d.toCurrency === "NPR" && !isPercentage ? "+ " : "− ";
  const rows: { label: string; value: string; tone?: "muted" | "accent" }[] = [
    { label: `${d.fromCurrency} received`, value: formatCurrency(d.fromMinor, d.fromCurrency, precision) },
    {
      label: "Market rate",
      value: pairRateText(d.fromCurrency, d.toCurrency, d.marketRate),
    },
    { label: `Gross ${d.toCurrency}`, value: formatCurrency(d.grossToMinor, d.toCurrency, precision) },
    {
      label: isPercentage ? "Effective customer rate" : "Customer rate",
      value: pairRateText(d.fromCurrency, d.toCurrency, d.businessRate),
    },
    {
      label: commissionLabel(d),
      value: `${commissionSign}${formatCurrency(d.commissionToMinor, d.toCurrency, precision)}`,
      tone: "muted",
    },
  ];

  return (
    <div className="print-area mx-auto w-full max-w-[760px] overflow-hidden rounded-2xl border border-line bg-white shadow-card">
      <div className="relative overflow-hidden bg-gradient-to-br from-[#08402F] via-[#063528] to-[#042219] px-5 py-5 text-white sm:px-8 sm:py-6">
        <div className="pointer-events-none absolute -right-16 -top-20 h-48 w-48 rounded-full bg-emerald-400/10 blur-2xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            {settings.logo_data_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={settings.logo_data_url}
                alt={`${settings.business_name} logo`}
                className="h-12 w-12 rounded-xl bg-white object-contain p-1"
              />
            ) : (
              <LogoMark size={46} idSuffix="receipt" />
            )}
            <div>
              <p className="text-[1.05rem] font-extrabold leading-tight tracking-tight">
                {settings.business_name}
              </p>
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-emerald-100/55">
                NexaExchange · {d.fromCurrency} → {d.toCurrency}
              </p>
            </div>
          </div>
          <div className="text-right text-[0.7rem] leading-relaxed text-emerald-100/65">
            {settings.contact_number ? <p>{settings.contact_number}</p> : null}
            {settings.address ? <p className="max-w-[220px]">{settings.address}</p> : null}
          </div>
        </div>
      </div>

      <div className="px-5 py-5 sm:px-8 sm:py-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[0.68rem] font-bold uppercase tracking-[0.18em] text-brand">Exchange receipt</p>
            <p className="nums mt-1 text-lg font-extrabold tracking-tight text-ink">{txn.receipt_no}</p>
            <p className="mt-0.5 text-xs text-ink-mute">{formatDateTime(txn.occurred_at)}</p>
          </div>
          <StatusBadge status={txn.status} />
        </div>

        <div className="mt-5 grid gap-3 rounded-xl border border-line bg-[#f8faf8] p-4 sm:grid-cols-2">
          <div>
            <p className="text-[0.66rem] font-bold uppercase tracking-[0.12em] text-ink-mute">Customer</p>
            <p className="mt-0.5 text-sm font-bold text-ink">{txn.customer_name || "Walk-in customer"}</p>
            {txn.customer_phone ? <p className="text-xs text-ink-soft">{txn.customer_phone}</p> : null}
          </div>
          <div className="sm:text-right">
            <p className="text-[0.66rem] font-bold uppercase tracking-[0.12em] text-ink-mute">Transaction</p>
            <p className="nums mt-0.5 text-sm font-bold text-ink">{txn.id}</p>
            <p className="text-xs text-ink-soft">Payment: {txn.payment_method}</p>
          </div>
        </div>

        <div className="mt-5 divide-y divide-line-soft border-y border-line-soft">
          {rows.map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-4 py-2.5">
              <span className="text-sm text-ink-soft">{row.label}</span>
              <span className="nums text-right text-sm font-semibold text-ink">{row.value}</span>
            </div>
          ))}
          <div className="flex items-center justify-between gap-4 py-3">
            <span className="text-sm font-bold text-ink">Final {d.toCurrency} paid</span>
            <span className="nums text-lg font-extrabold text-brand-dark">
              {formatCurrency(d.actualPaidToMinor, d.toCurrency, precision)}
            </span>
          </div>
          {d.actualPaidToMinor !== d.payableToMinor ? (
            <div className="flex items-center justify-between gap-4 py-2.5">
              <span className="text-xs text-ink-mute">Calculated payable</span>
              <span className="nums text-xs text-ink-soft">
                {formatCurrency(d.payableToMinor, d.toCurrency, precision)}
              </span>
            </div>
          ) : null}
        </div>

        {txn.notes ? (
          <div className="mt-4 rounded-lg border border-line bg-white px-3.5 py-2.5">
            <p className="text-[0.66rem] font-bold uppercase tracking-[0.12em] text-ink-mute">Notes</p>
            <p className="mt-0.5 whitespace-pre-line text-xs leading-relaxed text-ink-soft">{txn.notes}</p>
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-ink-soft">
              {settings.receipt_footer || "Thank you for your business."}
            </p>
            <p className="mt-1 text-[0.66rem] uppercase tracking-[0.16em] text-ink-mute">
              Smarter exchanges · better business
            </p>
          </div>
          <div className="text-right text-[0.66rem] text-ink-mute">
            <p>{isPercentage ? "Commission" : "Batta"} earned by business</p>
            <p className="nums text-xs font-bold text-ink-soft">
              {formatCurrency(d.commissionToMinor, d.toCurrency, precision)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
