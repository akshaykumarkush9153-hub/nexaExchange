"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Calculator, Printer } from "lucide-react";
import { Button, Card, Field, Input, Select, Textarea, SectionHeading, Badge } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { saveTransactionAction, updateTransactionAction } from "@/app/actions/transactions";
import { computeExchange } from "@/lib/finance";
import { parseAmountToMinor, parseRate } from "@/lib/money";
import { isoToLocalInput, localInputToIso, nowForInput } from "@/lib/dates";
import { formatInr, formatNpr, formatRate } from "@/lib/format";
import { PAYMENT_METHODS, TRANSACTION_STATUSES, TRANSACTION_STATUS_LABELS } from "@/lib/constants";
import type { RoundingMode, TransactionStatus } from "@/lib/constants";
import { cn } from "@/lib/cn";

export interface ExchangeFormCustomer {
  id: string;
  name: string;
  phone: string;
}

export interface ExchangeFormTransaction {
  id: string;
  clientRef: string;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  occurredAt: string;
  nprMinor: number;
  rate: string;
  customerRate: string;
  actualPaidMinor: number;
  paymentMethod: string;
  notes: string;
  status: TransactionStatus;
}

export interface ExchangeFormDefaults {
  rate: string;
  customerRate: string;
  paymentMethod: string;
  rounding: RoundingMode;
  precision: number;
}

const QUICK_AMOUNTS = ["1,000", "5,000", "10,000", "50,000", "100,000"];

function toAmountInput(minor: number): string {
  return (minor / 100).toFixed(2);
}

