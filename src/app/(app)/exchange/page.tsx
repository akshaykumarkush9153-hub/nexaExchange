import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, ReceiptText } from "lucide-react";
import { Button, PageHeader } from "@/components/ui/primitives";
import { ExchangeForm } from "@/components/transactions/exchange-form";
import { listCustomerOptions } from "@/lib/services/customers";
import { requireUserWithSettings } from "@/lib/services/auth";

export const metadata: Metadata = { title: "New exchange" };

export default async function NewExchangePage({
  searchParams,
}: {
  searchParams: Promise<{ customer?: string }>;
}) {
  const { user, settings } = await requireUserWithSettings();
  const { customer } = await searchParams;
  const customers = listCustomerOptions(user.id);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="New exchange"
        title="NPR → INR calculator"
        description="Enter the NPR amount, market rate and customer rate (with batta) — every figure recalculates instantly with decimal-safe precision."
        actions={
          <Link href="/transactions">
            <Button variant="outline">
              <ReceiptText size={15} /> Transactions
            </Button>
          </Link>
        }
      />
      <ExchangeForm
        mode="create"
        defaults={{
          rate: settings.default_rate,
          customerRate: settings.default_customer_rate,
          paymentMethod: settings.default_payment_method,
          rounding: settings.rounding_mode,
          precision: settings.currency_precision,
        }}
        customers={customers}
        preselectedCustomerId={customer}
      />
      <p className="flex items-center gap-1.5 text-xs text-ink-mute">
        Defaults come from settings and never modify previous transactions.
        <Link href="/settings" className="inline-flex items-center gap-0.5 font-semibold text-brand-dark hover:underline">
          Update defaults <ArrowRight size={12} />
        </Link>
      </p>
    </div>
  );
}
