import type { ReactNode } from "react";
import { AuthGate } from "@/components/app/auth-provider";

export default function AppLayout({ children }: { children: ReactNode }) {
  return <AuthGate>{children}</AuthGate>;
}
