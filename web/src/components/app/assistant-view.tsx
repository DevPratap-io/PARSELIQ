"use client";

import {
  CheckSquare,
  FileText,
  Globe,
  Lightbulb,
  Loader2,
  Menu as MenuIcon,
  MessageSquarePlus,
  MoreHorizontal,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Sidebar } from "@/components/app/sidebar";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { aiApi, errorMessage } from "@/lib/api";
import { formatRelative } from "@/lib/format";
import {
  keys,
  useAiStatus,
  useAiUsage,
  useConversation,
  useConversations,
  useDocuments,
} from "@/lib/queries";
import { useUi } from "@/lib/store";
import { cn } from "@/lib/cn";
import type { ChatMessage } from "@/lib/types";

const SUGGESTIONS = [
  "Summarize this document in five bullets",
  "What are the key risks mentioned?",
  "List every action item with its owner",
  "Explain the main argument in plain language",
];

type Scope = "document" | "workspace";

export function AssistantView() {
  const toast = useToast();
  const qc = useQueryClient();
  const { setSidebarOpen } = useUi();

  const status = useAiStatus();
  const usage = useAiUsage();
  const conversations = useConversations();
  // Every non-trashed document is selectable as context.
  const docs = useDocuments({ limit: 60, sort: "modified" });

  const [conversationId, setConversationId] = useState<string | null>(null);
  // Empty means "not chosen yet": the newest document is then used.
  const [chosenDocumentId, setChosenDocumentId] = useState<string>("");
  const [scope, setScope] = useState<Scope>("document");
  const [input, setInput] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const thread = useConversation(conversationId);
  const messages: ChatMessage[] = thread.data?.messages ?? [];
  const enabled = status.data?.enabled ?? false;
  const documents = docs.data?.documents ?? [];
  const documentId =
    chosenDocumentId && documents.some((d) => d.id === chosenDocumentId)
      ? chosenDocumentId
      : (documents[0]?.id ?? "");
  const selectedDoc = documents.find((d) => d.id === documentId);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, pending]);

  async function send(question: string) {
    const q = question.trim();
    if (!q || pending) return;
    if (scope === "document" && !documentId) {
      toast.error("Choose a document first");
      return;
    }
    setInput("");
    setPending(q);
    try {
      const res = await aiApi.ask({
        question: q,
        documentId: scope === "document" ? documentId : undefined,
        scope,
        conversationId: conversationId ?? undefined,
      });
      setConversationId(res.conversationId);
      await Promise.all([
        qc.invalidateQueries({ queryKey: keys.conversation(res.conversationId) }),
        qc.invalidateQueries({ queryKey: keys.conversations }),
        qc.invalidateQueries({ queryKey: keys.aiUsage }),
      ]);
    } catch (err) {
      toast.error("The assistant could not answer", errorMessage(err));
    } finally {
      setPending(null);
    }
  }

  async function removeConversation(id: string) {
    try {
      await aiApi.deleteConversation(id);
      if (conversationId === id) setConversationId(null);
      void qc.invalidateQueries({ queryKey: keys.conversations });
    } catch (err) {
      toast.error("Could not delete the conversation", errorMessage(err));
    }
  }

  const contextLabel =
    scope === "workspace" ? "your whole workspace" : (selectedDoc?.title ?? "a document");

  return (
    <div className="flex h-screen">
      <Sidebar />

      {/* Conversation history */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-line bg-surface-2/40 p-3 xl:flex">
        <Button onClick={() => setConversationId(null)} className="w-full">
          <MessageSquarePlus className="size-4" />
          New conversation
        </Button>
        <p className="mt-5 px-2 text-xs font-medium uppercase tracking-wide text-ink-muted">History</p>
        <div className="mt-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
          {conversations.isLoading && <p className="px-2 py-2 text-[13px] text-ink-muted">Loading…</p>}
          {conversations.data?.length === 0 && (
            <p className="px-2 py-2 text-[13px] leading-5 text-ink-muted">
              Your conversations will be listed here.
            </p>
          )}
          {conversations.data?.map((c) => (
            <div key={c.id} className="group/row flex items-center gap-1">
              <button
                onClick={() => setConversationId(c.id)}
                className={cn(
                  "min-w-0 flex-1 rounded-lg px-3 py-2 text-left text-[13px] transition-colors",
                  conversationId === c.id
                    ? "bg-surface font-medium shadow-card"
                    : "text-ink-muted hover:bg-surface hover:text-ink",
                )}
              >
                <span className="line-clamp-1">{c.title}</span>
                <span className="block text-xs text-ink-muted">
                  {c.documentTitle ? `${c.documentTitle} · ` : ""}
                  {formatRelative(c.lastMessageAt)}
                </span>
              </button>
              <button
                aria-label={`Delete “${c.title}”`}
                onClick={() => void removeConversation(c.id)}
                className="rounded-lg p-1.5 text-ink-muted opacity-0 transition-opacity hover:text-danger focus:opacity-100 group-hover/row:opacity-100"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
        {usage.data && (
          <p className="mt-3 border-t border-line pt-3 px-2 font-mono text-[11px] text-ink-muted">
            {usage.data.today.requests}/{usage.data.today.limit} AI requests today
          </p>
        )}
      </aside>

      {/* Conversation */}
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 sm:px-8 sm:py-4">
          <h1 className="flex items-center gap-2 text-lg font-semibold">
            <button
              aria-label="Open navigation"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-1 text-ink-muted hover:bg-surface-2 lg:hidden"
            >
              <MenuIcon className="size-5" />
            </button>
            <Sparkles className="size-5 text-accent" />
            AI Assistant
          </h1>

          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <div className="xl:hidden">
              <Menu label="Conversations" trigger={<MoreHorizontal className="size-5" />}>
                {(close) => (
                  <>
                    <MenuItem
                      onClick={() => {
                        close();
                        setConversationId(null);
                      }}
                    >
                      <MessageSquarePlus className="size-4" />
                      New conversation
                    </MenuItem>
                    {conversations.data?.length ? <MenuSeparator /> : null}
                    {conversations.data?.slice(0, 8).map((c) => (
                      <MenuItem
                        key={c.id}
                        onClick={() => {
                          close();
                          setConversationId(c.id);
                        }}
                      >
                        <span className="line-clamp-1">{c.title}</span>
                      </MenuItem>
                    ))}
                  </>
                )}
              </Menu>
            </div>
            <div className="flex rounded-lg border border-line bg-surface p-0.5">
              {(
                [
                  ["document", "One document", FileText],
                  ["workspace", "Whole workspace", Globe],
                ] as const
              ).map(([value, label, Icon]) => (
                <button
                  key={value}
                  aria-pressed={scope === value}
                  onClick={() => setScope(value)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition-colors",
                    scope === value ? "bg-surface-2 font-medium text-ink" : "text-ink-muted hover:text-ink",
                  )}
                >
                  <Icon className="size-3.5" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              ))}
            </div>
            {scope === "document" && (
              <label className="flex items-center gap-2 text-ink-muted">
                <span className="sr-only sm:not-sr-only">Context</span>
                <select
                  value={documentId}
                  onChange={(e) => {
                    setChosenDocumentId(e.target.value);
                    setConversationId(null);
                  }}
                  className="h-9 max-w-50 rounded-lg border border-line bg-surface px-2 text-sm text-ink"
                >
                  {documents.length === 0 && <option value="">No documents yet</option>}
                  {documents.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
          <div className="mx-auto flex max-w-180 flex-col gap-5">
            {!enabled && !status.isLoading && (
              <EmptyState
                icon={Sparkles}
                title="AI is not configured"
                description="Add a GEMINI_API_KEY to the API environment and restart the server to enable the assistant. Everything else in ParseIQ works without it."
              />
            )}

            {enabled && documents.length === 0 && !docs.isLoading && (
              <EmptyState
                icon={FileText}
                title="Nothing to ask about yet"
                description="Upload a document and ParseIQ will extract its text, index it and let you ask questions with page-level citations."
              >
                <Link href="/dashboard">
                  <Button>Go to your documents</Button>
                </Link>
              </EmptyState>
            )}

            {enabled && documents.length > 0 && messages.length === 0 && !pending && (
              <div className="mt-6 flex flex-col items-center text-center">
                <span className="grid size-14 place-items-center rounded-2xl bg-accent-light text-accent-ink">
                  <Sparkles className="size-6" />
                </span>
                <h2 className="mt-4 text-xl font-semibold tracking-tight sm:text-2xl">
                  Ask anything about {contextLabel}
                </h2>
                <p className="mt-1 text-sm text-ink-muted">
                  Answers are drawn only from your documents and cite the pages they came from.
                </p>
                <div className="mt-6 grid w-full gap-3 sm:grid-cols-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      onClick={() => void send(s)}
                      className="rounded-xl border border-line bg-surface p-4 text-left text-sm transition-colors hover:border-accent hover:bg-accent-light/50"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {thread.isLoading && conversationId && (
              <p className="text-sm text-ink-muted">Loading conversation…</p>
            )}

            {messages.map((message) =>
              message.role === "user" ? (
                <div
                  key={message.id}
                  className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-brand px-4 py-2.5 text-sm text-white"
                >
                  {message.text}
                </div>
              ) : (
                <article
                  key={message.id}
                  className="rounded-card border border-line bg-surface p-5 shadow-card motion-safe:animate-[fade-up_180ms_ease-out]"
                >
                  <Badge tone="ai">
                    <Sparkles className="mr-1 size-3" />
                    ParseIQ AI
                  </Badge>
                  {message.text && <p className="mt-3 text-sm leading-6">{message.text}</p>}

                  {message.insights.length > 0 && (
                    <ul className="mt-3 flex flex-col gap-2">
                      {message.insights.map((insight) => (
                        <li
                          key={insight}
                          className="flex gap-2 rounded-lg bg-accent-light/60 px-3 py-2 text-[13px] leading-5"
                        >
                          <Lightbulb className="mt-0.5 size-4 shrink-0 text-accent-ink" />
                          {insight}
                        </li>
                      ))}
                    </ul>
                  )}

                  {message.actions.length > 0 && (
                    <ul className="mt-3 flex flex-col gap-2">
                      {message.actions.map((action, i) => (
                        <li
                          key={`${action.text}-${i}`}
                          className="flex gap-2 rounded-lg border border-line px-3 py-2 text-[13px] leading-5"
                        >
                          <CheckSquare className="mt-0.5 size-4 shrink-0 text-brand" />
                          <span>
                            {action.text}
                            <span className="block text-xs text-ink-muted">
                              {action.owner} · {action.due}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {message.refs.length > 0 && (
                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                      <span className="text-xs text-ink-muted">Sources:</span>
                      {message.refs.map((ref, i) => (
                        <span
                          key={`${ref.label}-${i}`}
                          className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs"
                        >
                          <FileText className="size-3" />
                          {ref.label} · p.{ref.page}
                        </span>
                      ))}
                    </div>
                  )}
                </article>
              ),
            )}

            {pending && (
              <>
                <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-brand px-4 py-2.5 text-sm text-white">
                  {pending}
                </div>
                <div className="flex items-center gap-2 text-sm text-ink-muted">
                  <Loader2 className="size-4 animate-spin" />
                  Reading {contextLabel}…
                </div>
              </>
            )}
            <div ref={endRef} />
          </div>
        </div>

        <form
          className="border-t border-line bg-surface px-4 py-4 sm:px-8"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          <div className="mx-auto flex max-w-180 items-center gap-2 rounded-2xl border border-line bg-surface px-4 shadow-card focus-within:border-brand">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={enabled ? `Ask about ${contextLabel}…` : "AI is not configured on this server"}
              aria-label="Your question"
              disabled={!enabled || Boolean(pending)}
              className="h-12 min-w-0 flex-1 bg-transparent text-sm placeholder:text-ink-muted focus:outline-none disabled:cursor-not-allowed"
            />
            <button
              type="submit"
              aria-label="Send message"
              disabled={!input.trim() || Boolean(pending) || !enabled}
              className="rounded-xl bg-brand p-2 text-white transition-colors hover:bg-brand-deep disabled:opacity-50"
            >
              <Send className="size-4" />
            </button>
          </div>
          {status.data?.chatModel && (
            <p className="mx-auto mt-2 max-w-180 font-mono text-[11px] text-ink-muted">
              {status.data.chatModel} · answers come only from your own documents
            </p>
          )}
        </form>
      </main>
    </div>
  );
}
