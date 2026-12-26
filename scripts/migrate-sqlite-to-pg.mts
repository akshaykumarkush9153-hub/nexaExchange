import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { ensureSchema, getPool } from "../src/lib/db.ts";

const schemaOnly = process.argv.includes("--schema-only");
const sqlitePath = process.env.NEXA_SQLITE_PATH ?? path.resolve("data/nexaexchange.db");

await ensureSchema();
console.log("Schema ready.");
if (schemaOnly) {
  await getPool().end();
  process.exit(0);
}

const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
const pool = getPool();

const TABLES = [
  "users",
  "business_settings",
  "customers",
  "transactions",
  "cash_movements",
  "expenses",
  "audit_logs",
] as const;

for (const table of TABLES) {
  const pgColumns = (
    await pool.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`,
      [table]
    )
  ).rows.map((row) => row.column_name);
  const columns = pgColumns;
  const rows = sqlite.prepare(`SELECT * FROM ${table}`).all();
  const placeholders = columns.map((_, index) => `$${index + 1}`).join(", ");
  const insert = `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;
  const keyIndex = columns.indexOf("user_id");
  const nonKey = columns.filter((column) => column !== "user_id");
  const update = `UPDATE ${table} SET ${nonKey
    .map((column, index) => `${column} = $${index + 1}`)
    .join(", ")} WHERE user_id = $${nonKey.length + 1}`;

  let inserted = 0;
  const rateIdx = columns.indexOf("rate");
  const customerRateIdx = columns.indexOf("customer_rate");
  const nprIdx = columns.indexOf("npr_minor");
  const payableIdx = columns.indexOf("final_payable_minor");
  for (const row of rows) {
    const values = columns.map((column) => row[column] ?? null);
    if (table === "business_settings") {
      const defaultRateIdx = columns.indexOf("default_rate");
      const customerRateDefaultIdx = columns.indexOf("default_customer_rate");
      const rawRate = Number(values[defaultRateIdx]);
      if (Number.isFinite(rawRate) && rawRate > 0 && rawRate < 1) {
        const factor = 1 - Number(row.default_commission_pct ?? 0) / 100;
        values[defaultRateIdx] = (1 / rawRate).toFixed(6);
        values[customerRateDefaultIdx] =
          factor > 0 ? (1 / (rawRate * factor)).toFixed(6) : "1.615";
      }
    }
    if (table === "transactions") {
      const rawRate = Number(values[rateIdx]);
      if (!Number.isFinite(rawRate) || rawRate <= 0) {
        values[rateIdx] = "1.6";
      } else if (rawRate < 1) {
        values[rateIdx] = (1 / rawRate).toFixed(6);
      }
      const customerRate = Number(values[customerRateIdx]);
      if (!Number.isFinite(customerRate) || customerRate <= 0) {
        const npr = Number(values[nprIdx]);
        const payable = Number(values[payableIdx]);
        values[customerRateIdx] =
          npr > 0 && payable > 0 ? (npr / payable).toFixed(6) : values[rateIdx];
      }
    }
    const result = await pool.query(insert, values);
    inserted += result.rowCount ?? 0;
    if (result.rowCount === 0 && keyIndex >= 0 && table === "business_settings") {
      await pool.query(update, [...nonKey.map((column) => values[columns.indexOf(column)]), values[keyIndex]]);
    }
  }
  const total = Number(
    (await pool.query<{ count: number }>(`SELECT COUNT(*)::int AS count FROM ${table}`)).rows[0].count
  );
  console.log(`${table}: ${rows.length} in SQLite, ${inserted} inserted, ${total} now in Postgres.`);
}

sqlite.close();
await pool.end();
console.log("Migration complete.");
