import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { ExchangeForm } from "@/components/transactions/exchange-form";
import { getTransaction } from "@/lib/services/transactions";
import { listCustomerOptions } from "@/lib/services/customers";
import { getCalculatorContext } from "@/lib/services/rates";
import { requireUserWithSettings } from "@/lib/services/auth";

export const metadata: Metadata = { title: "Edit transaction" };

export default async function EditTransactionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, settings } = await requireUserWithSettings();
  const { id } = await params;
  const txn = await getTransaction(user.id, id);
  if (!txn) notFound();
  const [customers, context] = await Promise.all([
    listCustomerOptions(user.id),
    getCalculatorContext(user.id),
  ]);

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
        context={context}
        defaults={{
          rate: settings.default_rate,
          customerRate: settings.default_customer_rate,
          paymentMethod: settings.default_payment_method,
          rounding: settings.rounding_mode,
          precision: settings.currency_precision,
          commissionMethod: settings.default_commission_method,
          commissionPercent: settings.default_commission_percent,
        }}
        customers={customers}
        transaction={{
          id: txn.id,
          clientRef: txn.client_ref,
          customerId: txn.customer_id,
          customerName: txn.customer_name,
          customerPhone: txn.customer_phone,
          occurredAt: txn.occurred_at,
          fromCurrency: txn.from_currency ?? "NPR",
          toCurrency: txn.to_currency ?? "INR",
          fromMinor: txn.from_minor ?? txn.npr_minor,
          rate: txn.market_rate ?? txn.rate,
          customerRate: txn.business_rate ?? txn.customer_rate,
          commissionMethod: txn.commission_method ?? "batta",
          commissionPercent: txn.commission_percent,
          actualPaidToMinor: txn.to_actual_paid_minor ?? txn.actual_paid_minor,
          paymentMethod: txn.payment_method,
          notes: txn.notes,
          status: txn.status,
        }}
      />
    </div>
  );
}
