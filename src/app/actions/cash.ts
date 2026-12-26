"use server";

import { actionFailure, type ActionResult } from "@/lib/action-result";
import { requireUser } from "@/lib/services/auth";
import { addCashMovement, deleteCashMovement } from "@/lib/services/cash";
import { parseAmountToMinor } from "@/lib/money";
import { cashMovementInputSchema } from "@/lib/validation";

export interface CashMovementPayload {
  currency: string;
  direction: "in" | "out";
  amount: string;
  reason: string;
  notes: string;
  occurredAt: string;
}

export async function addCashMovementAction(payload: CashMovementPayload): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const data = cashMovementInputSchema.parse({
      currency: payload.currency,
      direction: payload.direction,
      amountMinor: 1,
      reason: payload.reason,
      notes: payload.notes,
      occurredAt: payload.occurredAt,
    });
    const amount = parseAmountToMinor(payload.amount, 2);
    if (!amount.ok) return { ok: false, error: amount.error };

    await addCashMovement(user.id, {
      currency: data.currency,
      direction: data.direction,
      amountMinor: amount.value,
      reason: data.reason,
      notes: data.notes,
      occurredAt: data.occurredAt,
    });
    return { ok: true, message: "Cash adjustment recorded." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function deleteCashMovementAction(movementId: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await deleteCashMovement(user.id, movementId);
    return { ok: true, message: "Cash adjustment removed." };
  } catch (error) {
    return actionFailure(error);
  }
}
