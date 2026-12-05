"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { CheckCircle2, KeyRound } from "lucide-react";
import { resetPasswordAction } from "@/app/actions/auth";
import { Button, Field, Input } from "@/components/ui/primitives";

export function ForgotPasswordForm() {
  const [form, setForm] = useState({ email: "", recoveryPhrase: "", newPassword: "", confirm: "" });
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const update = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (form.newPassword !== form.confirm) {
      setError("Passwords do not match.");
      return;
    }
    startTransition(async () => {
      const result = await resetPasswordAction({
        email: form.email,
        recoveryPhrase: form.recoveryPhrase,
        newPassword: form.newPassword,
      });
      if (result.ok) {
        setDone(result.message ?? "Password updated.");
      } else {
        setError(result.error);
      }
    });
  };

  if (done) {
    return (
      <div className="rounded-2xl border border-[#cdeedf] bg-brand-mist/60 p-5 text-center">
        <CheckCircle2 size={28} className="mx-auto text-emerald-600" />
        <p className="mt-2 text-sm font-bold text-ink">Password updated</p>
        <p className="mt-1 text-xs leading-relaxed text-ink-soft">{done}</p>
        <Link
          href="/login"
          className="mt-4 inline-flex h-10 items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark"
        >
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Email address" htmlFor="forgot-email">
        <Input
          id="forgot-email"
          type="email"
          autoComplete="email"
          value={form.email}
          onChange={update("email")}
          placeholder="you@business.com"
          required
        />
      </Field>

      <Field
        label="Recovery phrase"
        htmlFor="forgot-phrase"
        hint="The phrase you set when creating the account."
      >
        <Input
          id="forgot-phrase"
          value={form.recoveryPhrase}
          onChange={update("recoveryPhrase")}
          placeholder="Your recovery phrase"
          autoComplete="off"
          required
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="New password" htmlFor="forgot-password">
          <Input
            id="forgot-password"
            type="password"
            autoComplete="new-password"
            value={form.newPassword}
            onChange={update("newPassword")}
            required
          />
        </Field>
        <Field label="Confirm new password" htmlFor="forgot-confirm">
          <Input
            id="forgot-confirm"
            type="password"
            autoComplete="new-password"
            value={form.confirm}
            onChange={update("confirm")}
            required
          />
        </Field>
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
          {error}
        </div>
      ) : null}

      <Button type="submit" size="lg" className="w-full" loading={pending}>
        {!pending ? <KeyRound size={16} /> : null}
        Reset password
      </Button>
      <p className="text-center text-xs text-ink-soft">
        Remembered it?{" "}
        <Link href="/login" className="font-semibold text-brand-dark hover:underline">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
