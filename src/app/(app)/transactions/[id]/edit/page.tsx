import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { ExchangeForm } from "@/components/transactions/exchange-form";
import { getTransaction } from "@/lib/services/transactions";
import { listCustomerOptions } from "@/lib/services/customers";
import { requireUserWithSettings } from "@/lib/services/auth";

export const metadata: Metadata = { title: "Edit transaction" };

export default async function EditTransactionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, settings } = await requireUserWithSettings();
  const { id } = await params;
  const txn = getTransaction(user.id, id);
  if (!txn) notFound();
  const customers = listCustomerOptions(user.id);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Edit transaction"
        title={txn.id}
        description="Saving recalculates the financial snapshots, cash movements and reports for this exchange."
        backHref={`/transactions/${txn.id}`}
      />
      <ExchangeForm
        mode="edit"
        defaults={{
          rate: settings.default_rate,
          customerRate: settings.default_customer_rate,
          paymentMethod: settings.default_payment_method,
          rounding: settings.rounding_mode,
          precision: settings.currency_precision,
        }}
        customers={customers}
        transaction={{
          id: txn.id,
          clientRef: txn.client_ref,
          customerId: txn.customer_id,
          customerName: txn.customer_name,
          customerPhone: txn.customer_phone,
          occurredAt: txn.occurred_at,
          nprMinor: txn.npr_minor,
          rate: txn.rate,
          customerRate: txn.customer_rate,
          actualPaidMinor: txn.actual_paid_minor,
          paymentMethod: txn.payment_method,
          notes: txn.notes,
          status: txn.status,
        }}
      />
    </div>
  );
}
