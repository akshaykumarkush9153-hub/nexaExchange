"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { addCashMovementAction } from "@/app/actions/cash";
import { localInputToIso, nowForInput } from "@/lib/dates";
import { CURRENCY_CATALOG } from "@/lib/currencies";

export function CashAdjustmentDialog() {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [currency, setCurrency] = useState<string>("NPR");
  const [direction, setDirection] = useState<"in" | "out">("in");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [occurredAt, setOccurredAt] = useState(nowForInput());
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setCurrency("NPR");
    setDirection("in");
    setAmount("");
    setReason("");
    setNotes("");
    setOccurredAt(nowForInput());
  };

  const submit = async () => {
    if (!amount.trim()) {
      toast.error("Enter the adjustment amount");
      return;
    }
    if (reason.trim().length < 2) {
      toast.error("Enter a reason for this adjustment");
      return;
    }
    setSaving(true);
    try {
      const result = await addCashMovementAction({
        currency,
        direction,
        amount: amount.trim(),
        reason: reason.trim(),
        notes: notes.trim(),
        occurredAt: localInputToIso(occurredAt),
      });
      if (!result.ok) {
        toast.error("Could not record the adjustment", result.error);
        return;
      }
      toast.success("Cash adjustment recorded", `${direction === "in" ? "Added" : "Removed"} ${currency}.`);
      setOpen(false);
      reset();
      router.refresh();
    } catch {
      toast.error("Network error", "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus size={15} /> Cash adjustment
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Record cash adjustment"
        description="Add or withdraw cash outside of customer exchanges. Every adjustment is logged with its reason."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button size="sm" onClick={submit} loading={saving}>
              Record adjustment
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Currency" htmlFor="cash-currency">
              <Select
                id="cash-currency"
                value={currency}
                onChange={(event) => setCurrency(event.target.value)}
              >
                {CURRENCY_CATALOG.map((info) => (
                  <option key={info.code} value={info.code}>
                    {info.code} — {info.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Direction" htmlFor="cash-direction">
              <Select
                id="cash-direction"
                value={direction}
                onChange={(event) => setDirection(event.target.value as "in" | "out")}
              >
                <option value="in">Cash added (in)</option>
                <option value="out">Cash withdrawn (out)</option>
              </Select>
            </Field>
          </div>
          <Field label="Amount" htmlFor="cash-amount">
            <Input
              id="cash-amount"
              value={amount}
              inputMode="decimal"
              placeholder="0.00"
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>
          <Field label="Reason" htmlFor="cash-reason" hint="e.g. Bank deposit, opening float top-up">
            <Input
              id="cash-reason"
              value={reason}
              maxLength={120}
              placeholder="Why is cash moving?"
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <Field label="Date and time" htmlFor="cash-date">
            <Input
              id="cash-date"
              type="datetime-local"
              value={occurredAt}
              onChange={(event) => setOccurredAt(event.target.value)}
            />
          </Field>
          <Field label="Notes" htmlFor="cash-notes" hint="Optional">
            <Textarea
              id="cash-notes"
              value={notes}
              maxLength={500}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
        </div>
      </Modal>
    </>
  );
}
