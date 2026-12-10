"use client";

import {
  FilePlus2,
  FileText,
  FileUp,
  FolderOpen,
  LayoutGrid,
  List,
  Loader2,
  Menu as MenuIcon,
  Search,
  SearchX,
  Sparkles,
  Star,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useUser } from "@/components/app/auth-provider";
import { DocCard } from "@/components/app/doc-card";
import { MoveDialog } from "@/components/app/move-dialog";
import { RenameDialog } from "@/components/app/rename-dialog";
import { Sidebar } from "@/components/app/sidebar";
import { UploadDialog } from "@/components/app/upload-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { DocCardSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { documentsApi, errorMessage } from "@/lib/api";
import { formatBytes, formatNumber, firstName } from "@/lib/format";
import {
  useAiStatus,
  useCreateDocument,
  useDocuments,
  usePurgeDocument,
  useRestoreDocument,
  useToggleStar,
  useTrashDocument,
  useUpdateDocument,
  useWorkspaceStats,
  useFolders,
} from "@/lib/queries";
import { useUi, type SortKey } from "@/lib/store";
import { cn } from "@/lib/cn";
import { TYPE_LABEL, type Doc, type FileType } from "@/lib/types";

const TYPES: FileType[] = ["pdf", "docx", "md", "txt"];
const PAGE_SIZE = 24;

const VIEW_TITLES: Record<string, string> = {
  all: "All documents",
  recent: "Recent",
  favorites: "Favorites",
  archived: "Archived",
  trash: "Trash",
};

const chipClass = (on: boolean) =>
  cn(
    "h-8 shrink-0 rounded-full border px-3 text-[13px] font-medium transition-colors",
    on
      ? "border-brand bg-brand/10 text-brand-deep"
      : "border-line bg-surface text-ink-muted hover:bg-surface-2 hover:text-ink",
  );

