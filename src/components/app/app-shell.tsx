"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  Bell,
  CalendarCheck,
  ChevronRight,
  CreditCard,
  FileBarChart,
  Globe2,
  History,
  LayoutDashboard,
  LogOut,
  Plus,
  ReceiptText,
  Settings,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { Avatar } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/modal";
import { logoutAction } from "@/app/actions/auth";
import { cn } from "@/lib/cn";
import type { SessionUser } from "@/lib/types";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", mobileLabel: "Home", icon: LayoutDashboard },
  { href: "/exchange", label: "New Exchange", mobileLabel: "New", icon: ArrowLeftRight },
  { href: "/transactions", label: "Transactions", mobileLabel: "Records", icon: ReceiptText },
  { href: "/customers", label: "Customers", mobileLabel: "Customers", icon: Users },
  { href: "/closing", label: "Daily Closing", mobileLabel: "Closing", icon: CalendarCheck },
  { href: "/rates", label: "Global Exchange Rates", mobileLabel: "Rates", icon: Globe2 },
  { href: "/rates/history", label: "Rate History", mobileLabel: "History", icon: History },
  { href: "/profit", label: "Monthly Profit", mobileLabel: "Profit", icon: TrendingUp },
  { href: "/cash", label: "Cash Management", mobileLabel: "Cash", icon: Wallet },
  { href: "/expenses", label: "Expenses", mobileLabel: "Expenses", icon: CreditCard },
  { href: "/reports", label: "Reports", mobileLabel: "Reports", icon: FileBarChart },
  { href: "/notifications", label: "Notifications", mobileLabel: "Alerts", icon: Bell },
  { href: "/settings", label: "Settings", mobileLabel: "Settings", icon: Settings },
];

const MOBILE_BAR = ["/dashboard", "/rates", "/exchange", "/transactions", "/customers"];

function activeHref(pathname: string): string | null {
  let best: string | null = null;
  for (const item of NAV_ITEMS) {
    if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
      if (!best || item.href.length > best.length) best = item.href;
    }
  }
  return best;
}

function isActive(pathname: string, href: string) {
  return activeHref(pathname) === href;
}

