import type { ReactNode } from "react";
import { AuthGate } from "@/components/app/auth-provider";

export default function EditorLayout({ children }: { children: ReactNode }) {
  return <AuthGate>{children}</AuthGate>;
}
