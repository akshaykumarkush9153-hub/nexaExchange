import Link from "next/link";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui/primitives";

export default function NotFound() {
  return (
    <div className="flex min-h-[70vh] items-center justify-center px-6">
      <div className="text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-mist text-brand-dark">
          <Compass size={22} />
        </span>
        <h1 className="mt-4 text-xl font-extrabold text-ink">Page not found</h1>
        <p className="mt-1.5 text-sm text-ink-soft">The page you are looking for does not exist or was moved.</p>
        <Link href="/dashboard" className="mt-5 inline-block">
          <Button>Back to dashboard</Button>
        </Link>
      </div>
    </div>
  );
}
