import { Suspense } from "react";
import { DashboardView } from "@/components/app/dashboard-view";

/*
 * The private pages render behind <AuthGate>, which deliberately withholds its
 * children until the session has been restored, so Next cannot validate this
 * segment for instant navigation. loading.tsx supplies the instant shell.
 */
export const instant = false;

export const metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    // DashboardView reads the view/folder search params on the client.
    <Suspense fallback={null}>
      <DashboardView />
    </Suspense>
  );
}
