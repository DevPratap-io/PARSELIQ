"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { auth, errorMessage } from "@/lib/api";

export function ForgotPasswordForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const providers = useQuery({ queryKey: ["providers"], queryFn: auth.providers });

  const back = (
    <Link href="/login" className="font-medium text-brand hover:text-brand-deep">
      Back to sign in
    </Link>
  );

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email"));
    setError(null);
    setLoading(true);
    try {
      await auth.forgotPassword({ email });
      setSentTo(email);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  if (sentTo) {
    return (
      <AuthShell
        title="Check your email"
        subtitle={`If an account exists for ${sentTo}, we sent a link to reset your password. It expires in 60 minutes.`}
        footer={back}
      >
        {providers.data && !providers.data.emailDelivery && (
          <p className="rounded-lg bg-accent-light/70 px-3 py-2 text-[13px] leading-5">
            This server has no email provider configured, so the reset link was written to the API server log
            instead of being sent.
          </p>
        )}
        <Button variant="outline" onClick={() => setSentTo(null)}>
          Use a different email
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Forgot your password?"
      subtitle="Enter your email and we'll send you a reset link."
      footer={back}
    >
      <form className="flex flex-col gap-4" onSubmit={onSubmit}>
        <Input
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          required
        />
        {error && (
          <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        <Button type="submit" loading={loading}>
          Send reset link
        </Button>
      </form>
    </AuthShell>
  );
}
