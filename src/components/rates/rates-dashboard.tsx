"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  History,
  LayoutGrid,
  List,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  WifiOff,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  PageHeader,
  SectionHeading,
  Select,
} from "@/components/ui/primitives";
import { Modal, ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import {
  refreshRatesAction,
  resetCustomRateAction,
  saveCustomRateAction,
} from "@/app/actions/rates";
import { CURRENCY_CATALOG, currencyFlag, isSupportedCurrency } from "@/lib/currencies";
import { formatDateTime } from "@/lib/format";
import {
  formatPairRate,
  inverseBusinessRate,
  rateDeltaPct,
  rateForPairFromUsd,
  unitLabel,
} from "@/lib/rates";
import { parseGenericRate } from "@/lib/money";
import type { CalculatorContext, RateOverview } from "@/lib/services/rates";
import { cn } from "@/lib/cn";

type EditTarget = { from: string; to: string };

function resolvePair(fromRaw: string, toRaw: string): { from: string; to: string } {
  const from = fromRaw.toUpperCase();
  const to = toRaw.toUpperCase();
  if (isSupportedCurrency(from) && isSupportedCurrency(to) && from !== to) return { from, to };
  return { from: "NPR", to: "INR" };
}

function quoteFor(
  from: string,
  to: string,
  perUsd: Record<string, number>,
  customRates: Array<{ from: string; to: string; rate: string }>
) {
  const market = rateForPairFromUsd(perUsd, from, to);
  const explicit = customRates.find((row) => row.from === from && row.to === to) ?? null;
  const reverse = customRates.find((row) => row.from === to && row.to === from) ?? null;
  let derived: string | null = null;
  if (!explicit && reverse) {
    const reverseMarket = rateForPairFromUsd(perUsd, to, from);
    if (reverseMarket) derived = inverseBusinessRate(reverseMarket, reverse.rate);
  }
  const customRate = explicit?.rate ?? null;
  const effective = explicit?.rate ?? derived ?? market;
  return {
    market,
    explicit,
    reverse,
    derived,
    customRate,
    effective,
    isCustom: Boolean(explicit || derived),
    isDerived: Boolean(!explicit && derived),
  };
}

export function RatesDashboard({
  overview,
  context,
}: {
  overview: RateOverview;
  context: CalculatorContext;
}) {
  const router = useRouter();
  const toast = useToast();

  const [query, setQuery] = useState("");
  const [customOnly, setCustomOnly] = useState(false);
  const [view, setView] = useState<"cards" | "table">("cards");
  const [refreshing, setRefreshing] = useState(false);

  const [pair, setPair] = useState<{ from: string; to: string }>({ from: "NPR", to: "INR" });
  const [editTarget, setEditTarget] = useState<EditTarget | null>(null);
  const [editRate, setEditRate] = useState("");
  const [saving, setSaving] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const { perUsd, customRates, status } = context;
  const pairQuote = useMemo(
    () => quoteFor(pair.from, pair.to, perUsd, customRates),
    [pair.from, pair.to, perUsd, customRates]
  );
  const editQuote = useMemo(
    () => (editTarget ? quoteFor(editTarget.from, editTarget.to, perUsd, customRates) : null),
    [editTarget, perUsd, customRates]
  );

  const filteredCards = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return overview.cards.filter((card) => {
      if (customOnly && !card.isCustom) return false;
      if (!needle) return true;
      return (
        card.code.toLowerCase().includes(needle) ||
        card.name.toLowerCase().includes(needle) ||
        card.country.toLowerCase().includes(needle)
      );
    });
  }, [overview.cards, customOnly, query]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const result = await refreshRatesAction();
      if (!result.ok) {
        toast.error("Could not refresh market rates", result.error);
        return;
      }
      toast.success("Market rates refreshed", result.message);
      router.refresh();
    } catch {
      toast.error("Network error", "Could not refresh market rates. Please try again.");
    } finally {
      setRefreshing(false);
    }
  };

  const openEdit = (from: string, to: string) => {
    const next = resolvePair(from, to);
    const quote = quoteFor(next.from, next.to, perUsd, customRates);
    setEditTarget(next);
    setEditRate(quote.explicit?.rate ?? quote.effective ?? quote.market ?? "");
  };

  const openEditFromCard = (code: string) => {
    if (code === overview.base) return;
    openEdit(overview.base, code);
  };

  const handleSave = async () => {
    if (!editTarget) return;
    const parsed = parseGenericRate(editRate, "custom rate");
    if (!parsed.ok) {
      toast.error("Invalid custom rate", parsed.error);
      return;
    }
    setSaving(true);
    try {
      const result = await saveCustomRateAction({
        from: editTarget.from,
        to: editTarget.to,
        rate: parsed.value,
      });
      if (!result.ok) {
        toast.error("Could not save custom rate", result.error);
        return;
      }
      toast.success("Custom business rate saved", result.message);
      setEditTarget(null);
      router.refresh();
    } catch {
      toast.error("Network error", "The custom rate could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    const target = editTarget ?? pair;
    setResetting(true);
    try {
      const result = await resetCustomRateAction({ from: target.from, to: target.to });
      if (!result.ok) {
        toast.error("Could not reset rate", result.error);
        return;
      }
      toast.success("Rate reset to market", result.message);
      setResetOpen(false);
      setEditTarget(null);
      router.refresh();
    } catch {
      toast.error("Network error", "The rate could not be reset. Please try again.");
    } finally {
      setResetting(false);
    }
  };

  const handleSwapPair = () => {
    setPair((prev) => ({ from: prev.to, to: prev.from }));
  };

  const pairMarketStale = status.stale;
  const editParsed = parseGenericRate(editRate, "custom rate");
  const editDelta =
    editQuote?.market && editParsed.ok ? rateDeltaPct(editParsed.value, editQuote.market) : null;

  const statusPill = status.connected ? (
    <Badge tone="brand" className="gap-1.5">
      <CheckCircle2 size={12} /> Live · {status.source}
    </Badge>
  ) : pairMarketStale && overview.cards.some((card) => card.hasMarket) ? (
    <Badge tone="amber" className="gap-1.5">
      <AlertTriangle size={12} /> Reference rates older than 12h
    </Badge>
  ) : (
    <Badge tone="rose" className="gap-1.5">
      <WifiOff size={12} /> Provider unavailable — showing saved rates
    </Badge>
  );

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Global exchange rates"
        title="Global currency rates"
        description="Live indicative market reference rates beside your own custom business rates — the two are kept strictly separate."
        actions={
          <>
            <Link href="/rates/history">
              <Button variant="outline">
                <History size={15} /> Rate history
              </Button>
            </Link>
            <Button onClick={handleRefresh} loading={refreshing}>
              {!refreshing ? <RefreshCw size={15} /> : null} Refresh rates
            </Button>
          </>
        }
      />

      <div className="flex flex-col gap-2 rounded-2xl border border-line bg-white px-4 py-3 text-xs shadow-card sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {statusPill}
          <span className="text-ink-soft">
            Source: <span className="font-semibold text-ink">{status.source}</span>
          </span>
          <span className="text-ink-mute">·</span>
          <span className="text-ink-soft">
            Last updated:{" "}
            <span className="font-semibold text-ink">
              {status.lastUpdated ? formatDateTime(status.lastUpdated) : "Never"}
            </span>
          </span>
        </div>
        <span className="text-[0.7rem] text-ink-mute">
          Indicative market reference rates — not a guarantee of trade rates.
        </span>
      </div>

      {status.message ? (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          <span>{status.message}</span>
        </div>
      ) : null}

      <Card className="space-y-4 p-4 sm:p-5">
        <SectionHeading
          title="Pair rate manager"
          subtitle="Compare the market reference rate with your custom business rate for any currency pair"
          action={
            <Link
              href={`/exchange?from=${pair.from}&to=${pair.to}`}
              className="inline-flex items-center gap-1 text-xs font-bold text-brand-dark hover:underline"
            >
              Use in calculator <ArrowRight size={13} />
            </Link>
          }
        />
        <div className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <Field label="Source currency (you receive)" htmlFor="pairFrom">
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-lg" aria-hidden>
                {currencyFlag(pair.from)}
              </span>
              <Select
                id="pairFrom"
                value={pair.from}
                onChange={(event) => setPair(resolvePair(event.target.value, pair.to))}
                className="pl-10 font-bold"
              >
                {CURRENCY_CATALOG.map((info) => (
                  <option key={info.code} value={info.code}>
                    {currencyFlag(info.code)} {info.code} — {info.name}
                  </option>
                ))}
              </Select>
            </div>
          </Field>
          <button
            type="button"
            onClick={handleSwapPair}
            aria-label="Swap source and target currencies"
            title="Swap currencies"
            className="mx-auto mb-1 flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-white text-brand-dark shadow-card transition hover:border-brand/40 hover:bg-brand-mist active:scale-95 sm:mb-[1.45rem]"
          >
            <ArrowLeftRight size={17} />
          </button>
          <Field label="Target currency (customer receives)" htmlFor="pairTo">
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-lg" aria-hidden>
                {currencyFlag(pair.to)}
              </span>
              <Select
                id="pairTo"
                value={pair.to}
                onChange={(event) => setPair(resolvePair(pair.from, event.target.value))}
                className="pl-10 font-bold"
              >
                {CURRENCY_CATALOG.map((info) => (
                  <option key={info.code} value={info.code}>
                    {currencyFlag(info.code)} {info.code} — {info.name}
                  </option>
                ))}
              </Select>
            </div>
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-line bg-[#f8faf8] p-4">
            <p className="text-[0.68rem] font-bold uppercase tracking-[0.12em] text-ink-mute">
              Market reference rate
            </p>
            <p className="nums mt-1.5 text-2xl font-extrabold tracking-tight text-ink">
              {formatPairRate(pairQuote.market)}
            </p>
            <p className="mt-1 text-xs text-ink-soft">
              {unitLabel(pair.from, pair.to, pairQuote.market)}
            </p>
            <p className="mt-2 text-[0.7rem] text-ink-mute">
              Indicative · {status.source}
              {status.lastUpdated ? ` · ${formatDateTime(status.lastUpdated)}` : ""}
            </p>
          </div>
          <div
            className={cn(
              "rounded-xl border p-4",
              pairQuote.isCustom
                ? "border-[#0b4b38] bg-gradient-to-br from-[#08402F] via-[#063528] to-[#042219] text-white"
                : "border-line bg-white"
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <p
                className={cn(
                  "text-[0.68rem] font-bold uppercase tracking-[0.12em]",
                  pairQuote.isCustom ? "text-emerald-100/75" : "text-ink-mute"
                )}
              >
                Custom business rate
              </p>
              {pairQuote.isCustom ? (
                <Badge tone={pairQuote.isDerived ? "sky" : "brand"}>
                  {pairQuote.isDerived ? "Derived from reverse pair" : "Custom · differs from market"}
                </Badge>
              ) : (
                <Badge tone="neutral">No custom rate</Badge>
              )}
            </div>
            <p
              className={cn(
                "nums mt-1.5 text-2xl font-extrabold tracking-tight",
                pairQuote.isCustom ? "text-white" : "text-ink"
              )}
            >
              {pairQuote.isCustom ? formatPairRate(pairQuote.effective) : "—"}
            </p>
            <p className={cn("mt-1 text-xs", pairQuote.isCustom ? "text-emerald-100/70" : "text-ink-soft")}>
              {pairQuote.isCustom
                ? unitLabel(pair.from, pair.to, pairQuote.effective)
                : "Using the market reference rate until you set a custom rate."}
            </p>
            {pairQuote.isCustom && pairQuote.market ? (
              <p className="mt-2 text-[0.7rem] text-amber-200/90">
                Differs from market by {formatDelta(pairQuote.customRate ?? pairQuote.effective ?? "", pairQuote.market)}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => openEdit(pair.from, pair.to)}>
            <Pencil size={13} /> Edit rate
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!pairQuote.explicit}
            onClick={() => setResetOpen(true)}
            title={
              pairQuote.explicit
                ? "Reset this pair to the market reference rate"
                : pairQuote.isDerived
                  ? "This custom rate is derived from the reverse pair"
                  : "No custom rate to reset"
            }
          >
            <RotateCcw size={13} /> Reset to market rate
          </Button>
          <span className="text-[0.7rem] text-ink-mute">
            {pairQuote.explicit
              ? `Custom rate saved for ${pair.from} → ${pair.to}.`
              : pairQuote.isDerived
                ? `Derived from your saved ${pair.to} → ${pair.from} custom rate.`
                : "Market rate in use."}
          </span>
        </div>
        <p className="text-[0.7rem] leading-relaxed text-ink-mute">
          Custom rates persist until you change or reset them. Refreshing live market rates never
          overwrites a custom rate, and historical transactions always keep the rate saved when they were
          created.
        </p>
      </Card>

      <Card className="space-y-4 p-4 sm:p-5">
        <SectionHeading
          title="Currency rates"
          subtitle={`1 unit of each currency shown in ${overview.base} — ${overview.cards.length} supported currencies · ${overview.customCount} custom rate${overview.customCount === 1 ? "" : "s"} saved`}
        />
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-mute"
            />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by country, currency name or code…"
              className="pl-9"
              aria-label="Search currencies"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold text-ink-soft">
            <input
              type="checkbox"
              checked={customOnly}
              onChange={(event) => setCustomOnly(event.target.checked)}
              className="h-4 w-4 accent-[#047857]"
            />
            Custom rates only
          </label>
          <div className="flex items-center rounded-xl border border-line bg-white p-1">
            <button
              type="button"
              onClick={() => setView("cards")}
              aria-pressed={view === "cards"}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition",
                view === "cards" ? "bg-brand-mist text-brand-dark" : "text-ink-mute hover:text-ink"
              )}
            >
              <LayoutGrid size={14} /> Cards
            </button>
            <button
              type="button"
              onClick={() => setView("table")}
              aria-pressed={view === "table"}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition",
                view === "table" ? "bg-brand-mist text-brand-dark" : "text-ink-mute hover:text-ink"
              )}
            >
              <List size={14} /> Table
            </button>
          </div>
        </div>

        {filteredCards.length === 0 ? (
          <EmptyState
            icon={<Search size={19} />}
            title="No currencies match your search"
            description="Try a different country, currency name or ISO code, or clear the custom-rates filter."
            action={
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setQuery("");
                  setCustomOnly(false);
                }}
              >
                Clear filters
              </Button>
            }
          />
        ) : view === "cards" ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filteredCards.map((card) => {
              const isBase = card.code === overview.base;
              return (
                <div
                  key={card.code}
                  className={cn(
                    "group flex flex-col rounded-2xl border p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lift",
                    card.isCustom
                      ? "border-[#bfe8d4] bg-gradient-to-br from-white to-[#f1fbf6]"
                      : "border-line bg-white"
                  )}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#f4f7f5] text-2xl ring-1 ring-line-soft"
                      aria-hidden
                    >
                      {card.flag}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-ink">
                        {card.code} <span className="font-semibold text-ink-soft">· {card.name}</span>
                      </p>
                      <p className="truncate text-[0.7rem] text-ink-mute">{card.country}</p>
                    </div>
                    {isBase ? (
                      <Badge tone="dark">Base</Badge>
                    ) : card.isCustom ? (
                      <Badge tone="brand">Custom</Badge>
                    ) : (
                      <Badge tone="neutral">Market</Badge>
                    )}
                  </div>

                  <div className="mt-3.5 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[0.7rem] font-semibold uppercase tracking-wide text-ink-mute">
                        Market rate
                      </span>
                      <span className="nums text-right text-sm font-bold text-ink">
                        {isBase
                          ? `1 ${overview.base} = 1 ${overview.base}`
                          : card.marketRate
                            ? `1 ${card.code} = ${formatPairRate(card.marketRate)} ${overview.base}`
                            : "—"}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[0.7rem] font-semibold uppercase tracking-wide text-ink-mute">
                        Custom business rate
                      </span>
                      {card.customRate ? (
                        <span className="nums text-right text-sm font-bold text-brand-dark">
                          1 {card.code} = {formatPairRate(card.customRate)} {overview.base}
                        </span>
                      ) : (
                        <span className="text-xs text-ink-mute">Not set</span>
                      )}
                    </div>
                    {card.isCustom && card.customRate && card.marketRate ? (
                      <p className="text-[0.7rem] font-semibold text-amber-700">
                        Differs from market by {formatDelta(card.customRate, card.marketRate)}
                      </p>
                    ) : null}
                  </div>

                  <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-line-soft pt-3">
                    <span className="text-[0.68rem] text-ink-mute">
                      {card.lastUpdated ? `Updated ${formatDateTime(card.lastUpdated)}` : "Rate unavailable"}
                    </span>
                    <div className="flex items-center gap-1">
                      {!isBase ? (
                        <>
                          <Link
                            href={`/exchange?from=${overview.base}&to=${card.code}`}
                            title={`Use ${overview.base} → ${card.code} in the calculator`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-mute transition hover:bg-brand-mist hover:text-brand-dark"
                          >
                            <ArrowRight size={15} />
                          </Link>
                          <button
                            type="button"
                            onClick={() => openEditFromCard(card.code)}
                            title={`Edit custom rate for ${overview.base} → ${card.code}`}
                            className="flex h-8 items-center gap-1 rounded-lg px-2 text-[0.7rem] font-bold text-brand-dark transition hover:bg-brand-mist"
                          >
                            <Pencil size={13} /> Edit
                          </button>
                        </>
                      ) : (
                        <span className="text-[0.68rem] font-semibold text-ink-mute">Home currency</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Currency</th>
                  <th className="hidden sm:table-cell">Country</th>
                  <th className="cell-right">Market rate ({overview.base} per 1)</th>
                  <th className="cell-right">Custom business rate</th>
                  <th className="hidden md:table-cell">Last updated</th>
                  <th className="cell-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCards.map((card) => {
                  const isBase = card.code === overview.base;
                  return (
                    <tr key={card.code}>
                      <td>
                        <span className="flex items-center gap-2.5">
                          <span className="text-xl" aria-hidden>
                            {card.flag}
                          </span>
                          <span>
                            <span className="block text-xs font-bold text-ink">{card.code}</span>
                            <span className="block text-[0.7rem] text-ink-mute">{card.name}</span>
                          </span>
                        </span>
                      </td>
                      <td className="hidden text-xs text-ink-soft sm:table-cell">{card.country}</td>
                      <td className="cell-right nums text-xs font-semibold text-ink">
                        {isBase
                          ? "1"
                          : card.marketRate
                            ? `${formatPairRate(card.marketRate)} ${overview.base}`
                            : "—"}
                      </td>
                      <td className="cell-right nums text-xs font-bold">
                        {card.customRate ? (
                          <span className="text-brand-dark">
                            {formatPairRate(card.customRate)} {overview.base}
                            <span className="ml-1.5 align-middle">
                              <Badge tone="brand">Custom</Badge>
                            </span>
                          </span>
                        ) : (
                          <span className="font-normal text-ink-mute">Market</span>
                        )}
                      </td>
                      <td className="hidden text-[0.7rem] text-ink-mute md:table-cell">
                        {card.lastUpdated ? formatDateTime(card.lastUpdated) : "—"}
                      </td>
                      <td className="cell-right cell-nowrap">
                        {isBase ? (
                          <span className="text-[0.7rem] text-ink-mute">Base</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openEditFromCard(card.code)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[0.7rem] font-bold text-brand-dark transition hover:bg-brand-mist"
                          >
                            <Pencil size={13} /> Edit
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(editTarget)}
        onClose={() => {
          if (!saving && !resetting) setEditTarget(null);
        }}
        title={
          editTarget
            ? `Custom business rate · ${editTarget.from} → ${editTarget.to}`
            : "Edit custom rate"
        }
        description={
          editTarget
            ? `Set how many ${editTarget.from} you quote per 1 ${editTarget.to}. Market reference rates are never modified.`
            : undefined
        }
        size="md"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditTarget(null)}
              disabled={saving || resetting}
            >
              Cancel
            </Button>
            {editQuote?.explicit ? (
              <Button
                variant="danger"
                size="sm"
                onClick={() => setResetOpen(true)}
                disabled={saving || resetting}
              >
                <RotateCcw size={13} /> Reset to market rate
              </Button>
            ) : null}
            <Button size="sm" onClick={handleSave} loading={saving} disabled={resetting}>
              Save custom rate
            </Button>
          </>
        }
      >
        {editTarget && editQuote ? (
          <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-[#f8faf8] px-3.5 py-3">
                <p className="text-[0.68rem] font-bold uppercase tracking-wide text-ink-mute">
                  Market reference rate
                </p>
                <p className="nums mt-1 text-lg font-extrabold text-ink">
                  {formatPairRate(editQuote.market)}
                </p>
                <p className="mt-0.5 text-[0.7rem] text-ink-soft">
                  {unitLabel(editTarget.from, editTarget.to, editQuote.market)}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-[#f8faf8] px-3.5 py-3">
                <p className="text-[0.68rem] font-bold uppercase tracking-wide text-ink-mute">
                  Current custom rate
                </p>
                <p className="nums mt-1 text-lg font-extrabold text-ink">
                  {editQuote.explicit ? formatPairRate(editQuote.explicit.rate) : "—"}
                </p>
                <p className="mt-0.5 text-[0.7rem] text-ink-soft">
                  {editQuote.explicit
                    ? unitLabel(editTarget.from, editTarget.to, editQuote.explicit.rate)
                    : editQuote.isDerived
                      ? `Derived from ${editTarget.to} → ${editTarget.from}`
                      : "No custom rate saved"}
                </p>
              </div>
            </div>
            <Field
              label={`Custom business rate (${editTarget.from} per 1 ${editTarget.to})`}
              htmlFor="customRateInput"
              hint={
                editParsed.ok
                  ? `${unitLabel(editTarget.from, editTarget.to, editParsed.value)}${
                      editDelta !== null && editDelta !== 0
                        ? ` · ${editDelta > 0 ? "+" : ""}${editDelta.toFixed(2)}% vs market`
                        : editQuote.market
                          ? " · same as market"
                          : ""
                    }`
                  : `Enter a positive decimal number, e.g. 1.615`
              }
              error={!editParsed.ok && editRate.trim() !== "" ? editParsed.error : undefined}
            >
              <Input
                id="customRateInput"
                value={editRate}
                inputMode="decimal"
                autoComplete="off"
                autoFocus
                onChange={(event) => setEditRate(event.target.value)}
                className="h-11 text-lg font-bold"
              />
            </Field>
            <p className="rounded-xl border border-line-soft bg-[#f8faf8] px-3.5 py-2.5 text-[0.7rem] leading-relaxed text-ink-soft">
              Use a higher rate than the market rate to keep your batta (commission). Example: market
              1.6000, custom 1.6150 → customer receives slightly less and the difference stays with your
              business. Saving creates a rate history entry and changes only future transactions.
            </p>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={resetOpen}
        onClose={() => {
          if (!resetting) setResetOpen(false);
        }}
        onConfirm={handleReset}
        title={
          editTarget
            ? `Reset ${editTarget.from} → ${editTarget.to} to market rate?`
            : `Reset ${pair.from} → ${pair.to} to market rate?`
        }
        description="Your custom business rate for this pair will be removed and the live market reference rate will be used for future exchanges. Past transactions keep their saved rates."
        confirmLabel="Reset to market rate"
        loading={resetting}
      />
    </div>
  );
}

function formatDelta(customRate: string, marketRate: string): string {
  const pct = rateDeltaPct(customRate, marketRate);
  if (pct === null) return "—";
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(2)}%`;
}