export function DashboardView() {
  const params = useSearchParams();
  const router = useRouter();
  const user = useUser();
  const toast = useToast();

  const view = params.get("view") ?? undefined;
  const folderId = params.get("folder") ?? undefined;

  const {
    layout,
    setLayout,
    sort,
    setSort,
    typeFilter,
    setTypeFilter,
    onlyStarred,
    toggleStarredFilter,
    clearFilters,
    selected,
    toggleSelected,
    clearSelection,
    setSidebarOpen,
  } = useUi();

  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [renaming, setRenaming] = useState<Doc | null>(null);
  const [moving, setMoving] = useState<Doc | null>(null);
  const [movingMany, setMovingMany] = useState<Doc[]>([]);
  const [confirm, setConfirm] = useState<
    | { kind: "trash"; docs: Doc[] }
    | { kind: "purge"; docs: Doc[] }
    | { kind: "emptyTrash" }
    | null
  >(null);

  // Debounce typing so each keystroke does not hit the API.
  useEffect(() => {
    const id = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(id);
  }, [search]);

  /*
   * Paging is stored next to the filters it belongs to, so changing a filter
   * returns to page one without an extra render pass to reset it.
   */
  const filterKey = [view ?? "", folderId ?? "", typeFilter ?? "", onlyStarred, sort, query].join("|");
  const [paging, setPaging] = useState({ filterKey, page: 1 });
  const page = paging.filterKey === filterKey ? paging.page : 1;
  const setPage = (next: number | ((current: number) => number)) =>
    setPaging({ filterKey, page: typeof next === "function" ? next(page) : next });

  const folders = useFolders();
  const folder = folders.data?.folders.find((f) => f.id === folderId);
  const isHome = !view && !folder && !query;

  const listQuery = useMemo(
    () => ({
      q: query || undefined,
      folder: folderId,
      type: typeFilter ?? undefined,
      starred: onlyStarred || view === "favorites" || undefined,
      archived: view === "archived" || undefined,
      trashed: view === "trash" || undefined,
      sort: view === "recent" ? ("modified" as SortKey) : sort,
      page,
      limit: view === "recent" ? 8 : PAGE_SIZE,
    }),
    [query, folderId, typeFilter, onlyStarred, view, sort, page],
  );

  const { data, isLoading, isFetching, isError, error, refetch } = useDocuments(listQuery);
  const stats = useWorkspaceStats();
  const aiStatus = useAiStatus();

  const toggleStar = useToggleStar();
  const update = useUpdateDocument();
  const trash = useTrashDocument();
  const restore = useRestoreDocument();
  const purge = usePurgeDocument();
  const createDoc = useCreateDocument();

  const documents = data?.documents ?? [];
  const selectedDocs = documents.filter((d) => selected.has(d.id));
  const filtersActive = Boolean(typeFilter || onlyStarred || query);
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  const title = folder?.name ?? (view ? VIEW_TITLES[view] ?? "Documents" : `Welcome back, ${firstName(user.name)}`);

  async function newDocument() {
    try {
      const doc = await createDoc.mutateAsync({
        title: "Untitled document",
        folderId: folderId ?? null,
      });
      router.push(`/editor/${doc.id}`);
    } catch (err) {
      toast.error("Could not create the document", errorMessage(err));
    }
  }

  async function download(doc: Doc) {
    try {
      await documentsApi.download(doc.id, doc.originalName ?? `${doc.title}.md`);
    } catch (err) {
      toast.error("Download failed", errorMessage(err));
    }
  }

  async function setArchived(doc: Doc) {
    try {
      await update.mutateAsync({ id: doc.id, patch: { archived: !doc.archived } });
      toast.success(doc.archived ? "Moved out of archive" : `Archived “${doc.title}”`);
    } catch (err) {
      toast.error("Could not update the document", errorMessage(err));
    }
  }

  async function doTrash(docs: Doc[]) {
    try {
      for (const d of docs) await trash.mutateAsync(d.id);
      clearSelection();
      setConfirm(null);
      toast.success(
        docs.length === 1 ? `“${docs[0].title}” moved to trash` : `${docs.length} documents moved to trash`,
        "You can restore them from Trash.",
      );
    } catch (err) {
      toast.error("Could not move to trash", errorMessage(err));
    }
  }

  async function doPurge(docs: Doc[]) {
    try {
      for (const d of docs) await purge.mutateAsync(d.id);
      clearSelection();
      setConfirm(null);
      toast.success(docs.length === 1 ? "Document deleted" : `${docs.length} documents deleted`);
    } catch (err) {
      toast.error("Could not delete", errorMessage(err));
    }
  }

  async function doRestore(doc: Doc) {
    try {
      await restore.mutateAsync(doc.id);
      toast.success(`Restored “${doc.title}”`);
    } catch (err) {
      toast.error("Could not restore", errorMessage(err));
    }
  }

  async function emptyTrash() {
    try {
      const res = await documentsApi.emptyTrash();
      setConfirm(null);
      await refetch();
      void stats.refetch();
      toast.success(`Trash emptied`, `${res.deleted} ${res.deleted === 1 ? "document" : "documents"} deleted.`);
    } catch (err) {
      toast.error("Could not empty the trash", errorMessage(err));
    }
  }

  const cardActions = {
    onStar: (doc: Doc) => toggleStar.mutate({ id: doc.id, starred: !doc.starred }),
    onSelect: (doc: Doc) => toggleSelected(doc.id),
    onMove: (doc: Doc) => setMoving(doc),
    onRename: (doc: Doc) => setRenaming(doc),
    onDownload: (doc: Doc) => void download(doc),
    onArchive: (doc: Doc) => void setArchived(doc),
    onTrash: (doc: Doc) => setConfirm({ kind: "trash", docs: [doc] }),
    onRestore: (doc: Doc) => void doRestore(doc),
    onPurge: (doc: Doc) => setConfirm({ kind: "purge", docs: [doc] }),
  };

  const gridClass =
    layout === "grid"
      ? "grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
      : "flex flex-col gap-2";

  return (
    <div className="flex min-h-screen">
      <Sidebar view={view} folder={folderId} />

      <main className="min-w-0 flex-1 px-5 py-6 sm:px-8 lg:px-10 lg:py-8">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <button
              aria-label="Open navigation"
              onClick={() => setSidebarOpen(true)}
              className="mt-1 rounded-lg p-1.5 text-ink-muted hover:bg-surface-2 lg:hidden"
            >
              <MenuIcon className="size-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold tracking-tight text-balance sm:truncate sm:text-3xl">
                {title}
              </h1>
              <p className="mt-1 text-sm text-ink-muted">
                {isHome
                  ? "Everything you know, organized and searchable."
                  : data
                    ? `${formatNumber(data.total)} ${data.total === 1 ? "document" : "documents"}`
                    : "Loading…"}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button variant="outline" aria-label="Upload documents" onClick={() => setUploadOpen(true)}>
              <FileUp className="size-4" />
              <span className="hidden sm:inline">Upload</span>
            </Button>
            <Button
              aria-label="New document"
              onClick={() => void newDocument()}
              loading={createDoc.isPending}
            >
              <FilePlus2 className="size-4" />
              <span className="hidden sm:inline">New document</span>
            </Button>
          </div>
        </div>

        <label className="relative mt-6 block">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search titles, content and tags…"
            aria-label="Search documents"
            className="h-12 w-full rounded-2xl border border-line bg-surface pl-11 pr-11 text-sm shadow-card placeholder:text-ink-muted focus:border-brand focus:outline-2 focus:outline-brand/20"
          />
          {search && (
            <button
              aria-label="Clear search"
              onClick={() => setSearch("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-ink-muted hover:bg-surface-2"
            >
              <X className="size-4" />
            </button>
          )}
        </label>

        {isHome && <HomePanels aiEnabled={aiStatus.data?.enabled ?? false} />}

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">
            {query ? `Results for “${query}”` : isHome ? "All documents" : title}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {TYPES.map((t) => (
              <button
                key={t}
                aria-pressed={typeFilter === t}
                onClick={() => setTypeFilter(typeFilter === t ? null : t)}
                className={chipClass(typeFilter === t)}
              >
                {TYPE_LABEL[t]}
              </button>
            ))}
            {view !== "favorites" && (
              <button aria-pressed={onlyStarred} onClick={toggleStarredFilter} className={chipClass(onlyStarred)}>
                <Star className="mr-1 inline size-3.5 align-[-2px]" />
                Starred
              </button>
            )}
            <select
              aria-label="Sort documents"
              value={sort}
              onChange={(e) => setSort(e.target.value as SortKey)}
              className="h-8 rounded-lg border border-line bg-surface px-2 text-[13px]"
            >
              <option value="modified">Last modified</option>
              <option value="created">Date added</option>
              <option value="name">Name</option>
              <option value="size">Size</option>
            </select>
            <div className="flex rounded-lg border border-line bg-surface p-0.5">
              {(["grid", "list"] as const).map((l) => (
                <button
                  key={l}
                  aria-label={`${l} view`}
                  aria-pressed={layout === l}
                  onClick={() => setLayout(l)}
                  className={cn(
                    "rounded-md p-1.5 transition-colors",
                    layout === l ? "bg-surface-2 text-ink" : "text-ink-muted hover:text-ink",
                  )}
                >
                  {l === "grid" ? <LayoutGrid className="size-4" /> : <List className="size-4" />}
                </button>
              ))}
            </div>
            {view === "trash" && (data?.total ?? 0) > 0 && (
              <Button variant="outline" size="sm" onClick={() => setConfirm({ kind: "emptyTrash" })}>
                <Trash2 className="size-3.5" />
                Empty trash
              </Button>
            )}
          </div>
        </div>

        {filtersActive && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px]">
            <span className="text-ink-muted">Active filters:</span>
            {typeFilter && <Badge tone="brand">{TYPE_LABEL[typeFilter]}</Badge>}
            {onlyStarred && <Badge tone="brand">Starred</Badge>}
            {query && <Badge tone="brand">“{query}”</Badge>}
            <button
              onClick={() => {
                clearFilters();
                setSearch("");
              }}
              className="inline-flex items-center gap-1 font-medium text-brand-deep hover:underline"
            >
              <X className="size-3" />
              Clear all
            </button>
          </div>
        )}

        {selectedDocs.length > 0 && (
          <div className="sticky top-4 z-20 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-ink px-4 py-2.5 text-sm text-white shadow-float">
            <span>{selectedDocs.length} selected</span>
            <span className="flex flex-wrap gap-1">
              {view !== "trash" ? (
                <>
                  <button
                    onClick={() => setMovingMany(selectedDocs)}
                    className="rounded-lg px-3 py-1 hover:bg-white/10"
                  >
                    Move
                  </button>
                  <button
                    onClick={() => void Promise.all(selectedDocs.map(download))}
                    className="rounded-lg px-3 py-1 hover:bg-white/10"
                  >
                    Download
                  </button>
                  <button
                    onClick={() => setConfirm({ kind: "trash", docs: selectedDocs })}
                    className="rounded-lg px-3 py-1 text-[#FFB1AB] hover:bg-white/10"
                  >
                    Trash
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={() => void Promise.all(selectedDocs.map(doRestore))}
                    className="rounded-lg px-3 py-1 hover:bg-white/10"
                  >
                    Restore
                  </button>
                  <button
                    onClick={() => setConfirm({ kind: "purge", docs: selectedDocs })}
                    className="rounded-lg px-3 py-1 text-[#FFB1AB] hover:bg-white/10"
                  >
                    Delete permanently
                  </button>
                </>
              )}
              <button onClick={clearSelection} className="rounded-lg px-3 py-1 hover:bg-white/10">
                Cancel
              </button>
            </span>
          </div>
        )}

        <div className="mt-4">
          {isLoading ? (
            <div className={gridClass} aria-busy>
              {Array.from({ length: 8 }, (_, i) => (
                <DocCardSkeleton key={i} layout={layout} />
              ))}
            </div>
          ) : isError ? (
            <EmptyState
              icon={SearchX}
              title="Could not load your documents"
              description={errorMessage(error)}
            >
              <Button onClick={() => void refetch()}>Try again</Button>
            </EmptyState>
          ) : documents.length === 0 ? (
            <DashboardEmpty
              query={query}
              filtersActive={filtersActive}
              view={view}
              folderName={folder?.name}
              onUpload={() => setUploadOpen(true)}
              onCreate={() => void newDocument()}
              onClear={() => {
                clearFilters();
                setSearch("");
              }}
            />
          ) : (
            <>
              <div className={cn(gridClass, isFetching && "opacity-60 transition-opacity")}>
                {documents.map((doc) => (
                  <DocCard
                    key={doc.id}
                    doc={doc}
                    layout={layout}
                    selected={selected.has(doc.id)}
                    {...cardActions}
                  />
                ))}
              </div>

              {totalPages > 1 && (
                <nav className="mt-6 flex items-center justify-center gap-2" aria-label="Pagination">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <span className="px-2 font-mono text-[13px] text-ink-muted">
                    Page {page} of {totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!data?.hasMore}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                  {isFetching && <Loader2 className="size-4 animate-spin text-ink-muted" />}
                </nav>
              )}
            </>
          )}
        </div>
      </main>

      <UploadDialog open={uploadOpen} onClose={() => setUploadOpen(false)} defaultFolderId={folderId} />
      <RenameDialog doc={renaming} onClose={() => setRenaming(null)} />
      <MoveDialog doc={moving} onClose={() => setMoving(null)} />
      <MoveDialog docs={movingMany} onClose={() => setMovingMany([])} />

      <ConfirmDialog
        open={confirm?.kind === "trash"}
        onClose={() => setConfirm(null)}
        onConfirm={() => confirm?.kind === "trash" && void doTrash(confirm.docs)}
        title={
          confirm?.kind === "trash" && confirm.docs.length === 1
            ? `Move “${confirm.docs[0].title}” to trash?`
            : `Move ${confirm?.kind === "trash" ? confirm.docs.length : 0} documents to trash?`
        }
        description="Trashed documents stay recoverable until you delete them permanently."
        confirmLabel="Move to trash"
        loading={trash.isPending}
      />
      <ConfirmDialog
        open={confirm?.kind === "purge"}
        onClose={() => setConfirm(null)}
        onConfirm={() => confirm?.kind === "purge" && void doPurge(confirm.docs)}
        title="Delete permanently?"
        description="The document, its stored file, its comments and its AI index are removed. This cannot be undone."
        confirmLabel="Delete permanently"
        loading={purge.isPending}
      />
      <ConfirmDialog
        open={confirm?.kind === "emptyTrash"}
        onClose={() => setConfirm(null)}
        onConfirm={() => void emptyTrash()}
        title="Empty the trash?"
        description="Every document in the trash is deleted permanently, along with its files and comments."
        confirmLabel="Empty trash"
      />
    </div>
  );
}

