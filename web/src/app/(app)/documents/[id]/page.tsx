import { PreviewView } from "@/components/app/preview-view";

/*
 * The private pages render behind <AuthGate>, which deliberately withholds its
 * children until the session has been restored, so Next cannot validate this
 * segment for instant navigation. loading.tsx supplies the instant shell.
 */
export const instant = false;

export const metadata = { title: "Document" };

export default async function DocumentPage(props: PageProps<"/documents/[id]">) {
  const { id } = await props.params;
  // Documents are private to their owner, so the content is fetched client-side
  // with the in-memory access token rather than rendered on the server.
  return <PreviewView id={id} />;
}
