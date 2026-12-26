"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Pencil } from "lucide-react";
import { Button, Field, Input, Textarea } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { createCustomerAction, updateCustomerAction } from "@/app/actions/customers";

export interface CustomerDialogCustomer {
  id: string;
  name: string;
  phone: string;
  notes: string;
  address?: string;
}

export function CustomerDialog({
  mode,
  customer,
  triggerLabel,
  triggerVariant = "primary",
  triggerSize = "md",
}: {
  mode: "create" | "edit";
  customer?: CustomerDialogCustomer;
  triggerLabel?: string;
  triggerVariant?: "primary" | "outline" | "ghost" | "secondary";
  triggerSize?: "sm" | "md";
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(customer?.name ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  const [address, setAddress] = useState(customer?.address ?? "");
  const [notes, setNotes] = useState(customer?.notes ?? "");
  const [saving, setSaving] = useState(false);

  const openDialog = () => {
    setName(customer?.name ?? "");
    setPhone(customer?.phone ?? "");
    setAddress(customer?.address ?? "");
    setNotes(customer?.notes ?? "");
    setOpen(true);
  };

  const submit = async () => {
    if (name.trim().length < 2) {
      toast.error("Enter the customer name");
      return;
    }
    setSaving(true);
    try {
      const input = { name: name.trim(), phone: phone.trim(), address: address.trim() || undefined, notes: notes.trim() };
      const result =
        mode === "create"
          ? await createCustomerAction(input)
          : await updateCustomerAction(customer!.id, input);
      if (!result.ok) {
        toast.error(mode === "create" ? "Could not add the customer" : "Could not update the customer", result.error);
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
      <Button size={triggerSize} variant={triggerVariant} onClick={openDialog}>
        {mode === "create" ? <Plus size={15} /> : <Pencil size={14} />}
        {triggerLabel ?? (mode === "create" ? "Add customer" : "Edit")}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={mode === "create" ? "Add customer" : "Edit customer"}
        description={
          mode === "create"
            ? "Register a regular customer to link their exchange history."
            : "Update the customer's contact details. Past transactions keep their saved snapshots."
        }
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button size="sm" onClick={submit} loading={saving}>
              {mode === "create" ? "Add customer" : "Save changes"}
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <Field label="Full name" htmlFor="customer-name">
            <Input
              id="customer-name"
              value={name}
              maxLength={120}
              placeholder="e.g. Ram Bahadur Thapa"
              onChange={(event) => setName(event.target.value)}
              autoFocus
            />
          </Field>
          <Field label="Mobile number" htmlFor="customer-phone" hint="Optional">
            <Input
              id="customer-phone"
              value={phone}
              maxLength={40}
              inputMode="tel"
              placeholder="e.g. 98XXXXXXXX"
              onChange={(event) => setPhone(event.target.value)}
            />
          </Field>
          <Field label="Address" htmlFor="customer-address" hint="Optional">
            <Input
              id="customer-address"
              value={address}
              maxLength={240}
              placeholder="e.g. Bagbazar, Kathmandu"
              onChange={(event) => setAddress(event.target.value)}
            />
          </Field>
          <Field label="Notes" htmlFor="customer-notes" hint="Optional internal notes">
            <Textarea
              id="customer-notes"
              value={notes}
              maxLength={1000}
              placeholder="Preferences, usual amounts…"
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
        </div>
      </Modal>
    </>
  );
}
