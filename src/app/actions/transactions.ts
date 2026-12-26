"use server";

import { z } from "zod";
import { actionFailure, type ActionResult } from "@/lib/action-result";
import { requireUserWithSettings } from "@/lib/services/auth";
import {
  createTransaction,
  deleteTransaction,
  updateTransaction,
  type TransactionInput,
} from "@/lib/services/transactions";
import { COMMISSION_METHODS, TRANSACTION_STATUSES } from "@/lib/constants";
import { isoDateSchema } from "@/lib/validation";

const payloadSchema = z.object({
  clientRef: z.string().min(8, "Missing submission reference.").max(80),
  customerId: z.string().max(80).nullable(),
  customerName: z.string().max(120),
  customerPhone: z.string().max(40),
  occurredAt: isoDateSchema,
  fromCurrency: z.string().min(3).max(3).optional(),
  toCurrency: z.string().min(3).max(3).optional(),
  amountFrom: z.string().min(1, "Enter the amount received.").max(30),
  rate: z.string().min(1, "Enter the market rate.").max(30),
  customerRate: z.string().max(30).optional(),
  commissionMethod: z.enum(COMMISSION_METHODS).optional(),
  commissionPercent: z.string().max(20).nullable().optional(),
  actualPaidAmount: z.string().max(30).nullable(),
  paymentMethod: z.string().min(1, "Select a payment method.").max(40),
  notes: z.string().max(1000),
  status: z.enum(TRANSACTION_STATUSES),
});

export type SaveTransactionPayload = z.infer<typeof payloadSchema>;

export async function saveTransactionAction(
  payload: SaveTransactionPayload
): Promise<ActionResult<{ id: string; receiptNo: string; redirectTo: string }>> {
  try {
    const { user, settings } = await requireUserWithSettings();
    const data = payloadSchema.parse(payload);
    const created = await createTransaction(user.id, data as TransactionInput, settings);
    return {
      ok: true,
      message: "Transaction saved.",
      data: {
        id: created.id,
        receiptNo: created.receipt_no,
        redirectTo: `/transactions/${created.id}/receipt?new=1`,
      },
    };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function updateTransactionAction(
  transactionId: string,
  payload: SaveTransactionPayload
): Promise<ActionResult<{ id: string; redirectTo: string }>> {
  try {
    const { user, settings } = await requireUserWithSettings();
    const data = payloadSchema.parse(payload);
    const updated = await updateTransaction(user.id, transactionId, data as TransactionInput, settings);
    return {
      ok: true,
      message: "Transaction updated and balances recalculated.",
      data: { id: updated.id, redirectTo: `/transactions/${updated.id}` },
    };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function deleteTransactionAction(transactionId: string): Promise<ActionResult> {
  try {
    const { user } = await requireUserWithSettings();
    await deleteTransaction(user.id, transactionId);
    return { ok: true, message: "Transaction deleted." };
  } catch (error) {
    return actionFailure(error);
  }
}
