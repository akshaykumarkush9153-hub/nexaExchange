export const APP_NAME = "NexaExchange";
export const APP_TAGLINE = "Smarter Exchanges. Better Business.";
export const APP_TIMEZONE = "Asia/Kathmandu";

export const CURRENCIES = ["NPR", "INR"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const TRANSACTION_STATUSES = [
  "pending",
  "partially_paid",
  "completed",
  "cancelled",
  "refunded",
] as const;
export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];

export const TRANSACTION_STATUS_LABELS: Record<TransactionStatus, string> = {
  pending: "Pending",
  partially_paid: "Partially Paid",
  completed: "Completed",
  cancelled: "Cancelled",
  refunded: "Refunded",
};

export const COMMISSION_METHODS = ["batta", "percentage"] as const;
export type CommissionMethod = (typeof COMMISSION_METHODS)[number];

export const COMMISSION_METHOD_LABELS: Record<CommissionMethod, string> = {
  batta: "Customer rate with batta",
  percentage: "Percentage commission deduction",
};

export const COMMISSION_METHOD_SHORT_LABELS: Record<CommissionMethod, string> = {
  batta: "Batta (rate spread)",
  percentage: "Percentage deduction",
};

export const DEFAULT_COMMISSION_METHOD: CommissionMethod = "batta";
export const DEFAULT_COMMISSION_PERCENT = "2";

export const PAYMENT_METHODS = [
  "Cash",
  "Bank Transfer",
  "eSewa",
  "Khalti",
  "Mobile Banking",
  "Cheque",
  "Other",
] as const;

export const EXPENSE_CATEGORIES = [
  "Rent",
  "Salary",
  "Staff",
  "Internet",
  "Transport",
  "Office",
  "Office Supplies",
  "Utilities",
  "Bank Charges",
  "Marketing",
  "Other",
] as const;

export const ROUNDING_MODES = ["half-up", "down", "up"] as const;
export type RoundingMode = (typeof ROUNDING_MODES)[number];

export const ROUNDING_MODE_LABELS: Record<RoundingMode, string> = {
  "half-up": "Round half up (standard)",
  down: "Round down (truncate)",
  up: "Round up",
};

export const DEFAULT_EXCHANGE_RATE = "1.6";
export const DEFAULT_CUSTOMER_RATE = "1.615";
export const DEFAULT_CURRENCY_PRECISION = 2;
export const DEFAULT_PAYMENT_METHOD = "Cash";

export const DEMO_EMAIL = "demo@nexaexchange.app";
export const DEMO_PASSWORD = "NexaDemo2026";
export const DEMO_RECOVERY_PHRASE = "NEXA-DEMO-2026";

export const SESSION_COOKIE = "nexa_session";
export const SESSION_DURATION_DAYS = 7;

export const PAGE_SIZE = 25;
