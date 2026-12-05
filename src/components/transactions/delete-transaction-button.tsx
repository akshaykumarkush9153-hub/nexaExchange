"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { deleteTransactionAction } from "@/app/actions/transactions";

export function DeleteTransactionButton({
  transactionId,
  redirectTo,
  size = "sm",
  variant = "ghost",
  label = "Delete",
}: {
  transactionId: string;
  redirectTo?: string;
  size?: "sm" | "md" | "lg";
  variant?: "ghost" | "outline" | "danger";
  label?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const confirm = async () => {
    setLoading(true);
    try {
      const result = await deleteTransactionAction(transactionId);
      if (!result.ok) {
        toast.error("Could not delete", result.error);
        return;
      }
      toast.success("Transaction deleted", "Reports and cash balances were updated.");
      setOpen(false);
      if (redirectTo) router.push(redirectTo);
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
        size={size}
        variant={variant}
        onClick={() => setOpen(true)}
        className={variant === "ghost" ? "text-rose-600 hover:bg-rose-50 hover:text-rose-700" : undefined}
      >
        <Trash2 size={15} /> {label}
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={confirm}
        loading={loading}
        title="Delete this transaction?"
        description="The transaction and its cash movements are removed from reports. An audit entry with the original values is kept. This cannot be undone."
        confirmLabel="Delete transaction"
      />
    </>
  );
}
