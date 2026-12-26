import type { Metadata } from "next";
import { RateHistoryView } from "@/components/rates/rate-history-view";
import { requireUser } from "@/lib/services/auth";
import { listRateHistory, type RateHistoryFilters } from "@/lib/services/rates";
import { isSupportedCurrency } from "@/lib/currencies";

export const metadata: Metadata = { title: "Rate history" };

type SearchParams = {
  from?: string;
  to?: string;
  currency?: string;
  dateFrom?: string;
  dateTo?: string;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default async function RateHistoryPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const user = await requireUser();
  const params = await searchParams;

  const filters: RateHistoryFilters = {};
  const from = params.from?.toUpperCase();
  const to = params.to?.toUpperCase();
  if (from && to && from !== to && isSupportedCurrency(from) && isSupportedCurrency(to)) {
    filters.from = from;
    filters.to = to;
  } else if (params.currency && isSupportedCurrency(params.currency.toUpperCase())) {
    filters.currency = params.currency.toUpperCase();
  }
  if (params.dateFrom && DATE_RE.test(params.dateFrom)) filters.dateFrom = params.dateFrom;
  if (params.dateTo && DATE_RE.test(params.dateTo)) filters.dateTo = params.dateTo;

  const data = await listRateHistory(user.id, filters);
  return (
    <RateHistoryView
      data={data}
      filters={{
        from: filters.from ?? "",
        to: filters.to ?? "",
        currency: filters.currency ?? "",
        dateFrom: filters.dateFrom ?? "",
        dateTo: filters.dateTo ?? "",
      }}
    />
  );
}
