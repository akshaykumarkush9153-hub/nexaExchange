"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck, Pencil } from "lucide-react";
import { Button, Field, Input, Textarea } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { amendDailyClosingAction, closeBusinessDayAction } from "@/app/actions/closing";
import { parseAmountToMinor } from "@/lib/money";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/cn";

function amountInput(minor: number): string {
  return (minor / 100).toFixed(2);
}

function parseCount(raw: string): { ok: true; value: number } | { ok: false; error: string } {
  const cleaned = raw.replace(/[\s,₨₹]/g, "");
  if (!cleaned) return { ok: true, value: 0 };
  if (/^0(\.0{1,2})?$/.test(cleaned)) return { ok: true, value: 0 };
  const parsed = parseAmountToMinor(cleaned, 2);
  return parsed.ok ? { ok: true, value: parsed.value } : { ok: false, error: parsed.error };
}

function DiffLine({
  label,
  currency,
  diffMinor,
  precision,
}: {
  label: string;
  currency: string;
  diffMinor: number | null;
  precision: number;
}) {
  if (diffMinor === null) return null;
  const matched = diffMinor === 0;
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-[#f8faf8] px-3.5 py-2.5 text-sm">
      <span className="text-ink-soft">{label}</span>
      <span
        className={cn(
          "nums font-bold",
          matched ? "text-emerald-700" : diffMinor > 0 ? "text-sky-700" : "text-rose-600"
        )}
      >
        {matched
          ? "Matched"
          : `${diffMinor > 0 ? "Over" : "Short"} ${formatCurrency(Math.abs(diffMinor), currency, precision)}`}
      </span>
    </div>
  );
}

