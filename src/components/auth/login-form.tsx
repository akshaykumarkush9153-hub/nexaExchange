"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Eye, EyeOff, LogIn, Sparkles } from "lucide-react";
import { loginAction } from "@/app/actions/auth";
import { Button, Field, Input } from "@/components/ui/primitives";
import { DEMO_EMAIL, DEMO_PASSWORD } from "@/lib/constants";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await loginAction({ email, password });
      if (result && !result.ok) setError(result.error);
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Email address" htmlFor="login-email">
        <Input
          id="login-email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@business.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={Boolean(error)}
          required
        />
      </Field>

      <Field label="Password" htmlFor="login-password">
        <div className="relative">
          <Input
            id="login-password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={Boolean(error)}
            className="pr-11"
            required
          />
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-ink-mute hover:bg-[#f1f4f2] hover:text-ink"
            aria-label={showPassword ? "Hide password" : "Show password"}
          >
            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </Field>

      {error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
          {error}
        </div>
      ) : null}

      <Button type="submit" size="lg" className="w-full" loading={pending}>
        {!pending ? <LogIn size={16} /> : null}
        Sign in
      </Button>

      <div className="flex items-center justify-between text-xs">
        <Link href="/forgot-password" className="font-semibold text-brand-dark hover:underline">
          Forgot password?
        </Link>
        <Link href="/register" className="font-semibold text-ink-soft hover:text-ink">
          Create an account
        </Link>
      </div>

      <div className="mt-2 rounded-xl border border-[#cdeedf] bg-brand-mist/60 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-xs font-bold text-brand-dark">
            <Sparkles size={13} /> Demo business ready
          </p>
          <button
            type="button"
            onClick={() => {
              setEmail(DEMO_EMAIL);
              setPassword(DEMO_PASSWORD);
              setError(null);
            }}
            className="rounded-lg bg-white px-2.5 py-1 text-[0.68rem] font-bold text-brand-dark shadow-sm transition hover:bg-[#f0faf5]"
          >
            Fill demo login
          </button>
        </div>
        <p className="mt-1.5 text-[0.68rem] leading-relaxed text-ink-soft">
          {DEMO_EMAIL} · password <span className="font-mono">{DEMO_PASSWORD}</span>
          <br />
          26 months of sample exchanges, customers, expenses and cash movements.
        </p>
      </div>
    </form>
  );
}
