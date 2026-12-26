import { chromium } from "playwright";
import fs from "node:fs";

const base = "http://localhost:3000";
const outDir = ".test-artifacts";
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
const page = await context.newPage();

const problems = [];
page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
page.on("console", (message) => {
  if (message.type() === "error") problems.push(`console: ${message.text()}`);
});

const results = [];
const shot = async (name, fullPage = true) => {
  await page.screenshot({ path: `${outDir}/${name}.png`, fullPage });
};

async function visit(path, name) {
  const response = await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
  const status = response?.status() ?? 0;
  const heading = (await page.locator("h1").first().textContent().catch(() => ""))?.trim() ?? "";
  results.push({ path, name, status, heading });
  await shot(name);
}

// Login
await page.goto(`${base}/login`, { waitUntil: "networkidle" });
await shot("00-login");
await page.fill("#login-email", "demo@nexaexchange.app");
await page.fill("#login-password", "NexaDemo2026");
await page.getByRole("button", { name: "Sign in" }).click();
await page.waitForURL("**/dashboard", { timeout: 20000 });
await page.waitForLoadState("networkidle");

const routes = [
  ["/dashboard", "01-dashboard"],
  ["/exchange", "02-exchange"],
  ["/transactions", "03-transactions"],
  ["/customers", "04-customers"],
  ["/closing", "29-closing"],
  ["/notifications", "30-notifications"],
  ["/rates", "23-rates"],
  ["/rates/history", "25-rate-history"],
  ["/profit", "05-profit"],
  ["/cash", "06-cash"],
  ["/expenses", "07-expenses"],
  ["/reports", "08-reports"],
  ["/settings", "09-settings"],
];

for (const [path, name] of routes) {
  await visit(path, name);
}

// Dashboard upgrade: today snapshot cards + new charts.
await page.goto(`${base}/dashboard`, { waitUntil: "networkidle" });
const dashboardBody = (await page.locator("body").innerText()).toLowerCase();
const dashboardChecks = [
  "today's expenses",
  "today's net profit",
  "pending transactions",
  "currency-wise exchange flow",
  "cash balance movement",
];
const dashboardMissing = dashboardChecks.filter((label) => !dashboardBody.includes(label));
results.push({
  path: "/dashboard (upgrade)",
  name: "31-dashboard-upgrade",
  status: dashboardMissing.length === 0 ? 200 : 500,
  heading: dashboardMissing.length === 0 ? "today cards + charts rendered" : `missing: ${dashboardMissing.join(", ")}`,
});
await shot("31-dashboard-upgrade");

// Daily closing page content.
await page.goto(`${base}/closing`, { waitUntil: "networkidle" });
const closingBody = await page.locator("body").innerText();
const closingOk =
  closingBody.includes("Cash reconciliation") &&
  closingBody.includes("Closing history") &&
  (closingBody.includes("Close business day") || closingBody.includes("is closed"));
results.push({
  path: "/closing (content)",
  name: "32-closing",
  status: closingOk ? 200 : 500,
  heading: closingOk ? "day summary + reconciliation rendered" : "closing content missing",
});

// Notifications page content.
await page.goto(`${base}/notifications`, { waitUntil: "networkidle" });
const notificationsBody = await page.locator("body").innerText();
const notificationsOk =
  notificationsBody.includes("Alerts & reminders") &&
  (notificationsBody.includes("Mark all read") || notificationsBody.includes("Refresh alerts"));
results.push({
  path: "/notifications (content)",
  name: "33-notifications",
  status: notificationsOk ? 200 : 500,
  heading: notificationsOk ? "notification center rendered" : "notification content missing",
});

