import type { RoundingMode, TransactionStatus, Currency } from "./constants";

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
  created_at: string;
  updated_at: string;
}

export interface CustomerRow {
  id: string;
  user_id: string;
  name: string;
  phone: string;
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
}

export interface CashMovementRow {
  id: string;
  user_id: string;
  currency: Currency;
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

export interface ExpenseRow {
  id: string;
  user_id: string;
  category: string;
  amount_minor: number;
  currency: Currency;
  occurred_at: string;
  day_key: string;
  month_key: string;
  description: string;
  is_demo: number;
  created_at: string;
  updated_at: string;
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
