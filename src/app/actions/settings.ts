"use server";

import { actionFailure, type ActionResult } from "@/lib/action-result";
import { requireUser } from "@/lib/services/auth";
import { restoreBackup } from "@/lib/services/backup";
import { ServiceError } from "@/lib/services/errors";
import {
  removeDemoData,
  setCashAccountOpening,
  updateBusinessSettings,
  updateClosingSettings,
  updateExchangeSettings,
  updateFinancialSettings,
  updateNotificationPreferences,
  updateProfileName,
  type NotificationPreferences,
} from "@/lib/services/settings";
import { parseAmountToMinor } from "@/lib/money";
import type { CommissionMethod } from "@/lib/constants";

function parseOpening(raw: string): number {
  const cleaned = raw.replace(/[\s,₨₹]/g, "");
  if (!cleaned) return 0;
  if (/^0(\.0{1,2})?$/.test(cleaned)) return 0;
  const parsed = parseAmountToMinor(cleaned, 2);
  if (!parsed.ok) throw new ServiceError(`Opening balance: ${parsed.error}`);
  return parsed.value;
}

export async function updateBusinessAction(input: {
  businessName: string;
  contactNumber: string;
  address: string;
  receiptFooter: string;
  logoDataUrl: string | null;
}): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await updateBusinessSettings(user.id, input);
    return { ok: true, message: "Business details saved." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function updateExchangeAction(input: {
  defaultRate: string;
  defaultCustomerRate: string;
  currencyPrecision: number;
  roundingMode: "half-up" | "down" | "up";
  defaultCommissionMethod: CommissionMethod;
  defaultCommissionPercent: string;
  favouriteCurrencies: string[];
}): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await updateExchangeSettings(user.id, input);
    return { ok: true, message: "Exchange defaults saved. Existing transactions are unchanged." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function updateFinancialAction(input: {
  openingNpr: string;
  openingInr: string;
  defaultPaymentMethod: string;
}): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await updateFinancialSettings(user.id, {
      openingNprMinor: parseOpening(input.openingNpr),
      openingInrMinor: parseOpening(input.openingInr),
      defaultPaymentMethod: input.defaultPaymentMethod,
    });
    return { ok: true, message: "Financial settings saved. Cash balances were recalculated." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function updateCurrencyOpeningAction(input: {
  currency: string;
  opening: string;
}): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await setCashAccountOpening(user.id, input.currency, parseOpening(input.opening));
    return { ok: true, message: `${input.currency.toUpperCase()} opening balance saved.` };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function updateClosingSettingsAction(input: {
  requireActualCash: boolean;
}): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await updateClosingSettings(user.id, input);
    return { ok: true, message: "Daily closing settings saved." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function updateNotificationPreferencesAction(
  input: Partial<NotificationPreferences>
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await updateNotificationPreferences(user.id, input);
    return { ok: true, message: "Notification preferences saved." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function updateProfileAction(input: { name: string }): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await updateProfileName(user.id, input.name);
    return { ok: true, message: "Profile updated." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function removeDemoDataAction(): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const result = await removeDemoData(user.id);
    return {
      ok: true,
      message: `Demo data removed (${result.removedTransactions} transactions).`,
    };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function restoreBackupAction(input: {
  json: string;
  confirmation: string;
}): Promise<ActionResult> {
  try {
    const user = await requireUser();
    if (input.confirmation.trim().toUpperCase() !== "RESTORE") {
      return { ok: false, error: "Type RESTORE to confirm the data restore." };
    }
    let payload: unknown;
    try {
      payload = JSON.parse(input.json);
    } catch {
      return { ok: false, error: "The backup file is not valid JSON." };
    }
    const result = await restoreBackup(user.id, payload);
    return {
      ok: true,
      message: `Restore complete: ${result.transactions} transactions, ${result.customers} customers, ${result.expenses} expenses, ${result.cashMovements} cash movements.`,
    };
  } catch (error) {
    return actionFailure(error);
  }
}
