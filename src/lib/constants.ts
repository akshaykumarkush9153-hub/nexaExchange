export const APP_NAME = "NexaExchange";
export const APP_TAGLINE = "Smarter Exchanges. Better Business.";
export const APP_TIMEZONE = "Asia/Kathmandu";

export const CURRENCIES = ["NPR", "INR"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const TRANSACTION_STATUSES = ["pending", "completed", "cancelled"] as const;
export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];

export const TRANSACTION_STATUS_LABELS: Record<TransactionStatus, string> = {
  pending: "Pending",
  completed: "Completed",
  cancelled: "Cancelled",
};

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
  "Staff",
  "Transport",
  "Internet",
  "Office",
  "Utilities",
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
