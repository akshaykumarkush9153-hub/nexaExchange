import {
  CURRENCY_CATALOG,
  HOME_CURRENCY,
  getCurrencyInfo,
  isSupportedCurrency,
  currencyFlag,
} from "@/lib/currencies";
import { getDb, newId, nowIso, withTransaction, type Db } from "@/lib/db";
import { convertCurrencyMinor } from "@/lib/finance";
import { parseGenericRate } from "@/lib/money";
import {
  formatPairRate,
  inverseBusinessRate,
  invertRate,
  rateForPairFromUsd,
} from "@/lib/rates";
import type { CustomRateRow, MarketRateRow, RateHistoryRow, SettingsRow } from "@/lib/types";
import { logAudit } from "./audit";
import { ServiceError } from "./errors";
import { createNotification } from "./notifications";

export const RATE_SOURCE_NAME = "ExchangeRate-API";
export const RATE_SOURCE_URL = "https://open.er-api.com/v6/latest/USD";
const RATE_STALE_MS = 12 * 60 * 60 * 1000;

interface MarketCache {
  rows: MarketRateRow[];
  cachedAt: number;
}

type MarketGlobal = typeof globalThis & { __nexaMarketCache?: MarketCache };
const MARKET_CACHE_TTL_MS = 30_000;

export interface RateStatus {
  connected: boolean;
  lastUpdated: string | null;
  source: string;
  stale: boolean;
  message: string | null;
}

export interface CurrencyRateCard {
  code: string;
  name: string;
  country: string;
  flag: string;
  symbol: string;
  marketRate: string | null;
  customRate: string | null;
  effectiveBusinessRate: string | null;
  isCustom: boolean;
  lastUpdated: string | null;
  hasMarket: boolean;
}

export interface RateOverview {
  base: string;
  status: RateStatus;
  cards: CurrencyRateCard[];
  customCount: number;
}

export interface PairQuote {
  from: string;
  to: string;
  marketRate: string | null;
  customRate: string | null;
  derivedCustomRate: string | null;
  effectiveBusinessRate: string | null;
  isCustom: boolean;
  source: string | null;
  lastUpdated: string | null;
}

export interface CalculatorContext {
  perUsd: Record<string, number>;
  customRates: Array<{ from: string; to: string; rate: string }>;
  status: RateStatus;
}

function invalidateMarketCache(): void {
  delete (globalThis as MarketGlobal).__nexaMarketCache;
}

async function readMarketRows(): Promise<MarketRateRow[]> {
  const globalForCache = globalThis as MarketGlobal;
  const cached = globalForCache.__nexaMarketCache;
  if (cached && Date.now() - cached.cachedAt < MARKET_CACHE_TTL_MS) return cached.rows;
  const rows = await getDb().prepare("SELECT * FROM market_exchange_rates").all<MarketRateRow>();
  globalForCache.__nexaMarketCache = { rows, cachedAt: Date.now() };
  return rows;
}

function perUsdFromRows(rows: MarketRateRow[]): Record<string, number> {
  const map: Record<string, number> = {};
  for (const row of rows) {
    const value = Number(row.rate_per_usd);
    if (Number.isFinite(value) && value > 0) map[row.code] = value;
  }
  return map;
}

interface FetchResult {
  ok: boolean;
  updatedAt?: string;
  count?: number;
  error?: string;
}