function HomePanels({ aiEnabled }: { aiEnabled: boolean }) {
  const { data, isLoading } = useWorkspaceStats();
  const stats = data?.stats;

  const tiles = [
    { label: "Documents", value: stats ? formatNumber(stats.total) : "—", icon: FileText },
    { label: "Favorites", value: stats ? formatNumber(stats.starred) : "—", icon: Star },
    { label: "Words stored", value: stats ? formatNumber(stats.words) : "—", icon: FileText },
    { label: "Storage used", value: stats ? formatBytes(stats.size) : "—", icon: FolderOpen },
  ];

  return (
    <>
      <section className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Workspace overview">
        {tiles.map((tile) => (
          <div key={tile.label} className="rounded-card border border-line bg-surface p-4 shadow-card">
            <p className="text-[13px] text-ink-muted">{tile.label}</p>
            <p className="mt-1 font-mono text-2xl font-semibold tracking-tight">
              {isLoading ? "…" : tile.value}
            </p>
          </div>
        ))}
      </section>

      <section className="mt-6 grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="rounded-card border border-accent/50 bg-accent-light/60 p-5">
          <Badge tone="ai">
            <Sparkles className="mr-1 size-3" />
            AI Assistant
          </Badge>
          {aiEnabled ? (
            <>
              <p className="mt-3 text-sm leading-6">
                Ask questions about any document and get answers with page-level citations, or generate a
                summary, key insights and action items in one click.
              </p>
              <Link
                href="/assistant"
                className="mt-3 inline-block text-sm font-medium text-brand-deep hover:underline"
              >
                Open the assistant →
              </Link>
            </>
          ) : (
            <p className="mt-3 text-sm leading-6">
              AI features are not configured on this server yet. Add a <code>GEMINI_API_KEY</code> to the API
              environment to turn on summaries, rewriting and document chat.
            </p>
          )}
        </div>

        <div className="rounded-card border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold">Recently updated</h2>
          {isLoading ? (
            <p className="mt-3 text-[13px] text-ink-muted">Loading…</p>
          ) : data?.recent.length ? (
            <ul className="mt-3 flex flex-col gap-2.5 text-[13px]">
              {data.recent.map((doc) => (
                <li key={doc.id} className="min-w-0">
                  <Link href={`/documents/${doc.id}`} className="truncate font-medium hover:text-brand-deep">
                    {doc.title}
                  </Link>
                  <span className="block text-xs text-ink-muted">
                    {doc.folderName ? `${doc.folderName} · ` : ""}
                    {TYPE_LABEL[doc.type]}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-[13px] leading-5 text-ink-muted">
              Nothing yet. Upload a file or create a document to get started.
            </p>
          )}
        </div>
      </section>
    </>
  );
}

function DashboardEmpty({
  query,
  filtersActive,
  view,
  folderName,
  onUpload,
  onCreate,
  onClear,
}: {
  query: string;
  filtersActive: boolean;
  view?: string;
  folderName?: string;
  onUpload: () => void;
  onCreate: () => void;
  onClear: () => void;
}) {
  if (filtersActive) {
    return (
      <EmptyState
        icon={SearchX}
        title={query ? `No results for “${query}”` : "No documents match these filters"}
        description="Try a different keyword, or clear the filters to see everything."
      >
        <Button variant="outline" onClick={onClear}>
          Clear filters
        </Button>
      </EmptyState>
    );
  }
  if (view === "trash") {
    return <EmptyState icon={Trash2} title="Trash is empty" description="Deleted documents appear here until you remove them for good." />;
  }
  if (view === "archived") {
    return <EmptyState icon={FolderOpen} title="Nothing archived" description="Archive documents you want out of the way but not deleted." />;
  }
  if (view === "favorites") {
    return <EmptyState icon={Star} title="No favorites yet" description="Star a document to keep it within reach." />;
  }
  return (
    <EmptyState
      icon={FolderOpen}
      title={folderName ? `“${folderName}” is empty` : "Your workspace is empty"}
      description="Upload a PDF, Word file, Markdown note or plain text file — ParseIQ extracts the text, makes it searchable and gets it ready for AI."
    >
      <Button onClick={onUpload}>
        <FileUp className="size-4" />
        Upload a document
      </Button>
      <Button variant="outline" onClick={onCreate}>
        <FilePlus2 className="size-4" />
        Create a blank document
      </Button>
    </EmptyState>
  );
}