export function CloseDayForm({
  closeDate,
  expectedNprMinor,
  expectedInrMinor,
  requireActual,
  precision,
  defaultNotes,
}: {
  closeDate: string;
  expectedNprMinor: number;
  expectedInrMinor: number;
  requireActual: boolean;
  precision: number;
  defaultNotes?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [actualNpr, setActualNpr] = useState(requireActual ? "" : amountInput(expectedNprMinor));
  const [actualInr, setActualInr] = useState(requireActual ? "" : amountInput(expectedInrMinor));
  const [notes, setNotes] = useState(defaultNotes ?? "");
  const [saving, setSaving] = useState(false);

  const npr = useMemo(() => parseCount(actualNpr), [actualNpr]);
  const inr = useMemo(() => parseCount(actualInr), [actualInr]);
  const diffNpr = npr.ok && actualNpr.trim() !== "" ? npr.value - expectedNprMinor : null;
  const diffInr = inr.ok && actualInr.trim() !== "" ? inr.value - expectedInrMinor : null;
  const missingCounted = requireActual && (actualNpr.trim() === "" || actualInr.trim() === "");

  const submit = async () => {
    if (missingCounted) {
      toast.error("Enter the physical cash counted", "Both NPR and INR counted amounts are required.");
      return;
    }
    if (!npr.ok) {
      toast.error("Invalid NPR counted cash", npr.error);
      return;
    }
    if (!inr.ok) {
      toast.error("Invalid INR counted cash", inr.error);
      return;
    }
    setSaving(true);
    try {
      const result = await closeBusinessDayAction({
        closeDate,
        actualNpr: actualNpr.trim(),
        actualInr: actualInr.trim(),
        notes: notes.trim(),
      });
      if (!result.ok) {
        toast.error("Could not close the business day", result.error);
        return;
      }
      toast.success(result.message ?? "Business day closed");
      router.push(`/closing?date=${closeDate}`);
      router.refresh();
    } catch {
      toast.error("Network error", "The business day could not be closed. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3.5">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Actual NPR cash counted"
          htmlFor="actualNpr"
          hint={`Expected ${formatCurrency(expectedNprMinor, "NPR", precision)}`}
          error={!npr.ok && actualNpr.trim() !== "" ? npr.error : undefined}
        >
          <Input
            id="actualNpr"
            value={actualNpr}
            inputMode="decimal"
            autoComplete="off"
            placeholder={amountInput(expectedNprMinor)}
            onChange={(event) => setActualNpr(event.target.value)}
          />
        </Field>
        <Field
          label="Actual INR cash counted"
          htmlFor="actualInr"
          hint={`Expected ${formatCurrency(expectedInrMinor, "INR", precision)}`}
          error={!inr.ok && actualInr.trim() !== "" ? inr.error : undefined}
        >
          <Input
            id="actualInr"
            value={actualInr}
            inputMode="decimal"
            autoComplete="off"
            placeholder={amountInput(expectedInrMinor)}
            onChange={(event) => setActualInr(event.target.value)}
          />
        </Field>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <DiffLine label="NPR difference" currency="NPR" diffMinor={diffNpr} precision={precision} />
        <DiffLine label="INR difference" currency="INR" diffMinor={diffInr} precision={precision} />
      </div>
      <Field label="Closing notes" htmlFor="closingNotes" hint="Optional — printed on the closing report">
        <Textarea
          id="closingNotes"
          value={notes}
          maxLength={500}
          className="min-h-16"
          placeholder="Anything worth noting about today's cash and exchanges"
          onChange={(event) => setNotes(event.target.value)}
        />
      </Field>
      <Button
        onClick={submit}
        loading={saving}
        disabled={missingCounted}
        className="w-full sm:w-auto"
      >
        <CalendarCheck size={16} /> Close business day
      </Button>
    </div>
  );
}

export function AmendClosingButton({
  closingId,
  closeDate,
  expectedNprMinor,
  expectedInrMinor,
  actualNprMinor,
  actualInrMinor,
  notes,
  precision,
}: {
  closingId: string;
  closeDate: string;
  expectedNprMinor: number;
  expectedInrMinor: number;
  actualNprMinor: number;
  actualInrMinor: number;
  notes: string;
  precision: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [actualNpr, setActualNpr] = useState(amountInput(actualNprMinor));
  const [actualInr, setActualInr] = useState(amountInput(actualInrMinor));
  const [nextNotes, setNextNotes] = useState(notes);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const npr = useMemo(() => parseCount(actualNpr), [actualNpr]);
  const inr = useMemo(() => parseCount(actualInr), [actualInr]);
  const diffNpr = npr.ok ? npr.value - expectedNprMinor : null;
  const diffInr = inr.ok ? inr.value - expectedInrMinor : null;

  const submit = async () => {
    if (!npr.ok) {
      toast.error("Invalid NPR counted cash", npr.error);
      return;
    }
    if (!inr.ok) {
      toast.error("Invalid INR counted cash", inr.error);
      return;
    }
    if (reason.trim().length < 4) {
      toast.error("Reason required", "Explain why this closing is being amended.");
      return;
    }
    setSaving(true);
    try {
      const result = await amendDailyClosingAction(closingId, {
        actualNpr: actualNpr.trim(),
        actualInr: actualInr.trim(),
        notes: nextNotes.trim(),
        reason: reason.trim(),
      });
      if (!result.ok) {
        toast.error("Could not amend the closing", result.error);
        return;
      }
      toast.success(result.message ?? "Closing amended");
      setOpen(false);
      setReason("");
      router.push(`/closing?date=${closeDate}`);
      router.refresh();
    } catch {
      toast.error("Network error", "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Pencil size={14} /> Amend closing
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Amend closing · ${closeDate}`}
        description="The original expected figures and snapshot are preserved; the change is recorded in the audit trail."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button size="sm" onClick={submit} loading={saving}>
              Save amendment
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Corrected NPR cash"
              htmlFor="amendNpr"
              hint={`Expected ${formatCurrency(expectedNprMinor, "NPR", precision)}`}
            >
              <Input
                id="amendNpr"
                value={actualNpr}
                inputMode="decimal"
                onChange={(event) => setActualNpr(event.target.value)}
              />
            </Field>
            <Field
              label="Corrected INR cash"
              htmlFor="amendInr"
              hint={`Expected ${formatCurrency(expectedInrMinor, "INR", precision)}`}
            >
              <Input
                id="amendInr"
                value={actualInr}
                inputMode="decimal"
                onChange={(event) => setActualInr(event.target.value)}
              />
            </Field>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <DiffLine label="NPR difference" currency="NPR" diffMinor={diffNpr} precision={precision} />
            <DiffLine label="INR difference" currency="INR" diffMinor={diffInr} precision={precision} />
          </div>
          <Field label="Notes" htmlFor="amendNotes">
            <Textarea
              id="amendNotes"
              value={nextNotes}
              maxLength={500}
              className="min-h-16"
              onChange={(event) => setNextNotes(event.target.value)}
            />
          </Field>
          <Field label="Reason for amendment" htmlFor="amendReason" hint="Required — stored with the audit record">
            <Input
              id="amendReason"
              value={reason}
              maxLength={200}
              placeholder="e.g. Recounted drawer after correcting change"
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
        </div>
      </Modal>
    </>
  );
}
