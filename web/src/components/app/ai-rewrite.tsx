"use client";

import type { Editor } from "@tiptap/react";
import { Loader2, Sparkles, Wand2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Menu, MenuItem } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { aiApi, errorMessage } from "@/lib/api";
import { useAiStatus } from "@/lib/queries";

const MODES = [
  { mode: "rewrite", label: "Rewrite for clarity" },
  { mode: "improve", label: "Improve the writing" },
  { mode: "shorten", label: "Make it shorter" },
  { mode: "expand", label: "Add more detail" },
  { mode: "explain", label: "Explain simply" },
  { mode: "formal", label: "Make it formal" },
  { mode: "casual", label: "Make it conversational" },
] as const;

const MAX_SELECTION = 12000;

/**
 * Rewrites the current selection with Gemini and shows the result side by side
 * before anything replaces the author's own words.
 */
export function AiRewrite({ editor, onApplied }: { editor: Editor; onApplied: () => void }) {
  const toast = useToast();
  const status = useAiStatus();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ label: string; original: string; text: string } | null>(null);

  if (!status.data?.enabled) return null;

  const { from, to } = editor.state.selection;
  const selection = editor.state.doc.textBetween(from, to, "\n").trim();
  const hasSelection = selection.length > 0;

  async function run(mode: string, label: string) {
    if (selection.length > MAX_SELECTION) {
      toast.error("That selection is too long", "Select at most a few pages of text at a time.");
      return;
    }
    setBusy(true);
    try {
      const res = await aiApi.rewrite({ text: selection, mode });
      setResult({ label, original: selection, text: res.result.text });
    } catch (err) {
      toast.error("AI rewrite failed", errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function apply() {
    if (!result) return;
    // Replace exactly what was selected when the request was made.
    editor.chain().focus().insertContentAt({ from, to }, result.text).run();
    setResult(null);
    onApplied();
    toast.success("Replaced the selection");
  }

  return (
    <>
      <Menu
        label="AI writing actions"
        preserveFocus
        trigger={
          busy ? <Loader2 className="size-4 animate-spin text-accent-ink" /> : <Wand2 className="size-4" />
        }
      >
        {(close) => (
          <>
            {!hasSelection ? (
              <p className="px-3 py-2 text-[13px] leading-5 text-ink-muted">
                Select some text in the document first.
              </p>
            ) : (
              MODES.map((m) => (
                <MenuItem
                  key={m.mode}
                  disabled={busy}
                  onClick={() => {
                    close();
                    void run(m.mode, m.label);
                  }}
                >
                  <Sparkles className="size-3.5 text-accent-ink" />
                  {m.label}
                </MenuItem>
              ))
            )}
          </>
        )}
      </Menu>

      <Dialog
        open={Boolean(result)}
        onClose={() => setResult(null)}
        title={result?.label ?? "AI suggestion"}
        description="Nothing changes until you replace the selection."
        width="lg"
      >
        {result && (
          <div className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">Your text</p>
                <p className="mt-2 max-h-60 overflow-y-auto whitespace-pre-wrap rounded-xl border border-line bg-surface-2/50 p-3 text-[13px] leading-6">
                  {result.original}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-accent-ink">Suggestion</p>
                <p className="mt-2 max-h-60 overflow-y-auto whitespace-pre-wrap rounded-xl border border-accent/50 bg-accent-light/50 p-3 text-[13px] leading-6">
                  {result.text}
                </p>
              </div>
            </div>
            <DialogActions>
              <Button variant="outline" onClick={() => setResult(null)}>
                Keep mine
              </Button>
              <Button onClick={apply}>Replace the selection</Button>
            </DialogActions>
          </div>
        )}
      </Dialog>
    </>
  );
}
