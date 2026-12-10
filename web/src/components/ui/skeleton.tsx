import { cn } from "@/lib/cn";

export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block animate-pulse rounded bg-muted", className)} />;
}

export function DocCardSkeleton({ layout }: { layout: "grid" | "list" }) {
  if (layout === "list") {
    return (
      <div aria-hidden className="flex h-14 items-center gap-4 rounded-xl border border-line bg-surface px-4">
        <Skeleton className="size-8 rounded-xl" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="ml-auto h-3 w-20" />
      </div>
    );
  }
  return (
    <div aria-hidden className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
      <Skeleton className="size-10 rounded-xl" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-4/5" />
      <Skeleton className="mt-2 h-3 w-1/2" />
    </div>
  );
}
