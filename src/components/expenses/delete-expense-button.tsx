"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { deleteExpenseAction } from "@/app/actions/expenses";

export function DeleteExpenseButton({ expenseId }: { expenseId: string }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const confirm = async () => {
    setLoading(true);
    try {
      const result = await deleteExpenseAction(expenseId);
      if (!result.ok) {
        toast.error("Could not delete", result.error);
        return;
      }
      toast.success("Expense deleted", "Profit reports were updated.");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("Network error", "Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => setOpen(true)}
        aria-label="Delete expense"
        className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
      >
        <Trash2 size={14} />
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={confirm}
        loading={loading}
        title="Delete this expense?"
        description="The expense is removed from profit reports and balances. The deletion is recorded in the audit log."
        confirmLabel="Delete expense"
      />
    </>
  );
}
