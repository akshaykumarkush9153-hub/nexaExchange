"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  Calculator,
  CheckCircle2,
  CircleDollarSign,
  ClipboardList,
  Clock3,
  Globe2,
  Printer,
  RefreshCw,
  Sparkles,
  UserRound,
  Wallet,
  XCircle,
} from "lucide-react";
import { Button, Field, Input, Select, Textarea, Badge } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { saveTransactionAction, updateTransactionAction } from "@/app/actions/transactions";
import { computePairExchange } from "@/lib/finance";
import { parseAmountToMinor, parseGenericRate } from "@/lib/money";
import { isoToLocalInput, localInputToIso, nowForInput } from "@/lib/dates";
import { formatCurrency, formatDateTime } from "@/lib/format";
import {
  formatPairRate,
  inverseBusinessRate,
  invertRate,
  isMultiplyRatePair,
  pairUnitLabel,
  rateForPairFromUsd,
} from "@/lib/rates";
import { CURRENCY_CATALOG, currencyFlag, getCurrencyInfo, isSupportedCurrency } from "@/lib/currencies";
import { PAYMENT_METHODS, TRANSACTION_STATUSES, TRANSACTION_STATUS_LABELS } from "@/lib/constants";
import type { CommissionMethod, RoundingMode, TransactionStatus } from "@/lib/constants";
import type { CalculatorContext } from "@/lib/services/rates";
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
  fromCurrency: string;
  toCurrency: string;
  fromMinor: number;
  rate: string;
  customerRate: string;
  commissionMethod: CommissionMethod;
  commissionPercent: string | null;
  actualPaidToMinor: number;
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
  commissionMethod?: CommissionMethod;
  commissionPercent?: string;
  favouriteCurrencies?: string[];
}

type RateSource = "custom" | "derived" | "settings" | "market";

const NPR_QUICK_AMOUNTS = ["1,000", "5,000", "10,000", "50,000", "100,000"];
const GENERIC_QUICK_AMOUNTS = ["100", "500", "1,000", "5,000", "10,000"];

function toAmountInput(minor: number): string {
  return (minor / 100).toFixed(2);
}

function resolvePair(fromRaw: string, toRaw: string): { from: string; to: string } {
  const from = fromRaw.toUpperCase();
  const to = toRaw.toUpperCase();
  if (isSupportedCurrency(from) && isSupportedCurrency(to) && from !== to) return { from, to };
  return { from: "NPR", to: "INR" };
}

