import { Skeleton } from "@/components/ui/skeleton";

/**
 * The instant shell shown while a route segment loads. It mirrors the final
 * layout so navigation never flashes an empty page.
 */
export function PageSkeleton({ variant = "list" }: { variant?: "list" | "reader" | "chat" | "editor" }) {
  return (
    <div className="flex min-h-screen">
      <aside className="hidden h-screen w-64 shrink-0 flex-col gap-2 border-r border-line bg-surface px-3 py-4 lg:flex">
        <Skeleton className="h-9 w-36" />
        <div className="mt-4 flex flex-col gap-1.5">
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} className="h-9 w-full rounded-lg" />
          ))}
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-5 py-6 sm:px-8 lg:px-10 lg:py-8">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="mt-2 h-4 w-80" />
        {variant === "list" && (
          <>
            <Skeleton className="mt-6 h-12 w-full rounded-2xl" />
            <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-20 rounded-card" />
              ))}
            </div>
            <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="h-44 rounded-card" />
              ))}
            </div>
          </>
        )}
        {variant === "reader" && (
          <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
            <Skeleton className="h-[70vh] rounded-card" />
            <div className="flex flex-col gap-4">
              <Skeleton className="h-56 rounded-card" />
              <Skeleton className="h-72 rounded-card" />
            </div>
          </div>
        )}
        {variant === "chat" && (
          <div className="mx-auto mt-10 flex max-w-180 flex-col gap-4">
            <Skeleton className="h-14 w-full rounded-2xl" />
            <Skeleton className="h-32 w-full rounded-card" />
            <Skeleton className="h-32 w-full rounded-card" />
          </div>
        )}
        {variant === "editor" && (
          <div className="mt-6">
            <Skeleton className="h-10 w-full rounded-xl" />
            <Skeleton className="mt-4 h-[70vh] w-full rounded-card" />
          </div>
        )}
      </main>
    </div>
  );
}
