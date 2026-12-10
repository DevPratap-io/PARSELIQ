"use client";

import {
  CheckSquare,
  Copy,
  FileText,
  Lightbulb,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
} from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { aiApi, errorMessage } from "@/lib/api";
import { useAiStatus } from "@/lib/queries";
import { cn } from "@/lib/cn";
import type { AiResult, AiSource } from "@/lib/types";

type Op = "summary" | "actions" | "ask";

interface Panel {
  op: Op;
  label: string;
  result: AiResult;
  sources?: AiSource[];
  cached: boolean;
}

/**
 * The AI surface shared by the document preview and the editor: one-click
 * summary and action items, plus a question box answered from the document.
 */
export function AiPanel({
  documentId,
  documentTitle,
  compact,
  onInsert,
}: {
  documentId: string;
  documentTitle: string;
  compact?: boolean;
  /** Supplied by the editor so answers can be dropped into the document. */
  onInsert?: (html: string) => void;
}) {
  const toast = useToast();
  const status = useAiStatus();
  const [panels, setPanels] = useState<Panel[]>([]);
  const [busy, setBusy] = useState<Op | null>(null);
  const [question, setQuestion] = useState("");

  const enabled = status.data?.enabled ?? false;

  async function run(op: Op, label: string, work: () => Promise<{ result: AiResult; cached: boolean; sources?: AiSource[] }>) {
    setBusy(op);
    try {
      const { result, cached, sources } = await work();
      setPanels((list) => [{ op, label, result, cached, sources }, ...list.filter((p) => p.op !== op || op === "ask")]);
    } catch (err) {
      toast.error("AI request failed", errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const summarize = () =>
    run("summary", "Summary", async () => {
      const res = await aiApi.summarize(documentId);
      return { result: res.result, cached: res.cached };
    });

  const actionItems = () =>
    run("actions", "Action items", async () => {
      const res = await aiApi.actionItems(documentId);
      return { result: res.result, cached: res.cached };
    });

  const ask = () => {
    const q = question.trim();
    if (!q) return;
    setQuestion("");
    return run("ask", q, async () => {
      const res = await aiApi.ask({ documentId, question: q, scope: "document" });
      return { result: res.result, cached: res.cached, sources: res.sources };
    });
  };

  function copy(text: string) {
    void navigator.clipboard
      .writeText(text)
      .then(() => toast.success("Copied to clipboard"))
      .catch(() => toast.error("Could not copy"));
  }

  function insert(result: AiResult, label: string) {
    if (!onInsert) return;
    const parts = [`<h3>${escapeHtml(label)}</h3>`, `<p>${escapeHtml(result.text)}</p>`];
    if (result.insights.length) {
      parts.push(`<ul>${result.insights.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul>`);
    }
    if (result.actions.length) {
      parts.push(
        `<ul>${result.actions
          .map((a) => `<li>${escapeHtml(a.text)} — ${escapeHtml(a.owner)}, ${escapeHtml(a.due)}</li>`)
          .join("")}</ul>`,
      );
    }
    onInsert(parts.join(""));
    toast.success("Inserted into the document");
  }

  if (!enabled) {
    return (
      <section className={cn("rounded-card border border-line bg-surface p-5", compact && "border-0 p-4")}>
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Sparkles className="size-4 text-accent" />
          AI assistant
        </h2>
        <p className="mt-2 text-[13px] leading-5 text-ink-muted">
          {status.isLoading
            ? "Checking availability…"
            : "AI is not configured on this server. Add a GEMINI_API_KEY to the API environment to enable summaries, action items and document chat."}
        </p>
      </section>
    );
  }

  return (
    <section className={cn("flex min-h-0 flex-col gap-4", compact ? "" : "")}>
      <div className={cn("rounded-card border border-line bg-surface p-5", compact && "rounded-none border-0 border-b p-4")}>
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Sparkles className="size-4 text-accent" />
          AI assistant
        </h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void summarize()} loading={busy === "summary"} disabled={Boolean(busy)}>
            <Sparkles className="size-3.5" />
            Summarize
          </Button>
          <Button variant="outline" size="sm" onClick={() => void actionItems()} loading={busy === "actions"} disabled={Boolean(busy)}>
            <CheckSquare className="size-3.5" />
            Action items
          </Button>
        </div>

        <form
          className="mt-3"
          onSubmit={(e) => {
            e.preventDefault();
            void ask();
          }}
        >
          <div className="flex items-center gap-2 rounded-xl border border-line px-3 focus-within:border-brand">
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about this document…"
              aria-label="Ask a question about this document"
              className="h-10 min-w-0 flex-1 bg-transparent text-sm placeholder:text-ink-muted focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Send question"
              disabled={!question.trim() || Boolean(busy)}
              className="rounded-lg bg-brand p-1.5 text-white transition-colors hover:bg-brand-deep disabled:opacity-50"
            >
              {busy === "ask" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            </button>
          </div>
        </form>
      </div>

      <div className={cn("flex min-h-0 flex-1 flex-col gap-3", compact && "overflow-y-auto px-4 pb-4")}>
        {busy && (
          <div className="flex items-center gap-2 rounded-xl bg-accent-light/60 px-3 py-3 text-[13px]">
            <Loader2 className="size-4 animate-spin" />
            Reading {documentTitle}…
          </div>
        )}
        {!busy && panels.length === 0 && (
          <p className={cn("text-[13px] leading-5 text-ink-muted", compact ? "" : "px-1")}>
            Generate a summary, pull out action items, or ask a question. Answers cite the pages they came
            from.
          </p>
        )}

        {panels.map((panel, i) => (
          <article
            key={`${panel.op}-${i}`}
            className="rounded-card border border-accent/50 bg-accent-light/50 p-4 motion-safe:animate-[fade-up_180ms_ease-out]"
          >
            <div className="flex items-start justify-between gap-2">
              <Badge tone="ai" className="max-w-full truncate">
                {panel.label}
              </Badge>
              <div className="flex shrink-0 items-center gap-1">
                {panel.cached && (
                  <span className="font-mono text-[10px] uppercase text-ink-muted" title="Served from the response cache">
                    cached
                  </span>
                )}
                <button
                  aria-label="Copy answer"
                  onClick={() => copy(asText(panel.result))}
                  className="rounded-lg p-1 text-ink-muted hover:bg-surface hover:text-ink"
                >
                  <Copy className="size-3.5" />
                </button>
                {panel.op === "summary" && (
                  <button
                    aria-label="Regenerate summary"
                    onClick={() => void summarize()}
                    className="rounded-lg p-1 text-ink-muted hover:bg-surface hover:text-ink"
                  >
                    <RefreshCw className="size-3.5" />
                  </button>
                )}
              </div>
            </div>

            {panel.result.text && <p className="mt-2.5 text-[13px] leading-6">{panel.result.text}</p>}

            {panel.result.insights.length > 0 && (
              <ul className="mt-3 flex flex-col gap-1.5">
                {panel.result.insights.map((insight) => (
                  <li key={insight} className="flex gap-2 rounded-lg bg-surface px-3 py-2 text-[13px] leading-5">
                    <Lightbulb className="mt-0.5 size-4 shrink-0 text-accent-ink" />
                    {insight}
                  </li>
                ))}
              </ul>
            )}

            {panel.result.actions.length > 0 && (
              <ul className="mt-3 flex flex-col gap-1.5">
                {panel.result.actions.map((action, j) => (
                  <li
                    key={`${action.text}-${j}`}
                    className="flex gap-2 rounded-lg bg-surface px-3 py-2 text-[13px] leading-5"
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

            {(panel.result.refs.length > 0 || panel.sources?.length) && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-accent/40 pt-2.5">
                <span className="text-xs text-ink-muted">Sources:</span>
                {(panel.result.refs.length
                  ? panel.result.refs
                  : (panel.sources ?? []).map((s) => ({ label: s.heading ?? "Passage", page: s.page }))
                ).map((ref, j) => (
                  <span
                    key={`${ref.label}-${j}`}
                    className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[11px]"
                  >
                    <FileText className="size-3" />
                    {ref.label} · p.{ref.page}
                  </span>
                ))}
              </div>
            )}

            {onInsert && (
              <button
                onClick={() => insert(panel.result, panel.label)}
                className="mt-2.5 text-xs font-medium text-brand-deep hover:underline"
              >
                Insert into document
              </button>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function asText(result: AiResult): string {
  const lines = [result.text];
  if (result.insights.length) lines.push("", ...result.insights.map((i) => `• ${i}`));
  if (result.actions.length)
    lines.push("", ...result.actions.map((a) => `• ${a.text} (${a.owner}, ${a.due})`));
  if (result.refs.length)
    lines.push("", `Sources: ${result.refs.map((r) => `${r.label} p.${r.page}`).join(", ")}`);
  return lines.join("\n");
}
