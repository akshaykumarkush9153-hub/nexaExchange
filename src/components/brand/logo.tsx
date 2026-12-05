import { cn } from "@/lib/cn";

export function LogoMark({
  size = 40,
  className,
  idSuffix = "a",
}: {
  size?: number;
  className?: string;
  idSuffix?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("shrink-0", className)}
      role="img"
      aria-label="NexaExchange logo"
    >
      <defs>
        <linearGradient id={`nexa-tile-${idSuffix}`} x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0A4A37" />
          <stop offset="1" stopColor="#04241C" />
        </linearGradient>
        <linearGradient id={`nexa-arrow-${idSuffix}`} x1="18" y1="22" x2="47" y2="44" gradientUnits="userSpaceOnUse">
          <stop stopColor="#9AF0C8" />
          <stop offset="1" stopColor="#3ED49C" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="17" fill={`url(#nexa-tile-${idSuffix})`} />
      <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="16.25" stroke="#0E5B45" strokeOpacity="0.55" strokeWidth="1.5" />
      <path
        d="M17 25.5 H40.5 L35 20.5"
        stroke={`url(#nexa-arrow-${idSuffix})`}
        strokeWidth="4.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M47 38.5 H23.5 L29 43.5"
        stroke="#F4FFFB"
        strokeWidth="4.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="32" r="2.4" fill="#9AF0C8" fillOpacity="0.9" />
    </svg>
  );
}

export function Logo({
  size = 40,
  className,
  tagline = false,
  idSuffix = "b",
}: {
  size?: number;
  className?: string;
  tagline?: boolean;
  idSuffix?: string;
}) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <LogoMark size={size} idSuffix={idSuffix} />
      <div className="leading-tight">
        <div className="text-[1.05rem] font-extrabold tracking-tight text-inherit">
          Nexa<span className="font-semibold">Exchange</span>
        </div>
        {tagline ? (
          <div className="text-[0.68rem] font-medium uppercase tracking-[0.18em] text-ink-soft">
            Smarter exchanges
          </div>
        ) : null}
      </div>
    </div>
  );
}
