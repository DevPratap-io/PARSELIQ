import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

export const metadata = { title: "Choose a new password" };

export default function ResetPasswordPage() {
  return (
    // The token arrives as a search param, read on the client.
    <Suspense fallback={null}>
      <ResetPasswordForm />
    </Suspense>
  );
}
