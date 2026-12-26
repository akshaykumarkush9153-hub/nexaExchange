# NexaExchange

**Smarter Exchanges. Better Business.**

A currency exchange calculator and business management app for money exchange shops (Nepal ↔ India and other currencies). It handles exchange quoting, customer records, cash, batta (commission), expenses, profit reports, receipts and daily closing.

**Live app:** https://nexaexchange.vercel.app

---

## Features

- **Exchange calculator** — any currency pair with live market rates, custom customer rate (batta) or percentage commission, and instant calculations.
- **Dashboard** — today, month and lifetime totals with charts and recent transactions.
- **Transactions** — search, filter, sort, edit, delete, printable receipt, PDF download and WhatsApp share.
- **Customers** — customer list with exchange history and totals.
- **Global rates** — live reference rates updated automatically, with rate history. Your saved business rates are never overwritten.
- **Monthly profit** — month-by-month profit (commission minus expenses).
- **Cash management** — separate cash accounts per currency with automatic transaction entries and manual adjustments.
- **Expenses** — track costs by category and currency.
- **Reports** — 10 report types with PDF, Excel and CSV export.
- **Daily closing** — end-of-day balance check and summary.
- **Notifications** — alerts for system activity.
- **Settings** — business profile, logo, default rates, opening balances, backup and restore.
- **PWA** — installable on Android and desktop.

---

## How the rate is calculated

**INR → NPR (Indian to Nepali):** the rate is *NPR per 1 INR*, so it multiplies.

- Gross NPR = INR amount × market rate
- Customer receives = INR amount × customer rate
- Batta (commission) = customer receives − gross NPR
- Example: 1,000 INR × 1.6 = **1,600 NPR**; with customer rate 1.614 → **1,614 NPR** (14 NPR batta)

**NPR → INR (Nepali to Indian):** the rate is *NPR per 1 INR*, so it divides.

- Gross INR = NPR amount ÷ market rate
- Customer receives = NPR amount ÷ customer rate
- Batta (commission) = gross INR − customer receives
- Example: 100,000 NPR ÷ 1.6 = **₹62,500**; with customer rate 1.615 → **₹61,919.50** paid (₹580.50 batta)

Rates are saved on every transaction, so changing defaults never changes old records.

---

## Demo account

| Field | Value |
| --- | --- |
| Email | `demo@nexaexchange.app` |
| Password | `NexaDemo2026` |

---

## Tech stack

- Next.js 15 (App Router), React 19, TypeScript
- Tailwind CSS v4
- PostgreSQL (Supabase) with `pg`
- Vercel hosting with a daily cron job
- Live rates from [ExchangeRate-API](https://open.er-api.com)
- decimal.js for accurate money math, jsPDF and SheetJS for exports

---

## Run locally

Requirements: Node.js 22.5+ and npm.

```bash
npm install
```

Create a `.env.local` file in the project root:

```env
DATABASE_URL=postgresql://user:password@host:5432/database
AUTH_SECRET=use_at_least_32_random_characters_here
```

Then set up the database and start the app:

```bash
npm run db:push     # create tables
npm run dev
```

Open http://localhost:3000.

If you have an old SQLite database, `npm run db:migrate` copies its data into Postgres.

### Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Postgres connection string |
| `AUTH_SECRET` | Yes in production | Session signing secret, 32+ characters |
| `NEXA_DB_POOL_MAX` | No | Max database connections (default 5) |
| `NEXA_SQLITE_PATH` | No | Old SQLite file path, only for `db:migrate` |

Do not commit `.env.local` — it is ignored by git.

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start development server |
| `npm run build` | Production build |
| `npm start` | Run production build |
| `npm test` | Run unit tests |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Check TypeScript |
| `npm run db:push` | Create database tables |
| `npm run db:migrate` | Copy old SQLite data into Postgres |
| `npm run test:e2e` | Browser smoke test (dev server must be running) |

---

## Deployment

The app runs on Vercel with a Postgres database (Supabase).

1. Push the repo to GitHub.
2. Import it in Vercel.
3. Add `DATABASE_URL` and `AUTH_SECRET` in Vercel project settings.
4. Run `npm run db:push` once against your database.
5. Deploy. `vercel.json` sets the Mumbai (`bom1`) region and a daily `/api/health` cron job.

---

## Notes

- One owner account per business; data is isolated per user.
- Market rates are live reference rates; the customer rate you enter is always what gets used.
- WhatsApp sharing opens a pre-filled message at `wa.me` (no Meta API).
- Receipt PDF is generated in the browser; report exports use PDF, Excel and CSV.
