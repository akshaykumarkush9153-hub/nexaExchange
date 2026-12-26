"use server";

import { z } from "zod";
import { actionFailure, type ActionResult } from "@/lib/action-result";
import { parseAmountToMinor } from "@/lib/money";
import { requireUser } from "@/lib/services/auth";
import { amendDailyClosing, closeBusinessDay } from "@/lib/services/closing";
import { ServiceError } from "@/lib/services/errors";

function parseCashCount(raw: string): number {
  const cleaned = raw.replace(/[\s,₨₹]/g, "");
  if (!cleaned) return 0;
  if (/^0(\.0{1,2})?$/.test(cleaned)) return 0;
  const parsed = parseAmountToMinor(cleaned, 2);
  if (!parsed.ok) throw new ServiceError(`Counted cash: ${parsed.error}`);
  return parsed.value;
}

const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid closing date.");

export async function closeBusinessDayAction(input: {
  closeDate: string;
  actualNpr: string;
  actualInr: string;
  notes: string;
}): Promise<ActionResult<{ id: string; closeDate: string }>> {
  try {
    const user = await requireUser();
    const closeDate = dateKeySchema.parse(input.closeDate);
    const closed = await closeBusinessDay(user.id, user.name, {
      closeDate,
      actualNprMinor: parseCashCount(input.actualNpr),
      actualInrMinor: parseCashCount(input.actualInr),
      notes: input.notes ?? "",
    });
    return {
      ok: true,
      message: `Business day ${closed.close_date} closed. Snapshot saved.`,
      data: { id: closed.id, closeDate: closed.close_date },
    };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function amendDailyClosingAction(
  closingId: string,
  input: {
    actualNpr: string;
    actualInr: string;
    notes: string;
    reason: string;
  }
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await amendDailyClosing(user.id, user.name, closingId, {
      actualNprMinor: parseCashCount(input.actualNpr),
      actualInrMinor: parseCashCount(input.actualInr),
      notes: input.notes ?? "",
      reason: input.reason ?? "",
    });
    return { ok: true, message: "Closing amended. The original snapshot is preserved in the audit trail." };
  } catch (error) {
    return actionFailure(error);
  }
}
