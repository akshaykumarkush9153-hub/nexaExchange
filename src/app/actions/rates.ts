"use server";

import { revalidatePath } from "next/cache";
import { actionFailure, type ActionResult } from "@/lib/action-result";
import { requireUser } from "@/lib/services/auth";
import {
  refreshMarketRates,
  resetCustomRate,
  setCustomRate,
} from "@/lib/services/rates";

function revalidateRatesPaths(): void {
  revalidatePath("/rates");
  revalidatePath("/rates/history");
  revalidatePath("/exchange");
  revalidatePath("/dashboard");
}

export async function refreshRatesAction(): Promise<
  ActionResult<{ updatedAt?: string; count?: number }>
> {
  try {
    await requireUser();
    const result = await refreshMarketRates();
    if (!result.ok) {
      return { ok: false, error: result.error ?? "Could not refresh market rates." };
    }
    revalidateRatesPaths();
    return {
      ok: true,
      message: `Market reference rates updated (${result.count ?? 0} currencies).`,
      data: { updatedAt: result.updatedAt, count: result.count },
    };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function saveCustomRateAction(input: {
  from: string;
  to: string;
  rate: string;
}): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await setCustomRate(user.id, user.name, input.from, input.to, input.rate);
    revalidateRatesPaths();
    return {
      ok: true,
      message: `Custom business rate saved for ${input.from.toUpperCase()} → ${input.to.toUpperCase()}. Transactions keep their original rates.`,
    };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function resetCustomRateAction(input: {
  from: string;
  to: string;
}): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await resetCustomRate(user.id, user.name, input.from, input.to);
    revalidateRatesPaths();
    return {
      ok: true,
      message: `${input.from.toUpperCase()} → ${input.to.toUpperCase()} reset to the market reference rate.`,
    };
  } catch (error) {
    return actionFailure(error);
  }
}
