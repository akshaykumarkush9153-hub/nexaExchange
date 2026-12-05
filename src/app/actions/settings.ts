"use server";

import { actionFailure, type ActionResult } from "@/lib/action-result";
import { requireUser } from "@/lib/services/auth";
import { restoreBackup } from "@/lib/services/backup";
import { ServiceError } from "@/lib/services/errors";
import {
  removeDemoData,
  updateBusinessSettings,
  updateExchangeSettings,
  updateFinancialSettings,
  updateProfileName,
} from "@/lib/services/settings";
import { parseAmountToMinor } from "@/lib/money";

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
    updateBusinessSettings(user.id, input);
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
}): Promise<ActionResult> {
  try {
    const user = await requireUser();
    updateExchangeSettings(user.id, input);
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
    updateFinancialSettings(user.id, {
      openingNprMinor: parseOpening(input.openingNpr),
      openingInrMinor: parseOpening(input.openingInr),
      defaultPaymentMethod: input.defaultPaymentMethod,
    });
    return { ok: true, message: "Financial settings saved. Cash balances were recalculated." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function updateProfileAction(input: { name: string }): Promise<ActionResult> {
  try {
    const user = await requireUser();
    updateProfileName(user.id, input.name);
    return { ok: true, message: "Profile updated." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function removeDemoDataAction(): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const result = removeDemoData(user.id);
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
    const result = restoreBackup(user.id, payload);
    return {
      ok: true,
      message: `Restore complete: ${result.transactions} transactions, ${result.customers} customers, ${result.expenses} expenses, ${result.cashMovements} cash movements.`,
    };
  } catch (error) {
    return actionFailure(error);
  }
}
