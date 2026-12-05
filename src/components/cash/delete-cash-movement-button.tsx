"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { deleteCashMovementAction } from "@/app/actions/cash";

export function DeleteCashMovementButton({ movementId }: { movementId: string }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const confirm = async () => {
    setLoading(true);
    try {
      const result = await deleteCashMovementAction(movementId);
      if (!result.ok) {
        toast.error("Could not remove", result.error);
        return;
      }
      toast.success("Cash adjustment removed");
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
        aria-label="Delete cash adjustment"
        className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
      >
        <Trash2 size={14} />
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={confirm}
        loading={loading}
        title="Remove this cash adjustment?"
        description="Only manual adjustments can be removed. Balances are recalculated immediately and the removal is logged."
        confirmLabel="Remove adjustment"
      />
    </>
  );
}