async function fetchProviderRates(): Promise<FetchResult> {
  try {
    const response = await fetch(RATE_SOURCE_URL, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return { ok: false, error: `Rate provider returned HTTP ${response.status}.` };
    const payload = (await response.json()) as {
      result?: string;
      rates?: Record<string, unknown>;
    };
    if (payload.result !== "success" || !payload.rates) {
      return { ok: false, error: "Rate provider returned an unexpected response." };
    }
    const supportedCodes = new Set(CURRENCY_CATALOG.map((entry) => entry.code));
    const entries: Array<[string, number]> = [];
    for (const [code, raw] of Object.entries(payload.rates)) {
      const value = Number(raw);
      if (supportedCodes.has(code) && Number.isFinite(value) && value > 0) entries.push([code, value]);
    }
    if (entries.length === 0) return { ok: false, error: "No supported currencies in the provider response." };

    const now = nowIso();
    await withTransaction(async (db) => {
      const upsert = db.prepare(
        `INSERT INTO market_exchange_rates (code, rate_per_usd, source, fetched_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (code) DO UPDATE SET
           rate_per_usd = EXCLUDED.rate_per_usd,
           source = EXCLUDED.source,
           fetched_at = EXCLUDED.fetched_at,
           updated_at = EXCLUDED.updated_at`
      );
      for (const [code, value] of entries) {
        await upsert.run(code, value, RATE_SOURCE_NAME, now, now);
      }
    });
    invalidateMarketCache();
    return { ok: true, updatedAt: now, count: entries.length };
  } catch (error) {
    const message =
      error instanceof Error && error.name === "TimeoutError"
        ? "Rate provider timed out."
        : "Could not reach the rate provider.";
    return { ok: false, error: message };
  }
}

export async function refreshMarketRates(): Promise<FetchResult> {
  return fetchProviderRates();
}

function buildStatus(rows: MarketRateRow[], message: string | null): RateStatus {
  const lastUpdated = rows.reduce<string | null>(
    (latest, row) => (!latest || row.fetched_at > latest ? row.fetched_at : latest),
    null
  );
  const stale = !lastUpdated || Date.now() - Date.parse(lastUpdated) > RATE_STALE_MS;
  return {
    connected: rows.length > 0 && !stale,
    lastUpdated,
    source: RATE_SOURCE_NAME,
    stale,
    message,
  };
}

async function loadMarket(autoRefresh: boolean): Promise<{
  rows: MarketRateRow[];
  perUsd: Record<string, number>;
  status: RateStatus;
}> {
  let rows = await readMarketRows();
  let message: string | null = null;
  let refreshedOk = false;
  let attempted = false;

  const lastUpdated = rows.reduce<string | null>(
    (latest, row) => (!latest || row.fetched_at > latest ? row.fetched_at : latest),
    null
  );
  const needsRefresh =
    rows.length === 0 || !lastUpdated || Date.now() - Date.parse(lastUpdated) > RATE_STALE_MS;

  if (autoRefresh && needsRefresh) {
    attempted = true;
    const result = await fetchProviderRates();
    if (result.ok) {
      refreshedOk = true;
      rows = await readMarketRows();
    } else {
      message = `${result.error} Showing the last saved reference rates.`;
    }
  }

  const status = buildStatus(rows, message);
  if (attempted && !refreshedOk) {
    status.connected = false;
    status.message = message ?? "Rate provider unavailable.";
  } else if (!refreshedOk && status.stale && rows.length > 0) {
    status.message = "Reference rates are older than 12 hours. Tap Refresh rates to update.";
  } else if (rows.length === 0) {
    status.message = "No market reference rates saved yet. Tap Refresh rates to fetch them.";
  }

  return { rows, perUsd: perUsdFromRows(rows), status };
}

export async function getMarketState(autoRefresh = false) {
  return loadMarket(autoRefresh);
}

export async function getPerUsd(autoRefresh = false): Promise<Record<string, number>> {
  const state = await loadMarket(autoRefresh);
  return state.perUsd;
}

function customKey(from: string, to: string): string {
  return `${from}|${to}`;
}

export async function listCustomRates(userId: string): Promise<CustomRateRow[]> {
  return getDb()
    .prepare("SELECT * FROM custom_exchange_rates WHERE user_id = ? ORDER BY from_currency, to_currency")
    .all<CustomRateRow>(userId);
}

export async function getRateOverview(
  userId: string,
  opts: { autoRefresh?: boolean } = {}
): Promise<RateOverview> {
  const [state, customRows] = await Promise.all([
    loadMarket(opts.autoRefresh ?? false),
    listCustomRates(userId),
  ]);
  const customMap = new Map(customRows.map((row) => [customKey(row.from_currency, row.to_currency), row]));
  const { perUsd, status } = state;
  const base = HOME_CURRENCY;

  const cards: CurrencyRateCard[] = CURRENCY_CATALOG.map((info) => {
    const hasMarket = Number.isFinite(perUsd[info.code]) && perUsd[info.code] > 0;
    const marketRate = hasMarket ? rateForPairFromUsd(perUsd, base, info.code) : null;
    const custom = customMap.get(customKey(base, info.code)) ?? null;
    const customRate = custom?.rate ?? null;
    return {
      code: info.code,
      name: info.name,
      country: info.country,
      flag: currencyFlag(info.code),
      symbol: info.symbol,
      marketRate,
      customRate,
      effectiveBusinessRate: customRate ?? marketRate,
      isCustom: Boolean(custom),
      lastUpdated: hasMarket ? status.lastUpdated : null,
      hasMarket,
    };
  });

  return { base, status, cards, customCount: customRows.length };
}

export async function getPairQuote(
  userId: string,
  from: string,
  to: string,
  opts: { autoRefresh?: boolean } = {}
): Promise<PairQuote> {
  const fromCode = from.toUpperCase();
  const toCode = to.toUpperCase();
  if (!isSupportedCurrency(fromCode) || !isSupportedCurrency(toCode) || fromCode === toCode) {
    throw new ServiceError("Choose two different supported currencies.");
  }
  const [state, customRows] = await Promise.all([
    loadMarket(opts.autoRefresh ?? false),
    listCustomRates(userId),
  ]);
  const customMap = new Map(customRows.map((row) => [customKey(row.from_currency, row.to_currency), row]));

  const marketRate =
    fromCode === toCode ? "1" : rateForPairFromUsd(state.perUsd, fromCode, toCode);
  const explicit = customMap.get(customKey(fromCode, toCode)) ?? null;
  const reverse = customMap.get(customKey(toCode, fromCode)) ?? null;

  let derivedCustomRate: string | null = null;
  if (!explicit && reverse) {
    const reverseMarket = rateForPairFromUsd(state.perUsd, toCode, fromCode);
    if (reverseMarket) derivedCustomRate = inverseBusinessRate(reverseMarket, reverse.rate);
  }

  let fallbackBusiness: string | null = null;
  if (fromCode === "NPR" && toCode === "INR") {
    const settings = await getDb()
      .prepare("SELECT default_customer_rate FROM business_settings WHERE user_id = ?")
      .get<Pick<SettingsRow, "default_customer_rate">>(userId);
    fallbackBusiness = settings?.default_customer_rate ?? null;
  }

  return {
    from: fromCode,
    to: toCode,
    marketRate,
    customRate: explicit?.rate ?? null,
    derivedCustomRate,
    effectiveBusinessRate:
      explicit?.rate ?? derivedCustomRate ?? fallbackBusiness ?? marketRate,
    isCustom: Boolean(explicit || derivedCustomRate),
    source: state.status.source,
    lastUpdated: state.status.lastUpdated,
  };
}

export async function getCalculatorContext(
  userId: string,
  opts: { autoRefresh?: boolean } = {}
): Promise<CalculatorContext> {
  const [state, customRows] = await Promise.all([
    loadMarket(opts.autoRefresh ?? false),
    listCustomRates(userId),
  ]);
  return {
    perUsd: state.perUsd,
    customRates: customRows.map((row) => ({
      from: row.from_currency,
      to: row.to_currency,
      rate: row.rate,
    })),
    status: state.status,
  };
}

export async function getNprInrDefaults(
  userId: string,
  settings: SettingsRow
): Promise<{ marketRate: string; customerRate: string; marketFromApi: boolean; lastUpdated: string | null }> {
  const state = await loadMarket(false);
  const live = rateForPairFromUsd(state.perUsd, "NPR", "INR");
  const custom = await getDb()
    .prepare(
      "SELECT rate FROM custom_exchange_rates WHERE user_id = ? AND from_currency = 'NPR' AND to_currency = 'INR'"
    )
    .get<{ rate: string }>(userId);
  return {
    marketRate: live ?? settings.default_rate,
    customerRate: custom?.rate ?? settings.default_customer_rate,
    marketFromApi: Boolean(live),
    lastUpdated: state.status.lastUpdated,
  };
}

async function writeHistory(
  db: Db,
  input: {
    userId: string;
    from: string;
    to: string;
    previousRate: string | null;
    newRate: string;
    marketRate: string | null;
    customRate: string | null;
    action: "custom_rate_set" | "custom_rate_reset";
    changedBy: string;
    changedByName: string;
  }
): Promise<void> {
  const now = nowIso();
  await db
    .prepare(
      `INSERT INTO exchange_rate_history (
        id, user_id, from_currency, to_currency, previous_rate, new_rate,
        market_rate, custom_rate, action, changed_by, changed_by_name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      newId("rate"),
      input.userId,
      input.from,
      input.to,
      input.previousRate,
      input.newRate,
      input.marketRate,
      input.customRate,
      input.action,
      input.changedBy,
      input.changedByName,
      now
    );
}

export async function setCustomRate(
  userId: string,
  userName: string,
  from: string,
  to: string,
  rateRaw: string
): Promise<PairQuote> {
  const fromCode = from.toUpperCase();
  const toCode = to.toUpperCase();
  if (!isSupportedCurrency(fromCode) || !isSupportedCurrency(toCode)) {
    throw new ServiceError("That currency is not supported.");
  }
  if (fromCode === toCode) throw new ServiceError("Choose two different currencies.");
  const parsed = parseGenericRate(rateRaw, "custom rate");
  if (!parsed.ok) throw new ServiceError(parsed.error);
  const rate = parsed.value;

  const market = rateForPairFromUsd(await getPerUsd(false), fromCode, toCode);

  await withTransaction(async (db) => {
    const previous = await db
      .prepare(
        "SELECT rate FROM custom_exchange_rates WHERE user_id = ? AND from_currency = ? AND to_currency = ?"
      )
      .get<{ rate: string }>(userId, fromCode, toCode);
    const now = nowIso();
    await db
      .prepare(
        `INSERT INTO custom_exchange_rates (
          user_id, from_currency, to_currency, rate, previous_market_rate, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (user_id, from_currency, to_currency) DO UPDATE SET
          rate = EXCLUDED.rate,
          previous_market_rate = EXCLUDED.previous_market_rate,
          updated_at = EXCLUDED.updated_at`
      )
      .run(userId, fromCode, toCode, rate, market, now, now);

    if (fromCode === "NPR" && toCode === "INR") {
      await db
        .prepare("UPDATE business_settings SET default_customer_rate = ?, updated_at = ? WHERE user_id = ?")
        .run(rate, now, userId);
    }

    await writeHistory(db, {
      userId,
      from: fromCode,
      to: toCode,
      previousRate: previous?.rate ?? null,
      newRate: rate,
      marketRate: market,
      customRate: rate,
      action: "custom_rate_set",
      changedBy: userId,
      changedByName: userName,
    });
    await logAudit(db, userId, "exchange_rate", `${fromCode}->${toCode}`, "custom_rate_set", {
      previousRate: previous?.rate ?? null,
      newRate: rate,
      marketRate: market,
    });
  });

  await createNotification(userId, {
    type: "custom_rate_change",
    severity: "info",
    title: `Custom rate saved: ${fromCode} → ${toCode}`,
    message: `1 ${toCode} = ${rate} ${fromCode}${market ? ` (market ${market})` : ""}. New exchanges will use this business rate.`,
    link: "/rates/history",
    entityType: "exchange_rate",
    entityId: `${fromCode}->${toCode}`,
  });

  return getPairQuote(userId, fromCode, toCode);
}

export async function resetCustomRate(
  userId: string,
  userName: string,
  from: string,
  to: string
): Promise<PairQuote> {
  const fromCode = from.toUpperCase();
  const toCode = to.toUpperCase();
  if (!isSupportedCurrency(fromCode) || !isSupportedCurrency(toCode) || fromCode === toCode) {
    throw new ServiceError("Choose two different supported currencies.");
  }
  const market = rateForPairFromUsd(await getPerUsd(false), fromCode, toCode);
  let previousRate = "";

  await withTransaction(async (db) => {
    const previous = await db
      .prepare(
        "SELECT rate FROM custom_exchange_rates WHERE user_id = ? AND from_currency = ? AND to_currency = ?"
      )
      .get<{ rate: string }>(userId, fromCode, toCode);
    if (!previous) throw new ServiceError("This pair is already using the market rate.");
    previousRate = previous.rate;

    const now = nowIso();
    await db
      .prepare(
        "DELETE FROM custom_exchange_rates WHERE user_id = ? AND from_currency = ? AND to_currency = ?"
      )
      .run(userId, fromCode, toCode);

    if (fromCode === "NPR" && toCode === "INR") {
      const settings = await db
        .prepare("SELECT default_rate FROM business_settings WHERE user_id = ?")
        .get<{ default_rate: string }>(userId);
      const resetRate = market ?? settings?.default_rate ?? previous.rate;
      await db
        .prepare("UPDATE business_settings SET default_customer_rate = ?, updated_at = ? WHERE user_id = ?")
        .run(resetRate, now, userId);
    }

    await writeHistory(db, {
      userId,
      from: fromCode,
      to: toCode,
      previousRate: previous.rate,
      newRate: market ?? previous.rate,
      marketRate: market,
      customRate: null,
      action: "custom_rate_reset",
      changedBy: userId,
      changedByName: userName,
    });
    await logAudit(db, userId, "exchange_rate", `${fromCode}->${toCode}`, "custom_rate_reset", {
      previousRate: previous.rate,
      marketRate: market,
    });
  });

  await createNotification(userId, {
    type: "custom_rate_change",
    severity: "info",
    title: `Reset to market rate: ${fromCode} → ${toCode}`,
    message: market
      ? `Custom rate ${previousRate} removed. Market rate ${market} is active again.`
      : "Custom rate removed. Market rate is active again.",
    link: "/rates/history",
    entityType: "exchange_rate",
    entityId: `${fromCode}->${toCode}`,
  });

  return getPairQuote(userId, fromCode, toCode);
}

/** Keeps the legacy NPR→INR defaults on the settings page in sync with custom rates. */
export async function recordNprInrRateFromSettings(
  db: Db,
  userId: string,
  userName: string,
  marketRate: string,
  customerRate: string
): Promise<void> {
  const previous = await db
    .prepare(
      "SELECT rate FROM custom_exchange_rates WHERE user_id = ? AND from_currency = 'NPR' AND to_currency = 'INR'"
    )
    .get<{ rate: string }>(userId);
  if (previous?.rate === customerRate) return;
  const now = nowIso();
  await db
    .prepare(
      `INSERT INTO custom_exchange_rates (
        user_id, from_currency, to_currency, rate, previous_market_rate, created_at, updated_at
      ) VALUES (?, 'NPR', 'INR', ?, ?, ?, ?)
      ON CONFLICT (user_id, from_currency, to_currency) DO UPDATE SET
        rate = EXCLUDED.rate,
        previous_market_rate = EXCLUDED.previous_market_rate,
        updated_at = EXCLUDED.updated_at`
    )
    .run(userId, customerRate, marketRate, now, now);
  await writeHistory(db, {
    userId,
    from: "NPR",
    to: "INR",
    previousRate: previous?.rate ?? null,
    newRate: customerRate,
    marketRate,
    customRate: customerRate,
    action: "custom_rate_set",
    changedBy: userId,
    changedByName: userName,
    });
}

export interface RateHistoryFilters {
  from?: string;
  to?: string;
  currency?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
}

export interface RateHistoryResult {
  rows: RateHistoryRow[];
  pairs: Array<{ from: string; to: string }>;
  currencies: Array<{ code: string; name: string; flag: string }>;
}

export async function listRateHistory(
  userId: string,
  filters: RateHistoryFilters = {}
): Promise<RateHistoryResult> {
  const db = getDb();
  const clauses = ["user_id = ?"];
  const params: Array<string | number> = [userId];
  if (filters.from && filters.to) {
    clauses.push("from_currency = ? AND to_currency = ?");
    params.push(filters.from.toUpperCase(), filters.to.toUpperCase());
  } else if (filters.currency) {
    const code = filters.currency.toUpperCase();
    clauses.push("(from_currency = ? OR to_currency = ?)");
    params.push(code, code);
  }
  if (filters.dateFrom) {
    clauses.push("substr(created_at, 1, 10) >= ?");
    params.push(filters.dateFrom);
  }
  if (filters.dateTo) {
    clauses.push("substr(created_at, 1, 10) <= ?");
    params.push(filters.dateTo);
  }
  const limit = Math.min(Math.max(filters.limit ?? 200, 1), 500);
  const rows = await db
    .prepare(
      `SELECT * FROM exchange_rate_history WHERE ${clauses.join(" AND ")}
       ORDER BY created_at DESC LIMIT ?`
    )
    .all<RateHistoryRow>(...params, limit);

  const pairRows = await db
    .prepare(
      `SELECT DISTINCT from_currency, to_currency FROM exchange_rate_history WHERE user_id = ?
       ORDER BY from_currency, to_currency`
    )
    .all<{ from_currency: string; to_currency: string }>(userId);

  const codes = new Set<string>();
  for (const row of rows) {
    codes.add(row.from_currency);
    codes.add(row.to_currency);
  }
  for (const pair of pairRows) {
    codes.add(pair.from_currency);
    codes.add(pair.to_currency);
  }
  const currencies = Array.from(codes)
    .map((code) => ({
      code,
      name: getCurrencyInfo(code)?.name ?? code,
      flag: currencyFlag(code),
    }))
    .sort((a, b) => a.code.localeCompare(b.code));

  return {
    rows,
    pairs: pairRows.map((pair) => ({ from: pair.from_currency, to: pair.to_currency })),
    currencies,
  };
}

/** INR value (minor units) of an amount in any currency using live market reference rates. */
export function inrValueFromUsd(
  amountMinor: number,
  currency: string,
  perUsd: Record<string, number>
): number | null {
  return convertCurrencyMinor(amountMinor, currency.toUpperCase(), "INR", perUsd);
}

export function describeRate(from: string, to: string, rate: string | null): string {
  if (!rate) return `${from} → ${to} · rate unavailable`;
  return `${from} → ${to} · ${formatPairRate(rate)}`;
}

export { invertRate };
