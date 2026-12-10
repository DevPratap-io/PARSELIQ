import { FileQuestion } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 px-6 py-16">
      <Logo />
      <EmptyState
        icon={FileQuestion}
        title="This page does not exist"
        description="The link may be out of date, or the document may have been deleted."
        className="max-w-120"
      >
        <Link href="/dashboard">
          <Button>Go to your workspace</Button>
        </Link>
        <Link href="/">
          <Button variant="outline">Back to home</Button>
        </Link>
      </EmptyState>
    </main>
  );
}
