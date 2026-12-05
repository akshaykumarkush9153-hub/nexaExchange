import type { Metadata } from "next";
import { History, LockKeyhole, ShieldCheck, Store } from "lucide-react";
import { Badge, Card, PageHeader, SectionHeading } from "@/components/ui/primitives";
import {
  BusinessForm,
  ExchangeDefaultsForm,
  FinancialSettingsForm,
  PasswordForm,
  ProfileForm,
  RecoveryPhraseForm,
} from "@/components/settings/settings-forms";
import { DataPanel } from "@/components/settings/data-panel";
import { requireUserWithSettings } from "@/lib/services/auth";
import { listAuditLogs } from "@/lib/services/audit";
import { getDb } from "@/lib/db";
import type { AuditLogRow } from "@/lib/types";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Settings" };

const ENTITY_LABELS: Record<string, string> = {
  transaction: "Exchange",
  expense: "Expense",
  customer: "Customer",
  cash_movement: "Cash",
  business_settings: "Settings",
  account: "Account",
  system: "System",
};

const ENTITY_TONES: Record<string, "brand" | "amber" | "sky" | "neutral" | "dark"> = {
  transaction: "brand",
  expense: "amber",
  customer: "sky",
  cash_movement: "neutral",
  business_settings: "dark",
  account: "neutral",
  system: "dark",
};

function humanize(value: string): string {
  const text = value.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function summarizeDetails(row: AuditLogRow): string {
  try {
    const parsed = JSON.parse(row.details) as unknown;
    if (!parsed || typeof parsed !== "object") return String(parsed ?? "—");
    const parts = Object.entries(parsed as Record<string, unknown>)
      .filter(([, value]) => ["string", "number", "boolean"].includes(typeof value))
      .slice(0, 3)
      .map(([key, value]) => `${key}: ${String(value)}`);
    return parts.length > 0 ? parts.join(" · ") : "—";
  } catch {
    return "—";
  }
}

export default async function SettingsPage() {
  const { user, settings } = await requireUserWithSettings();
  const db = getDb();
  const account = db
    .prepare("SELECT recovery_hash, is_demo FROM users WHERE id = ?")
    .get(user.id) as unknown as { recovery_hash: string | null; is_demo: number } | undefined;
  const demoRow = db
    .prepare("SELECT COUNT(*) AS count FROM transactions WHERE user_id = ? AND is_demo = 1")
    .get(user.id) as unknown as { count: number };
  const logs = listAuditLogs(user.id, 30);
  const plainSettings = { ...settings };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Settings"
        title="Business settings"
        description="Manage your business profile, exchange defaults, opening cash, account security, backups and audit history. Your data is visible only to this account."
        actions={
          <Badge tone={user.isDemo ? "amber" : "brand"}>
            <ShieldCheck size={12} /> {user.isDemo ? "Demo account" : "Owner account"}
          </Badge>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card className="p-4 sm:p-5">
            <SectionHeading
              title="Business profile"
              subtitle="Printed on receipts and shown across the app"
              action={<Store size={16} className="text-ink-mute" />}
            />
            <div className="mt-4">
              <BusinessForm settings={plainSettings} />
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <SectionHeading title="Exchange defaults" subtitle="Pre-filled in the calculator for new exchanges" />
            <div className="mt-4">
              <ExchangeDefaultsForm settings={plainSettings} />
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <SectionHeading title="Financial opening balances" subtitle="Starting cash for NPR and INR accounts" />
            <div className="mt-4">
              <FinancialSettingsForm settings={plainSettings} />
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <SectionHeading
              title="Account"
              subtitle="Profile, password and recovery phrase"
              action={<LockKeyhole size={16} className="text-ink-mute" />}
            />
            <div className="mt-4">
              <ProfileForm name={user.name} email={user.email} />
            </div>
            <div className="mt-5 border-t border-line-soft pt-5">
              <p className="text-xs font-bold uppercase tracking-[0.1em] text-ink-mute">Change password</p>
              <div className="mt-3">
                <PasswordForm />
              </div>
            </div>
            <div className="mt-5 border-t border-line-soft pt-5">
              <p className="text-xs font-bold uppercase tracking-[0.1em] text-ink-mute">Recovery phrase</p>
              <div className="mt-3">
                <RecoveryPhraseForm hasRecovery={Boolean(account?.recovery_hash)} />
              </div>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-4 sm:p-5">
            <SectionHeading title="Data backup & restore" subtitle="Export or recover your records" />
            <div className="mt-4">
              <DataPanel demoTransactionCount={demoRow.count} />
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="px-4 pt-4 sm:px-5">
              <SectionHeading
                title="Audit history"
                subtitle="Recent changes to important records"
                action={<History size={16} className="text-ink-mute" />}
              />
            </div>
            {logs.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-ink-mute">No activity recorded yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-line-soft">
                {logs.map((log) => (
                  <li key={log.id} className="px-4 py-2.5 sm:px-5">
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone={ENTITY_TONES[log.entity_type] ?? "neutral"}>
                        {ENTITY_LABELS[log.entity_type] ?? humanize(log.entity_type)}
                      </Badge>
                      <span className="text-[0.7rem] text-ink-mute">{formatDateTime(log.created_at)}</span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-ink">{humanize(log.action)}</p>
                    <p className="truncate text-[0.7rem] text-ink-mute" title={log.details}>
                      {summarizeDetails(log)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
