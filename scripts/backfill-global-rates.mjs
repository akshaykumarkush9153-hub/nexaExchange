// One-off backfill: populate the generic multi-currency columns for legacy NPR→INR rows.
// Safe to re-run: only rows with NULL from_minor are touched.
import pg from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString, ssl: { rejectUnauthorized: false } });

try {
  const updated = await pool.query(
    `UPDATE transactions
     SET from_currency = COALESCE(NULLIF(from_currency, ''), 'NPR'),
         to_currency = COALESCE(NULLIF(to_currency, ''), 'INR'),
         from_minor = npr_minor,
         to_gross_minor = gross_inr_minor,
         to_actual_paid_minor = actual_paid_minor,
         commission_to_minor = commission_inr_minor,
         market_rate = rate,
         business_rate = customer_rate
     WHERE from_minor IS NULL`
  );
  const stats = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM transactions) AS transactions,
       (SELECT COUNT(*) FROM transactions WHERE from_minor IS NULL) AS missing_generic,
       (SELECT COUNT(*) FROM market_exchange_rates) AS market_rates,
       (SELECT COUNT(*) FROM custom_exchange_rates) AS custom_rates,
       (SELECT COUNT(*) FROM exchange_rate_history) AS rate_history`
  );
  console.log(`Backfilled ${updated.rowCount} transaction(s).`);
  console.log("Counts:", stats.rows[0]);
} finally {
  await pool.end();
}
