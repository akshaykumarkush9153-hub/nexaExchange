"use client";

import { useState, useTransition } from "react";
import { UserPlus } from "lucide-react";
import { registerAction } from "@/app/actions/auth";
import { Button, Field, Input } from "@/components/ui/primitives";

export function RegisterForm() {
  const [form, setForm] = useState({
    name: "",
    businessName: "",
    email: "",
    password: "",
    confirm: "",
    recoveryPhrase: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const update = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (form.password !== form.confirm) {
      setError("Passwords do not match.");
      return;
    }
    startTransition(async () => {
      const result = await registerAction({
        name: form.name,
        businessName: form.businessName,
        email: form.email,
        password: form.password,
        recoveryPhrase: form.recoveryPhrase,
      });
      if (result && !result.ok) setError(result.error);
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Your name" htmlFor="register-name">
          <Input id="register-name" value={form.name} onChange={update("name")} placeholder="Full name" autoComplete="name" required />
        </Field>
        <Field label="Business name" htmlFor="register-business">
          <Input
            id="register-business"
            value={form.businessName}
            onChange={update("businessName")}
            placeholder="e.g. Himalayan Exchange"
            autoComplete="organization"
            required
          />
        </Field>
      </div>

      <Field label="Email address" htmlFor="register-email">
        <Input
          id="register-email"
          type="email"
          value={form.email}
          onChange={update("email")}
          placeholder="owner@business.com"
          autoComplete="email"
          required
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Password" htmlFor="register-password" hint="At least 8 characters.">
          <Input
            id="register-password"
            type="password"
            value={form.password}
            onChange={update("password")}
            autoComplete="new-password"
            required
          />
        </Field>
        <Field label="Confirm password" htmlFor="register-confirm">
          <Input
            id="register-confirm"
            type="password"
            value={form.confirm}
            onChange={update("confirm")}
            autoComplete="new-password"
            required
          />
        </Field>
      </div>

      <Field
        label="Recovery phrase"
        htmlFor="register-recovery"
        hint="Used to reset your password if you're ever locked out. Keep it safe — it can't be recovered."
      >
        <Input
          id="register-recovery"
          value={form.recoveryPhrase}
          onChange={update("recoveryPhrase")}
          placeholder="e.g. emerald-kathmandu-2019"
          autoComplete="off"
          required
        />
      </Field>

      {error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
          {error}
        </div>
      ) : null}

      <Button type="submit" size="lg" className="w-full" loading={pending}>
        {!pending ? <UserPlus size={16} /> : null}
        Create business account
      </Button>
    </form>
  );
}
