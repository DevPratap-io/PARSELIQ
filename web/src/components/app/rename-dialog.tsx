"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { errorMessage, fieldError } from "@/lib/api";
import { useUpdateDocument } from "@/lib/queries";
import type { Doc } from "@/lib/types";

export function RenameDialog({ doc, onClose }: { doc?: Doc | null; onClose: () => void }) {
  return (
    <Dialog
      open={Boolean(doc)}
      onClose={onClose}
      title="Rename document"
      description="Change the title and the tags used for search."
      width="sm"
    >
      {doc && <RenameForm doc={doc} onClose={onClose} />}
    </Dialog>
  );
}

function RenameForm({ doc, onClose }: { doc: Doc; onClose: () => void }) {
  const toast = useToast();
  const update = useUpdateDocument();
  const [title, setTitle] = useState(doc.title);
  const [tags, setTags] = useState(doc.tags.join(", "));
  const [error, setError] = useState<string | undefined>();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    try {
      await update.mutateAsync({
        id: doc.id,
        patch: {
          title: title.trim(),
          tags: tags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
            .slice(0, 12),
        },
      });
      toast.success("Document updated");
      onClose();
    } catch (err) {
      setError(fieldError(err, "title") ?? errorMessage(err));
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Input
        label="Title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={200}
        autoFocus
        required
        error={error}
      />
      <Input
        label="Tags"
        value={tags}
        onChange={(e) => setTags(e.target.value)}
        placeholder="strategy, roadmap"
        hint="Separate tags with commas. Up to 12."
      />
      <DialogActions>
        <Button type="button" variant="outline" onClick={onClose} disabled={update.isPending}>
          Cancel
        </Button>
        <Button type="submit" loading={update.isPending} disabled={!title.trim()}>
          Save changes
        </Button>
      </DialogActions>
    </form>
  );
}
