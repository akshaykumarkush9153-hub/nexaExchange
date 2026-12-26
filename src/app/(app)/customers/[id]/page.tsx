import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowRight, Plus, ReceiptText } from "lucide-react";
import {
  Button,
  Card,
  EmptyState,
  PageHeader,
  SectionHeading,
  StatCard,
  StatusBadge,
} from "@/components/ui/primitives";
import { CustomerDialog } from "@/components/customers/customer-dialog";
import { DeleteCustomerButton } from "@/components/customers/delete-customer-button";
import { requireUserWithSettings } from "@/lib/services/auth";
import { getCustomer, getCustomerStats, getCustomerTransactions } from "@/lib/services/customers";
import { formatDate, formatDateTime, formatInr, formatNpr } from "@/lib/format";

export const metadata: Metadata = { title: "Customer" };

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, settings } = await requireUserWithSettings();
  const { id } = await params;
  const customer = await getCustomer(user.id, id);
  if (!customer) notFound();
  const stats = await getCustomerStats(user.id, customer.id);
  const transactions = await getCustomerTransactions(user.id, customer.id);
  const precision = settings.currency_precision;

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Customer"
        title={customer.name}
        description={
          [customer.phone, customer.address, `registered ${formatDate(customer.created_at)}`]
            .filter(Boolean)
            .join(" · ")
        }
        backHref="/customers"
        actions={
          <>
            <Link href={`/exchange?customer=${customer.id}`}>
              <Button>
                <Plus size={15} /> New exchange
              </Button>
            </Link>
            <CustomerDialog
              mode="edit"
              customer={{
                id: customer.id,
                name: customer.name,
                phone: customer.phone,
                address: customer.address,
                notes: customer.notes,
              }}
              triggerVariant="outline"
              triggerLabel="Edit"
            />
            <DeleteCustomerButton
              customerId={customer.id}
              customerName={customer.name}
              redirectTo="/customers"
              label="Delete"
              size="md"
            />
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Transactions" value={stats?.tx_count ?? 0} hint="All statuses" />
        <StatCard
          label="NPR exchanged"
          value={formatNpr(stats?.npr_total ?? 0, precision)}
          hint="Completed only"
        />
        <StatCard
          label="INR received"
          value={formatInr(stats?.inr_paid_total ?? 0, precision)}
          hint="Completed only"
        />
        <StatCard
          label="Commission generated"
          value={formatInr(stats?.commission_total ?? 0, precision)}
          hint={stats?.last_txn_at ? `Last exchange ${formatDate(stats.last_txn_at)}` : "No completed exchanges"}
          variant="brand"
        />
      </div>

      {customer.address || customer.notes ? (
        <Card className="space-y-3 px-4 py-3.5 sm:px-5">
          {customer.address ? (
            <div>
              <p className="text-[0.66rem] font-bold uppercase tracking-[0.12em] text-ink-mute">Address</p>
              <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink-soft">{customer.address}</p>
            </div>
          ) : null}
          {customer.notes ? (
            <div>
              <p className="text-[0.66rem] font-bold uppercase tracking-[0.12em] text-ink-mute">Customer notes</p>
              <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink-soft">{customer.notes}</p>
            </div>
          ) : null}
        </Card>
      ) : null}

      <Card className="overflow-hidden">
        <div className="px-4 pb-1 pt-4 sm:px-5">
          <SectionHeading
            title="Transaction history"
            subtitle={`${transactions.length} exchange${transactions.length === 1 ? "" : "s"} linked to this customer`}
            action={
              <Link
                href={`/transactions?q=${encodeURIComponent(customer.name)}&range=this-month`}
                className="flex items-center gap-1 text-xs font-bold text-brand-dark hover:underline"
              >
                Open in transactions <ArrowRight size={13} />
              </Link>
            }
          />
        </div>
        {transactions.length === 0 ? (
          <EmptyState
            icon={<ReceiptText size={19} />}
            title="No exchanges yet"
            description="Create an exchange for this customer to build their history."
            action={
              <Link href={`/exchange?customer=${customer.id}`}>
                <Button size="sm">New exchange</Button>
              </Link>
            }
          />
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Transaction</th>
                  <th className="cell-right">NPR</th>
                  <th className="cell-right hidden sm:table-cell">Gross INR</th>
                  <th className="cell-right hidden md:table-cell">Commission</th>
                  <th className="cell-right">Paid INR</th>
                  <th>Status</th>
                  <th className="cell-right hidden lg:table-cell">Receipt</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((txn) => (
                  <tr key={txn.id}>
                    <td>
                      <Link href={`/transactions/${txn.id}`} className="block">
                        <span className="nums block text-xs font-bold text-ink hover:text-brand-dark">
                          {txn.id}
                        </span>
                        <span className="block text-[0.7rem] text-ink-mute">
                          {formatDateTime(txn.occurred_at)}
                        </span>
                      </Link>
                    </td>
                    <td className="cell-right nums text-sm text-ink-soft">
                      {formatNpr(txn.npr_minor, precision)}
                    </td>
                    <td className="cell-right nums hidden text-sm text-ink-soft sm:table-cell">
                      {formatInr(txn.gross_inr_minor, precision)}
                    </td>
                    <td className="cell-right nums hidden text-sm text-ink-soft md:table-cell">
                      {formatInr(txn.commission_inr_minor, precision)}
                    </td>
                    <td className="cell-right nums text-sm font-bold text-ink">
                      {formatInr(txn.actual_paid_minor, precision)}
                    </td>
                    <td>
                      <StatusBadge status={txn.status} />
                    </td>
                    <td className="hidden text-right lg:table-cell">
                      <Link
                        href={`/transactions/${txn.id}/receipt`}
                        className="text-xs font-semibold text-brand-dark hover:underline"
                      >
                        View receipt
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
