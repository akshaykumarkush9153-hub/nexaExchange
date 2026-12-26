"use server";

import { actionFailure, type ActionResult } from "@/lib/action-result";
import { requireUser } from "@/lib/services/auth";
import {
  createCustomer,
  deleteCustomer,
  updateCustomer,
  type CustomerInput,
} from "@/lib/services/customers";
import { customerInputSchema } from "@/lib/validation";

export async function createCustomerAction(input: CustomerInput): Promise<
  ActionResult<{ id: string; name: string; phone: string }>
> {
  try {
    const user = await requireUser();
    const data = customerInputSchema.parse(input);
    const created = await createCustomer(user.id, data);
    return {
      ok: true,
      message: "Customer added.",
      data: { id: created.id, name: created.name, phone: created.phone },
    };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function updateCustomerAction(
  customerId: string,
  input: CustomerInput
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const data = customerInputSchema.parse(input);
    await updateCustomer(user.id, customerId, data);
    return { ok: true, message: "Customer updated." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function deleteCustomerAction(customerId: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await deleteCustomer(user.id, customerId);
    return { ok: true, message: "Customer deleted. Historical transactions were kept." };
  } catch (error) {
    return actionFailure(error);
  }
}
