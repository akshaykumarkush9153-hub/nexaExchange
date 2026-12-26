import type { CommissionMethod, RoundingMode, TransactionStatus } from "./constants";

export type CashCurrency = string;
export type ExpenseCurrency = "NPR" | "INR";

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  recovery_hash: string | null;
  is_demo: number;
  created_at: string;
  updated_at: string;
}

export interface SettingsRow {
  user_id: string;
  business_name: string;
  contact_number: string;
  address: string;
  logo_data_url: string | null;
  receipt_footer: string;
  default_rate: string;
  default_customer_rate: string;
  currency_precision: number;
  rounding_mode: RoundingMode;
  opening_npr_minor: number;
  opening_inr_minor: number;
  default_payment_method: string;
  default_commission_method: CommissionMethod;
  default_commission_percent: string;
  favourite_currencies: string;
  closing_require_actual: number;
  notification_preferences: string;
  created_at: string;
  updated_at: string;
}

export interface CustomerRow {
  id: string;
  user_id: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  is_demo: number;
  created_at: string;
  updated_at: string;
}

export interface TransactionRow {
  id: string;
  user_id: string;
  client_ref: string;
  customer_id: string | null;
  customer_name: string;
  customer_phone: string;
  occurred_at: string;
  day_key: string;
  month_key: string;
  npr_minor: number;
  rate: string;
  gross_inr_minor: number;
  customer_rate: string;
  commission_inr_minor: number;
  final_payable_minor: number;
  actual_paid_minor: number;
  payment_method: string;
  notes: string;
  status: TransactionStatus;
  receipt_no: string;
  is_demo: number;
  created_at: string;
  updated_at: string;
  from_currency: string | null;
  to_currency: string | null;
  from_minor: number | null;
  to_gross_minor: number | null;
  to_actual_paid_minor: number | null;
  commission_to_minor: number | null;
  market_rate: string | null;
  business_rate: string | null;
  commission_method: CommissionMethod;
  commission_percent: string | null;
}

export interface MarketRateRow {
  code: string;
  rate_per_usd: number;
  source: string;
  fetched_at: string;
  updated_at: string;
}

export interface CustomRateRow {
  user_id: string;
  from_currency: string;
  to_currency: string;
  rate: string;
  previous_market_rate: string | null;
  created_at: string;
  updated_at: string;
}

export interface RateHistoryRow {
  id: string;
  user_id: string;
  from_currency: string;
  to_currency: string;
  previous_rate: string | null;
  new_rate: string;
  market_rate: string | null;
  custom_rate: string | null;
  action: string;
  changed_by: string;
  changed_by_name: string;
  created_at: string;
}

export interface CashMovementRow {
  id: string;
  user_id: string;
  currency: CashCurrency;
  direction: "in" | "out";
  amount_minor: number;
  source: "manual" | "transaction";
  transaction_id: string | null;
  reason: string;
  notes: string;
  occurred_at: string;
  day_key: string;
  is_demo: number;
  created_at: string;
}

export interface CashAccountRow {
  user_id: string;
  currency: string;
  opening_minor: number;
  created_at: string;
  updated_at: string;
}

export interface ExpenseRow {
  id: string;
  user_id: string;
  category: string;
  amount_minor: number;
  currency: ExpenseCurrency;
  occurred_at: string;
  day_key: string;
  month_key: string;
  description: string;
  payment_method: string;
  is_demo: number;
  created_at: string;
  updated_at: string;
}

export interface DailyClosingRow {
  id: string;
  user_id: string;
  close_date: string;
  status: "closed" | "amended";
  snapshot: string;
  expected_npr_minor: number;
  actual_npr_minor: number;
  difference_npr_minor: number;
  expected_inr_minor: number;
  actual_inr_minor: number;
  difference_inr_minor: number;
  notes: string;
  closed_by: string;
  closed_by_name: string;
  closed_at: string;
  amended_at: string | null;
  amended_by_name: string;
  amend_reason: string;
  created_at: string;
  updated_at: string;
}

export interface NotificationRow {
  id: string;
  user_id: string;
  type: string;
  severity: "info" | "warning" | "danger" | "success";
  title: string;
  message: string;
  link: string;
  dedupe_key: string;
  entity_type: string;
  entity_id: string;
  read_at: string | null;
  created_at: string;
}

export interface AuditLogRow {
  id: string;
  user_id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  details: string;
  created_at: string;
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  isDemo: boolean;
}
