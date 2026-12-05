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
import { isoDateSchema } from "@/lib/validation";

const payloadSchema = z.object({
  clientRef: z.string().min(8, "Missing submission reference.").max(80),
  customerId: z.string().max(80).nullable(),
  customerName: z.string().max(120),
  customerPhone: z.string().max(40),
  occurredAt: isoDateSchema,
  nprAmount: z.string().min(1, "Enter the NPR amount.").max(30),
  rate: z.string().min(1, "Enter the exchange rate.").max(20),
  customerRate: z.string().min(1, "Enter the customer rate.").max(20),
  actualPaidAmount: z.string().max(30).nullable(),
  paymentMethod: z.string().min(1, "Select a payment method.").max(40),
  notes: z.string().max(1000),
  status: z.enum(["pending", "completed", "cancelled"]),
});

export type SaveTransactionPayload = z.infer<typeof payloadSchema>;

export async function saveTransactionAction(
  payload: SaveTransactionPayload
): Promise<ActionResult<{ id: string; receiptNo: string; redirectTo: string }>> {
  try {
    const { user, settings } = await requireUserWithSettings();
    const data = payloadSchema.parse(payload);
    const created = createTransaction(user.id, data as TransactionInput, settings);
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
    const updated = updateTransaction(user.id, transactionId, data as TransactionInput, settings);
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
    deleteTransaction(user.id, transactionId);
    return { ok: true, message: "Transaction deleted." };
  } catch (error) {
    return actionFailure(error);
  }
}
