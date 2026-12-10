"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { ApiError, auth, errorMessage } from "@/lib/api";

export function RegisterForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setError(null);
    setFields({});
    if (form.get("password") !== form.get("confirm")) {
      setFields({ confirm: ["Passwords do not match"] });
      return;
    }
    setLoading(true);
    try {
      await auth.register({
        name: String(form.get("name")),
        email: String(form.get("email")),
        password: String(form.get("password")),
      });
      const next = params.get("next");
      router.push(next?.startsWith("/") ? next : "/dashboard");
    } catch (err) {
      if (err instanceof ApiError && err.fields) setFields(err.fields);
      else setError(errorMessage(err));
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Input label="Full name" name="name" autoComplete="name" error={fields.name?.[0]} required />
      <Input
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        placeholder="you@company.com"
        error={fields.email?.[0]}
        required
      />
      <Input
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={8}
        error={fields.password?.[0]}
        hint="At least 8 characters."
        required
      />
      <Input
        label="Confirm password"
        name="confirm"
        type="password"
        autoComplete="new-password"
        minLength={8}
        error={fields.confirm?.[0]}
        required
      />
      <label className="flex items-start gap-2 text-sm text-ink-muted">
        <input type="checkbox" name="terms" required className="mt-0.5 size-4 accent-brand" />
        <span>I agree to the Terms of Service and Privacy Policy.</span>
      </label>
      {error && (
        <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="submit" loading={loading}>
        Create account
      </Button>
    </form>
  );
}
