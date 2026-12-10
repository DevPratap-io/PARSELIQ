import { AssistantView } from "@/components/app/assistant-view";

/*
 * The private pages render behind <AuthGate>, which deliberately withholds its
 * children until the session has been restored, so Next cannot validate this
 * segment for instant navigation. loading.tsx supplies the instant shell.
 */
export const instant = false;

export const metadata = { title: "AI Assistant" };

export default function AssistantPage() {
  return <AssistantView />;
}
