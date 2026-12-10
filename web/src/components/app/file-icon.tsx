import { FileCode2, FileText, FileType2, Sheet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { FileType } from "@/lib/types";
import { cn } from "@/lib/cn";

const STYLES: Record<FileType, { tone: string; icon: LucideIcon }> = {
  pdf: { tone: "bg-danger/10 text-danger", icon: FileType2 },
  docx: { tone: "bg-info/10 text-info", icon: FileText },
  md: { tone: "bg-accent-light text-accent-ink", icon: FileCode2 },
  txt: { tone: "bg-muted text-ink-muted", icon: Sheet },
};

export function FileIcon({
  type,
  className,
  iconClassName,
}: {
  type: FileType;
  className?: string;
  iconClassName?: string;
}) {
  const { tone, icon: Icon } = STYLES[type] ?? STYLES.txt;
  return (
    <span aria-hidden className={cn("grid size-10 shrink-0 place-items-center rounded-xl", tone, className)}>
      <Icon className={cn("size-5", iconClassName)} />
    </span>
  );
}
