"use server";

import { redirect } from "next/navigation";
import { actionFailure, type ActionResult } from "@/lib/action-result";
import { clearSessionCookie, setSessionCookie } from "@/lib/session";
import {
  authenticate,
  changePassword,
  registerOwner,
  resetPasswordWithRecovery,
  requireUser,
  setRecoveryPhrase,
} from "@/lib/services/auth";
import {
  changePasswordSchema,
  loginSchema,
  recoveryPhraseSchema,
  registerSchema,
  resetPasswordSchema,
} from "@/lib/validation";

const attempts = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + 10 * 60_000 });
    return true;
  }
  if (entry.count >= 6) return false;
  entry.count += 1;
  return true;
}

export async function loginAction(input: { email: string; password: string }): Promise<ActionResult> {
  try {
    const data = loginSchema.parse(input);
    if (!checkRateLimit(data.email.toLowerCase())) {
      return { ok: false, error: "Too many login attempts. Please wait a few minutes and try again." };
    }
    const user = await authenticate(data.email, data.password);
    await setSessionCookie(user.id);
  } catch (error) {
    return actionFailure(error);
  }
  redirect("/dashboard");
}

export async function registerAction(input: {
  name: string;
  businessName: string;
  email: string;
  password: string;
  recoveryPhrase: string;
}): Promise<ActionResult> {
  try {
    const data = registerSchema.parse(input);
    const user = await registerOwner(data);
    await setSessionCookie(user.id);
  } catch (error) {
    return actionFailure(error);
  }
  redirect("/dashboard");
}

export async function logoutAction(): Promise<void> {
  await clearSessionCookie();
  redirect("/login");
}

export async function resetPasswordAction(input: {
  email: string;
  recoveryPhrase: string;
  newPassword: string;
}): Promise<ActionResult> {
  try {
    const data = resetPasswordSchema.parse(input);
    await resetPasswordWithRecovery(data.email, data.recoveryPhrase, data.newPassword);
    return { ok: true, message: "Password updated. You can now sign in with your new password." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function changePasswordAction(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const data = changePasswordSchema.parse(input);
    await changePassword(user.id, data.currentPassword, data.newPassword);
    return { ok: true, message: "Password updated successfully." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function setRecoveryPhraseAction(input: { phrase: string }): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const data = recoveryPhraseSchema.parse(input);
    await setRecoveryPhrase(user.id, data.phrase);
    return { ok: true, message: "Recovery phrase updated." };
  } catch (error) {
    return actionFailure(error);
  }
}
