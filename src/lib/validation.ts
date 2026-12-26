import { z } from "zod";
import { COMMISSION_METHODS, TRANSACTION_STATUSES } from "./constants";
import { isSupportedCurrency } from "./currencies";

const supportedCurrency = z
  .string()
  .trim()
  .toUpperCase()
  .refine((code) => isSupportedCurrency(code), "That currency is not supported.");
const commissionPercentSchema = z
  .string()
  .trim()
  .regex(/^\d{1,2}(\.\d{1,4})?$/, "Enter a commission percentage like 2 or 2.5.")
  .refine((value) => Number(value) > 0 && Number(value) < 100, "Commission percentage must be between 0 and 100.");

export const emailSchema = z.email("Enter a valid email address.").max(254);
export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(100, "Password is too long.");

export const isoDateSchema = z
  .string()
  .min(1, "Date and time is required.")
  .refine((value) => !Number.isNaN(Date.parse(value)), "Invalid date and time.");

export const transactionInputSchema = z.object({
  clientRef: z.string().min(8, "Missing submission reference.").max(80),
  customerId: z.string().max(80).nullable(),
  customerName: z.string().max(120, "Customer name is too long."),
  customerPhone: z.string().max(40, "Phone number is too long."),
  occurredAt: isoDateSchema,
  nprMinor: z.number().int("Invalid NPR amount.").positive("NPR amount must be positive."),
  rate: z.string().min(1, "Exchange rate is required.").max(20),
  customerRate: z.string().min(1, "Customer rate is required.").max(20).optional(),
  commissionMethod: z.enum(COMMISSION_METHODS).optional(),
  commissionPercent: commissionPercentSchema.nullable().optional(),
  actualPaidMinor: z.number().int().min(0).nullable(),
  paymentMethod: z.string().min(1, "Select a payment method.").max(40),
  notes: z.string().max(1000, "Notes are too long."),
  status: z.enum(TRANSACTION_STATUSES),
});

export const customerInputSchema = z.object({
  name: z.string().trim().min(2, "Enter the customer name.").max(120),
  phone: z.string().trim().max(40).default(""),
  address: z.string().trim().max(300, "Address is too long.").default(""),
  notes: z.string().trim().max(1000).default(""),
});

export const cashMovementInputSchema = z.object({
  currency: supportedCurrency,
  direction: z.enum(["in", "out"]),
  amountMinor: z.number().int().positive("Amount must be greater than zero."),
  reason: z.string().trim().min(2, "Enter a reason for this adjustment.").max(120),
  notes: z.string().trim().max(500).default(""),
  occurredAt: isoDateSchema,
});

export const expenseInputSchema = z.object({
  category: z.string().trim().min(2, "Select a category.").max(40),
  amountMinor: z.number().int().positive("Amount must be greater than zero."),
  currency: z.enum(["NPR", "INR"]),
  paymentMethod: z.string().trim().min(1, "Select a payment method.").max(40).default("Cash"),
  occurredAt: isoDateSchema,
  description: z.string().trim().max(500).default(""),
});

export const businessSettingsSchema = z.object({
  businessName: z.string().trim().min(2, "Enter your business name.").max(120),
  contactNumber: z.string().trim().max(60).default(""),
  address: z.string().trim().max(300).default(""),
  receiptFooter: z.string().trim().max(500).default(""),
  logoDataUrl: z
    .string()
    .max(500_000, "Logo image is too large.")
    .refine((value) => value === "" || value.startsWith("data:image/"), "Invalid logo image.")
    .nullable(),
});

export const exchangeSettingsSchema = z.object({
  defaultRate: z.string().regex(/^\d{1,2}(\.\d{1,6})?$/, "Enter a valid exchange rate."),
  defaultCustomerRate: z.string().regex(/^\d{1,2}(\.\d{1,6})?$/, "Enter a valid customer rate."),
  currencyPrecision: z.number().int().min(0, "Precision must be 0–2.").max(2, "Precision must be 0–2."),
  roundingMode: z.enum(["half-up", "down", "up"]),
  defaultCommissionMethod: z.enum(COMMISSION_METHODS).default("batta"),
  defaultCommissionPercent: commissionPercentSchema.default("2"),
  favouriteCurrencies: z
    .array(supportedCurrency)
    .max(12, "Choose up to 12 favourite currencies.")
    .default([]),
});

export const closingSettingsSchema = z.object({
  requireActualCash: z.boolean().default(true),
});

export const notificationPreferencesSchema = z.object({
  rateChanges: z.boolean().default(true),
  staleRates: z.boolean().default(true),
  cashDifferences: z.boolean().default(true),
  pendingTransactions: z.boolean().default(true),
  incompleteClosing: z.boolean().default(true),
  failedBackups: z.boolean().default(true),
  incompletePayments: z.boolean().default(true),
  customRateChanges: z.boolean().default(true),
});

export const financialSettingsSchema = z.object({
  openingNprMinor: z.number().int().min(0),
  openingInrMinor: z.number().int().min(0),
  defaultPaymentMethod: z.string().trim().min(1).max(40),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password."),
});

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your name.").max(80),
  businessName: z.string().trim().min(2, "Enter your business name.").max(120),
  email: emailSchema,
  password: passwordSchema,
  recoveryPhrase: z.string().trim().min(6, "Recovery phrase must be at least 6 characters.").max(120),
});

export const resetPasswordSchema = z.object({
  email: emailSchema,
  recoveryPhrase: z.string().trim().min(6, "Enter your recovery phrase.").max(120),
  newPassword: passwordSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password."),
  newPassword: passwordSchema,
});

export const recoveryPhraseSchema = z.object({
  phrase: z.string().trim().min(6, "Recovery phrase must be at least 6 characters.").max(120),
});

export const reportRequestSchema = z.object({
  type: z.enum([
    "daily",
    "weekly",
    "monthly",
    "yearly",
    "customer",
    "commission",
    "expense",
    "cash-npr",
    "cash-inr",
    "profit",
    "daily-closing",
    "cash-reconciliation",
    "currency-wise",
    "profit-loss",
    "transaction",
  ]),
  fromKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  toKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