export function AppShell({
  user,
  unreadCount = 0,
  children,
}: {
  user: SessionUser;
  unreadCount?: number;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  return (
    <div className="print-root min-h-screen lg:pl-[268px]">
      <aside className="fixed inset-y-0 left-0 z-50 hidden w-[268px] flex-col bg-gradient-to-b from-[#063a2b] via-[#052e24] to-[#031d16] px-4 pb-4 pt-5 lg:flex">
        <Link href="/dashboard" className="flex items-center gap-3 px-1.5">
          <LogoMark size={38} idSuffix="shell" />
          <span className="leading-tight">
            <span className="block text-[1.02rem] font-extrabold tracking-tight text-white">
              Nexa<span className="font-semibold text-emerald-100">Exchange</span>
            </span>
            <span className="block text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-emerald-200/55">
              Smarter · Better business
            </span>
          </span>
        </Link>

        <Link
          href="/exchange"
          className="mt-6 flex items-center justify-between rounded-xl bg-gradient-to-r from-[#9AF0C8] to-[#5ddfab] px-3.5 py-3 text-[#04241c] shadow-[0_14px_28px_-16px_rgba(154,240,200,0.9)] transition hover:brightness-[1.04]"
        >
          <span className="flex items-center gap-2.5 text-sm font-extrabold">
            <Plus size={17} strokeWidth={2.6} />
            Quick Exchange
          </span>
          <span className="nums rounded-md bg-[#04241c]/10 px-2 py-0.5 text-[0.66rem] font-bold">Any pair</span>
        </Link>

        <nav className="mt-5 flex-1 space-y-0.5 overflow-y-auto pr-0.5">
          {NAV_ITEMS.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-[0.855rem] font-semibold transition",
                  active
                    ? "bg-white/[0.09] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]"
                    : "text-emerald-50/60 hover:bg-white/[0.05] hover:text-emerald-50"
                )}
              >
                <item.icon
                  size={18}
                  strokeWidth={active ? 2.3 : 1.9}
                  className={active ? "text-[#7deebb]" : "text-emerald-200/45"}
                />
                <span className="flex-1">{item.label}</span>
                {item.href === "/notifications" && unreadCount > 0 ? (
                  <span className="nums rounded-full bg-[#9AF0C8] px-1.5 py-0.5 text-[0.62rem] font-extrabold text-[#04241c]">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="mt-4 border-t border-white/10 pt-3.5">
          <div className="flex items-center gap-2.5 rounded-xl px-1.5 py-1">
            <Avatar name={user.name} className="bg-white/10 text-emerald-100" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[0.82rem] font-bold text-white">{user.name}</p>
              <p className="truncate text-[0.68rem] text-emerald-100/50">{user.email}</p>
            </div>
            <form action={logoutAction}>
              <button
                type="submit"
                aria-label="Sign out"
                title="Sign out"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-emerald-100/55 transition hover:bg-white/10 hover:text-white"
              >
                <LogOut size={16} />
              </button>
            </form>
          </div>
          {user.isDemo ? (
            <p className="mt-2 px-1.5 text-[0.62rem] font-semibold uppercase tracking-[0.14em] text-amber-200/70">
              Demo workspace · sample data
            </p>
          ) : null}
        </div>
      </aside>

      <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-line bg-white/90 px-4 backdrop-blur lg:hidden">
        <Link href="/dashboard" className="flex items-center gap-2.5">
          <LogoMark size={28} idSuffix="mobile" />
          <span className="text-[0.98rem] font-extrabold tracking-tight text-ink">
            Nexa<span className="font-semibold text-ink-soft">Exchange</span>
          </span>
        </Link>
        <div className="flex items-center gap-1.5">
          <Link
            href="/notifications"
            aria-label="Notifications"
            className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-white text-ink-soft"
          >
            <Bell size={16} />
            {unreadCount > 0 ? (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[0.58rem] font-extrabold text-white">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            ) : null}
          </Link>
          <Link
            href="/exchange"
            className="flex h-9 items-center gap-1.5 rounded-lg bg-brand-mist px-3 text-xs font-bold text-brand-dark"
          >
            <Plus size={15} strokeWidth={2.6} /> Exchange
          </Link>
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-white text-ink-soft"
            aria-label="Open menu"
          >
            <Avatar name={user.name} className="h-7 w-7 text-[0.62rem]" />
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1400px] px-4 pb-32 pt-5 sm:px-6 lg:pb-14 lg:pt-8">
        <div key={pathname} className="page-enter">
          {children}
        </div>
      </main>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 backdrop-blur lg:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="mx-auto flex max-w-md items-stretch justify-between px-2 pb-1.5 pt-1.5">
          {MOBILE_BAR.filter((href) => href !== "/exchange" && href !== "/customers").map((href) => {
            const item = NAV_ITEMS.find((nav) => nav.href === href)!;
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg px-0.5 py-1 text-[0.6rem] font-bold",
                  active ? "text-brand-dark" : "text-ink-mute"
                )}
              >
                <item.icon size={20} strokeWidth={active ? 2.4 : 1.9} />
                <span className="max-w-full truncate">{item.mobileLabel}</span>
              </Link>
            );
          })}

          <div className="relative flex w-[4.2rem] flex-col items-center">
            <Link
              href="/exchange"
              aria-label="New exchange"
              className={cn(
                "-mt-5 flex h-12 w-12 items-center justify-center rounded-2xl text-white shadow-[0_12px_22px_-8px_rgba(4,120,87,0.75)] ring-4 ring-white transition",
                isActive(pathname, "/exchange") ? "bg-brand-dark" : "bg-brand hover:bg-brand-dark"
              )}
            >
              <ArrowLeftRight size={21} strokeWidth={2.3} />
            </Link>
            <span className="mt-0.5 text-[0.6rem] font-bold text-ink-mute">New</span>
          </div>

          {MOBILE_BAR.filter((href) => href === "/customers").map((href) => {
            const item = NAV_ITEMS.find((nav) => nav.href === href)!;
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg px-0.5 py-1 text-[0.6rem] font-bold",
                  active ? "text-brand-dark" : "text-ink-mute"
                )}
              >
                <item.icon size={20} strokeWidth={active ? 2.4 : 1.9} />
                <span className="max-w-full truncate">{item.mobileLabel}</span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className={cn(
              "flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg px-0.5 py-1 text-[0.6rem] font-bold",
              menuOpen ? "text-brand-dark" : "text-ink-mute"
            )}
          >
            <ChevronRight size={20} strokeWidth={2.1} className="-rotate-90" />
            More
          </button>
        </div>
      </nav>

      <Modal open={menuOpen} onClose={() => setMenuOpen(false)} title="Menu" size="sm">
        <div className="space-y-1">
          {NAV_ITEMS.filter((item) => !MOBILE_BAR.includes(item.href)).map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-ink-soft transition hover:bg-[#f4f7f5] hover:text-ink"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-mist text-brand-dark">
                <item.icon size={16} />
              </span>
              <span className="flex-1">{item.label}</span>
              {item.href === "/notifications" && unreadCount > 0 ? (
                <span className="nums rounded-full bg-rose-500 px-1.5 py-0.5 text-[0.62rem] font-extrabold text-white">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              ) : null}
            </Link>
          ))}
        </div>
        <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-line bg-[#f8faf8] px-3 py-2.5">
          <Avatar name={user.name} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-ink">{user.name}</p>
            <p className="truncate text-xs text-ink-mute">{user.email}</p>
          </div>
          <form action={logoutAction}>
            <button
              type="submit"
              className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold text-rose-600 transition hover:bg-rose-50"
            >
              <LogOut size={15} /> Sign out
            </button>
          </form>
        </div>
      </Modal>
    </div>
  );
}
