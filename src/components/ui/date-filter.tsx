"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { cn } from "@/lib/cn";

const PRESETS = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "last7", label: "Last 7 days" },
  { value: "last30", label: "Last 30 days" },
  { value: "this-month", label: "This month" },
  { value: "last-month", label: "Last month" },
  { value: "this-year", label: "This year" },
  { value: "custom", label: "Custom" },
] as const;

export function DateFilter({
  preset,
  fromKey,
  toKey,
  basePath,
}: {
  preset: string;
  fromKey: string;
  toKey: string;
  basePath: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [from, setFrom] = useState(fromKey);
  const [to, setTo] = useState(toKey);

  const navigate = (params: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(params)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    router.push(`${basePath}?${next.toString()}`);
  };

  const selectPreset = (value: string) => {
    if (value === "custom") {
      navigate({ range: "custom", from, to });
    } else {
      navigate({ range: value, from: null, to: null });
    }
  };

  return (
    <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap items-center gap-1.5">
        {PRESETS.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => selectPreset(item.value)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-semibold transition",
              preset === item.value
                ? "border-brand bg-brand text-white shadow-sm"
                : "border-line bg-white text-ink-soft hover:border-[#c8d6cd] hover:text-ink"
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {preset === "custom" ? (
        <div className="flex items-center gap-2">
          <CalendarDays size={15} className="text-ink-mute" />
          <input
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className="input-base h-9 w-auto px-2.5 text-xs"
            aria-label="From date"
          />
          <span className="text-xs text-ink-mute">to</span>
          <input
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            className="input-base h-9 w-auto px-2.5 text-xs"
            aria-label="To date"
          />
          <button
            type="button"
            onClick={() => navigate({ range: "custom", from, to })}
            className="rounded-lg bg-brand-deep px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#032a20]"
          >
            Apply
          </button>
        </div>
      ) : null}
    </div>
  );
}
