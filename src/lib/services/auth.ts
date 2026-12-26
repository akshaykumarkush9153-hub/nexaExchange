import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb, newId, nowIso, withTransaction } from "@/lib/db";
import type { SettingsRow, SessionUser, UserRow } from "@/lib/types";
import { getCurrentUser } from "@/lib/session";
import { ensureSettingsInTransaction, getSettingsForUser } from "./settings";

const BCRYPT_ROUNDS = 12;

export class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthError";
  }
}

function normalizePhrase(phrase: string): string {
  return phrase.trim().toLowerCase().replace(/\s+/g, " ");
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, BCRYPT_ROUNDS);
}

export function verifyPassword(password: string, hash: string): boolean {
  try {
    return bcrypt.compareSync(password, hash);
  } catch {
    return false;
  }
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export const requireUserWithSettings = cache(
  async (): Promise<{ user: SessionUser; settings: SettingsRow }> => {
    const user = await requireUser();
    return { user, settings: await getSettingsForUser(user.id) };
  }
);

export interface RegisterInput {
  name: string;
  businessName: string;
  email: string;
  password: string;
  recoveryPhrase: string;
}

export async function registerOwner(input: RegisterInput): Promise<SessionUser> {
  const email = normalizeEmail(input.email);
  const existing = await getDb().prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) {
    throw new AuthError("An account with this email already exists.");
  }
  const userId = newId("usr");
  const now = nowIso();
  const recovery = normalizePhrase(input.recoveryPhrase);
  if (recovery.length < 6) throw new AuthError("Recovery phrase must be at least 6 characters.");

  await withTransaction(async (db) => {
    await db
      .prepare(
        `INSERT INTO users (id, email, password_hash, name, recovery_hash, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
      )
      .run(
        userId,
        email,
        hashPassword(input.password),
        input.name.trim(),
        bcrypt.hashSync(recovery, 10),
        now,
        now
      );
    await ensureSettingsInTransaction(db, userId);
    await db
      .prepare(`UPDATE business_settings SET business_name = ?, updated_at = ? WHERE user_id = ?`)
      .run(input.businessName.trim() || "NexaExchange Business", now, userId);
  });

  return { id: userId, email, name: input.name.trim(), isDemo: false };
}

export async function authenticate(email: string, password: string): Promise<SessionUser> {
  const row = await getDb()
    .prepare("SELECT * FROM users WHERE email = ?")
    .get<UserRow>(normalizeEmail(email));
  if (!row || !verifyPassword(password, row.password_hash)) {
    throw new AuthError("Incorrect email or password.");
  }
  return { id: row.id, email: row.email, name: row.name, isDemo: row.is_demo === 1 };
}

export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const db = getDb();
  const row = await db.prepare("SELECT * FROM users WHERE id = ?").get<UserRow>(userId);
  if (!row) throw new AuthError("Account not found.");
  if (!verifyPassword(currentPassword, row.password_hash)) {
    throw new AuthError("Current password is incorrect.");
  }
  if (currentPassword === newPassword) {
    throw new AuthError("New password must be different from the current password.");
  }
  const now = nowIso();
  await db
    .prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?")
    .run(hashPassword(newPassword), now, userId);
  await db
    .prepare(
      `INSERT INTO audit_logs (id, user_id, entity_type, entity_id, action, details, created_at)
       VALUES (?, ?, 'account', ?, 'password_changed', '{}', ?)`
    )
    .run(newId("audit"), userId, userId, now);
}

export async function resetPasswordWithRecovery(
  email: string,
  recoveryPhrase: string,
  newPassword: string
): Promise<void> {
  const db = getDb();
  const row = await db
    .prepare("SELECT * FROM users WHERE email = ?")
    .get<UserRow>(normalizeEmail(email));
  if (!row) throw new AuthError("No account was found for this email.");
  if (!row.recovery_hash) {
    throw new AuthError(
      "This account has no recovery phrase configured. Ask the account owner to reset it from Settings."
    );
  }
  if (!verifyPassword(normalizePhrase(recoveryPhrase), row.recovery_hash)) {
    throw new AuthError("The recovery phrase is incorrect.");
  }
  const now = nowIso();
  await db
    .prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?")
    .run(hashPassword(newPassword), now, row.id);
  await db
    .prepare(
      `INSERT INTO audit_logs (id, user_id, entity_type, entity_id, action, details, created_at)
       VALUES (?, ?, 'account', ?, 'password_reset', '{}', ?)`
    )
    .run(newId("audit"), row.id, row.id, now);
}

export async function setRecoveryPhrase(userId: string, phrase: string): Promise<void> {
  const normalized = normalizePhrase(phrase);
  if (normalized.length < 6) throw new AuthError("Recovery phrase must be at least 6 characters.");
  await getDb()
    .prepare("UPDATE users SET recovery_hash = ?, updated_at = ? WHERE id = ?")
    .run(bcrypt.hashSync(normalized, 10), nowIso(), userId);
}
