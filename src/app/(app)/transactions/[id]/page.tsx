import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { History, Pencil, Printer } from "lucide-react";
import {
  Button,
  Card,
  EmptyState,
  PageHeader,
  SectionHeading,
  StatCard,
  StatusBadge,
} from "@/components/ui/primitives";
import { DeleteTransactionButton } from "@/components/transactions/delete-transaction-button";
import { getTransaction, getTransactionCashMovements } from "@/lib/services/transactions";
import { listAuditLogs } from "@/lib/services/audit";
import { requireUserWithSettings } from "@/lib/services/auth";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { pairRateText } from "@/lib/rates";
import { commissionLabel, transactionDisplay } from "@/lib/transaction-display";
import { TRANSACTION_STATUS_LABELS } from "@/lib/constants";

export const metadata: Metadata = { title: "Transaction" };

export default async function TransactionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, settings } = await requireUserWithSettings();
  const { id } = await params;
  const txn = await getTransaction(user.id, id);
  if (!txn) notFound();

  const movements = await getTransactionCashMovements(user.id, txn.id);
  const audit = await listAuditLogs(user.id, 20, { entityType: "transaction", entityId: txn.id });
  const precision = settings.currency_precision;
  const d = transactionDisplay(txn);

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Transaction"
        title={txn.id}
        description={`${txn.receipt_no} · ${formatDateTime(txn.occurred_at)}`}
        backHref="/transactions"
        actions={
          <>
            <StatusBadge status={txn.status} />
            <Link href={`/transactions/${txn.id}/receipt`}>
              <Button variant="outline">
                <Printer size={15} /> Receipt
              </Button>
            </Link>
            <Link href={`/transactions/${txn.id}/edit`}>
              <Button variant="dark">
                <Pencil size={15} /> Edit
              </Button>
            </Link>
            <DeleteTransactionButton
              transactionId={txn.id}
              redirectTo="/transactions"
              variant="outline"
            />
          </>
        }
      />

      {txn.status !== "completed" ? (
        <div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium leading-relaxed text-amber-800">
            This transaction is {TRANSACTION_STATUS_LABELS[txn.status]}. It is excluded from profit, reports and cash
            balances until it is marked completed.
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label={`Final ${d.toCurrency} paid`}
          value={formatCurrency(d.actualPaidToMinor, d.toCurrency, precision)}
          variant="brand"
        />
        <StatCard
          label={commissionLabel(d)}
          value={formatCurrency(d.commissionToMinor, d.toCurrency, precision)}
        />
        <StatCard
          label={`${d.fromCurrency} received`}
          value={formatCurrency(d.fromMinor, d.fromCurrency, precision)}
        />
        <StatCard label={`Gross ${d.toCurrency}`} value={formatCurrency(d.grossToMinor, d.toCurrency, precision)} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <SectionHeading
            title="Exchange details"
            subtitle="Original inputs and calculated financial snapshot"
          />
          <dl className="mt-4 grid gap-x-6 gap-y-3.5 sm:grid-cols-2">
            <Detail label="Customer" value={
              txn.customer_id ? (
                <Link href={`/customers/${txn.customer_id}`} className="font-semibold text-brand-dark hover:underline">
                  {txn.customer_name || "Unnamed customer"}
                </Link>
              ) : (
                <span className="font-semibold">{txn.customer_name || "Walk-in customer"}</span>
              )
            } />
            <Detail label="Phone" value={txn.customer_phone || "—"} />
            <Detail label="Currency pair" value={`${d.fromCurrency} → ${d.toCurrency}`} />
            <Detail
              label="Market rate"
              value={pairRateText(d.fromCurrency, d.toCurrency, d.marketRate)}
            />
            <Detail
              label="Commission method"
              value={
                d.commissionMethod === "percentage"
                  ? `Percentage deduction (${d.commissionPercent}%)`
                  : "Customer rate with batta"
              }
            />
            <Detail
              label={d.commissionMethod === "percentage" ? "Effective customer rate" : "Customer rate"}
              value={pairRateText(d.fromCurrency, d.toCurrency, d.businessRate)}
            />
            <Detail
              label={`${d.fromCurrency} received`}
              value={formatCurrency(d.fromMinor, d.fromCurrency, precision)}
            />
            <Detail label={`Gross ${d.toCurrency}`} value={formatCurrency(d.grossToMinor, d.toCurrency, precision)} />
            <Detail
              label={commissionLabel(d)}
              value={formatCurrency(d.commissionToMinor, d.toCurrency, precision)}
            />
            <Detail
              label={`Final ${d.toCurrency} payable`}
              value={formatCurrency(d.payableToMinor, d.toCurrency, precision)}
            />
            <Detail
              label={`Actual ${d.toCurrency} paid`}
              value={formatCurrency(d.actualPaidToMinor, d.toCurrency, precision)}
            />
            {!d.isLegacyPair ? (
              <Detail label="INR equivalent (batta)" value={formatCurrency(txn.commission_inr_minor, "INR", precision)} />
            ) : null}
            <Detail label="Payment method" value={txn.payment_method} />
            <Detail label="Receipt number" value={txn.receipt_no} />
            <Detail label="Created" value={formatDateTime(txn.created_at)} />
            <Detail label="Last updated" value={formatDateTime(txn.updated_at)} />
          </dl>
          {txn.notes ? (
            <div className="mt-4 rounded-xl border border-line bg-[#f8faf8] px-3.5 py-3">
              <p className="text-[0.66rem] font-bold uppercase tracking-[0.12em] text-ink-mute">Notes</p>
              <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink-soft">{txn.notes}</p>
            </div>
          ) : null}
        </Card>

        <div className="space-y-4">
          <Card className="p-4 sm:p-5">
            <SectionHeading
              title="Cash impact"
              subtitle={txn.status === "completed" ? "Movements posted to cash accounts" : "No cash effect"}
            />
            {movements.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-line px-4 py-6 text-center text-xs text-ink-mute">
                {txn.status === "completed"
                  ? "No cash movements were required for this exchange."
                  : "Cash movements are created automatically when this transaction is completed."}
              </p>
            ) : (
              <ul className="mt-4 space-y-2">
                {movements.map((movement) => (
                  <li
                    key={movement.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-2.5"
                  >
                    <div>
                      <p className="text-sm font-semibold text-ink">
                        {movement.currency} {movement.direction === "in" ? "received" : "paid"}
                      </p>
                      <p className="text-[0.7rem] text-ink-mute">{movement.reason}</p>
                    </div>
                    <span
                      className={`nums text-sm font-bold ${
                        movement.direction === "in" ? "text-emerald-700" : "text-rose-600"
                      }`}
                    >
                      {movement.direction === "in" ? "+" : "−"}
                      {formatCurrency(movement.amount_minor, movement.currency, precision)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-4 sm:p-5">
            <SectionHeading
              title="Audit history"
              subtitle="Every important change to this record"
            />
            {audit.length === 0 ? (
              <EmptyState
                icon={<History size={18} />}
                title="No audit entries"
                description="Edits and deletion attempts are logged here automatically."
                className="py-6"
              />
            ) : (
              <ul className="mt-4 space-y-2.5">
                {audit.map((entry) => (
                  <li key={entry.id} className="rounded-xl border border-line px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold capitalize text-ink">
                        {entry.action.replaceAll("_", " ")}
                      </p>
                      <p className="text-[0.66rem] text-ink-mute">{formatDateTime(entry.created_at)}</p>
                    </div>
                    <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap break-words text-[0.66rem] leading-relaxed text-ink-mute">
                      {entry.details}
                    </pre>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[0.66rem] font-bold uppercase tracking-[0.12em] text-ink-mute">{label}</dt>
      <dd className="nums mt-0.5 text-sm text-ink">{value}</dd>
    </div>
  );
}
