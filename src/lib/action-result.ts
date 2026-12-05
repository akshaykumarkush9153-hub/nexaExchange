import { ZodError } from "zod";
import { AuthError } from "@/lib/services/auth";
import { ServiceError } from "@/lib/services/errors";

export type ActionResult<T = undefined> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; error: string };

export function actionFailure(error: unknown): { ok: false; error: string } {
  if (error instanceof ZodError) {
    return { ok: false, error: error.issues[0]?.message ?? "Please check the form and try again." };
  }
  if (error instanceof ServiceError || error instanceof AuthError) {
    return { ok: false, error: error.message };
  }
  console.error("[action] unexpected error", error);
  return { ok: false, error: "Something went wrong. Please try again." };
}
