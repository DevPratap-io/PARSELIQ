"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { auth, errorMessage, fieldError } from "@/lib/api";

export function ResetPasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const token = params.get("token") ?? "";

  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});
  const [loading, setLoading] = useState(false);

  if (!token) {
    return (
      <AuthShell
        title="This link is incomplete"
        subtitle="The reset link is missing its token. Request a new one and try again."
        footer={
          <Link href="/forgot-password" className="font-medium text-brand hover:text-brand-deep">
            Request a new link
          </Link>
        }
      />
    );
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = String(form.get("password"));
    setError(null);
    setFieldErrors({});
    if (password !== String(form.get("confirm"))) {
      setFieldErrors({ confirm: "Passwords do not match" });
      return;
    }
    setLoading(true);
    try {
      await auth.resetPassword({ token, password });
      toast.success("Password updated", "You are signed in on this device.");
      router.push("/dashboard");
    } catch (err) {
      const fieldMessage = fieldError(err, "password");
      if (fieldMessage) setFieldErrors({ password: fieldMessage });
      else setError(errorMessage(err));
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Resetting your password signs out every other device."
      footer={
        <Link href="/login" className="font-medium text-brand hover:text-brand-deep">
          Back to sign in
        </Link>
      }
    >
      <form className="flex flex-col gap-4" onSubmit={onSubmit}>
        <Input
          label="New password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          hint="At least 8 characters."
          error={fieldErrors.password}
          required
        />
        <Input
          label="Confirm new password"
          name="confirm"
          type="password"
          autoComplete="new-password"
          minLength={8}
          error={fieldErrors.confirm}
          required
        />
        {error && (
          <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        <Button type="submit" loading={loading}>
          Set new password
        </Button>
      </form>
    </AuthShell>
  );
}
