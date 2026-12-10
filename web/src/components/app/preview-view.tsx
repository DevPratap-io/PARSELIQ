"use client";

import {
  AlertTriangle,
  ArchiveRestore,
  ArrowLeft,
  Download,
  ExternalLink,
  Menu as MenuIcon,
  MessageSquare,
  Pencil,
  Share2,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AiPanel } from "@/components/app/ai-panel";
import { CommentsPanel } from "@/components/app/comments-panel";
import { Presence } from "@/components/app/presence";
import { Sidebar } from "@/components/app/sidebar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { documentsApi, errorMessage } from "@/lib/api";
import { formatBytes, formatNumber, formatWhen } from "@/lib/format";
import { useDocument, useToggleStar, useTrashDocument, useUpdateDocument } from "@/lib/queries";
import { useDocumentRealtime } from "@/lib/socket";
import { useUi } from "@/lib/store";
import { cn } from "@/lib/cn";
import { TYPE_LABEL } from "@/lib/types";

type Tab = "ai" | "comments";

export function PreviewView({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const { data: doc, isLoading, isError, error, refetch } = useDocument(id);
  const toggleStar = useToggleStar();
  const update = useUpdateDocument();
  const trash = useTrashDocument();
  const { setSidebarOpen } = useUi();

  const [tab, setTab] = useState<Tab>("ai");
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const showsOriginal = doc?.type === "pdf" && doc.hasFile;

  // An iframe cannot send the bearer token, so the bytes are fetched through
  // the authenticated client and handed to the viewer as a blob URL.
  useEffect(() => {
    if (!showsOriginal) return;
    let url: string | null = null;
    let cancelled = false;
    documentsApi
      .fileObjectUrl(id)
      .then((objectUrl) => {
        url = objectUrl;
        if (cancelled) URL.revokeObjectURL(objectUrl);
        else setFileUrl(objectUrl);
      })
      .catch((err) => {
        if (!cancelled) setFileError(errorMessage(err, "The original file could not be loaded."));
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, showsOriginal]);

  const { people, connected } = useDocumentRealtime(doc ? id : undefined, {
    onDocumentUpdated: () => void refetch(),
  });

  if (isLoading) {
    return (
      <div className="flex min-h-screen">
        <Sidebar />
        <main className="min-w-0 flex-1 space-y-4 px-5 py-8 sm:px-10">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-9 w-80" />
          <Skeleton className="h-64 w-full rounded-card" />
          <Skeleton className="h-96 w-full rounded-card" />
        </main>
      </div>
    );
  }

  if (isError || !doc) {
    return (
      <div className="flex min-h-screen">
        <Sidebar />
        <main className="grid min-w-0 flex-1 place-items-center px-6">
          <EmptyState
            icon={AlertTriangle}
            title="This document could not be opened"
            description={errorMessage(error, "It may have been deleted.")}
          >
            <Link href="/dashboard">
              <Button variant="outline">
                <ArrowLeft className="size-4" />
                Back to documents
              </Button>
            </Link>
          </EmptyState>
        </main>
      </div>
    );
  }

  const meta: [string, string][] = [
    ["Type", `${TYPE_LABEL[doc.type]}${doc.size ? ` · ${formatBytes(doc.size)}` : ""}`],
    ["Pages", formatNumber(doc.pages)],
    ["Words", formatNumber(doc.words)],
    ["Characters", formatNumber(doc.chars)],
    ["Added", formatWhen(doc.createdAt)],
    ["Modified", formatWhen(doc.updatedAt)],
    ["Versions", formatNumber(doc.versionCount)],
  ];

  async function download() {
    try {
      await documentsApi.download(doc!.id, doc!.originalName ?? `${doc!.title}.md`);
    } catch (err) {
      toast.error("Download failed", errorMessage(err));
    }
  }

  function share() {
    const url = `${window.location.origin}/documents/${doc!.id}`;
    void navigator.clipboard
      .writeText(url)
      .then(() => toast.success("Link copied", "Only you can open it — documents are private to your account."))
      .catch(() => toast.error("Could not copy the link"));
  }

  return (
    <div className="flex min-h-screen">
      <Sidebar folder={doc.folderId ?? undefined} />

      <main className="min-w-0 flex-1 px-5 py-6 sm:px-8 lg:px-10 lg:py-8">
        <div className="flex items-center gap-3">
          <button
            aria-label="Open navigation"
            onClick={() => setSidebarOpen(true)}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-2 lg:hidden"
          >
            <MenuIcon className="size-5" />
          </button>
          <nav aria-label="Breadcrumb" className="min-w-0 text-[13px] text-ink-muted">
            <Link href="/dashboard" className="hover:text-ink">
              Documents
            </Link>
            {doc.folderName && (
              <>
                <span className="mx-1.5">/</span>
                <Link href={`/dashboard?folder=${doc.folderId}`} className="hover:text-ink">
                  {doc.folderName}
                </Link>
              </>
            )}
            <span className="mx-1.5">/</span>
            <span className="text-ink">{doc.title}</span>
          </nav>
        </div>

        <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{doc.title}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-ink-muted">
              <Badge>{TYPE_LABEL[doc.type]}</Badge>
              <span>Modified {formatWhen(doc.updatedAt)}</span>
              {doc.archived && <Badge tone="neutral">Archived</Badge>}
              {doc.embeddingStatus === "pending" && (
                <Badge tone="ai">
                  <Sparkles className="mr-1 size-3" />
                  Indexing for AI…
                </Badge>
              )}
              <Presence people={people} connected={connected} />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              aria-pressed={doc.starred}
              aria-label={doc.starred ? "Remove from favorites" : "Add to favorites"}
              onClick={() => toggleStar.mutate({ id: doc.id, starred: !doc.starred })}
            >
              <Star className={cn("size-4", doc.starred && "fill-accent text-accent")} />
              <span className="hidden sm:inline">{doc.starred ? "Favorited" : "Favorite"}</span>
            </Button>
            <Button variant="outline" aria-label="Copy link to this document" onClick={share}>
              <Share2 className="size-4" />
              <span className="hidden sm:inline">Copy link</span>
            </Button>
            <Button variant="outline" aria-label="Download" onClick={() => void download()}>
              <Download className="size-4" />
              <span className="hidden sm:inline">Download</span>
            </Button>
            <Link href={`/editor/${doc.id}`}>
              <Button>
                <Pencil className="size-4" />
                Edit
              </Button>
            </Link>
          </div>
        </div>

        <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0">
            {doc.extractionStatus === "failed" && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2.5 rounded-card border border-danger/40 bg-danger/5 p-4 text-[13px] leading-5"
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" />
                <span>
                  No text could be extracted from this file, so search and AI features cannot use it. The
                  original file is still stored and can be downloaded.
                </span>
              </div>
            )}

            {showsOriginal ? (
              <section className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
                <div className="flex items-center justify-between border-b border-line px-5 py-3">
                  <span className="text-sm font-medium">
                    Original file
                    <span className="ml-2 font-mono text-xs text-ink-muted">
                      {doc.pages} {doc.pages === 1 ? "page" : "pages"}
                    </span>
                  </span>
                  {fileUrl && (
                    <a
                      href={fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[13px] font-medium text-brand-deep hover:underline"
                    >
                      Open in a new tab
                      <ExternalLink className="size-3.5" />
                    </a>
                  )}
                </div>
                {fileError ? (
                  <p role="alert" className="px-5 py-10 text-center text-sm text-ink-muted">
                    {fileError} You can still download it, and the extracted text stays searchable.
                  </p>
                ) : fileUrl ? (
                  <iframe
                    src={fileUrl}
                    title={`${doc.title} (PDF)`}
                    className="h-[70vh] w-full bg-muted"
                  />
                ) : (
                  <div className="grid h-[70vh] w-full place-items-center bg-muted/40">
                    <span className="flex items-center gap-2 text-sm text-ink-muted">
                      <span
                        aria-hidden
                        className="size-4 animate-spin rounded-full border-2 border-line border-t-brand"
                      />
                      Loading the original file…
                    </span>
                  </div>
                )}
              </section>
            ) : (
              <section className="rounded-card border border-line bg-surface shadow-card">
                <div className="flex items-center justify-between border-b border-line px-5 py-3">
                  <span className="text-sm font-medium">Content</span>
                  <span className="font-mono text-xs text-ink-muted">
                    {formatNumber(doc.words)} words
                  </span>
                </div>
                {doc.content ? (
                  <article
                    className="prose-piq mx-auto max-w-170 px-6 py-10 sm:px-12 sm:py-12"
                    // Content is produced by this app: Markdown is escaped at
                    // extraction time and DOCX goes through mammoth's sanitizer.
                    dangerouslySetInnerHTML={{ __html: doc.content }}
                  />
                ) : (
                  <div className="px-6 py-14">
                    <EmptyState
                      icon={Pencil}
                      title="This document is empty"
                      description="Open the editor to start writing."
                      className="border-0 bg-transparent py-0"
                    >
                      <Link href={`/editor/${doc.id}`}>
                        <Button>Open the editor</Button>
                      </Link>
                    </EmptyState>
                  </div>
                )}
              </section>
            )}
          </div>

          <aside className="flex min-w-0 flex-col gap-4">
            <section className="rounded-card border border-line bg-surface p-5">
              <h2 className="text-sm font-semibold">Details</h2>
              <dl className="mt-3 flex flex-col gap-2 text-[13px]">
                {meta.map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4">
                    <dt className="text-ink-muted">{k}</dt>
                    <dd className="truncate font-mono">{v}</dd>
                  </div>
                ))}
              </dl>
              {doc.tags.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {doc.tags.map((t) => (
                    <Badge key={t}>{t}</Badge>
                  ))}
                </div>
              )}
              <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    void update
                      .mutateAsync({ id: doc.id, patch: { archived: !doc.archived } })
                      .then(() => toast.success(doc.archived ? "Unarchived" : "Archived"))
                      .catch((err) => toast.error("Could not update", errorMessage(err)))
                  }
                >
                  <ArchiveRestore className="size-4" />
                  {doc.archived ? "Unarchive" : "Archive"}
                </Button>
                <Button variant="ghost" size="sm" className="text-danger" onClick={() => setConfirmTrash(true)}>
                  <Trash2 className="size-4" />
                  Move to trash
                </Button>
              </div>
            </section>

            <section className="rounded-card border border-line bg-surface p-5">
              <div
                role="tablist"
                aria-label="Document side panel"
                className="flex rounded-xl bg-surface-2 p-0.5 text-[13px] font-medium"
              >
                {(
                  [
                    ["ai", "AI", Sparkles],
                    ["comments", "Comments", MessageSquare],
                  ] as const
                ).map(([value, label, Icon]) => (
                  <button
                    key={value}
                    role="tab"
                    aria-selected={tab === value}
                    onClick={() => setTab(value)}
                    className={cn(
                      "inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 transition-colors",
                      tab === value ? "bg-surface shadow-card" : "text-ink-muted hover:text-ink",
                    )}
                  >
                    <Icon className="size-3.5" />
                    {label}
                  </button>
                ))}
              </div>
              <div className="mt-4">
                {tab === "ai" ? (
                  <AiPanel documentId={doc.id} documentTitle={doc.title} />
                ) : (
                  <CommentsPanel documentId={doc.id} />
                )}
              </div>
            </section>
          </aside>
        </div>
      </main>

      <ConfirmDialog
        open={confirmTrash}
        onClose={() => setConfirmTrash(false)}
        onConfirm={() =>
          void trash
            .mutateAsync(doc.id)
            .then(() => {
              toast.success(`“${doc.title}” moved to trash`);
              router.push("/dashboard");
            })
            .catch((err) => toast.error("Could not move to trash", errorMessage(err)))
        }
        title={`Move “${doc.title}” to trash?`}
        description="You can restore it from Trash at any time."
        confirmLabel="Move to trash"
        loading={trash.isPending}
      />
    </div>
  );
}
