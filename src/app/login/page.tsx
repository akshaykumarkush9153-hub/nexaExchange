import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { getCurrentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  return (
    <AuthShell
      heading="Welcome back"
      subheading="Sign in to your currency exchange workspace."
      footer={
        <span>
          Need help? Open{" "}
          <Link href="/forgot-password" className="font-semibold text-brand-dark hover:underline">
            password recovery
          </Link>
        </span>
      }
    >
      <LoginForm />
    </AuthShell>
  );
}