function FormCard({
  step,
  icon,
  title,
  subtitle,
  children,
}: {
  step: string;
  icon: ReactNode;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <section className="relative overflow-hidden rounded-2xl border border-line bg-white p-4 shadow-card transition-shadow duration-200 focus-within:shadow-lift sm:p-5">
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-[#0a8f68] via-[#5ddfab] to-transparent"
        aria-hidden
      />
      <div className="mb-4 flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0b6b52] to-[#063528] text-emerald-50 shadow-[0_10px_18px_-10px_rgba(6,53,40,0.8)]">
          {icon}
        </span>
        <div className="min-w-0">
          <p className="text-[0.62rem] font-bold uppercase tracking-[0.18em] text-brand">{step}</p>
          <h2 className="text-[0.98rem] font-extrabold tracking-tight text-ink">{title}</h2>
          {subtitle ? <p className="mt-0.5 text-xs text-ink-mute">{subtitle}</p> : null}
        </div>
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

export function ExchangeForm({
  mode,
  defaults,
  customers,
  context,
  transaction,
  preselectedCustomerId,
  initialFrom,
  initialTo,
}: {
  mode: "create" | "edit";
  defaults: ExchangeFormDefaults;
  customers: ExchangeFormCustomer[];
  context: CalculatorContext;
  transaction?: ExchangeFormTransaction;
  preselectedCustomerId?: string;
  initialFrom?: string;
  initialTo?: string;
}) {
  const router = useRouter();
  const toast = useToast();

  const contextFrom = transaction?.fromCurrency ?? initialFrom ?? "NPR";
  const contextTo = transaction?.toCurrency ?? initialTo ?? "INR";
  const pair0 = resolvePair(contextFrom, contextTo);
  const preCustomer = customers.find((customer) => customer.id === preselectedCustomerId);

  const customRates = context.customRates;

  function pairDefaults(from: string, to: string): { market: string; business: string; source: RateSource } {
    const multiply = isMultiplyRatePair(from, to);
    // INR → NPR is quoted as NPR per 1 INR, so the live market ratio is read in that direction.
    const liveMarket = multiply
      ? rateForPairFromUsd(context.perUsd, to, from)
      : rateForPairFromUsd(context.perUsd, from, to);
    const market = liveMarket ?? ((from === "NPR" && to === "INR") || multiply ? defaults.rate : "");
    const explicit = customRates.find((row) => row.from === from && row.to === to);
    if (explicit) {
      const business = multiply ? invertRate(explicit.rate) ?? explicit.rate : explicit.rate;
      return { market, business, source: "custom" };
    }

    const reverse = customRates.find((row) => row.from === to && row.to === from);
    if (reverse) {
      if (multiply) return { market, business: reverse.rate, source: "derived" };
      const reverseMarket = rateForPairFromUsd(context.perUsd, to, from);
      const derived = reverseMarket ? inverseBusinessRate(reverseMarket, reverse.rate) : null;
      if (derived) return { market, business: derived, source: "derived" };
    }
    if ((from === "NPR" && to === "INR") || multiply) {
      return { market, business: defaults.customerRate || market, source: "settings" };
    }
    return { market, business: market, source: "market" };
  }

  const initialDefaults = pairDefaults(pair0.from, pair0.to);

  const [fromCurrency, setFromCurrency] = useState(pair0.from);
  const [toCurrency, setToCurrency] = useState(pair0.to);
  const [rateSource, setRateSource] = useState<RateSource>(initialDefaults.source);
  const [clientRef, setClientRef] = useState(() => transaction?.clientRef ?? crypto.randomUUID());
  const [customerId, setCustomerId] = useState(transaction?.customerId ?? preCustomer?.id ?? "");
  const [customerName, setCustomerName] = useState(transaction?.customerName ?? preCustomer?.name ?? "");
  const [customerPhone, setCustomerPhone] = useState(transaction?.customerPhone ?? preCustomer?.phone ?? "");
  const [amountFrom, setAmountFrom] = useState(transaction ? toAmountInput(transaction.fromMinor) : "");
  const [rate, setRate] = useState(
    transaction?.rate ?? initialDefaults.market ?? ""
  );
  const [customerRate, setCustomerRate] = useState(
    transaction?.customerRate ?? initialDefaults.business ?? initialDefaults.market ?? ""
  );
  const [commissionMethod, setCommissionMethod] = useState<CommissionMethod>(
    transaction?.commissionMethod ?? defaults.commissionMethod ?? "batta"
  );
  const [commissionPercent, setCommissionPercent] = useState(
    transaction?.commissionPercent ?? defaults.commissionPercent ?? "2"
  );
  const [actualPaid, setActualPaid] = useState(
    transaction ? toAmountInput(transaction.actualPaidToMinor) : ""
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

  const explicitNprInr = customRates.some((row) => row.from === "NPR" && row.to === "INR");

  useEffect(() => {
    if (mode !== "create") return;
    if (pair0.from !== "NPR" || pair0.to !== "INR") return;
    if (explicitNprInr) return;
    if (initialFrom || initialTo) return;
    try {
      const storedRate = window.localStorage.getItem("nexa:last-rate");
      if (storedRate && parseGenericRate(storedRate, "market rate").ok) setRate(storedRate);
      const storedCustomerRate = window.localStorage.getItem("nexa:last-customer-rate");
      if (storedCustomerRate && parseGenericRate(storedCustomerRate, "customer rate").ok) {
        setCustomerRate(storedCustomerRate);
      }
    } catch {
      // ignore storage failures
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const amountParsed = useMemo(() => parseAmountToMinor(amountFrom, 2), [amountFrom]);
  const rateParsed = useMemo(() => parseGenericRate(rate, "market rate"), [rate]);
  const customerRateParsed = useMemo(
    () => parseGenericRate(customerRate, "customer rate"),
    [customerRate]
  );
  const percentParsed = useMemo(
    () => parseGenericRate(commissionPercent, "commission percentage"),
    [commissionPercent]
  );
  const paidParsed = useMemo(
    () => (actualPaid.trim() === "" ? null : parseAmountToMinor(actualPaid, 2)),
    [actualPaid]
  );

  const isPercentage = commissionMethod === "percentage";
  const directRate = isMultiplyRatePair(fromCurrency, toCurrency);
  const ratePairUnit = directRate ? `${toCurrency}/${fromCurrency}` : `${fromCurrency}/${toCurrency}`;
  const commissionSign = directRate && !isPercentage ? "+ " : "− ";
  const percentRangeError =
    isPercentage && percentParsed.ok && (Number(percentParsed.value) <= 0 || Number(percentParsed.value) >= 100)
      ? "Commission percentage must be greater than 0 and less than 100."
      : null;

  const rateOrderError =
    !isPercentage &&
    rateParsed.ok &&
    customerRateParsed.ok &&
    Number(customerRateParsed.value) < Number(rateParsed.value)
      ? "Customer rate cannot be lower than the market rate."
      : null;

  const calculation = useMemo(() => {
    if (!amountParsed.ok || !rateParsed.ok) return null;
    try {
      if (isPercentage) {
        if (!percentParsed.ok || percentRangeError) return null;
        return computePairExchange({
          amountFromMinor: amountParsed.value,
          marketRate: rateParsed.value,
          commissionMethod: "percentage",
          commissionPercent: percentParsed.value,
          rateMode: directRate ? "multiply" : "divide",
          rounding: defaults.rounding,
        });
      }
      if (!customerRateParsed.ok) return null;
      return computePairExchange({
        amountFromMinor: amountParsed.value,
        marketRate: rateParsed.value,
        customerRate: customerRateParsed.value,
        rateMode: directRate ? "multiply" : "divide",
        rounding: defaults.rounding,
      });
    } catch {
      return null;
    }
  }, [amountParsed, rateParsed, customerRateParsed, percentParsed, percentRangeError, isPercentage, directRate, defaults.rounding]);

  const fromInfo = getCurrencyInfo(fromCurrency);
  const toInfo = getCurrencyInfo(toCurrency);
  const precision = defaults.precision;
  const legacyPair = fromCurrency === "NPR" && toCurrency === "INR";
  const quickAmounts = fromCurrency === "NPR" ? NPR_QUICK_AMOUNTS : GENERIC_QUICK_AMOUNTS;

  const applyPair = (nextFromRaw: string, nextToRaw: string) => {
    const next = resolvePair(nextFromRaw, nextToRaw);
    if (next.from === fromCurrency && next.to === toCurrency) return;
    const nextDefaults = pairDefaults(next.from, next.to);
    const nextMultiply = isMultiplyRatePair(next.from, next.to);
    let nextMarket = nextDefaults.market;
    let nextBusiness = nextDefaults.business;
    if (!nextMarket && rateParsed.ok) {
      nextMarket = nextMultiply ? rateParsed.value : invertRate(rateParsed.value) ?? "";
    }
    if (!nextDefaults.market && nextMarket && nextDefaults.source === "market" && rateParsed.ok) {
      const derived = nextMultiply
        ? customerRateParsed.ok
          ? customerRateParsed.value
          : null
        : customerRateParsed.ok
          ? inverseBusinessRate(rateParsed.value, customerRateParsed.value)
          : null;
      nextBusiness = derived ?? nextMarket;
    }
    if (!nextBusiness) nextBusiness = nextMarket;
    setFromCurrency(next.from);
    setToCurrency(next.to);
    setRate(nextMarket);
    setCustomerRate(nextBusiness);
    setRateSource(nextDefaults.source);
    setActualPaid("");
    setTouched({});
  };

  const handleSwap = () => {
    applyPair(toCurrency, fromCurrency);
  };

  const showError = (key: string) => touched[key];

  const markAllTouched = () =>
    setTouched({ amount: true, rate: true, customerRate: true, paid: true, time: true });

  const handleCalculate = () => {
    markAllTouched();
    if (!calculation) {
      toast.error(
        "Check the highlighted fields",
        isPercentage
          ? percentRangeError ?? "Enter a valid amount received, market rate and commission percentage."
          : rateOrderError ?? "Enter a valid amount received, market rate and customer rate."
      );
      return;
    }
    if (paidParsed && !paidParsed.ok) {
      toast.error(`Actual ${toCurrency} paid is invalid`, paidParsed.error);
      return;
    }
    toast.success(
      "Calculation checked",
      `${formatCurrency(calculation.payableToMinor, toCurrency, precision)} payable · ${
        isPercentage ? `${commissionPercent}% commission` : "batta"
      } ${formatCurrency(calculation.commissionToMinor, toCurrency, precision)}.`
    );
  };

  const handleClear = () => {
    const fresh = pairDefaults(fromCurrency, toCurrency);
    setCustomerId("");
    setCustomerName("");
    setCustomerPhone("");
    setAmountFrom("");
    setRate(fresh.market);
    setCustomerRate(fresh.business || fresh.market);
    setCommissionMethod(defaults.commissionMethod ?? "batta");
    setCommissionPercent(defaults.commissionPercent ?? "2");
    setRateSource(fresh.source);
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
    if (!amountParsed.ok) {
      toast.error(`Invalid ${fromCurrency} amount`, amountParsed.error);
      return;
    }
    if (!rateParsed.ok) {
      toast.error("Invalid exchange rate", rateParsed.error);
      return;
    }
    if (isPercentage) {
      if (!percentParsed.ok) {
        toast.error("Invalid commission percentage", percentParsed.error);
        return;
      }
      if (percentRangeError) {
        toast.error("Check the commission percentage", percentRangeError);
        return;
      }
    } else {
      if (!customerRateParsed.ok) {
        toast.error("Invalid customer rate", customerRateParsed.error);
        return;
      }
      if (rateOrderError) {
        toast.error("Check the customer rate", rateOrderError);
        return;
      }
    }
    if (!calculation) {
      toast.error("Unable to calculate", "Check the amount, market rate and commission settings.");
      return;
    }
    if (paidParsed && !paidParsed.ok) {
      toast.error(`Invalid actual ${toCurrency} paid`, paidParsed.error);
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
      fromCurrency,
      toCurrency,
      amountFrom: amountFrom.trim(),
      rate: rateParsed.value,
      customerRate: isPercentage ? undefined : customerRateParsed.ok ? customerRateParsed.value : undefined,
      commissionMethod,
      commissionPercent: isPercentage ? (percentParsed.ok ? percentParsed.value : null) : null,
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
        toast.error(
          mode === "create" ? "Could not save the transaction" : "Could not update the transaction",
          result.error
        );
        return;
      }
      if (legacyPair && !isPercentage && rateParsed.ok && customerRateParsed.ok) {
        try {
          window.localStorage.setItem("nexa:last-rate", rateParsed.value);
          window.localStorage.setItem("nexa:last-customer-rate", customerRateParsed.value);
        } catch {
          // ignore storage failures
        }
      }
      toast.success(result.message ?? "Saved");
      const redirectTo =
        result.data && "redirectTo" in result.data ? result.data.redirectTo : "/transactions";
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

  const customerRateHint = useMemo(() => {
    if (rateSource === "custom") return "Loaded from your saved custom business rate";
    if (rateSource === "derived") {
      return directRate
        ? `Loaded from your saved ${toCurrency} → ${fromCurrency} rate`
        : "Derived from your saved reverse-pair custom rate";
    }
    if (rateSource === "settings") return "Loaded from your saved NPR → INR defaults";
    return "Live market reference — edit to quote your own business rate";
  }, [rateSource, directRate, fromCurrency, toCurrency]);

  const currencyOptions = CURRENCY_CATALOG.map((info) => (
    <option key={info.code} value={info.code}>
      {currencyFlag(info.code)} {info.code} — {info.name}
    </option>
  ));

  const split = useMemo(() => {
    if (!calculation) return null;
    if (directRate && !isPercentage) {
      const total = calculation.payableToMinor;
      if (total <= 0) return null;
      const battaPct = Math.max(0, Math.min(100, (calculation.commissionToMinor / total) * 100));
      return { customerPct: 100 - battaPct, battaPct };
    }
    if (calculation.grossToMinor <= 0) return null;
    const total = calculation.grossToMinor;
    const customerPct = Math.max(0, Math.min(100, (calculation.payableToMinor / total) * 100));
    return { customerPct, battaPct: Math.max(0, 100 - customerPct) };
  }, [calculation, directRate, isPercentage]);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
      <div className="space-y-4">
        <FormCard
          step="Step 01"
          icon={<UserRound size={18} />}
          title="Customer"
          subtitle="Optional — leave blank for a quick walk-in exchange"
        >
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
        </FormCard>

        <FormCard
          step="Step 02"
          icon={<Globe2 size={18} />}
          title="Currency pair"
          subtitle={
            directRate
              ? `Rates are quoted as ${toCurrency} per 1 ${fromCurrency} — the rate multiplies the ${fromCurrency} amount`
              : "Rates are quoted as units of the source currency per 1 unit of the target currency"
          }
        >
          <div className="rounded-2xl border border-[#d5ebe0] bg-gradient-to-br from-[#eef9f3] via-white to-[#eaf6f0] p-3 sm:p-4">
            <div className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
              <Field label="You receive (source)" htmlFor="fromCurrency">
                <div className="relative">
                  <span
                    className="pointer-events-none absolute left-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white text-base shadow-sm ring-1 ring-line"
                    aria-hidden
                  >
                    {currencyFlag(fromCurrency)}
                  </span>
                  <Select
                    id="fromCurrency"
                    value={fromCurrency}
                    onChange={(event) => applyPair(event.target.value, toCurrency)}
                    className="h-12 rounded-xl border-[#cfe3d8] bg-white/95 pl-11 text-[0.92rem] font-bold shadow-[0_6px_14px_-12px_rgba(6,53,40,0.5)]"
                  >
                    {currencyOptions}
                  </Select>
                </div>
              </Field>
              <button
                type="button"
                onClick={handleSwap}
                aria-label="Swap source and target currencies"
                title="Swap currencies"
                className="mx-auto mb-1 flex h-11 w-11 items-center justify-center rounded-full border border-white bg-gradient-to-br from-[#0b6b52] to-[#053528] text-white shadow-[0_12px_22px_-12px_rgba(6,53,40,0.95)] transition-all duration-300 hover:rotate-180 hover:brightness-110 active:scale-95 sm:mb-[1.55rem]"
              >
                <ArrowLeftRight size={17} />
              </button>
              <Field label="Customer receives (target)" htmlFor="toCurrency">
                <div className="relative">
                  <span
                    className="pointer-events-none absolute left-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white text-base shadow-sm ring-1 ring-line"
                    aria-hidden
                  >
                    {currencyFlag(toCurrency)}
                  </span>
                  <Select
                    id="toCurrency"
                    value={toCurrency}
                    onChange={(event) => applyPair(fromCurrency, event.target.value)}
                    className="h-12 rounded-xl border-[#cfe3d8] bg-white/95 pl-11 text-[0.92rem] font-bold shadow-[0_6px_14px_-12px_rgba(6,53,40,0.5)]"
                  >
                    {currencyOptions}
                  </Select>
                </div>
              </Field>
            </div>
          </div>
          {defaults.favouriteCurrencies && defaults.favouriteCurrencies.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[0.66rem] font-bold uppercase tracking-[0.12em] text-ink-mute">
                Favourites
              </span>
              {defaults.favouriteCurrencies
                .filter((code) => code !== fromCurrency && code !== toCurrency)
                .map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => applyPair(fromCurrency, code)}
                    className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-1 text-[0.7rem] font-semibold text-ink-soft shadow-sm transition hover:border-[#bfe8d4] hover:text-brand-dark"
                  >
                    <span aria-hidden>{currencyFlag(code)}</span> {code}
                  </button>
                ))}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#cfe9dd] bg-gradient-to-r from-[#eaf7f0] via-[#f3fbf7] to-white px-3.5 py-2.5 text-xs">
            <span className="flex items-center gap-1.5 rounded-full border border-white bg-white/80 px-2.5 py-1 font-bold text-ink shadow-sm">
              <span aria-hidden>{currencyFlag(fromCurrency)}</span>
              {fromCurrency}
              <ArrowLeftRight size={12} className="text-ink-mute" />
              <span aria-hidden>{currencyFlag(toCurrency)}</span>
              {toCurrency}
            </span>
            <span className="text-ink-mute">·</span>
            <span className="nums font-bold text-brand-dark">
              {pairUnitLabel(fromCurrency, toCurrency, rateParsed.ok ? rateParsed.value : rate)}
            </span>
            <Link
              href={`/rates`}
              className="ml-auto inline-flex items-center gap-1 font-semibold text-brand-dark hover:underline"
            >
              Manage rates <RefreshCw size={11} />
            </Link>
          </div>
        </FormCard>

        <FormCard
          step="Step 03"
          icon={<CircleDollarSign size={18} />}
          title="Exchange"
          subtitle={
            isPercentage
              ? `${fromCurrency} → ${toCurrency} · percentage commission is deducted from the gross ${toCurrency}`
              : `${fromCurrency} → ${toCurrency} · customer rate includes your batta (commission)`
          }
        >
          <Field
            label={`${fromCurrency} amount received`}
            htmlFor="amountFrom"
            error={showError("amount") && !amountParsed.ok ? amountParsed.error : undefined}
          >
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 flex h-8 -translate-y-1/2 items-center gap-1.5 rounded-lg bg-brand-mist px-2 text-xs font-extrabold text-brand-dark">
                <span aria-hidden>{currencyFlag(fromCurrency)}</span>
                {fromCurrency}
              </span>
              <Input
                id="amountFrom"
                value={amountFrom}
                inputMode="decimal"
                placeholder={fromCurrency === "NPR" ? "100000" : "1000"}
                autoComplete="off"
                onBlur={() => setTouched((prev) => ({ ...prev, amount: true }))}
                onChange={(event) => setAmountFrom(event.target.value)}
                aria-invalid={showError("amount") && !amountParsed.ok}
                className="nums h-14 rounded-xl border-[#cfe3d8] bg-[#fbfdfc] pl-24 text-xl font-extrabold tracking-tight focus:bg-white"
              />
            </div>
          </Field>
          <div className="flex flex-wrap gap-1.5">
            {quickAmounts.map((amount) => {
              const active = amountFrom.replaceAll(",", "") === amount.replaceAll(",", "");
              return (
                <button
                  key={amount}
                  type="button"
                  onClick={() => {
                    setAmountFrom(amount.replaceAll(",", ""));
                    setTouched((prev) => ({ ...prev, amount: true }));
                  }}
                  className={cn(
                    "rounded-full border px-3 py-1 text-[0.7rem] font-bold transition-all duration-150 active:scale-95",
                    active
                      ? "border-transparent bg-gradient-to-r from-[#047857] to-[#0f9d74] text-white shadow-[0_8px_14px_-10px_rgba(4,120,87,0.9)]"
                      : "border-line bg-white text-ink-soft hover:border-brand/40 hover:bg-brand-mist/60 hover:text-brand-dark"
                  )}
                >
                  {fromCurrency} {amount}
                </button>
              );
            })}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Commission method"
              htmlFor="commissionMethod"
              hint={
                isPercentage
                  ? "Gross is calculated at the market rate, then the percentage is deducted"
                  : "Quote a customer rate higher than market; the spread is your batta"
              }
            >
              <div className="flex rounded-xl border border-line bg-[#f6f9f7] p-1">
                {(["batta", "percentage"] as const).map((method) => {
                  const active = commissionMethod === method;
                  return (
                    <button
                      key={method}
                      type="button"
                      data-method={method}
                      aria-pressed={active}
                      onClick={() => {
                        setCommissionMethod(method);
                        setTouched((prev) => ({ ...prev, customerRate: false }));
                      }}
                      className={cn(
                        "flex-1 rounded-lg px-2.5 py-2 text-center text-xs font-bold transition",
                        active
                          ? "bg-white text-brand-dark shadow-sm ring-1 ring-[#c9ecdc]"
                          : "text-ink-mute hover:text-ink-soft"
                      )}
                    >
                      {method === "batta" ? "Batta (rate spread)" : "Percentage (%)"}
                    </button>
                  );
                })}
              </div>
              <select
                id="commissionMethod"
                aria-label="Commission method"
                value={commissionMethod}
                onChange={(event) => setCommissionMethod(event.target.value as CommissionMethod)}
                className="sr-only"
                tabIndex={-1}
              >
                {(["batta", "percentage"] as const).map((method) => (
                  <option key={method} value={method}>
                    {method === "batta" ? "Customer rate with batta" : "Percentage commission deduction"}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label={
                directRate
                  ? `Market reference rate (${toCurrency} per 1 ${fromCurrency})`
                  : `Market reference rate (${fromCurrency} per 1 ${toCurrency})`
              }
              htmlFor="rate"
              hint={pairUnitLabel(fromCurrency, toCurrency, rateParsed.ok ? rateParsed.value : rate)}
              error={showError("rate") && !rateParsed.ok ? rateParsed.error : undefined}
            >
              <div className="relative">
                <Input
                  id="rate"
                  value={rate}
                  inputMode="decimal"
                  autoComplete="off"
                  onBlur={() => setTouched((prev) => ({ ...prev, rate: true }))}
                  onChange={(event) => setRate(event.target.value)}
                  aria-invalid={showError("rate") && !rateParsed.ok}
                  className="pr-16"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[0.68rem] font-bold uppercase tracking-wide text-ink-mute">
                  {ratePairUnit}
                </span>
              </div>
            </Field>
          </div>
          {isPercentage ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Commission percentage (%)"
                htmlFor="commissionPercent"
                hint="Deducted from gross amount at market rate"
                error={
                  showError("customerRate") && percentRangeError
                    ? percentRangeError
                    : showError("customerRate") && !percentParsed.ok
                      ? percentParsed.error
                      : undefined
                }
              >
                <div className="relative">
                  <Input
                    id="commissionPercent"
                    value={commissionPercent}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="2"
                    onBlur={() => setTouched((prev) => ({ ...prev, customerRate: true }))}
                    onChange={(event) => setCommissionPercent(event.target.value)}
                    aria-invalid={
                      showError("customerRate") && (!percentParsed.ok || !!percentRangeError)
                    }
                    className="pr-10"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-bold text-ink-mute">
                    %
                  </span>
                </div>
              </Field>
              <div className="flex items-end">
                <p className="rounded-xl border border-[#cfe9dd] bg-[#f3fbf7] px-3 py-2.5 text-xs leading-relaxed text-ink-soft">
                  <strong className="font-bold text-brand-dark">Percentage mode:</strong> Gross ={" "}
                  {fromCurrency} {directRate ? "×" : "÷"} market rate · Commission = Gross ×{" "}
                  {percentParsed.ok ? percentParsed.value : "—"}% · Payable = Gross − Commission.
                </p>
              </div>
            </div>
          ) : (
            <Field
              label="Customer rate (with batta)"
              htmlFor="customerRate"
              hint={customerRateHint}
              error={
                showError("customerRate") && rateOrderError
                  ? rateOrderError
                  : showError("customerRate") && !customerRateParsed.ok
                    ? customerRateParsed.error
                    : undefined
              }
            >
              <div className="relative">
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
                  className="pr-16"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[0.68rem] font-bold uppercase tracking-wide text-ink-mute">
                  {ratePairUnit}
                </span>
              </div>
            </Field>
          )}
          {context.status.lastUpdated ? (
            <p className="flex items-center gap-1.5 text-[0.7rem] text-ink-mute">
              <span className="pulse-dot inline-block h-1.5 w-1.5 rounded-full bg-brand" aria-hidden />
              Market reference rates: {context.status.source} · updated {formatDateTime(context.status.lastUpdated)}
              {context.status.stale ? " · older than 12 hours" : ""}
            </p>
          ) : null}
        </FormCard>

        <FormCard
          step="Step 04"
          icon={<ClipboardList size={18} />}
          title="Details"
          subtitle="Date, payment, status and notes"
        >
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
              label={`Actual ${toCurrency} paid`}
              htmlFor="actualPaid"
              hint="Leave blank to pay the calculated amount"
              error={showError("paid") && paidParsed && !paidParsed.ok ? paidParsed.error : undefined}
            >
              <Input
                id="actualPaid"
                value={actualPaid}
                inputMode="decimal"
                autoComplete="off"
                placeholder={calculation ? (calculation.payableToMinor / 100).toFixed(2) : "Calculated"}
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
        </FormCard>

        <div className="flex flex-col gap-2 rounded-2xl border border-line bg-white/70 p-3 shadow-card backdrop-blur-sm sm:flex-row sm:items-center">
          <Button
            variant="primary"
            size="lg"
            onClick={handleSave}
            loading={saving}
            className="rounded-xl bg-gradient-to-r from-[#047857] via-[#0a8f68] to-[#12a678] font-extrabold shadow-[0_16px_30px_-16px_rgba(4,120,87,0.95)] hover:brightness-[1.05] sm:flex-1"
          >
            {mode === "create" ? "Save transaction" : "Update transaction"}
          </Button>
          <Button variant="secondary" size="lg" onClick={handleCalculate}>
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
          <p className="flex items-start gap-1.5 px-1 text-xs leading-relaxed text-ink-mute">
            <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-brand" />
            A professional receipt is generated automatically after saving — print, download or share it
            from the receipt page.
          </p>
        ) : null}
      </div>

      <div className="space-y-4 self-start lg:sticky lg:top-6">
        <div className="relative overflow-hidden rounded-3xl border border-[#0b4b38] bg-gradient-to-br from-[#0b4a37] via-[#063528] to-[#031b13] p-5 text-white shadow-lift">
          <div
            className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-emerald-300/20 blur-3xl"
            aria-hidden
          />
          <div
            className="pointer-events-none absolute -bottom-20 -left-12 h-44 w-44 rounded-full bg-[#5ddfab]/10 blur-3xl"
            aria-hidden
          />
          <div className="hero-dots pointer-events-none absolute inset-0 opacity-70" aria-hidden />

          <div className="relative">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-[0.7rem] font-bold uppercase tracking-[0.16em] text-emerald-100/75">
                <Wallet size={13} className="text-[#9AF0C8]" /> Customer receives
              </p>
              <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[0.66rem] font-bold text-emerald-50">
                <span aria-hidden>{currencyFlag(toCurrency)}</span> {toCurrency}
              </span>
            </div>
            <p className="nums mt-2.5 text-[2.05rem] font-black leading-none tracking-tight sm:text-[2.4rem]">
              {calculation ? formatCurrency(calculation.payableToMinor, toCurrency, precision) : formatCurrency(0, toCurrency, precision)}
            </p>
            <p className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[0.7rem] text-emerald-100/80">
              <Sparkles size={11} className="text-[#9AF0C8]" />
              {isPercentage ? (
                <span className="nums">
                  {fromCurrency} {directRate ? "×" : "÷"} {rateParsed.ok ? formatPairRate(rateParsed.value) : "—"} (
                  {ratePairUnit}) − {percentParsed.ok ? percentParsed.value : "—"}%
                </span>
              ) : (
                <span className="nums">
                  {fromCurrency} {directRate ? "×" : "÷"}{" "}
                  {customerRateParsed.ok ? formatPairRate(customerRateParsed.value) : "—"} ({ratePairUnit})
                </span>
              )}
              <span className="text-emerald-100/40">·</span>
              <span className="nums font-bold text-amber-200">
                {calculation
                  ? `${formatCurrency(calculation.commissionToMinor, toCurrency, precision)} ${
                      isPercentage ? `${percentParsed.ok ? percentParsed.value : ""}% commission` : "batta"
                    }`
                  : isPercentage
                    ? "commission"
                    : "batta"}
              </span>
            </p>

            <div className="mt-5 space-y-2.5 rounded-2xl border border-white/10 bg-white/[0.05] px-3.5 py-3.5 text-sm backdrop-blur-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-emerald-100/60">{fromCurrency} received</span>
                <span className="nums font-semibold">
                  {amountParsed.ok ? formatCurrency(amountParsed.value, fromCurrency, precision) : "—"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-emerald-100/60">
                  Gross {toCurrency} (market {rateParsed.ok ? formatPairRate(rateParsed.value) : "—"})
                </span>
                <span className="nums font-semibold">
                  {calculation ? formatCurrency(calculation.grossToMinor, toCurrency, precision) : "—"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-emerald-100/60">
                  {isPercentage ? "Effective customer rate" : "Customer rate"}
                </span>
                <span className="nums font-semibold">
                  {isPercentage
                    ? calculation
                      ? `${formatPairRate(calculation.customerRate)} ${ratePairUnit}`
                      : "—"
                    : customerRateParsed.ok
                      ? `${formatPairRate(customerRateParsed.value)} ${ratePairUnit}`
                      : "—"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-emerald-100/60">
                  {isPercentage
                    ? `Commission (${percentParsed.ok ? percentParsed.value : "—"}%)`
                    : "Batta (commission)"}
                </span>
                <span className="nums rounded-full bg-amber-400/15 px-2 py-0.5 text-xs font-bold text-amber-200">
                  {calculation
                    ? `${commissionSign}${formatCurrency(calculation.commissionToMinor, toCurrency, precision)}`
                    : "—"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.07] px-2.5 py-2">
                <span className="font-semibold text-emerald-50/85">Final {toCurrency} payable</span>
                <span className="nums text-[0.95rem] font-extrabold">
                  {calculation ? formatCurrency(calculation.payableToMinor, toCurrency, precision) : "—"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-emerald-100/60">Business commission</span>
                <span className="nums font-semibold">
                  {calculation ? formatCurrency(calculation.commissionToMinor, toCurrency, precision) : "—"}
                </span>
              </div>
              {paidParsed && paidParsed.ok ? (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-emerald-100/60">Actual {toCurrency} paid</span>
                  <span className="nums font-semibold">{formatCurrency(paidParsed.value, toCurrency, precision)}</span>
                </div>
              ) : null}
            </div>

            {split ? (
              <div className="mt-4">
                <div className="flex items-center justify-between gap-2 text-[0.68rem] font-semibold">
                  <span className="text-emerald-100/70">Customer gets {split.customerPct.toFixed(1)}%</span>
                  <span className="text-amber-200">
                    {isPercentage ? "Commission" : "Batta"} {split.battaPct.toFixed(1)}%
                  </span>
                </div>
                <div className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="bg-gradient-to-r from-[#9AF0C8] to-[#5ddfab] transition-[width] duration-300"
                    style={{ width: `${split.customerPct}%` }}
                  />
                  <div
                    className="bg-gradient-to-r from-[#fbbf24] to-[#f59e0b] transition-[width] duration-300"
                    style={{ width: `${split.battaPct}%` }}
                  />
                </div>
              </div>
            ) : null}
          </div>
        </div>

        <div className="relative overflow-hidden rounded-2xl border border-[#cfe9dd] bg-gradient-to-br from-[#f1faf5] via-white to-[#eaf6f0] p-4 shadow-card">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#0b6b52] to-[#063528] text-emerald-50 shadow-[0_8px_16px_-10px_rgba(6,53,40,0.8)]">
              <ArrowLeftRight size={15} />
            </span>
            <div>
              <p className="text-[0.62rem] font-bold uppercase tracking-[0.18em] text-brand">Behind the numbers</p>
              <p className="text-sm font-extrabold text-ink">How this is calculated</p>
            </div>
          </div>
          {isPercentage ? (
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ink-soft">
              <li className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                <span>
                  Rate = units of {directRate ? toCurrency : fromCurrency} per 1{" "}
                  {directRate ? fromCurrency : toCurrency} —{" "}
                  {pairUnitLabel(fromCurrency, toCurrency, rateParsed.ok ? rateParsed.value : rate)}.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                <span>
                  Gross {toCurrency} = {fromCurrency} amount {directRate ? "×" : "÷"} market rate.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                <span>
                  Commission = Gross {toCurrency} × {percentParsed.ok ? percentParsed.value : "—"}% ; Customer
                  receives = Gross − Commission.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                <span>Cash and profit update only when the status is completed.</span>
              </li>
            </ul>
          ) : directRate ? (
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ink-soft">
              <li className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                <span>
                  Rates are {toCurrency} per 1 {fromCurrency} —{" "}
                  {pairUnitLabel(fromCurrency, toCurrency, rateParsed.ok ? rateParsed.value : rate)}.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                <span>
                  Gross {toCurrency} = {fromCurrency} amount × market rate.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                <span>
                  Customer receives = {fromCurrency} amount × customer rate (market rate + batta); batta =
                  Customer receives − Gross {toCurrency}.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                <span>Cash and INR reports value the exchange at live reference rates when saved.</span>
              </li>
            </ul>
          ) : legacyPair ? (
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ink-soft">
              <li className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                <span>Rates are NPR per INR — e.g. 1,000 NPR ÷ 1.6 = ₹625 at market.</span>
              </li>
              <li className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                <span>Customer receives = NPR amount ÷ customer rate (market rate + batta).</span>
              </li>
              <li className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                <span>Batta = Gross INR − Customer receives; it stays with the business.</span>
              </li>
              <li className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                <span>Cash and profit update only when the status is completed.</span>
              </li>
            </ul>
          ) : (
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ink-soft">
              <li className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                <span>
                  Rate = units of {fromCurrency} per 1 {toCurrency} —{" "}
                  {pairUnitLabel(fromCurrency, toCurrency, rateParsed.ok ? rateParsed.value : rate)}.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                <span>
                  Customer receives ({toCurrency}) = {fromCurrency} amount ÷ customer rate.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                <span>
                  Batta = Gross {toCurrency} − Customer receives; it stays with the business.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                <span>Cash and INR reports value the exchange at live reference rates when saved.</span>
              </li>
            </ul>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#dbeee4] pt-3">
            <Badge tone="brand">Rounding: {defaults.rounding}</Badge>
            <Badge tone="neutral">Precision: {defaults.precision} dp</Badge>
            <Badge tone={isPercentage ? "amber" : "brand"}>
              {isPercentage
                ? `Commission: ${percentParsed.ok ? percentParsed.value : commissionPercent}%`
                : "Batta rate spread"}
            </Badge>
            {rateSource === "custom" || rateSource === "derived" ? (
              <Badge tone="sky">Custom business rate</Badge>
            ) : null}
            {mode === "edit" ? <Badge tone="amber">Editing {transaction!.id}</Badge> : null}
          </div>
        </div>

        <div
          className={cn(
            "flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs leading-relaxed shadow-card",
            status === "completed"
              ? "border-[#c9ecdc] bg-gradient-to-r from-[#e7f5ee] to-[#f4fbf8] text-brand-dark"
              : status === "pending" || status === "partially_paid"
                ? "border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50/60 text-amber-800"
                : "border-rose-200 bg-gradient-to-r from-rose-50 to-rose-50/40 text-rose-700"
          )}
        >
          {status === "completed" ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : null}
          {status === "pending" || status === "partially_paid" ? (
            <Clock3 size={16} className="mt-0.5 shrink-0" />
          ) : null}
          {status === "cancelled" || status === "refunded" ? (
            <XCircle size={16} className="mt-0.5 shrink-0" />
          ) : null}
          <p>
            {status === "completed" && "Completed: commission, cash movements and reports update immediately."}
            {status === "pending" && "Pending: saved for follow-up, but excluded from profit and cash balances."}
            {status === "partially_paid" &&
              "Partially paid: saved for follow-up, but excluded from profit and cash balances until completed."}
            {status === "cancelled" && "Cancelled: excluded from profit, reports and completed exchange totals."}
            {status === "refunded" && "Refunded: excluded from profit, reports and completed exchange totals."}
          </p>
        </div>

        {fromInfo && toInfo && !legacyPair ? (
          <p className="px-1 text-[0.7rem] leading-relaxed text-ink-mute">
            {currencyFlag(fromInfo.code)} {fromInfo.name} → {currencyFlag(toInfo.code)} {toInfo.name}.
            Historical transactions keep the rate saved when they were created — changing a custom rate
            never edits past exchanges.
          </p>
        ) : null}
      </div>
    </div>
  );
}
