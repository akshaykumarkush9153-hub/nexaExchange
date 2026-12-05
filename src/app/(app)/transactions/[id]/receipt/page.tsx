import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { CheckCircle2, Pencil } from "lucide-react";
import { Button, PageHeader } from "@/components/ui/primitives";
import { ReceiptDocument } from "@/components/receipts/receipt-document";
import { ReceiptActions } from "@/components/receipts/receipt-actions";
import { getTransaction } from "@/lib/services/transactions";
import { requireUserWithSettings } from "@/lib/services/auth";
import { formatDateTime, formatRate } from "@/lib/format";
import { TRANSACTION_STATUS_LABELS } from "@/lib/constants";

export const metadata: Metadata = { title: "Receipt" };

export default async function ReceiptPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ new?: string }>;
}) {
  const { user, settings } = await requireUserWithSettings();
  const { id } = await params;
  const { new: isNew } = await searchParams;
  const txn = getTransaction(user.id, id);
  if (!txn) notFound();

  const precision = settings.currency_precision;
  const plain = (minor: number) =>
    (minor / 100).toLocaleString("en-IN", {
      minimumFractionDigits: precision,
      maximumFractionDigits: precision,
    });

  return (
    <div className="space-y-5">
      <div className="no-print space-y-4">
        <PageHeader
          eyebrow="Receipt"
          title={txn.receipt_no}
          description="Share the receipt with your customer — print it, download a PDF, or send it on WhatsApp."
          backHref={`/transactions/${txn.id}`}
          actions={
            <Link href={`/transactions/${txn.id}/edit`}>
              <Button variant="outline">
                <Pencil size={15} /> Edit transaction
              </Button>
            </Link>
          }
        />

        {isNew ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#c9ecdc] bg-brand-mist px-4 py-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 size={19} className="text-emerald-600" />
              <div>
                <p className="text-sm font-bold text-brand-dark">Transaction saved successfully</p>
                <p className="text-xs text-brand-dark/70">
                  Receipt {txn.receipt_no} has been generated from the saved record.
                </p>
              </div>
            </div>
            <Link href="/exchange" className="text-xs font-bold text-brand-dark hover:underline">
              New exchange →
            </Link>
          </div>
        ) : null}

        <ReceiptActions
          data={{
            receiptNo: txn.receipt_no,
            transactionId: txn.id,
            dateTime: formatDateTime(txn.occurred_at),
            customerName: txn.customer_name,
            customerPhone: txn.customer_phone,
            npr: `NPR ${plain(txn.npr_minor)}`,
            rate: formatRate(txn.rate),
            customerRate: formatRate(txn.customer_rate),
            gross: plain(txn.gross_inr_minor),
            commissionLabel: `Batta (customer rate ${formatRate(txn.customer_rate)})`,
            commission: plain(txn.commission_inr_minor),
            paid: plain(txn.actual_paid_minor),
            statusLabel: TRANSACTION_STATUS_LABELS[txn.status],
            paymentMethod: txn.payment_method,
            businessName: settings.business_name,
            contact: settings.contact_number,
            address: settings.address,
            footer: settings.receipt_footer,
            whatsappPhone: txn.customer_phone,
          }}
        />
      </div>

      <ReceiptDocument settings={settings} txn={txn} />
    </div>
  );
}
