import { SettingsView } from "@/components/app/settings-view";

/*
 * The private pages render behind <AuthGate>, which deliberately withholds its
 * children until the session has been restored, so Next cannot validate this
 * segment for instant navigation. loading.tsx supplies the instant shell.
 */
export const instant = false;

export const metadata = { title: "Settings" };

export default function SettingsPage() {
  return <SettingsView />;
}
