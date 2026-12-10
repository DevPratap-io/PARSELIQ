"use client";

import {
  ArchiveRestore,
  Check,
  Download,
  FolderInput,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { FileIcon } from "@/components/app/file-icon";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { Tooltip } from "@/components/ui/tooltip";
import { formatBytes, formatWhen } from "@/lib/format";
import { cn } from "@/lib/cn";
import { TYPE_LABEL, type Doc } from "@/lib/types";

export interface DocCardActions {
  onStar: (doc: Doc) => void;
  onSelect: (doc: Doc) => void;
  onMove: (doc: Doc) => void;
  onRename: (doc: Doc) => void;
  onDownload: (doc: Doc) => void;
  onArchive: (doc: Doc) => void;
  onTrash: (doc: Doc) => void;
  onRestore: (doc: Doc) => void;
  onPurge: (doc: Doc) => void;
}

interface Props extends DocCardActions {
  doc: Doc;
  layout: "grid" | "list";
  selected: boolean;
}

function RowMenu({ doc, ...a }: { doc: Doc } & DocCardActions) {
  return (
    <Menu label={`Actions for ${doc.title}`} trigger={<MoreHorizontal className="size-4" />}>
      {(close) => {
        const run = (fn: (d: Doc) => void) => () => {
          close();
          fn(doc);
        };
        if (doc.trashed) {
          return (
            <>
              <MenuItem onClick={run(a.onRestore)}>
                <RotateCcw className="size-4" />
                Restore
              </MenuItem>
              <MenuItem tone="danger" onClick={run(a.onPurge)}>
                <Trash2 className="size-4" />
                Delete permanently
              </MenuItem>
            </>
          );
        }
        return (
          <>
            <MenuItem onClick={run(a.onRename)}>
              <Pencil className="size-4" />
              Rename
            </MenuItem>
            <MenuItem onClick={run(a.onMove)}>
              <FolderInput className="size-4" />
              Move to folder
            </MenuItem>
            <MenuItem onClick={run(a.onDownload)}>
              <Download className="size-4" />
              Download
            </MenuItem>
            <MenuSeparator />
            <MenuItem onClick={run(a.onArchive)}>
              <ArchiveRestore className="size-4" />
              {doc.archived ? "Unarchive" : "Archive"}
            </MenuItem>
            <MenuItem tone="danger" onClick={run(a.onTrash)}>
              <Trash2 className="size-4" />
              Move to trash
            </MenuItem>
          </>
        );
      }}
    </Menu>
  );
}

export function DocCard({ doc, layout, selected, ...a }: Props) {
  const href = `/documents/${doc.id}`;

  const star = (
    <Tooltip label={doc.starred ? "Remove from favorites" : "Add to favorites"}>
      <button
        aria-label={doc.starred ? "Remove from favorites" : "Add to favorites"}
        aria-pressed={doc.starred}
        onClick={() => a.onStar(doc)}
        className="rounded-lg p-1.5 transition-colors hover:bg-surface-2"
      >
        <Star className={cn("size-4", doc.starred ? "fill-accent text-accent" : "text-ink-muted")} />
      </button>
    </Tooltip>
  );

  const check = (
    <button
      aria-label={selected ? `Deselect ${doc.title}` : `Select ${doc.title}`}
      aria-pressed={selected}
      onClick={() => a.onSelect(doc)}
      className={cn(
        "grid size-5 shrink-0 place-items-center rounded-md border transition-colors",
        selected
          ? "border-brand bg-brand text-white"
          : "border-line bg-surface text-transparent hover:border-brand",
      )}
    >
      <Check className="size-3.5" />
    </button>
  );

  const indexing = doc.embeddingStatus === "pending";
  const failed = doc.extractionStatus === "failed";

  if (layout === "list") {
    return (
      <div
        className={cn(
          "grid grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border bg-surface px-3 py-2.5 transition-colors sm:grid-cols-[20px_minmax(0,1fr)_80px_90px_130px_auto] sm:gap-4 sm:px-4",
          selected ? "border-brand ring-2 ring-brand/15" : "border-line hover:border-ink-muted/40",
        )}
      >
        {check}
        <div className="flex min-w-0 items-center gap-3">
          <FileIcon type={doc.type} className="size-8" iconClassName="size-4" />
          <div className="min-w-0">
            <Link href={href} className="block truncate text-sm font-medium hover:text-brand-deep">
              {doc.title}
            </Link>
            {doc.folderName && <p className="truncate text-xs text-ink-muted">{doc.folderName}</p>}
          </div>
        </div>
        <span className="hidden text-xs text-ink-muted sm:block">{TYPE_LABEL[doc.type]}</span>
        <span className="hidden font-mono text-xs text-ink-muted sm:block">{formatBytes(doc.size)}</span>
        <span className="hidden text-xs text-ink-muted sm:block">{formatWhen(doc.updatedAt)}</span>
        <div className="flex items-center justify-end gap-0.5">
          {star}
          <RowMenu doc={doc} {...a} />
        </div>
      </div>
    );
  }

  return (
    <article
      className={cn(
        "group/card flex flex-col gap-3 rounded-card border bg-surface p-4 transition-shadow hover:shadow-float",
        selected ? "border-brand ring-2 ring-brand/15 shadow-card" : "border-line shadow-card",
      )}
    >
      <div className="flex items-start justify-between">
        <FileIcon type={doc.type} />
        <div
          className={cn(
            "flex items-center gap-0.5 transition-opacity",
            selected ? "opacity-100" : "opacity-0 focus-within:opacity-100 group-hover/card:opacity-100",
          )}
        >
          {check}
          {star}
          <RowMenu doc={doc} {...a} />
        </div>
      </div>

      <div className="min-w-0">
        <Link href={href} className="line-clamp-2 text-[15px] font-medium leading-5 hover:text-brand-deep">
          {doc.title}
        </Link>
        <p className="mt-1.5 line-clamp-2 text-[13px] leading-5 text-ink-muted">
          {failed ? "Text could not be extracted from this file." : doc.excerpt || "No preview available."}
        </p>
      </div>

      {doc.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {doc.tags.slice(0, 3).map((tag) => (
            <span key={tag} className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-ink-muted">
              {tag}
            </span>
          ))}
        </div>
      )}

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-3 text-xs text-ink-muted">
        <span className="truncate">{formatWhen(doc.updatedAt)}</span>
        <span className="flex shrink-0 items-center gap-1.5 font-mono">
          {indexing && (
            <Tooltip label="AI indexing in progress">
              <Sparkles className="size-3.5 animate-pulse text-accent" />
            </Tooltip>
          )}
          {TYPE_LABEL[doc.type]} · {formatBytes(doc.size)}
        </span>
      </div>
    </article>
  );
}
