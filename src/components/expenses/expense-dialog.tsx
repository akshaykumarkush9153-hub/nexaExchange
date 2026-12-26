"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus } from "lucide-react";
import { Button, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { createExpenseAction, updateExpenseAction } from "@/app/actions/expenses";
import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from "@/lib/constants";
import { isoToLocalInput, localInputToIso, nowForInput } from "@/lib/dates";

export interface ExpenseDialogExpense {
  id: string;
  category: string;
  amountMinor: number;
  currency: "NPR" | "INR";
  paymentMethod?: string;
  occurredAt: string;
  description: string;
}

export function ExpenseDialog({
  mode,
  expense,
  triggerLabel,
  triggerVariant = "primary",
}: {
  mode: "create" | "edit";
  expense?: ExpenseDialogExpense;
  triggerLabel?: string;
  triggerVariant?: "primary" | "outline" | "ghost" | "secondary";
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState(expense?.category ?? "Rent");
  const [amount, setAmount] = useState(expense ? (expense.amountMinor / 100).toFixed(2) : "");
  const [currency, setCurrency] = useState<"NPR" | "INR">(expense?.currency ?? "NPR");
  const [paymentMethod, setPaymentMethod] = useState(expense?.paymentMethod ?? "Cash");
  const [occurredAt, setOccurredAt] = useState(
    expense ? isoToLocalInput(expense.occurredAt) : nowForInput()
  );
  const [description, setDescription] = useState(expense?.description ?? "");
  const [saving, setSaving] = useState(false);

  const openDialog = () => {
    setCategory(expense?.category ?? "Rent");
    setAmount(expense ? (expense.amountMinor / 100).toFixed(2) : "");
    setCurrency(expense?.currency ?? "NPR");
    setPaymentMethod(expense?.paymentMethod ?? "Cash");
    setOccurredAt(expense ? isoToLocalInput(expense.occurredAt) : nowForInput());
    setDescription(expense?.description ?? "");
    setOpen(true);
  };

  const submit = async () => {
    if (!amount.trim()) {
      toast.error("Enter the expense amount");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        category,
        amount: amount.trim(),
        currency,
        paymentMethod,
        occurredAt: localInputToIso(occurredAt),
        description: description.trim(),
      };
      const result =
        mode === "create"
          ? await createExpenseAction(payload)
          : await updateExpenseAction(expense!.id, payload);
      if (!result.ok) {
        toast.error(mode === "create" ? "Could not record the expense" : "Could not update the expense", result.error);
        return;
      }
      toast.success(result.message ?? "Saved");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("Network error", "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button variant={triggerVariant} onClick={openDialog}>
        {mode === "create" ? <Plus size={15} /> : <Pencil size={14} />}
        {triggerLabel ?? (mode === "create" ? "Add expense" : "Edit")}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={mode === "create" ? "Record an expense" : "Edit expense"}
        description="Expenses are deducted from commission earnings in profit reports."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button size="sm" onClick={submit} loading={saving}>
              {mode === "create" ? "Record expense" : "Save changes"}
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category" htmlFor="expense-category">
              <Select
                id="expense-category"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                {EXPENSE_CATEGORIES.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Currency" htmlFor="expense-currency">
              <Select
                id="expense-currency"
                value={currency}
                onChange={(event) => setCurrency(event.target.value as "NPR" | "INR")}
              >
                <option value="NPR">NPR</option>
                <option value="INR">INR</option>
              </Select>
            </Field>
          </div>
          <Field label="Payment method" htmlFor="expense-payment-method">
            <Select
              id="expense-payment-method"
              value={paymentMethod}
              onChange={(event) => setPaymentMethod(event.target.value)}
            >
              {PAYMENT_METHODS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Amount" htmlFor="expense-amount">
            <Input
              id="expense-amount"
              value={amount}
              inputMode="decimal"
              placeholder="0.00"
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>
          <Field label="Date and time" htmlFor="expense-date">
            <Input
              id="expense-date"
              type="datetime-local"
              value={occurredAt}
              onChange={(event) => setOccurredAt(event.target.value)}
            />
          </Field>
          <Field label="Description" htmlFor="expense-description" hint="Optional">
            <Textarea
              id="expense-description"
              value={description}
              maxLength={500}
              placeholder="e.g. Shop rent for November"
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
        </div>
      </Modal>
    </>
  );
}
