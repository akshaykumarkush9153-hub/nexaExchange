"use server";

import { actionFailure, type ActionResult } from "@/lib/action-result";
import { requireUser } from "@/lib/services/auth";
import { createExpense, deleteExpense, updateExpense } from "@/lib/services/expenses";
import { parseAmountToMinor } from "@/lib/money";
import { expenseInputSchema } from "@/lib/validation";

export interface ExpensePayload {
  category: string;
  amount: string;
  currency: "NPR" | "INR";
  paymentMethod?: string;
  occurredAt: string;
  description: string;
}

export async function createExpenseAction(payload: ExpensePayload): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const base = expenseInputSchema.parse({
      category: payload.category,
      amountMinor: 1,
      currency: payload.currency,
      paymentMethod: payload.paymentMethod ?? "Cash",
      occurredAt: payload.occurredAt,
      description: payload.description,
    });
    const amount = parseAmountToMinor(payload.amount, 2);
    if (!amount.ok) return { ok: false, error: amount.error };
    await createExpense(user.id, { ...base, amountMinor: amount.value });
    return { ok: true, message: "Expense recorded." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function updateExpenseAction(
  expenseId: string,
  payload: ExpensePayload
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const base = expenseInputSchema.parse({
      category: payload.category,
      amountMinor: 1,
      currency: payload.currency,
      paymentMethod: payload.paymentMethod ?? "Cash",
      occurredAt: payload.occurredAt,
      description: payload.description,
    });
    const amount = parseAmountToMinor(payload.amount, 2);
    if (!amount.ok) return { ok: false, error: amount.error };
    await updateExpense(user.id, expenseId, { ...base, amountMinor: amount.value });
    return { ok: true, message: "Expense updated." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function deleteExpenseAction(expenseId: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await deleteExpense(user.id, expenseId);
    return { ok: true, message: "Expense deleted." };
  } catch (error) {
    return actionFailure(error);
  }
}