// Global rates: custom rate save + reset to market for a non-legacy pair.
await page.goto(`${base}/rates`, { waitUntil: "networkidle" });
await page.selectOption("#pairTo", "USD");
await page.waitForTimeout(300);
await page.getByRole("button", { name: "Edit rate" }).click();
await page.waitForTimeout(300);
await page.fill("#customRateInput", "150");
await shot("26-rate-edit-modal", false);
await page.getByRole("button", { name: "Save custom rate" }).click();
await page
  .waitForFunction(() => document.body.innerText.includes("Custom · differs from market"), null, { timeout: 20000 })
  .catch(() => {});
await page.waitForTimeout(500);
const ratesAfterSave = await page.locator("body").innerText();
const savedRateShown = ratesAfterSave.includes("Custom · differs from market") && ratesAfterSave.includes("150");
results.push({
  path: "/rates (custom save)",
  name: "26-rate-saved",
  status: savedRateShown ? 200 : 0,
  heading: savedRateShown ? "custom rate 150 shown" : "CUSTOM RATE NOT SHOWN",
});
await shot("26-rate-saved");
await page.getByRole("button", { name: "Reset to market rate" }).first().click();
await page.waitForTimeout(400);
await page.getByRole("dialog").getByRole("button", { name: "Reset to market rate" }).click();
await page
  .waitForFunction(() => document.body.innerText.includes("Market rate in use"), null, { timeout: 20000 })
  .catch(() => {});
await page.waitForTimeout(500);
const ratesAfterReset = await page.locator("body").innerText();
results.push({
  path: "/rates (custom reset)",
  name: "27-rate-reset",
  status: ratesAfterReset.includes("Market rate in use") ? 200 : 0,
  heading: ratesAfterReset.includes("Market rate in use") ? "reset to market" : "RESET STATE UNCLEAR",
});
await shot("27-rate-reset");
await page.goto(`${base}/rates/history`, { waitUntil: "networkidle" });
const historyBody = await page.locator("body").innerText();
results.push({
  path: "/rates/history (after save+reset)",
  name: "27-rate-history",
  status: historyBody.includes("Custom rate set") && historyBody.includes("Reset to market") ? 200 : 0,
  heading: historyBody.includes("Reset to market") ? "save + reset entries rendered" : "RESET ENTRY MISSING",
});
await shot("27-rate-history");

// Calculator: 100000 NPR @ 1.6 market / 1.615 customer -> payable 61,919.50 (batta 580.50)
await page.goto(`${base}/exchange`, { waitUntil: "networkidle" });
await page.fill("#amountFrom", "100000");
await page.fill("#rate", "1.6");
await page.fill("#customerRate", "1.615");
await page.getByRole("button", { name: "Calculate" }).click();
await page.waitForTimeout(400);
const calcBody = await page.locator("body").innerText();
results.push({
  path: "/exchange (calc)",
  name: "10-exchange-calc",
  status: calcBody.includes("61,919.50") ? 200 : 0,
  heading: calcBody.includes("61,919.50") ? "payable ₹61,919.50 found" : "PAYABLE NOT FOUND",
});
await shot("10-exchange-calc");

// Mode B percentage commission: 100000 NPR @ 1.6 market, 2% -> gross 62,500, commission 1,250, payable 61,250.
await page.getByRole("button", { name: "Percentage (%)" }).click();
await page.waitForTimeout(300);
await page.fill("#commissionPercent", "2");
await page.getByRole("button", { name: "Calculate" }).click();
await page.waitForTimeout(400);
const percentBody = await page.locator("body").innerText();
const percentOk =
  percentBody.includes("61,250.00") &&
  percentBody.includes("1,250.00") &&
  percentBody.includes("Effective customer rate") &&
  percentBody.includes("Commission (2%)");
results.push({
  path: "/exchange (percentage mode)",
  name: "10b-exchange-percentage",
  status: percentOk ? 200 : 0,
  heading: percentOk ? "gross 62,500 · commission 1,250 · payable 61,250" : "PERCENTAGE CALC MISMATCH",
});
await shot("10b-exchange-percentage");

