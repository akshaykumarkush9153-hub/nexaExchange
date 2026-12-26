import Link from "next/link";
import type { Metadata } from "next";
import { Search, Users } from "lucide-react";
import {
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  StatCard,
} from "@/components/ui/primitives";
import { CustomerDialog } from "@/components/customers/customer-dialog";
import { DeleteCustomerButton } from "@/components/customers/delete-customer-button";
import { requireUserWithSettings } from "@/lib/services/auth";
import { listCustomers } from "@/lib/services/customers";
import { formatDate, formatInr, formatNpr } from "@/lib/format";

export const metadata: Metadata = { title: "Customers" };

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { user, settings } = await requireUserWithSettings();
  const { q } = await searchParams;
  const search = q?.trim() ?? "";
  const customers = await listCustomers(user.id, search);
  const precision = settings.currency_precision;

  const activeCount = customers.filter((customer) => customer.tx_count > 0).length;
  const totalNpr = customers.reduce((sum, customer) => sum + customer.npr_total, 0);
  const totalCommission = customers.reduce((sum, customer) => sum + customer.commission_total, 0);

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Customers"
        title="Customer directory"
        description="Registered customers, their exchange totals and commission history. Registration is optional for walk-in exchanges."
        actions={<CustomerDialog mode="create" />}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Customers" value={customers.length} hint="Matching directory" />
        <StatCard label="Active customers" value={activeCount} hint="With completed exchanges" />
        <StatCard label="NPR exchanged" value={formatNpr(totalNpr, precision)} hint="Completed transactions" compact />
        <StatCard label="Commission generated" value={formatInr(totalCommission, precision)} variant="brand" compact />
      </div>

      <Card className="p-3.5">
        <form method="get" action="/customers" className="flex gap-2">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-mute" />
            <Input
              name="q"
              defaultValue={search}
              placeholder="Search by name or mobile number"
              className="pl-9"
              aria-label="Search customers"
            />
          </div>
          <Button type="submit" variant="dark">
            Search
          </Button>
          {search ? (
            <Link href="/customers">
              <Button type="button" variant="ghost">
                Clear
              </Button>
            </Link>
          ) : null}
        </form>
      </Card>

      <Card className="overflow-hidden">
        {customers.length === 0 ? (
          <EmptyState
            icon={<Users size={19} />}
            title={search ? "No customers match your search" : "No customers yet"}
            description={
              search
                ? "Try a different name or phone number."
                : "Add regular customers to track their total exchanges and commission history."
            }
            action={<CustomerDialog mode="create" triggerSize="sm" triggerLabel="Add your first customer" />}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th className="cell-right">Exchanges</th>
                  <th className="cell-right">NPR exchanged</th>
                  <th className="cell-right hidden md:table-cell">INR received</th>
                  <th className="cell-right hidden lg:table-cell">Commission</th>
                  <th className="hidden sm:table-cell">Last exchange</th>
                  <th className="cell-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((customer) => (
                  <tr key={customer.id}>
                    <td>
                      <Link href={`/customers/${customer.id}`} className="block">
                        <span className="block text-sm font-bold text-ink hover:text-brand-dark">
                          {customer.name}
                        </span>
                        <span className="block text-[0.7rem] text-ink-mute">
                          {customer.phone || "No phone · registered " + formatDate(customer.created_at)}
                        </span>
                      </Link>
                    </td>
                    <td className="cell-right nums text-sm text-ink-soft">{customer.tx_count}</td>
                    <td className="cell-right nums text-sm text-ink-soft">
                      {formatNpr(customer.npr_total, precision)}
                    </td>
                    <td className="cell-right nums hidden text-sm text-ink-soft md:table-cell">
                      {formatInr(customer.inr_paid_total, precision)}
                    </td>
                    <td className="cell-right nums hidden text-sm font-semibold text-ink lg:table-cell">
                      {formatInr(customer.commission_total, precision)}
                    </td>
                    <td className="hidden text-xs text-ink-mute sm:table-cell">
                      {customer.last_txn_at ? formatDate(customer.last_txn_at) : "—"}
                    </td>
                    <td>
                      <div className="flex items-center justify-end gap-1">
                        <Link href={`/customers/${customer.id}`}>
                          <Button size="sm" variant="ghost">
                            View
                          </Button>
                        </Link>
                        <CustomerDialog
                          mode="edit"
                          customer={{
                            id: customer.id,
                            name: customer.name,
                            phone: customer.phone,
                            address: customer.address,
                            notes: customer.notes,
                          }}
                          triggerLabel=""
                          triggerVariant="ghost"
                          triggerSize="sm"
                        />
                        <DeleteCustomerButton
                          customerId={customer.id}
                          customerName={customer.name}
                          label=""
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
