"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { auth, errorMessage } from "@/lib/api";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const next = params.get("next") ?? "/dashboard";
  const oauthError = params.get("error");

  // Google sign-in failures come back as a query parameter.
  useEffect(() => {
    if (oauthError) toast.error("Sign-in failed", oauthError);
  }, [oauthError, toast]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setError(null);
    setLoading(true);
    try {
      await auth.login({
        email: String(form.get("email")),
        password: String(form.get("password")),
      });
      router.push(next.startsWith("/") ? next : "/dashboard");
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Input label="Email" name="email" type="email" autoComplete="email" placeholder="you@company.com" required />
      <Input label="Password" name="password" type="password" autoComplete="current-password" required />
      <div className="flex items-center justify-end text-sm">
        <Link href="/forgot-password" className="font-medium text-brand hover:text-brand-deep">
          Forgot password?
        </Link>
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="submit" loading={loading}>
        Sign in
      </Button>
    </form>
  );
}