// Back to batta so the saved e2e transaction uses the legacy method.
await page.getByRole("button", { name: "Batta (rate spread)" }).click();
await page.waitForTimeout(300);
await page.fill("#customerRate", "1.615");
await page.getByRole("button", { name: "Calculate" }).click();
await page.waitForTimeout(300);

// Save the exchange, land on receipt, then delete it again from the detail page.
await page.fill("#notes", "E2E automated check — safe to delete");
await page.getByRole("button", { name: "Save transaction" }).click();
await page.waitForURL(/\/transactions\/.+\/receipt/, { timeout: 20000 }).catch(() => {});
await page.waitForLoadState("networkidle");
const receiptUrl = page.url();
results.push({
  path: receiptUrl.replace(base, ""),
  name: "11-receipt",
  status: page.url().includes("/receipt") ? 200 : 0,
  heading: (await page.locator("h1, h2").first().textContent().catch(() => ""))?.trim() ?? "",
});
await shot("11-receipt");

const transactionId = receiptUrl.split("/transactions/")[1]?.split("/")[0] ?? "";
if (transactionId) {
  await page.goto(`${base}/transactions/${transactionId}`, { waitUntil: "networkidle" });
  await shot("12-transaction-detail");
  await page.getByRole("button", { name: "Delete" }).first().click();
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Delete" }).last().click();
  await page.waitForTimeout(1500);
  await page.goto(`${base}/transactions/${transactionId}`, { waitUntil: "networkidle" });
  const stillThere = await page.locator("text=Page not found").count();
  results.push({
    path: `/transactions/${transactionId} (after delete)`,
    name: "13-transaction-deleted",
    status: stillThere > 0 ? 200 : 404,
    heading: stillThere > 0 ? "deleted and 404 shown" : "still exists",
  });
}

// Reports: switch type via nav link
await page.goto(`${base}/reports?range=custom&from=2025-01-01&to=2026-12-31&type=customer`, {
  waitUntil: "networkidle",
});
await shot("14-reports-customer");
results.push({
  path: "/reports?type=customer",
  name: "14-reports-customer",
  status: (await page.locator("table").count()) > 0 ? 200 : 0,
  heading: "tables rendered",
});

const reportTypes = [
  "daily",
  "weekly",
  "monthly",
  "yearly",
  "customer",
  "commission",
  "expense",
  "cash-npr",
  "cash-inr",
  "profit",
  "profit-loss",
  "currency-wise",
  "transaction",
  "daily-closing",
  "cash-reconciliation",
];
for (const reportType of reportTypes) {
  await page.goto(
    `${base}/reports?range=custom&from=2025-01-01&to=2026-12-31&type=${reportType}`,
    { waitUntil: "networkidle" }
  );
  const tables = await page.locator("table").count();
  const crashed = await page.locator("text=Something went wrong").count();
  const reportBody = await page.locator("body").innerText();
  const emptyState = reportBody.includes("No data for this report");
  const reportOk = crashed === 0 && (tables > 0 || emptyState);
  results.push({
    path: `/reports?type=${reportType}`,
    name: "report-type",
    status: reportOk ? 200 : 500,
    heading: tables > 0 ? `${tables} tables` : "empty state rendered",
  });
}

