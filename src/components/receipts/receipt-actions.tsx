"use client";

import { useState } from "react";
import { Download, MessageCircle, Printer } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/format";
import { APP_TAGLINE } from "@/lib/constants";

export interface ReceiptActionData {
  receiptNo: string;
  transactionId: string;
  dateTime: string;
  customerName: string;
  customerPhone: string;
  pairLabel: string;
  fromLabel: string;
  fromValue: string;
  marketRateText: string;
  grossLabel: string;
  grossValue: string;
  customerRateText: string;
  commissionLabel: string;
  commissionValue: string;
  finalLabel: string;
  finalValue: string;
  statusLabel: string;
  paymentMethod: string;
  businessName: string;
  contact: string;
  address: string;
  footer: string;
  whatsappPhone: string;
  logoDataUrl?: string;
}

export function ReceiptActions({ data }: { data: ReceiptActionData }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const shareText = [
    `${data.businessName} — Exchange receipt`,
    `Receipt: ${data.receiptNo}`,
    `Date: ${data.dateTime}`,
    data.customerName ? `Customer: ${data.customerName}` : null,
    `${data.fromLabel}: ${data.fromValue}`,
    `Market rate: ${data.marketRateText}`,
    `${data.grossLabel}: ${data.grossValue}`,
    `Customer rate: ${data.customerRateText}`,
    `${data.commissionLabel}: ${data.commissionValue}`,
    `${data.finalLabel}: ${data.finalValue}`,
    `Status: ${data.statusLabel}`,
    "",
    data.footer,
    APP_TAGLINE,
  ]
    .filter((line) => line !== null)
    .join("\n");

  const shareWhatsApp = () => {
    const phone = data.whatsappPhone.replace(/\D/g, "");
    const target = phone.length >= 10 ? `https://wa.me/${phone}` : "https://wa.me/";
    window.open(`${target}?text=${encodeURIComponent(shareText)}`, "_blank", "noopener,noreferrer");
  };

  const downloadPdf = async () => {
    setBusy(true);
    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({ unit: "pt", format: [420, 640] });
      const width = doc.internal.pageSize.getWidth();

      doc.setFillColor(5, 46, 36);
      doc.rect(0, 0, width, 78, "F");
      let headerLeft = 30;
      if (data.logoDataUrl) {
        try {
          const format = data.logoDataUrl.startsWith("data:image/jpeg") || data.logoDataUrl.startsWith("data:image/jpg")
            ? "JPEG"
            : data.logoDataUrl.startsWith("data:image/png")
              ? "PNG"
              : null;
          if (format) {
            doc.setFillColor(255, 255, 255);
            doc.roundedRect(26, 16, 40, 40, 6, 6, "F");
            doc.addImage(data.logoDataUrl, format, 28, 18, 36, 36);
            headerLeft = 76;
          }
        } catch {
          // unsupported logo format in PDF — keep text header
        }
      }
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(15);
      doc.text("NexaExchange", headerLeft, 30);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(160, 225, 198);
      doc.text(data.businessName, headerLeft, 45);
      const contactLine = [data.contact, data.address].filter(Boolean).join(" · ");
      if (contactLine) {
        const lines = doc.splitTextToSize(contactLine, 165);
        doc.text(lines, width - 30, 30, { align: "right" });
      }
      doc.setFontSize(6.8);
      doc.text(`${data.pairLabel} exchange receipt`, width - 30, 54, { align: "right" });

      doc.setTextColor(12, 31, 23);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.text("EXCHANGE RECEIPT", 30, 104);
      doc.setFontSize(10);
      doc.text(data.receiptNo, 30, 120);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(110, 128, 119);
      doc.text(data.dateTime, 30, 133);

      doc.setDrawColor(226, 233, 227);
      doc.setFillColor(248, 250, 248);
      doc.roundedRect(30, 148, width - 60, 52, 6, 6, "FD");
      doc.setTextColor(110, 128, 119);
      doc.setFontSize(6.8);
      doc.text("CUSTOMER", 42, 164);
      doc.text("TRANSACTION", width - 42, 164, { align: "right" });
      doc.setTextColor(12, 31, 23);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.text(data.customerName || "Walk-in customer", 42, 178);
      doc.text(data.transactionId, width - 42, 178, { align: "right" });
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(110, 128, 119);
      if (data.customerPhone) doc.text(data.customerPhone, 42, 190);
      doc.text(`Payment: ${data.paymentMethod}`, width - 42, 190, { align: "right" });

      let y = 222;
      const rows: Array<[string, string]> = [
        [data.fromLabel, data.fromValue],
        ["Market rate", data.marketRateText],
        [data.grossLabel, data.grossValue],
        ["Customer rate", data.customerRateText],
        [data.commissionLabel, data.commissionValue],
      ];
      doc.setFontSize(8.5);
      for (const [label, value] of rows) {
        doc.setFont("helvetica", "normal");
        doc.setTextColor(78, 100, 89);
        doc.text(label, 30, y);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(12, 31, 23);
        doc.text(value, width - 30, y, { align: "right" });
        doc.setDrawColor(238, 243, 239);
        doc.line(30, y + 7, width - 30, y + 7);
        y += 22;
      }

      doc.setFillColor(231, 245, 238);
      doc.roundedRect(24, y - 6, width - 48, 34, 6, 6, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(6, 95, 70);
      doc.text(data.finalLabel.toUpperCase(), 30, y + 14);
      doc.setFontSize(12);
      doc.text(data.finalValue, width - 30, y + 15, { align: "right" });
      y += 52;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(110, 128, 119);
      doc.text(`Status: ${data.statusLabel}`, 30, y);
      y += 16;
      const footer = doc.splitTextToSize(data.footer || "Thank you for your business.", width - 60);
      doc.setTextColor(78, 100, 89);
      doc.text(footer, 30, y);
      y += footer.length * 10 + 12;
      doc.setFontSize(6.8);
      doc.setTextColor(150, 163, 155);
      doc.text(`${data.businessName} · ${APP_TAGLINE}`, 30, y);
      doc.text(`Generated ${formatDate(new Date().toISOString())}`, width - 30, y, { align: "right" });

      doc.save(`receipt-${data.receiptNo}.pdf`);
      toast.success("Receipt PDF downloaded");
    } catch (error) {
      console.error(error);
      toast.error("Could not generate the PDF receipt");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="no-print flex flex-wrap items-center gap-2">
      <Button onClick={() => window.print()}>
        <Printer size={15} /> Print
      </Button>
      <Button variant="outline" onClick={downloadPdf} loading={busy}>
        <Download size={15} /> Download PDF
      </Button>
      <Button variant="secondary" onClick={shareWhatsApp}>
        <MessageCircle size={15} /> WhatsApp
      </Button>
    </div>
  );
}
