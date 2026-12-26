import type { Metadata } from "next";
import { RatesDashboard } from "@/components/rates/rates-dashboard";
import { requireUser } from "@/lib/services/auth";
import { getCalculatorContext, getRateOverview } from "@/lib/services/rates";

export const metadata: Metadata = { title: "Global exchange rates" };

export default async function RatesPage() {
  const user = await requireUser();
  const overview = await getRateOverview(user.id, { autoRefresh: true });
  const context = await getCalculatorContext(user.id);
  return <RatesDashboard overview={overview} context={context} />;
}