// Dialogs open and close
await page.goto(`${base}/expenses`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Add expense" }).click();
await page.waitForTimeout(300);
await shot("18-expense-dialog", false);
const expenseDialog = await page.getByRole("dialog").count();
await page.getByRole("button", { name: "Cancel" }).click();

await page.goto(`${base}/cash`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Cash adjustment", exact: true }).click();
await page.waitForTimeout(300);
await shot("19-cash-dialog", false);
const cashDialog = await page.getByRole("dialog").count();
await page.getByRole("button", { name: "Cancel" }).click();

await page.goto(`${base}/customers`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Add customer" }).first().click();
await page.waitForTimeout(300);
await shot("20-customer-dialog", false);
const customerDialog = await page.getByRole("dialog").count();
await page.getByRole("button", { name: "Cancel" }).click();
results.push({
  path: "/dialogs",
  name: "21-dialogs",
  status: expenseDialog && cashDialog && customerDialog ? 200 : 500,
  heading: `${expenseDialog}/${cashDialog}/${customerDialog} dialogs opened`,
});

// Settings content
await page.goto(`${base}/settings`, { waitUntil: "networkidle" });
const settingsCrash = await page.locator("text=Something went wrong").count();
const backupLinks = await page.locator('a[href="/api/backup/json"]').count();
results.push({
  path: "/settings (content)",
  name: "22-settings",
  status: settingsCrash === 0 && backupLinks === 1 ? 200 : 500,
  heading: `${backupLinks} backup links · crash ${settingsCrash}`,
});
await shot("22-settings");

// PWA assets
const manifest = await context.request.get(`${base}/manifest.webmanifest`);
const sw = await context.request.get(`${base}/sw.js`);
const icon = await context.request.get(`${base}/icons/icon-192.png`);
results.push({
  path: "/manifest.webmanifest + sw.js + icon",
  name: "17-pwa-assets",
  status: manifest.ok() && sw.ok() && icon.ok() ? 200 : 500,
  heading: `manifest ${manifest.status()} · sw ${sw.status()} · icon ${icon.status()}`,
});

// Mobile dashboard
try {
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(`${base}/login`, { waitUntil: "networkidle" });
  await mobilePage.fill("#login-email", "demo@nexaexchange.app");
  await mobilePage.fill("#login-password", "NexaDemo2026");
  await mobilePage.getByRole("button", { name: "Sign in" }).click();
  await mobilePage.waitForURL("**/dashboard", { timeout: 20000 });
  await mobilePage.waitForLoadState("networkidle");
  await mobilePage
    .waitForFunction(() => document.body.innerText.includes("Welcome back"), null, { timeout: 30000 })
    .catch(() => {});
  await mobilePage.waitForTimeout(400);
  await mobilePage.screenshot({ path: `${outDir}/15-mobile-dashboard.png`, fullPage: true });
  const dashOverflow = await mobilePage.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  );
  const navLabels = await mobilePage.evaluate(() => {
    const nav = document.querySelector("nav.fixed");
    if (!nav) return { count: 0, overlap: true };
    const items = Array.from(nav.querySelectorAll("a, button")).map((el) => el.getBoundingClientRect());
    let overlap = false;
    for (let i = 1; i < items.length; i++) {
      if (items[i].left < items[i - 1].right - 1) overlap = true;
    }
    return { count: items.length, overlap };
  });
  results.push({
    path: "mobile bottom nav",
    name: "15-mobile-nav",
    status: navLabels.count === 6 && !navLabels.overlap ? 200 : 500,
    heading: `${navLabels.count} items · overlap=${navLabels.overlap}`,
  });
  await mobilePage.goto(`${base}/exchange`, { waitUntil: "networkidle" });
  await mobilePage.screenshot({ path: `${outDir}/16-mobile-exchange.png`, fullPage: true });
  const exchangeOverflow = await mobilePage.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  );
  await mobilePage.goto(`${base}/rates`, { waitUntil: "networkidle" });
  await mobilePage.screenshot({ path: `${outDir}/28-mobile-rates.png`, fullPage: true });
  const ratesOverflow = await mobilePage.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  );
  results.push({
    path: "mobile 390x844",
    name: "15-mobile",
    status: dashOverflow || exchangeOverflow || ratesOverflow ? 500 : 200,
    heading: `dashboard + exchange + rates captured · overflow dashboard=${dashOverflow} exchange=${exchangeOverflow} rates=${ratesOverflow}`,
  });
} catch (error) {
  problems.push(`mobile: ${error.message}`);
}

await browser.close();

fs.writeFileSync(`${outDir}/e2e-last.json`, JSON.stringify({ results, problems }, null, 2));
console.log(JSON.stringify({ results, problems }, null, 2));
