"use client";

import { Check, MessageSquare, Trash2 } from "lucide-react";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Avatar } from "@/components/app/avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { errorMessage } from "@/lib/api";
import { formatRelative } from "@/lib/format";
import { keys, useComments, useCreateComment, useDeleteComment, useUpdateComment } from "@/lib/queries";
import { useDocumentRealtime } from "@/lib/socket";
import { cn } from "@/lib/cn";
import type { Comment } from "@/lib/types";

/** Renders @mentions as highlighted chips without allowing raw HTML through. */
function Body({ text }: { text: string }) {
  const parts = text.split(/(@[a-zA-Z0-9._-]+)/g);
  return (
    <p className="whitespace-pre-wrap text-[13px] leading-5">
      {parts.map((part, i) =>
        part.startsWith("@") ? (
          <span key={i} className="rounded bg-accent-light px-1 font-medium text-accent-ink">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </p>
  );
}

export function CommentsPanel({ documentId }: { documentId: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const { data: comments, isLoading } = useComments(documentId);
  const create = useCreateComment(documentId);
  const update = useUpdateComment(documentId);
  const remove = useDeleteComment(documentId);

  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [showResolved, setShowResolved] = useState(false);

  const invalidate = () => void qc.invalidateQueries({ queryKey: keys.comments(documentId) });

  // Live updates from everyone else viewing the same document.
  const { people, connected } = useDocumentRealtime(documentId, {
    onComment: invalidate,
    onCommentUpdated: invalidate,
    onCommentDeleted: invalidate,
  });

  async function post(body: string, parentId?: string | null) {
    if (!body.trim()) return;
    try {
      await create.mutateAsync({ body: body.trim(), parentId: parentId ?? null });
      setDraft("");
      setReplyDraft("");
      setReplyTo(null);
    } catch (err) {
      toast.error("Could not post the comment", errorMessage(err));
    }
  }

  const roots = (comments ?? []).filter((c) => !c.parentId && (showResolved || !c.resolved));
  const repliesOf = (id: string) => (comments ?? []).filter((c) => c.parentId === id);
  const resolvedCount = (comments ?? []).filter((c) => !c.parentId && c.resolved).length;

  function Item({ comment, isReply }: { comment: Comment; isReply?: boolean }) {
    const replies = isReply ? [] : repliesOf(comment.id);
    return (
      <li className={cn("rounded-xl border border-line bg-surface p-3", isReply && "border-0 bg-surface-2/50 p-2.5")}>
        <div className="flex items-start gap-2.5">
          <Avatar
            initials={comment.author?.initials ?? "?"}
            src={comment.author?.avatarUrl}
            size="sm"
            title={comment.author?.name}
          />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium">
              {comment.author?.name ?? "Unknown"}
              <span className="ml-2 font-normal text-xs text-ink-muted">
                {formatRelative(comment.createdAt)}
              </span>
            </p>
            <div className="mt-1">
              <Body text={comment.body} />
            </div>
            {!isReply && (
              <div className="mt-2 flex items-center gap-3 text-xs">
                <button
                  onClick={() => setReplyTo(replyTo === comment.id ? null : comment.id)}
                  className="font-medium text-brand-deep hover:underline"
                >
                  Reply
                </button>
                <button
                  onClick={() =>
                    void update
                      .mutateAsync({ id: comment.id, patch: { resolved: !comment.resolved } })
                      .catch((err) => toast.error("Could not update", errorMessage(err)))
                  }
                  className="inline-flex items-center gap-1 text-ink-muted hover:text-ink"
                >
                  <Check className="size-3" />
                  {comment.resolved ? "Reopen" : "Resolve"}
                </button>
              </div>
            )}
          </div>
          <button
            aria-label="Delete comment"
            onClick={() =>
              void remove
                .mutateAsync(comment.id)
                .catch((err) => toast.error("Could not delete", errorMessage(err)))
            }
            className="rounded-lg p-1 text-ink-muted hover:bg-surface-2 hover:text-danger"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>

        {replies.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1.5 border-l-2 border-line pl-2.5">
            {replies.map((reply) => (
              <Item key={reply.id} comment={reply} isReply />
            ))}
          </ul>
        )}

        {replyTo === comment.id && (
          <form
            className="mt-2 flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void post(replyDraft, comment.id);
            }}
          >
            <Textarea
              value={replyDraft}
              onChange={(e) => setReplyDraft(e.target.value)}
              rows={2}
              placeholder="Write a reply…"
              aria-label="Reply"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setReplyTo(null)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" loading={create.isPending} disabled={!replyDraft.trim()}>
                Reply
              </Button>
            </div>
          </form>
        )}
      </li>
    );
  }

  return (
    <section className="flex min-h-0 flex-col">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <MessageSquare className="size-4 text-brand" />
          Comments
          {comments?.length ? (
            <span className="font-mono text-xs font-normal text-ink-muted">{comments.length}</span>
          ) : null}
        </h2>
        {people.length > 1 && (
          <span className="flex items-center gap-1 text-xs text-ink-muted" title="People viewing this document">
            <span aria-hidden className={cn("size-1.5 rounded-full", connected ? "bg-success" : "bg-ink-muted")} />
            {people.length} here
          </span>
        )}
      </div>

      <form
        className="mt-3 flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void post(draft);
        }}
      >
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={3}
          placeholder="Add a comment. Use @name to mention someone."
          aria-label="New comment"
        />
        <div className="flex justify-end">
          <Button type="submit" size="sm" loading={create.isPending} disabled={!draft.trim()}>
            Comment
          </Button>
        </div>
      </form>

      <div className="mt-4 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
        {isLoading ? (
          <p className="text-[13px] text-ink-muted">Loading comments…</p>
        ) : roots.length === 0 ? (
          <p className="text-[13px] leading-5 text-ink-muted">
            No comments yet. Start a thread to leave notes for later or for a teammate.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {roots.map((comment) => (
              <Item key={comment.id} comment={comment} />
            ))}
          </ul>
        )}
        {resolvedCount > 0 && (
          <button
            onClick={() => setShowResolved((s) => !s)}
            className="mt-1 self-start text-xs font-medium text-brand-deep hover:underline"
          >
            {showResolved ? "Hide" : "Show"} {resolvedCount} resolved
          </button>
        )}
      </div>
    </section>
  );
}
