"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { deleteCustomerAction } from "@/app/actions/customers";

export function DeleteCustomerButton({
  customerId,
  customerName,
  redirectTo,
  label = "Delete",
  size = "sm",
}: {
  customerId: string;
  customerName: string;
  redirectTo?: string;
  label?: string;
  size?: "sm" | "md";
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const confirm = async () => {
    setLoading(true);
    try {
      const result = await deleteCustomerAction(customerId);
      if (!result.ok) {
        toast.error("Could not delete", result.error);
        return;
      }
      toast.success("Customer deleted", "Transaction history was preserved.");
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
        variant="ghost"
        onClick={() => setOpen(true)}
        className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
      >
        <Trash2 size={15} /> {label}
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={confirm}
        loading={loading}
        title={`Delete ${customerName || "this customer"}?`}
        description="The customer record is removed, but every past transaction keeps its customer name and phone snapshot. This cannot be undone."
        confirmLabel="Delete customer"
      />
    </>
  );
}
