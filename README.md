# NexaExchange

**Smarter Exchanges. Better Business.**

Nepal → India (NPR → INR) currency exchange calculator and business management platform. It handles daily exchange quoting, customer records, cash positions, batta (commission) and net-profit reporting, printable receipts, backups and installable PWA support.

Built with Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4 and a self-contained SQLite database (via Node's built-in `node:sqlite`). No external database, cloud service or API key is required.

---

## Demo account

The database seeds itself on first run with a fully populated demo business:

| Field | Value |
| --- | --- |
| Email | `demo@nexaexchange.app` |
| Password | `NexaDemo2026` |
| Recovery phrase | `NEXA-DEMO-2026` |
| Business | Himalayan Exchange |

Seed data: 12 customers, 416 exchanges (2024–2026, ~159 completed in 2026), 152 expenses, 844 cash movements and matching audit history. Settings → Data backup → **Remove demo data** deletes every record flagged `is_demo` while keeping your own entries.

---

## Feature summary

- **Authentication** — email/password sign-in, registration, forgot-password via recovery phrase, change password, profile name, 7-day JWT session cookie, protected routes, single-owner account with strict per-user data isolation.
- **Dashboard** — today/month/lifetime cards (NPR received, gross INR, commission, INR paid, month & previous-month profit, lifetime profit, NPR/INR cash), date presets/custom range, five charts, recent transactions.
- **Calculator / exchange entry** — optional customer, NPR amount, market rate (NPR per INR), customer rate (market rate + batta), datetime, payment method, actual INR paid, status and notes; live decimal-safe calculation, remembered last rates, configurable rounding and precision, validation, one-click save, receipt.
  - `Gross INR = NPR ÷ market rate` — the true value of the NPR received.
  - `Customer receives = NPR ÷ customer rate` — the quoted rate includes the batta.
  - `Batta / commission = Gross INR − customer receives`.
  - Example: 1,000 NPR at 1.6 market / 1.615 customer → ₹625 actual, ₹619.20 paid to the customer, ₹5.80 batta. For 100,000 NPR: ₹62,500 / ₹61,919.50 / ₹580.50.
- **Transactions** — search by ID/receipt/customer/phone, status filter, sorting, pagination, edit (recalculates and re-syncs cash), duplicate protection (`client_ref`), audit diffs, delete with confirmation. Pending and cancelled records never affect profit or cash.
- **Customers** — CRUD, optional registration for walk-in exchanges, per-customer exchange counts, NPR/INR/commission totals and full history.
- **Monthly profit** — Jan–Dec breakdown for any year, previous-year comparison, daily and weekly detail, net profit = batta (commission) − expenses.
- **Cash management** — separate NPR and INR accounts: opening balance + cash in − cash out, automatic movements from completed exchanges, manual adjustments with reason, full history and pagination.
- **Expenses** — categories, NPR or INR currency, INR-equivalent reporting at the default market rate, category breakdown.
- **Receipts** — branded receipt page with business logo/contact/address, unique receipt number, PDF download, print and WhatsApp share.
- **Reports** — 10 reports (daily, weekly, monthly, yearly, customer, commission, expense, NPR cash, INR cash, business profit) with custom range and export to PDF, Excel or CSV.
- **Settings** — business profile + logo upload, exchange defaults, opening balances, default payment method, profile, password, recovery phrase, JSON/SQLite backup, restore with confirmation, demo-data removal, audit log.
- **PWA** — web manifest, maskable icons, installable on Android/desktop, offline fallback page and static-asset caching. Authenticated pages and API responses are never cached.

---

## Getting started

Requirements: **Node.js 22.5+** (Node 24 recommended; `node:sqlite` powers the database) and npm.

```bash
npm install
npm run dev
```

Open http://localhost:3000 and sign in with the demo account (or create a new account).

The database file is created automatically at `data/nexaexchange.db` (WAL mode). `data/` is git-ignored.

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server (Turbopack) |
| `npm run build` | Production build |
| `npm start` | Run the production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript (`tsc --noEmit`) |
| `npm test` | Vitest unit tests (finance engine, period bucketing) |
| `npm run icons` | Regenerate PWA icons from the inline SVG logo |
| `npm run test:e2e` | Playwright smoke test against `http://localhost:3000` (dev server must be running) |

The E2E script (`scripts/e2e-check.mjs`) uses the locally installed Google Chrome (`channel: "chrome"`). Screenshots are written to `.test-artifacts/` (git-ignored).

### Environment variables

| Variable | Default | Notes |
| --- | --- | --- |
| `NEXA_DB_PATH` | `data/nexaexchange.db` | Absolute or relative SQLite file path |
| `AUTH_SECRET` | generated `data/.auth-secret` | JWT signing secret, use 32+ random characters in production |
| `NEXA_DISABLE_SEED` | unset | Set to `1` in production to prevent creation of the public demo account |
| `PORT` | `3000` | Used by `next start` |

---

## Data model

All money is stored as integer minor units (paisa), rates as text to preserve precision. Exchange rates are **NPR per INR** (e.g. 1.6). Currency conversion uses `decimal.js` (40-digit precision) with a configurable rounding mode (`half-up`, `down`, `up`).

| Table | Key columns | Purpose |
| --- | --- | --- |
| `users` | `id`, `email` (unique), `password_hash`, `name`, `recovery_hash`, `is_demo` | Owner accounts |
| `business_settings` | `user_id` PK, `business_name`, contact/address, `logo_data_url`, `receipt_footer`, `default_rate`, `default_customer_rate`, `currency_precision`, `rounding_mode`, `opening_npr_minor`, `opening_inr_minor`, `default_payment_method` | Business profile and defaults |
| `customers` | `id`, `user_id`, `name`, `phone`, `notes`, `is_demo` | Customer directory |
| `transactions` | `id`, `user_id`, `client_ref`, customer snapshot, `occurred_at`, `day_key`, `month_key`, `npr_minor`, `rate`, `gross_inr_minor`, `customer_rate`, `commission_inr_minor`, `final_payable_minor`, `actual_paid_minor`, `payment_method`, `notes`, `status`, `receipt_no`, `is_demo` | Exchange records (`UNIQUE(user_id, client_ref)`, `UNIQUE(user_id, receipt_no)`) |
| `cash_movements` | `id`, `user_id`, `currency`, `direction`, `amount_minor`, `source` (`transaction`/`manual`), `transaction_id`, `reason`, `notes`, `day_key` | Physical cash ledger |
| `expenses` | `id`, `user_id`, `category`, `amount_minor`, `currency`, `occurred_at`, `day_key`, `month_key`, `description` | Operating costs |
| `audit_logs` | `id`, `user_id`, `entity_type`, `entity_id`, `action`, `details` (JSON), `created_at` | Important-change history |

`day_key` (`YYYY-MM-DD`) and `month_key` (`YYYY-MM`) are bucketed in **Asia/Kathmandu** so reports, receipts and filters stay stable regardless of server timezone. Market and customer rates are snapshots stored on each transaction; editing settings never rewrites past records.

Completed exchanges generate two cash movements (NPR in, INR out). Editing or deleting a transaction rewrites/removes its linked cash movements inside the same SQLite transaction, so cash reports always reconcile with the transaction ledger.

---

## Security

- All queries are parameterized and scoped by `user_id`; one owner cannot read another owner's financial data.
- Passwords are hashed with bcrypt (12 rounds); recovery phrases with bcrypt (10 rounds).
- Sessions are signed HS256 JWTs in an `httpOnly`, `sameSite=lax` cookie. In `NODE_ENV=production` the cookie is `secure`, so serve the app over HTTPS.
- Middleware redirects unauthenticated visitors to `/login`; server actions re-check the session before every mutation.
- Login attempts are rate-limited in-process (6 attempts / 10 minutes per email).
- Backups and restore are scoped to the signed-in owner. Restore requires typing `RESTORE` and replaces that owner's data only.

---

## Deployment

NexaExchange expects a long-running Node.js process with a persistent disk (SQLite is a local file — serverless/ephemeral filesystems such as Vercel are not suitable).

1. Build on the server or CI:
   ```bash
   npm ci
   npm run build
   ```
2. Start with a persistent data directory and a secret:
   ```bash
   AUTH_SECRET="<32+ random characters>" \
   NEXA_DB_PATH="/var/lib/nexaexchange/nexaexchange.db" \
   NEXA_DISABLE_SEED=1 \
   PORT=3000 npm start
   ```
3. Put an HTTPS reverse proxy (Nginx, Caddy, IIS ARR) in front of `localhost:3000`. Secure cookies require HTTPS in production.
4. Back up `NEXA_DB_PATH` plus the `-wal`/`-shm` files, or use **Settings → Data backup** (JSON or `VACUUM INTO` SQLite snapshot).
5. To install the PWA, open the site over HTTPS and use “Install app” / “Add to Home screen”.

**Demo seeding in production:** set `NEXA_DISABLE_SEED=1` so the public demo account (`demo@nexaexchange.app` / `NexaDemo2026`) is never created on a public deployment. With seeding disabled the database starts empty and the first owner registers through **/register**. Leave the variable unset for local demo use.

### Docker

A multi-stage `Dockerfile` is included:

```bash
docker build -t nexaexchange .
docker run -d -p 3000:3000 \
  -v nexaexchange-data:/data \
  -e AUTH_SECRET="<32+ random characters>" \
  -e NEXA_DISABLE_SEED=1 \
  --name nexaexchange nexaexchange
```

The image uses Node 24 on Alpine, builds with Turbopack and stores the SQLite database in the `/data` volume. `NEXA_DB_PATH` defaults to `/data/nexaexchange.db` inside the container.

### Free Oracle Cloud deployment

`compose.yaml` runs the app and Caddy together. Caddy obtains and renews a free HTTPS certificate; `./data` keeps the SQLite database on the VM's persistent boot volume. Oracle's Always Free compute tier can run this continuously, but account signup requires Oracle's identity/card verification.

1. Create an Always Free Ubuntu VM with a public IP. Allow inbound TCP ports `80` and `443` in the OCI network security rules.
2. Point a DNS `A` record at the VM's public IP. A free DuckDNS subdomain is sufficient.
3. Connect to the VM by SSH.
4. Clone and run the bootstrap script:
   ```bash
   sudo apt-get update
   sudo apt-get install -y git
   git clone https://github.com/akshaykumarkush9153-hub/nexaExchange.git /tmp/nexaexchange-setup
   sudo bash /tmp/nexaexchange-setup/scripts/oracle-setup.sh your-subdomain.duckdns.org
   ```

The script installs Docker and Compose, configures the firewall, generates `AUTH_SECRET`, starts the containers, and schedules a daily SQLite backup at 02:00. Backups stay in `data/backups` for 30 days; copy them off the server to protect against disk failure.

Open `https://your-subdomain.duckdns.org`, register the owner account and install the PWA. The demo account is not seeded on a new production database.

For upgrades, run `git -C /opt/nexaexchange pull --ff-only` and then `sudo docker compose -f /opt/nexaexchange/compose.yaml up -d --build`.

### Paid alternative: Render blueprint

`render.yaml` is also included for Render, but its **Starter** plan is paid because persistent disks are not available on Render's free tier. Do not use that blueprint for a free deployment.

---

## Project structure

```
src/
  app/
    (app)/            dashboard, exchange, transactions, customers, profit,
                      cash, expenses, reports, settings (protected shell)
    actions/          server actions (auth, transactions, customers, cash,
                      expenses, settings)
    api/backup/[kind] JSON and SQLite backup downloads
    login|register|forgot-password
  components/
    app/              app shell, navigation, service-worker registration
    auth/ brand/ cash/ customers/ expenses/ receipts/ settings/
    transactions/     exchange calculator form, delete controls
    ui/               primitives, modal/confirm, toasts, charts, date filter,
                      export buttons
  lib/
    db.ts             schema, singleton connection, transactions
    seed.ts           demo business generator
    finance.ts        decimal-safe exchange math
    money.ts          amount/rate/percent parsers, rounding
    dates.ts          Asia/Kathmandu day/month keys, presets
    services/         auth, settings, transactions, customers, cash,
                      expenses, queries (dashboard/profit), reports, backup, audit
    validation.ts     Zod schemas
public/               manifest, service worker, offline page, icons
scripts/              PWA icon generator, Playwright smoke test
```

---

## Testing results

Verified on Windows with Node 24.22.1, Chrome via Playwright 1.65.1.

| Check | Result |
| --- | --- |
| `npm run typecheck` | Pass, 0 errors |
| `npm run lint` | Pass, 0 warnings |
| `npm test` | 17/17 tests pass (batta math incl. 1,000 NPR @ 1.6 / 1.615 → ₹619.20 + ₹5.80 batta and 100,000 → ₹61,919.50; rounding modes; period bucketing; profit reconciliation) |
| `npm run build` | Production build succeeds; 17 pages generated |
| E2E routes | `/dashboard`, `/exchange`, `/transactions`, `/customers`, `/profit`, `/cash`, `/expenses`, `/reports`, `/settings` all load with no console errors |
| E2E workflow | Demo login → calculate ₹61,919.50 (100,000 NPR @ 1.6 / 1.615) → save exchange → receipt page → detail page → delete → 404 confirmed; cash movements reverted |
| E2E reports | All 10 report types render tables for the selected range |
| E2E dialogs | Expense, cash-adjustment and customer dialogs open/close correctly |
| E2E settings | Business/exchange/financial/account forms render; both backup links respond |
| E2E mobile | 390×844 dashboard and calculator render without layout breakage |
| PWA | `/manifest.webmanifest`, `/sw.js` and `/icons/icon-192.png` return 200; installable over HTTPS |
| Security spot-check | Unauthenticated routes redirect to `/login`; data queries scoped by `user_id` |

---

## Notes and limitations

- One owner per account; there is no multi-staff role system.
- WhatsApp sharing opens `wa.me` with a pre-filled receipt summary (no Meta API integration).
- Exchange rates are entered manually; no live rate feed is included.
- The in-process login rate limiter resets on restart and is per-instance.
- Receipt PDF is generated client-side with jsPDF; report exports use jsPDF, SheetJS and CSV.
