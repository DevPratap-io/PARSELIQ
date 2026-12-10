import { EditorView } from "@/components/app/editor-view";

/*
 * The private pages render behind <AuthGate>, which deliberately withholds its
 * children until the session has been restored, so Next cannot validate this
 * segment for instant navigation. loading.tsx supplies the instant shell.
 */
export const instant = false;

export const metadata = { title: "Editor" };

export default async function EditorPage(props: PageProps<"/editor/[id]">) {
  const { id } = await props.params;
  return <EditorView id={id} />;
}
