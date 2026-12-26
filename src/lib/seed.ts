import type { Db } from "./db";
import bcrypt from "bcryptjs";
import Decimal from "decimal.js";
import {
  DEFAULT_CURRENCY_PRECISION,
  DEMO_EMAIL,
  DEMO_PASSWORD,
  DEMO_RECOVERY_PHRASE,
  type TransactionStatus,
} from "./constants";
import { computeExchange } from "./finance";
import { dateKeyOf, localInputToIso, todayKey } from "./dates";

const DEMO_USER_ID = "usr_demo_owner";

const CUSTOMER_SEED = [
  { name: "Sita Sharma", phone: "9841 205 781", notes: "Regular weekly exchange customer." },
  { name: "Ramesh Gurung", phone: "9856 118 402", notes: "" },
  { name: "Anita Shrestha", phone: "9803 774 265", notes: "Prefers new INR notes." },
  { name: "Bikash Thapa", phone: "9860 432 918", notes: "" },
  { name: "Prakash Adhikari", phone: "9847 662 190", notes: "Business account." },
  { name: "Maya Tamang", phone: "9819 507 334", notes: "" },
  { name: "Dipesh Karki", phone: "9868 240 115", notes: "Travels to Delhi monthly." },
  { name: "Sunita Rai", phone: "9843 915 726", notes: "" },
  { name: "Hari Bahadur KC", phone: "9852 803 649", notes: "Large denominations." },
  { name: "Pooja Bhattarai", phone: "9808 361 552", notes: "" },
  { name: "Nabin Maharjan", phone: "9864 118 937", notes: "" },
  { name: "Sarita Pandey", phone: "9840 726 481", notes: "Referral from Sita Sharma." },
];

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function seedDemoData(db: Db): Promise<void> {
  const rnd = mulberry32(0x4e455841);
  const randInt = (min: number, max: number) => min + Math.floor(rnd() * (max - min + 1));
  const pick = <T>(items: readonly T[]): T => items[Math.floor(rnd() * items.length)];
  const pad4 = (n: number) => String(n).padStart(4, "0");
  const pad2 = (n: number) => String(n).padStart(2, "0");

  const now = new Date();
  const nowIso = now.toISOString();
  const today = todayKey(now);
  const [todayYear, todayMonth, todayDay] = today.split("-").map(Number);
  const monthIndexNow = todayYear * 12 + (todayMonth - 1);

  const battaChoices = ["0.01", "0.0125", "0.015", "0.015", "0.02", "0.02", "0.025"] as const;

  try {
    const insertUser = db.prepare(
      `INSERT INTO users (id, email, password_hash, name, recovery_hash, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
    );
    await insertUser.run(
      DEMO_USER_ID,
      DEMO_EMAIL,
      bcrypt.hashSync(DEMO_PASSWORD, 10),
      "Demo Owner",
      bcrypt.hashSync(DEMO_RECOVERY_PHRASE, 10),
      nowIso,
      nowIso
    );

    const settingsInsert = db.prepare(
      `INSERT INTO business_settings (
        user_id, business_name, contact_number, address, logo_data_url, receipt_footer,
        default_rate, default_customer_rate, currency_precision, rounding_mode,
        opening_npr_minor, opening_inr_minor, default_payment_method, created_at, updated_at
      ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    await settingsInsert.run(
      DEMO_USER_ID,
      "Himalayan Exchange",
      "+977 1-4412345",
      "Durbar Marg, Kathmandu 44600, Nepal",
      "Thank you for choosing Himalayan Exchange. Please verify all amounts before leaving the counter.",
      "1.6",
      "1.615",
      DEFAULT_CURRENCY_PRECISION,
      "half-up",
      500_000_000,
      300_000_000,
      "Cash",
      nowIso,
      nowIso
    );

    const insertCustomer = db.prepare(
      `INSERT INTO customers (id, user_id, name, phone, notes, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
    );
    const customers: Array<{ id: string; name: string; phone: string; notes: string }> = [];
    for (const [index, customer] of CUSTOMER_SEED.entries()) {
      const id = `cus_demo_${pad2(index + 1)}`;
      const createdAt = new Date(now.getTime() - (400 - index * 12) * 86_400_000).toISOString();
      await insertCustomer.run(id, DEMO_USER_ID, customer.name, customer.phone, customer.notes, createdAt, createdAt);
      customers.push({ id, ...customer });
    }

    const insertTxn = db.prepare(
      `INSERT INTO transactions (
        id, user_id, client_ref, customer_id, customer_name, customer_phone,
        occurred_at, day_key, month_key, npr_minor, rate, gross_inr_minor, customer_rate,
        commission_inr_minor, final_payable_minor, actual_paid_minor, payment_method, notes,
        status, receipt_no, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    );
    const insertCash = db.prepare(
      `INSERT INTO cash_movements (
        id, user_id, currency, direction, amount_minor, source, transaction_id,
        reason, notes, occurred_at, day_key, is_demo, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    );

    const seqByDay = new Map<string, number>();
    const nprInByMonth = new Map<string, number>();
    const inrPaidByMonth = new Map<string, number>();
    let txnCounter = 0;

    for (let back = 25; back >= 0; back -= 1) {
      const absoluteMonth = monthIndexNow - back;
      const year = Math.floor(absoluteMonth / 12);
      const month = (absoluteMonth % 12) + 1;
      const monthKey = `${year}-${pad2(month)}`;
      const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
      const lastDay = back === 0 ? Math.max(todayDay, 1) : daysInMonth;
      const txnCount = 12 + randInt(0, 8);

      for (let i = 0; i < txnCount; i += 1) {
        const day = randInt(1, Math.min(lastDay, 28));
        const dayKey = `${monthKey}-${pad2(day)}`;
        let occurredAt = localInputToIso(`${dayKey}T${pad2(randInt(9, 19))}:${pad2(randInt(0, 59))}`);
        if (new Date(occurredAt).getTime() > now.getTime()) {
          occurredAt = new Date(now.getTime() - randInt(30, 240) * 60_000).toISOString();
        }
        const occurredKey = dateKeyOf(occurredAt);
        const occurredMonth = occurredKey.slice(0, 7);

        let status: TransactionStatus = "completed";
        const roll = rnd();
        if (back === 0) {
          if (roll < 0.16) status = "pending";
          else if (roll < 0.24) status = "cancelled";
        } else if (back === 1) {
          if (roll < 0.05) status = "pending";
          else if (roll < 0.09) status = "cancelled";
        } else if (roll < 0.04) {
          status = "cancelled";
        }

        const linkedCustomer = rnd() < 0.66 ? pick(customers) : null;
        const customerName = linkedCustomer ? linkedCustomer.name : rnd() < 0.5 ? "Walk-in customer" : "";
        const customerPhone = linkedCustomer ? linkedCustomer.phone : "";
        const nprRupees = randInt(50, 1200) * 500;
        const nprMinor = nprRupees * 100;
        const rate = Math.max(1.55, 1.6 - (25 - back) * 0.0008 + (rnd() - 0.5) * 0.01).toFixed(4);
        const customerRate = new Decimal(rate).add(pick(battaChoices)).toFixed(4);
        const result = computeExchange({ nprMinor, rate, customerRate, rounding: "half-up" });

        let actualPaid = result.payableInrMinor;
        const paidRoll = rnd();
        if (paidRoll < 0.14) actualPaid = Math.max(0, actualPaid - randInt(1, 9) * 10_000);
        else if (paidRoll < 0.22) actualPaid = actualPaid + randInt(1, 5) * 10_000;

        const seq = (seqByDay.get(occurredKey) ?? 0) + 1;
        seqByDay.set(occurredKey, seq);
        txnCounter += 1;
        const txnId = `TXN-${occurredKey.replaceAll("-", "")}-${pad4(seq)}`;
        const receiptNo = `NX-${occurredKey.replaceAll("-", "")}-${pad4(seq)}`;
        const paymentMethod = rnd() < 0.78 ? "Cash" : pick(["Bank Transfer", "eSewa", "Khalti"] as const);
        const notes =
          rnd() < 0.12
            ? pick([
                "Customer requested ₹500 notes.",
                "Regular weekly exchange.",
                "Large denomination notes requested.",
                "Sent via family member.",
              ])
            : "";

        await insertTxn.run(
          txnId,
          DEMO_USER_ID,
          `demo-${txnCounter}`,
          linkedCustomer?.id ?? null,
          customerName,
          customerPhone,
          occurredAt,
          occurredKey,
          occurredMonth,
          nprMinor,
          result.rate,
          result.grossInrMinor,
          result.customerRate,
          result.commissionInrMinor,
          result.payableInrMinor,
          actualPaid,
          paymentMethod,
          notes,
          status,
          receiptNo,
          nowIso,
          nowIso
        );

        if (status === "completed") {
          await insertCash.run(
            `cm_${txnId}_npr`,
            DEMO_USER_ID,
            "NPR",
            "in",
            nprMinor,
            "transaction",
            txnId,
            "NPR received — exchange",
            "",
            occurredAt,
            occurredKey,
            nowIso
          );
          if (actualPaid > 0) {
            await insertCash.run(
              `cm_${txnId}_inr`,
              DEMO_USER_ID,
              "INR",
              "out",
              actualPaid,
              "transaction",
              txnId,
              "INR paid to customer",
              "",
              occurredAt,
              occurredKey,
              nowIso
            );
          }
          nprInByMonth.set(occurredMonth, (nprInByMonth.get(occurredMonth) ?? 0) + nprMinor);
          inrPaidByMonth.set(occurredMonth, (inrPaidByMonth.get(occurredMonth) ?? 0) + actualPaid);
        }
      }

      const settlementDay = back === 0 ? todayDay : daysInMonth;
      const settlementKey = `${monthKey}-${pad2(settlementDay)}`;
      let settlementAt = localInputToIso(`${settlementKey}T18:30`);
      if (new Date(settlementAt).getTime() > now.getTime()) settlementAt = nowIso;

      const nprReceived = nprInByMonth.get(monthKey) ?? 0;
      if (nprReceived > 0) {
        await insertCash.run(
          `cm_settle_npr_${monthKey}`,
          DEMO_USER_ID,
          "NPR",
          "out",
          nprReceived,
          "manual",
          null,
          "Monthly bank deposit — NPR",
          "NPR proceeds deposited to business account.",
          settlementAt,
          dateKeyOf(settlementAt),
          nowIso
        );
      }
      const inrPaid = inrPaidByMonth.get(monthKey) ?? 0;
      if (inrPaid > 0) {
        await insertCash.run(
          `cm_settle_inr_${monthKey}`,
          DEMO_USER_ID,
          "INR",
          "in",
          Math.round(inrPaid * 1.02),
          "manual",
          null,
          "INR stock replenishment",
          "INR inventory topped up from partner bank.",
          settlementAt,
          dateKeyOf(settlementAt),
          nowIso
        );
      }
    }

    const insertExpense = db.prepare(
      `INSERT INTO expenses (
        id, user_id, category, amount_minor, currency, occurred_at, day_key, month_key,
        description, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    );

    let expenseCounter = 0;
    const addExpense = async (
      monthKey: string,
      category: string,
      rupees: number,
      currency: "NPR" | "INR",
      day: number,
      description: string
    ) => {
      let dayKey = `${monthKey}-${pad2(day)}`;
      if (dayKey > today) dayKey = today;
      const occurredAt = localInputToIso(`${dayKey}T10:15`);
      expenseCounter += 1;
      await insertExpense.run(
        `exp_demo_${pad4(expenseCounter)}`,
        DEMO_USER_ID,
        category,
        rupees * 100,
        currency,
        occurredAt,
        dayKey,
        dayKey.slice(0, 7),
        description,
        nowIso,
        nowIso
      );
    };

    for (let back = 25; back >= 0; back -= 1) {
      const absoluteMonth = monthIndexNow - back;
      const year = Math.floor(absoluteMonth / 12);
      const month = (absoluteMonth % 12) + 1;
      const monthKey = `${year}-${pad2(month)}`;
      const label = new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en-US", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });
      await addExpense(monthKey, "Rent", 30_000, "NPR", 2, `Shop rent — ${label}`);
      await addExpense(monthKey, "Staff", 33_000 + randInt(0, 4) * 1000, "NPR", 5, "Counter staff salary");
      await addExpense(monthKey, "Utilities", 3_500 + randInt(0, 3) * 500, "NPR", 8, "Electricity and water");
      await addExpense(monthKey, "Internet", 2_500, "NPR", 10, "Internet and phone");
      await addExpense(monthKey, "Transport", 1_500 + randInt(0, 3) * 500, "INR", 12, "Cash courier and travel");
      if (back % 2 === 0) await addExpense(monthKey, "Office", 500 + randInt(0, 10) * 100, "INR", 18, "Stationery and printing");
      if (back % 3 === 0) await addExpense(monthKey, "Marketing", 2_000, "NPR", 22, "Local advertising");
    }

    const auditInsert = db.prepare(
      `INSERT INTO audit_logs (id, user_id, entity_type, entity_id, action, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    await auditInsert.run(
      `audit_seed_${Date.now().toString(36)}`,
      DEMO_USER_ID,
      "system",
      "demo-seed",
      "created",
      JSON.stringify({ message: "Demo business data seeded", transactions: txnCounter }),
      nowIso
    );

  } catch (error) {
    throw error;
  }
}
