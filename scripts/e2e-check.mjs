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
  ["/profit", "05-profit"],
  ["/cash", "06-cash"],
  ["/expenses", "07-expenses"],
  ["/reports", "08-reports"],
  ["/settings", "09-settings"],
];

for (const [path, name] of routes) {
  await visit(path, name);
}

// Calculator: 100000 NPR @ 1.6 market / 1.615 customer -> payable 61,919.50 (batta 580.50)
await page.goto(`${base}/exchange`, { waitUntil: "networkidle" });
await page.fill("#npr", "100000");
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
await page.goto(`${base}/reports?range=this-month&type=customer`, { waitUntil: "networkidle" });
await shot("14-reports-customer");
results.push({
  path: "/reports?type=customer",
  name: "14-reports-customer",
  status: (await page.locator("table").count()) > 0 ? 200 : 0,
  heading: "tables rendered",
});

const reportTypes = ["daily", "weekly", "monthly", "yearly", "customer", "commission", "expense", "cash-npr", "cash-inr", "profit"];
for (const reportType of reportTypes) {
  await page.goto(`${base}/reports?range=this-month&type=${reportType}`, { waitUntil: "networkidle" });
  const tables = await page.locator("table").count();
  const crashed = await page.locator("text=Something went wrong").count();
  results.push({
    path: `/reports?type=${reportType}`,
    name: "report-type",
    status: tables > 0 && crashed === 0 ? 200 : 500,
    heading: `${tables} tables`,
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
const backupLinks = await page.locator('a[href="/api/backup/json"], a[href="/api/backup/db"]').count();
results.push({
  path: "/settings (content)",
  name: "22-settings",
  status: settingsCrash === 0 && backupLinks === 2 ? 200 : 500,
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
  await mobilePage.screenshot({ path: `${outDir}/15-mobile-dashboard.png`, fullPage: true });
  await mobilePage.goto(`${base}/exchange`, { waitUntil: "networkidle" });
  await mobilePage.screenshot({ path: `${outDir}/16-mobile-exchange.png`, fullPage: true });
  results.push({ path: "mobile 390x844", name: "15-mobile", status: 200, heading: "dashboard + exchange captured" });
} catch (error) {
  problems.push(`mobile: ${error.message}`);
}

await browser.close();

console.log(JSON.stringify({ results, problems }, null, 2));
