"use client";

import { CharacterCount, Placeholder } from "@tiptap/extensions";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { TaskItem } from "@tiptap/extension-task-item";
import { TaskList } from "@tiptap/extension-task-list";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CloudOff,
  History,
  Loader2,
  MessageSquare,
  Save,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AiPanel } from "@/components/app/ai-panel";
import { CommentsPanel } from "@/components/app/comments-panel";
import { Presence } from "@/components/app/presence";
import { EditorToolbar } from "@/components/app/editor-toolbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { documentsApi, errorMessage } from "@/lib/api";
import { formatNumber, formatWhen } from "@/lib/format";
import { useDocument, useRefreshDocuments, useVersions } from "@/lib/queries";
import { useDocumentRealtime } from "@/lib/socket";
import { cn } from "@/lib/cn";

type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";
const AUTOSAVE_MS = 1200;

export function EditorView({ id }: { id: string }) {
  const toast = useToast();
  const refreshLists = useRefreshDocuments();
  const { data: doc, isLoading, isError, error } = useDocument(id);

  const [title, setTitle] = useState("");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [showVersions, setShowVersions] = useState(false);
  const [rail, setRail] = useState<"ai" | "comments">("ai");

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadedFor = useRef<string | null>(null);
  // Snapshot only on explicit saves, so autosave does not fill the history.
  const wantsSnapshot = useRef(false);

  const { people, connected } = useDocumentRealtime(doc ? id : undefined);
  const versions = useVersions(id, showVersions);

  const editor = useEditor(
    {
      immediatelyRender: false,
      // TipTap 3 does not re-render on transactions by default, which would
      // leave the toolbar states, the outline and the word counts stale.
      shouldRerenderOnTransaction: true,
      extensions: [
        StarterKit.configure({
          heading: { levels: [1, 2, 3] },
          link: {
            openOnClick: false,
            autolink: true,
            protocols: ["http", "https", "mailto"],
            HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
          },
        }),
        Placeholder.configure({ placeholder: "Start writing, or paste text from anywhere…" }),
        Table.configure({ resizable: true }),
        TableRow,
        TableHeader,
        TableCell,
        TaskList,
        TaskItem.configure({ nested: true }),
        CharacterCount,
      ],
      editorProps: {
        attributes: {
          class: "prose-piq focus:outline-none min-h-[60vh]",
          "aria-label": "Document content",
        },
      },
      onUpdate: () => scheduleSave(),
    },
    [id],
  );

  const save = useCallback(
    async (opts: { snapshot?: boolean } = {}) => {
      if (!editor) return;
      setSaveState("saving");
      try {
        const updated = await documentsApi.update(id, {
          title: title.trim() || "Untitled document",
          content: editor.getHTML(),
          snapshot: opts.snapshot ?? false,
        });
        setSaveState("saved");
        setLastSavedAt(updated.updatedAt);
        refreshLists();
        if (opts.snapshot) {
          void versions.refetch();
          toast.success("Version saved", "You can restore it from version history.");
        }
      } catch (err) {
        setSaveState("error");
        toast.error("Could not save", errorMessage(err));
      }
    },
    [editor, id, title, refreshLists, toast, versions],
  );

  const scheduleSave = useCallback(() => {
    setSaveState("dirty");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void save({ snapshot: wantsSnapshot.current });
      wantsSnapshot.current = false;
    }, AUTOSAVE_MS);
  }, [save]);

  // Load the document into the editor once per document id.
  useEffect(() => {
    if (!doc || !editor || loadedFor.current === doc.id) return;
    loadedFor.current = doc.id;
    setTitle(doc.title);
    setLastSavedAt(doc.updatedAt);
    editor.commands.setContent(doc.content || "<p></p>", { emitUpdate: false });
    setSaveState("idle");
  }, [doc, editor]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // Warn before leaving with an unsaved change in flight.
  useEffect(() => {
    if (saveState !== "dirty" && saveState !== "saving") return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [saveState]);

  // Cmd/Ctrl+S saves a version instead of printing the page.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (timer.current) clearTimeout(timer.current);
        void save({ snapshot: true });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [save]);

  // useEditor re-renders this component on every transaction, so deriving the
  // outline inline keeps it in step with the document without a stale memo.
  const outline: { level: number; text: string; pos: number }[] = [];
  if (editor) {
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "heading") {
        outline.push({ level: node.attrs.level as number, text: node.textContent, pos });
      }
    });
  }

  async function restoreVersion(versionId: string) {
    try {
      const updated = await documentsApi.restoreVersion(id, versionId);
      editor?.commands.setContent(updated.content || "<p></p>", { emitUpdate: false });
      setTitle(updated.title);
      setLastSavedAt(updated.updatedAt);
      setSaveState("saved");
      setShowVersions(false);
      void versions.refetch();
      refreshLists();
      toast.success("Version restored", "The previous content was kept as a new version.");
    } catch (err) {
      toast.error("Could not restore that version", errorMessage(err));
    }
  }

  if (isLoading || !editor) {
    return (
      <div className="grid h-screen grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)_340px]">
        <div className="hidden border-r border-line bg-surface p-4 lg:block">
          <Skeleton className="h-4 w-32" />
        </div>
        <div className="space-y-4 p-8">
          <Skeleton className="h-8 w-72" />
          <Skeleton className="h-[60vh] w-full rounded-card" />
        </div>
        <div className="hidden border-l border-line bg-surface p-4 lg:block">
          <Skeleton className="h-4 w-24" />
        </div>
      </div>
    );
  }

  if (isError || !doc) {
    return (
      <div className="grid min-h-screen place-items-center px-6">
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
      </div>
    );
  }

  const words = editor.storage.characterCount.words();
  const characters = editor.storage.characterCount.characters();

  return (
    <div className="grid min-h-screen grid-cols-1 bg-bg lg:h-screen lg:grid-cols-[240px_minmax(0,1fr)_340px]">
      {/* Left rail: navigation and outline */}
      <aside className="hidden min-h-0 flex-col border-r border-line bg-surface px-3 py-4 lg:flex">
        <Link
          href={`/documents/${doc.id}`}
          className="flex items-center gap-2 px-2 text-sm font-medium text-ink-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="size-4" />
          Back to document
        </Link>

        <div className="mt-5 min-h-0 flex-1 overflow-y-auto">
          <p className="px-2 text-xs font-medium uppercase tracking-wide text-ink-muted">Outline</p>
          {outline.length === 0 ? (
            <p className="mt-2 px-2 text-[13px] leading-5 text-ink-muted">
              Add headings and they will appear here.
            </p>
          ) : (
            <ol className="mt-1 flex flex-col">
              {outline.map((item, i) => (
                <li key={`${item.pos}-${i}`}>
                  <button
                    onClick={() => editor.chain().focus().setTextSelection(item.pos + 1).scrollIntoView().run()}
                    style={{ paddingLeft: `${0.5 + (item.level - 1) * 0.75}rem` }}
                    className="block w-full truncate rounded-lg py-1.5 pr-2 text-left text-[13px] text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink"
                  >
                    {item.text || "Untitled heading"}
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>

        <dl className="mt-4 flex flex-col gap-1 border-t border-line pt-3 px-2 text-xs text-ink-muted">
          <div className="flex justify-between">
            <dt>Words</dt>
            <dd className="font-mono">{formatNumber(words)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Characters</dt>
            <dd className="font-mono">{formatNumber(characters)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Versions</dt>
            <dd className="font-mono">{formatNumber(doc.versionCount)}</dd>
          </div>
        </dl>
      </aside>

      {/* Centre: title, toolbar, editor */}
      <section className="flex min-h-[70vh] min-w-0 flex-col lg:min-h-0">
        <header className="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-4 py-3 sm:px-6">
          <Link href={`/documents/${doc.id}`} aria-label="Back to document" className="lg:hidden">
            <ArrowLeft className="size-5 text-ink-muted" />
          </Link>
          <input
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              scheduleSave();
            }}
            aria-label="Document title"
            placeholder="Untitled document"
            className="min-w-0 flex-1 bg-transparent text-lg font-semibold tracking-tight placeholder:text-ink-muted focus:outline-none"
          />
          <SaveIndicator state={saveState} lastSavedAt={lastSavedAt} />
          <Presence people={people} connected={connected} />
          <Button
            variant="outline"
            size="sm"
            aria-label="Save version"
            onClick={() => {
              if (timer.current) clearTimeout(timer.current);
              void save({ snapshot: true });
            }}
            loading={saveState === "saving"}
          >
            <Save className="size-3.5" />
            <span className="hidden sm:inline">Save version</span>
          </Button>
          <Button variant="outline" size="sm" aria-label="Version history" onClick={() => setShowVersions(true)}>
            <History className="size-3.5" />
            <span className="hidden sm:inline">History</span>
          </Button>
        </header>

        <EditorToolbar editor={editor} onAiEdit={scheduleSave} />

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-8 sm:px-6 sm:py-10">
          <div
            onClick={() => editor.chain().focus().run()}
            className="mx-auto max-w-195 cursor-text rounded-card border border-line bg-surface px-6 py-10 shadow-card sm:px-16 sm:py-14"
          >
            <EditorContent editor={editor} />
          </div>
        </div>
      </section>

      {/* Right rail: AI and comments */}
      <aside className="flex min-h-0 flex-col border-t border-line bg-surface lg:border-l lg:border-t-0">
        <div className="border-b border-line p-3">
          <div role="tablist" aria-label="Side panel" className="flex rounded-xl bg-surface-2 p-0.5 text-[13px] font-medium">
            {(
              [
                ["ai", "AI assistant", Sparkles],
                ["comments", "Comments", MessageSquare],
              ] as const
            ).map(([value, label, Icon]) => (
              <button
                key={value}
                role="tab"
                aria-selected={rail === value}
                onClick={() => setRail(value)}
                className={cn(
                  "inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 transition-colors",
                  rail === value ? "bg-surface shadow-card" : "text-ink-muted hover:text-ink",
                )}
              >
                <Icon className="size-3.5" />
                {label}
              </button>
            ))}
          </div>
        </div>

        {rail === "ai" ? (
          <AiPanel
            documentId={doc.id}
            documentTitle={doc.title}
            compact
            onInsert={(html) => {
              editor.chain().focus().insertContent(html).run();
              scheduleSave();
            }}
          />
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <CommentsPanel documentId={doc.id} />
          </div>
        )}
      </aside>

      <Dialog
        open={showVersions}
        onClose={() => setShowVersions(false)}
        title="Version history"
        description="Every explicit save adds a version. Restoring one keeps the current content as a new version."
      >
        {versions.isLoading ? (
          <p className="text-[13px] text-ink-muted">Loading…</p>
        ) : (
          <ul className="flex flex-col gap-2">
            <li className="flex items-center justify-between gap-4 rounded-xl border border-line bg-surface-2/50 px-4 py-3">
              <span className="text-[13px]">
                <span className="font-medium">Current version</span>
                <span className="block font-mono text-xs text-ink-muted">
                  {formatWhen(lastSavedAt ?? doc.updatedAt)} · {formatNumber(words)} words
                </span>
              </span>
              <Badge tone="success">Live</Badge>
            </li>
            {versions.data?.versions.length === 0 && (
              <li className="px-1 text-[13px] leading-5 text-ink-muted">
                No saved versions yet. Press <kbd className="rounded bg-muted px-1">Ctrl</kbd>+
                <kbd className="rounded bg-muted px-1">S</kbd> or use “Save version” to create one.
              </li>
            )}
            {versions.data?.versions.map((version) => (
              <li
                key={version.id}
                className="flex items-center justify-between gap-4 rounded-xl border border-line px-4 py-3"
              >
                <span className="min-w-0 text-[13px]">
                  <span className="block truncate font-medium">{version.title}</span>
                  <span className="block font-mono text-xs text-ink-muted">
                    {formatWhen(version.savedAt)} · {formatNumber(version.words)} words
                  </span>
                </span>
                <Button variant="outline" size="sm" onClick={() => void restoreVersion(version.id)}>
                  Restore
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Dialog>
    </div>
  );
}

function SaveIndicator({ state, lastSavedAt }: { state: SaveState; lastSavedAt: string | null }) {
  const content = {
    idle: lastSavedAt ? (
      <>
        <Check className="size-3.5 text-success" />
        Saved {formatWhen(lastSavedAt)}
      </>
    ) : null,
    dirty: (
      <>
        <span aria-hidden className="size-1.5 rounded-full bg-accent" />
        Unsaved changes
      </>
    ),
    saving: (
      <>
        <Loader2 className="size-3.5 animate-spin" />
        Saving…
      </>
    ),
    saved: (
      <>
        <Check className="size-3.5 text-success" />
        Saved
      </>
    ),
    error: (
      <>
        <CloudOff className="size-3.5 text-danger" />
        Not saved
      </>
    ),
  }[state];

  if (!content) return null;
  return (
    <span aria-live="polite" className="flex shrink-0 items-center gap-1.5 text-[13px] text-ink-muted">
      {content}
    </span>
  );
}
