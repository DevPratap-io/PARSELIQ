"use client";

import { cn } from "@/lib/cn";
import type { PresencePerson } from "@/lib/types";

/** Live viewers of a document, as a stack of coloured initials. */
export function Presence({
  people,
  connected,
  className,
}: {
  people: PresencePerson[];
  connected: boolean;
  className?: string;
}) {
  if (!people.length) return null;
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="flex -space-x-2">
        {people.slice(0, 4).map((person) => (
          <span
            key={person.socketId}
            title={person.name}
            style={{ background: person.color }}
            className="grid size-6 place-items-center rounded-full text-[10px] font-semibold text-white ring-2 ring-surface"
          >
            {person.initials}
          </span>
        ))}
        {people.length > 4 && (
          <span className="grid size-6 place-items-center rounded-full bg-muted text-[10px] font-semibold ring-2 ring-surface">
            +{people.length - 4}
          </span>
        )}
      </div>
      <span
        aria-hidden
        title={connected ? "Connected" : "Reconnecting"}
        className={cn("size-1.5 rounded-full", connected ? "bg-success" : "bg-ink-muted")}
      />
    </div>
  );
}
