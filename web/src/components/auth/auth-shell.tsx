"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Logo } from "@/components/logo";
import { Card } from "@/components/ui/card";
import { auth } from "@/lib/api";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main className="relative flex flex-1 flex-col items-center justify-center gap-8 overflow-hidden px-6 py-12">
      <div
        aria-hidden
        className="absolute left-1/2 top-0 -z-10 h-80 w-200 -translate-x-1/2 rounded-full bg-accent-light/60 blur-3xl"
      />
      <Logo />
      <Card className="w-full max-w-100 p-7 sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm leading-5 text-ink-muted">{subtitle}</p>
        <div className="mt-6 flex flex-col gap-4">{children}</div>
      </Card>
      {footer && <p className="text-sm text-ink-muted">{footer}</p>}
      <Link href="/" className="text-[13px] text-ink-muted hover:text-ink">
        ← Back to parseiq.app
      </Link>
    </main>
  );
}

/**
 * Only rendered when the server reports Google credentials, so the button can
 * never lead to a dead end.
 */
export function GoogleButton({ label, returnTo }: { label: string; returnTo?: string }) {
  const { data } = useQuery({ queryKey: ["providers"], queryFn: auth.providers, staleTime: 5 * 60_000 });
  if (!data?.google) return null;
  return (
    <>
      <a
        href={auth.googleUrl(returnTo ?? "/dashboard")}
        className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-line bg-surface text-sm font-medium transition-colors hover:bg-surface-2"
      >
        <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
          <path fill="#4285F4" d="M23 12.3c0-.8-.1-1.5-.2-2.2H12v4.2h6.2a5.3 5.3 0 0 1-2.3 3.5v2.9h3.7c2.2-2 3.4-5 3.4-8.4Z" />
          <path fill="#34A853" d="M12 24c3.1 0 5.7-1 7.6-2.8l-3.7-2.9c-1 .7-2.3 1.1-3.9 1.1-3 0-5.5-2-6.4-4.7H1.8v3A12 12 0 0 0 12 24Z" />
          <path fill="#FBBC05" d="M5.6 14.7a7.2 7.2 0 0 1 0-4.6v-3H1.8a12 12 0 0 0 0 10.6l3.8-3Z" />
          <path fill="#EA4335" d="M12 4.8c1.7 0 3.2.6 4.4 1.7l3.3-3.3A12 12 0 0 0 1.8 7.1l3.8 3C6.5 6.8 9 4.8 12 4.8Z" />
        </svg>
        {label}
      </a>
      <div className="flex items-center gap-3 text-xs text-ink-muted">
        <span className="h-px flex-1 bg-line" />
        or
        <span className="h-px flex-1 bg-line" />
      </div>
    </>
  );
}