export function ExchangeForm({
  mode,
  defaults,
  customers,
  transaction,
  preselectedCustomerId,
}: {
  mode: "create" | "edit";
  defaults: ExchangeFormDefaults;
  customers: ExchangeFormCustomer[];
  transaction?: ExchangeFormTransaction;
  preselectedCustomerId?: string;
}) {
  const router = useRouter();
  const toast = useToast();

  const preCustomer = customers.find((customer) => customer.id === preselectedCustomerId);
  const [clientRef, setClientRef] = useState(() => crypto.randomUUID());
  const [customerId, setCustomerId] = useState(transaction?.customerId ?? preCustomer?.id ?? "");
  const [customerName, setCustomerName] = useState(transaction?.customerName ?? preCustomer?.name ?? "");
  const [customerPhone, setCustomerPhone] = useState(transaction?.customerPhone ?? preCustomer?.phone ?? "");
  const [npr, setNpr] = useState(transaction ? toAmountInput(transaction.nprMinor) : "");
  const [rate, setRate] = useState(transaction?.rate ?? defaults.rate);
  const [customerRate, setCustomerRate] = useState(
    transaction?.customerRate ?? defaults.customerRate
  );
  const [actualPaid, setActualPaid] = useState(
    transaction ? toAmountInput(transaction.actualPaidMinor) : ""
  );
  const [localTime, setLocalTime] = useState(
    transaction ? isoToLocalInput(transaction.occurredAt) : nowForInput()
  );
  const [paymentMethod, setPaymentMethod] = useState(
    transaction?.paymentMethod ?? defaults.paymentMethod
  );
  const [status, setStatus] = useState<TransactionStatus>(transaction?.status ?? "completed");
  const [notes, setNotes] = useState(transaction?.notes ?? "");
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (mode !== "create") return;
    try {
      const storedRate = window.localStorage.getItem("nexa:last-rate");
      if (storedRate && parseRate(storedRate).ok) setRate(storedRate);
      const storedCustomerRate = window.localStorage.getItem("nexa:last-customer-rate");
      if (storedCustomerRate && parseRate(storedCustomerRate).ok) setCustomerRate(storedCustomerRate);
    } catch {
      // ignore storage failures
    }
  }, [mode]);

  const nprParsed = useMemo(() => parseAmountToMinor(npr, 2), [npr]);
  const rateParsed = useMemo(() => parseRate(rate, "exchange rate"), [rate]);
  const customerRateParsed = useMemo(
    () => parseRate(customerRate, "customer rate"),
    [customerRate]
  );
  const paidParsed = useMemo(
    () => (actualPaid.trim() === "" ? null : parseAmountToMinor(actualPaid, 2)),
    [actualPaid]
  );

  const rateOrderError =
    rateParsed.ok && customerRateParsed.ok &&
    Number(customerRateParsed.value) < Number(rateParsed.value)
      ? "Customer rate cannot be lower than the market rate."
      : null;

  const calculation = useMemo(() => {
    if (!nprParsed.ok || !rateParsed.ok || !customerRateParsed.ok) return null;
    try {
      return computeExchange({
        nprMinor: nprParsed.value,
        rate: rateParsed.value,
        customerRate: customerRateParsed.value,
        rounding: defaults.rounding,
      });
    } catch {
      return null;
    }
  }, [nprParsed, rateParsed, customerRateParsed, defaults.rounding]);

  const showError = (key: string) => touched[key];

  const markAllTouched = () =>
    setTouched({ npr: true, rate: true, customerRate: true, paid: true, time: true });

  const handleCalculate = () => {
    markAllTouched();
    if (!calculation) {
      toast.error(
        "Check the highlighted fields",
        rateOrderError ?? "Enter a valid NPR amount, market rate and customer rate."
      );
      return;
    }
    if (paidParsed && !paidParsed.ok) {
      toast.error("Actual INR paid is invalid", paidParsed.error);
      return;
    }
    toast.success(
      "Calculation checked",
      `${formatInr(calculation.payableInrMinor, defaults.precision)} payable · batta ${formatInr(calculation.commissionInrMinor, defaults.precision)}.`
    );
  };

  const handleClear = () => {
    setCustomerId("");
    setCustomerName("");
    setCustomerPhone("");
    setNpr("");
    setRate(defaults.rate);
    setCustomerRate(defaults.customerRate);
    setActualPaid("");
    setLocalTime(nowForInput());
    setPaymentMethod(defaults.paymentMethod);
    setStatus("completed");
    setNotes("");
    setTouched({});
    setClientRef(crypto.randomUUID());
  };

  const handleSave = async () => {
    markAllTouched();
    if (!nprParsed.ok) {
      toast.error("Invalid NPR amount", nprParsed.error);
      return;
    }
    if (!rateParsed.ok) {
      toast.error("Invalid exchange rate", rateParsed.error);
      return;
    }
    if (!customerRateParsed.ok) {
      toast.error("Invalid customer rate", customerRateParsed.error);
      return;
    }
    if (rateOrderError) {
      toast.error("Check the customer rate", rateOrderError);
      return;
    }
    if (!calculation) {
      toast.error("Unable to calculate", "Check the amount, market rate and customer rate.");
      return;
    }
    if (paidParsed && !paidParsed.ok) {
      toast.error("Invalid actual INR paid", paidParsed.error);
      return;
    }
    if (!localTime) {
      toast.error("Choose the transaction date and time");
      return;
    }

    const payload = {
      clientRef,
      customerId: customerId || null,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      occurredAt: localInputToIso(localTime),
      nprAmount: npr.trim(),
      rate: rateParsed.value,
      customerRate: customerRateParsed.value,
      actualPaidAmount: actualPaid.trim() === "" ? null : actualPaid.trim(),
      paymentMethod,
      notes: notes.trim(),
      status,
    };

    setSaving(true);
    try {
      const result =
        mode === "create"
          ? await saveTransactionAction(payload)
          : await updateTransactionAction(transaction!.id, payload);
      if (!result.ok) {
        toast.error(mode === "create" ? "Could not save the transaction" : "Could not update the transaction", result.error);
        return;
      }
      try {
        window.localStorage.setItem("nexa:last-rate", rateParsed.value);
        window.localStorage.setItem("nexa:last-customer-rate", customerRateParsed.value);
      } catch {
        // ignore storage failures
      }
      toast.success(result.message ?? "Saved");
      const redirectTo = result.data && "redirectTo" in result.data ? result.data.redirectTo : "/transactions";
      router.push(redirectTo);
      router.refresh();
      if (mode === "create") setClientRef(crypto.randomUUID());
    } catch {
      toast.error("Network error", "The transaction could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const onSelectCustomer = (value: string) => {
    setCustomerId(value);
    const found = customers.find((customer) => customer.id === value);
    if (found) {
      setCustomerName(found.name);
      setCustomerPhone(found.phone);
    } else {
      setCustomerName("");
      setCustomerPhone("");
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
      <div className="space-y-4">
        <Card className="space-y-4 p-4 sm:p-5">
          <SectionHeading
            title="Customer"
            subtitle="Optional — leave blank for a quick walk-in exchange"
          />
          <Field label="Registered customer" htmlFor="customer">
            <Select id="customer" value={customerId} onChange={(event) => onSelectCustomer(event.target.value)}>
              <option value="">Walk-in / not registered</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                  {customer.phone ? ` · ${customer.phone}` : ""}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Customer name" htmlFor="customerName" hint="Shown on the receipt">
              <Input
                id="customerName"
                value={customerName}
                maxLength={120}
                placeholder="e.g. Sita Sharma"
                onChange={(event) => setCustomerName(event.target.value)}
              />
            </Field>
            <Field label="Phone number" htmlFor="customerPhone">
              <Input
                id="customerPhone"
                value={customerPhone}
                maxLength={40}
                inputMode="tel"
                placeholder="e.g. 98XXXXXXXX"
                onChange={(event) => setCustomerPhone(event.target.value)}
              />
            </Field>
          </div>
        </Card>

        <Card className="space-y-4 p-4 sm:p-5">
          <SectionHeading
            title="Exchange"
            subtitle="NPR → INR · customer rate includes your batta (commission)"
          />
          <Field
            label="NPR amount received"
            htmlFor="npr"
            error={showError("npr") && !nprParsed.ok ? nprParsed.error : undefined}
          >
            <Input
              id="npr"
              value={npr}
              inputMode="decimal"
              placeholder="100000"
              autoComplete="off"
              onBlur={() => setTouched((prev) => ({ ...prev, npr: true }))}
              onChange={(event) => setNpr(event.target.value)}
              aria-invalid={showError("npr") && !nprParsed.ok}
              className="h-12 text-lg font-bold"
            />
          </Field>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_AMOUNTS.map((amount) => (
              <button
                key={amount}
                type="button"
                onClick={() => {
                  setNpr(amount.replaceAll(",", ""));
                  setTouched((prev) => ({ ...prev, npr: true }));
                }}
                className="rounded-full border border-line bg-white px-3 py-1 text-[0.7rem] font-bold text-ink-soft transition hover:border-brand/40 hover:text-brand-dark"
              >
                NPR {amount}
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Market rate (NPR per INR)"
              htmlFor="rate"
              hint="Today's market rate — e.g. 1.6"
              error={showError("rate") && !rateParsed.ok ? rateParsed.error : undefined}
            >
              <Input
                id="rate"
                value={rate}
                inputMode="decimal"
                autoComplete="off"
                onBlur={() => setTouched((prev) => ({ ...prev, rate: true }))}
                onChange={(event) => setRate(event.target.value)}
                aria-invalid={showError("rate") && !rateParsed.ok}
              />
            </Field>
            <Field
              label="Customer rate (with batta)"
              htmlFor="customerRate"
              hint="Rate you quote — e.g. 1.615"
              error={
                showError("customerRate") && rateOrderError
                  ? rateOrderError
                  : showError("customerRate") && !customerRateParsed.ok
                    ? customerRateParsed.error
                    : undefined
              }
            >
              <Input
                id="customerRate"
                value={customerRate}
                inputMode="decimal"
                autoComplete="off"
                onBlur={() => setTouched((prev) => ({ ...prev, customerRate: true }))}
                onChange={(event) => setCustomerRate(event.target.value)}
                aria-invalid={
                  showError("customerRate") && (!customerRateParsed.ok || !!rateOrderError)
                }
              />
            </Field>
          </div>
        </Card>

        <Card className="space-y-4 p-4 sm:p-5">
          <SectionHeading title="Details" subtitle="Date, payment, status and notes" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Date and time"
              htmlFor="occurredAt"
              hint="Asia/Kathmandu"
              error={showError("time") && !localTime ? "Choose a date and time." : undefined}
            >
              <Input
                id="occurredAt"
                type="datetime-local"
                value={localTime}
                onChange={(event) => setLocalTime(event.target.value)}
              />
            </Field>
            <Field label="Payment method" htmlFor="paymentMethod">
              <Select
                id="paymentMethod"
                value={paymentMethod}
                onChange={(event) => setPaymentMethod(event.target.value)}
              >
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {method}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Actual INR paid"
              htmlFor="actualPaid"
              hint="Leave blank to pay the calculated amount"
              error={showError("paid") && paidParsed && !paidParsed.ok ? paidParsed.error : undefined}
            >
              <Input
                id="actualPaid"
                value={actualPaid}
                inputMode="decimal"
                autoComplete="off"
                placeholder={calculation ? (calculation.payableInrMinor / 100).toFixed(2) : "Calculated"}
                onBlur={() => setTouched((prev) => ({ ...prev, paid: true }))}
                onChange={(event) => setActualPaid(event.target.value)}
                aria-invalid={showError("paid") && !!paidParsed && !paidParsed.ok}
              />
            </Field>
            <Field
              label="Status"
              htmlFor="status"
              hint="Only completed transactions count toward profit and cash"
            >
              <Select
                id="status"
                value={status}
                onChange={(event) => setStatus(event.target.value as TransactionStatus)}
              >
                {TRANSACTION_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {TRANSACTION_STATUS_LABELS[value]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Notes" htmlFor="notes" hint="Optional — visible on the transaction record">
            <Textarea
              id="notes"
              value={notes}
              maxLength={1000}
              placeholder="Anything worth remembering about this exchange"
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
        </Card>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Button variant="dark" size="lg" onClick={handleSave} loading={saving} className="sm:flex-1">
            {mode === "create" ? "Save transaction" : "Update transaction"}
          </Button>
          <Button variant="outline" size="lg" onClick={handleCalculate}>
            <Calculator size={16} /> Calculate
          </Button>
          {mode === "create" ? (
            <Button variant="ghost" size="lg" onClick={handleClear} disabled={saving}>
              Clear
            </Button>
          ) : (
            <Link href={`/transactions/${transaction!.id}/receipt`} className="sm:ml-auto">
              <Button variant="secondary" size="lg" type="button">
                <Printer size={16} /> Print receipt
              </Button>
            </Link>
          )}
        </div>
        {mode === "create" ? (
          <p className="text-xs text-ink-mute">
            A professional receipt is generated automatically after saving — print, download or share it
            from the receipt page.
          </p>
        ) : null}
      </div>

      <div className="space-y-4 self-start lg:sticky lg:top-6">
        <div className="overflow-hidden rounded-2xl border border-[#0b4b38] bg-gradient-to-br from-[#08402F] via-[#063528] to-[#042219] p-5 text-white shadow-card">
          <p className="text-[0.7rem] font-bold uppercase tracking-[0.16em] text-emerald-100/70">
            Customer receives
          </p>
          <p className="nums mt-2 text-[2.1rem] font-extrabold leading-none tracking-tight sm:text-[2.4rem]">
            {calculation ? formatInr(calculation.payableInrMinor, defaults.precision) : "₹0.00"}
          </p>
          <p className="mt-2 text-xs text-emerald-100/60">
            NPR ÷ {customerRateParsed.ok ? formatRate(customerRateParsed.value) : "—"} customer rate ·{" "}
            {calculation ? `${formatInr(calculation.commissionInrMinor, defaults.precision)} batta` : "batta"}
          </p>

          <div className="mt-5 space-y-2 border-t border-white/10 pt-4 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-emerald-100/60">NPR received</span>
              <span className="nums font-semibold">
                {nprParsed.ok ? formatNpr(nprParsed.value, defaults.precision) : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-emerald-100/60">
                Gross INR (market {rateParsed.ok ? formatRate(rateParsed.value) : "—"})
              </span>
              <span className="nums font-semibold">
                {calculation ? formatInr(calculation.grossInrMinor, defaults.precision) : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-emerald-100/60">Customer rate</span>
              <span className="nums font-semibold">
                {customerRateParsed.ok ? `${formatRate(customerRateParsed.value)} NPR/INR` : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-emerald-100/60">Batta (commission)</span>
              <span className="nums font-semibold text-amber-200">
                {calculation ? `− ${formatInr(calculation.commissionInrMinor, defaults.precision)}` : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-2.5">
              <span className="text-emerald-100/60">Final INR payable</span>
              <span className="nums font-extrabold">
                {calculation ? formatInr(calculation.payableInrMinor, defaults.precision) : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-emerald-100/60">Business commission</span>
              <span className="nums font-semibold">
                {calculation ? formatInr(calculation.commissionInrMinor, defaults.precision) : "—"}
              </span>
            </div>
            {paidParsed && paidParsed.ok ? (
              <div className="flex items-center justify-between gap-3">
                <span className="text-emerald-100/60">Actual INR paid</span>
                <span className="nums font-semibold">{formatInr(paidParsed.value, defaults.precision)}</span>
              </div>
            ) : null}
          </div>
        </div>

        <Card className="space-y-3 p-4">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-mist text-brand-dark">
              <ArrowLeftRight size={15} />
            </span>
            <p className="text-sm font-bold text-ink">How this is calculated</p>
          </div>
          <ul className="space-y-1.5 text-xs leading-relaxed text-ink-soft">
            <li>Rates are NPR per INR — e.g. 1,000 NPR ÷ 1.6 = ₹625 at market.</li>
            <li>Customer receives = NPR amount ÷ customer rate (market rate + batta).</li>
            <li>Batta = Gross INR − Customer receives; it stays with the business.</li>
            <li>Cash and profit update only when the status is completed.</li>
          </ul>
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <Badge tone="brand">Rounding: {defaults.rounding}</Badge>
            <Badge tone="neutral">Precision: {defaults.precision} dp</Badge>
            {mode === "edit" ? <Badge tone="amber">Editing {transaction!.id}</Badge> : null}
          </div>
        </Card>

        <div
          className={cn(
            "rounded-xl border px-4 py-3 text-xs leading-relaxed",
            status === "completed"
              ? "border-[#c9ecdc] bg-brand-mist/60 text-brand-dark"
              : status === "pending"
                ? "border-amber-200 bg-amber-50 text-amber-800"
                : "border-rose-200 bg-rose-50 text-rose-700"
          )}
        >
          {status === "completed" && "Completed: commission, cash movements and reports update immediately."}
          {status === "pending" && "Pending: saved for follow-up, but excluded from profit and cash balances."}
          {status === "cancelled" && "Cancelled: excluded from profit, reports and completed exchange totals."}
        </div>
      </div>
    </div>
  );
}
