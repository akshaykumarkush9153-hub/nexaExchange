"use client";

import { useState } from "react";
import { Download, FileSpreadsheet, FileText, Sheet } from "lucide-react";
import { Button } from "./primitives";
import { useToast } from "./toast";

export interface ExportColumn {
  key: string;
  label: string;
  align?: "left" | "right";
}

export interface ExportTable {
  title?: string;
  columns: ExportColumn[];
  rows: Record<string, string | number>[];
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function csvEscape(value: string | number): string {
  const text = String(value ?? "");
  if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

export function ExportButtons({
  title,
  subtitle,
  tables,
  fileBase,
  size = "sm",
}: {
  title: string;
  subtitle?: string;
  tables: ExportTable[];
  fileBase: string;
  size?: "sm" | "md";
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<"pdf" | "excel" | "csv" | null>(null);

  const exportCsv = () => {
    setBusy("csv");
    try {
      const sections: string[] = [];
      for (const table of tables) {
        if (table.title) sections.push(table.title);
        sections.push(table.columns.map((column) => csvEscape(column.label)).join(","));
        for (const row of table.rows) {
          sections.push(table.columns.map((column) => csvEscape(row[column.key] ?? "")).join(","));
        }
        sections.push("");
      }
      const blob = new Blob([`\uFEFF${sections.join("\n")}`], { type: "text/csv;charset=utf-8" });
      downloadBlob(blob, `${fileBase}.csv`);
      toast.success("CSV downloaded");
    } catch {
      toast.error("Could not generate the CSV file");
    } finally {
      setBusy(null);
    }
  };

  const exportExcel = async () => {
    setBusy("excel");
    try {
      const XLSX = await import("xlsx");
      const workbook = XLSX.utils.book_new();
      const usedNames = new Set<string>();
      tables.forEach((table, index) => {
        const header = table.columns.map((column) => column.label);
        const body = table.rows.map((row) => table.columns.map((column) => row[column.key] ?? ""));
        const aoa: (string | number)[][] = [];
        if (table.title) aoa.push([table.title]);
        aoa.push(header, ...body);
        const sheet = XLSX.utils.aoa_to_sheet(aoa);
        sheet["!cols"] = header.map((label, columnIndex) => ({
          wch: Math.min(
            36,
            Math.max(
              String(label).length + 4,
              ...body.slice(0, 60).map((row) => String(row[columnIndex] ?? "").length + 2)
            )
          ),
        }));
        let name = (table.title ?? `Sheet ${index + 1}`).replace(/[\\/?*[\]:]/g, " ").slice(0, 28) || `Sheet ${index + 1}`;
        let suffix = 1;
        while (usedNames.has(name)) {
          name = `${name.slice(0, 25)} ${suffix}`;
          suffix += 1;
        }
        usedNames.add(name);
        XLSX.utils.book_append_sheet(workbook, sheet, name);
      });
      XLSX.writeFile(workbook, `${fileBase}.xlsx`);
      toast.success("Excel workbook downloaded");
    } catch (error) {
      console.error(error);
      toast.error("Could not generate the Excel file");
    } finally {
      setBusy(null);
    }
  };

  const exportPdf = async () => {
    setBusy("pdf");
    try {
      const { jsPDF } = await import("jspdf");
      const autoTable = (await import("jspdf-autotable")).default;
      const doc = new jsPDF({ unit: "pt", format: "a4" });
      const pageWidth = doc.internal.pageSize.getWidth();

      doc.setFillColor(5, 46, 36);
      doc.rect(0, 0, pageWidth, 64, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(15);
      doc.text("NexaExchange", 40, 27);
      doc.setFontSize(8.5);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(180, 230, 208);
      doc.text("Smarter Exchanges. Better Business.", 40, 42);

      doc.setTextColor(12, 31, 23);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.text(title, 40, 92);
      if (subtitle) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        doc.setTextColor(90, 110, 100);
        doc.text(subtitle, 40, 106);
      }
      doc.setFontSize(8);
      doc.setTextColor(140, 155, 147);
      doc.text(`Generated ${new Date().toLocaleString("en-GB")}`, pageWidth - 40, 92, { align: "right" });

      let cursorY = 120;
      for (const table of tables) {
        if (table.title) {
          doc.setFont("helvetica", "bold");
          doc.setFontSize(9.5);
          doc.setTextColor(12, 31, 23);
          doc.text(table.title, 40, cursorY);
          cursorY += 6;
        }
        autoTable(doc, {
          startY: cursorY + 4,
          head: [table.columns.map((column) => column.label)],
          body: table.rows.map((row) => table.columns.map((column) => String(row[column.key] ?? ""))),
          theme: "grid",
          styles: { fontSize: 7.5, cellPadding: 4, textColor: [30, 46, 38], lineColor: [226, 233, 227] },
          headStyles: { fillColor: [4, 120, 87], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 7.5 },
          alternateRowStyles: { fillColor: [247, 250, 248] },
          columnStyles: Object.fromEntries(
            table.columns.map((column, index) => [index, { halign: column.align ?? "left" }])
          ),
          margin: { left: 40, right: 40 },
          didDrawPage: (data) => {
            const pageHeight = doc.internal.pageSize.getHeight();
            doc.setFontSize(7.5);
            doc.setTextColor(150, 163, 155);
            doc.text("NexaExchange · Nepal → India currency exchange", 40, pageHeight - 24);
            doc.text(
              `Page ${doc.getNumberOfPages()}`,
              pageWidth - 40,
              pageHeight - 24,
              { align: "right" }
            );
            void data;
          },
        });
        const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
        cursorY = (last?.finalY ?? cursorY) + 26;
        if (cursorY > doc.internal.pageSize.getHeight() - 120) {
          doc.addPage();
          cursorY = 56;
        }
      }

      doc.save(`${fileBase}.pdf`);
      toast.success("PDF downloaded");
    } catch (error) {
      console.error(error);
      toast.error("Could not generate the PDF file");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size={size} variant="outline" onClick={exportExcel} loading={busy === "excel"} disabled={busy !== null && busy !== "excel"}>
        <FileSpreadsheet size={15} /> Excel
      </Button>
      <Button size={size} variant="outline" onClick={exportPdf} loading={busy === "pdf"} disabled={busy !== null && busy !== "pdf"}>
        <FileText size={15} /> PDF
      </Button>
      <Button size={size} variant="ghost" onClick={exportCsv} loading={busy === "csv"} disabled={busy !== null && busy !== "csv"}>
        <Sheet size={15} /> CSV
      </Button>
      {tables.length === 0 ? (
        <span className="hidden items-center gap-1 text-xs text-ink-mute sm:flex">
          <Download size={13} /> No data in range
        </span>
      ) : null}
    </div>
  );
}
