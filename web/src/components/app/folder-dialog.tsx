"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { errorMessage, fieldError } from "@/lib/api";
import { useCreateFolder, useUpdateFolder } from "@/lib/queries";
import { cn } from "@/lib/cn";
import type { Folder } from "@/lib/types";

const FALLBACK_PALETTE = ["#F26A32", "#FFB52E", "#27966B", "#D94A42", "#6F675D", "#2B6CB0", "#7C3AED"];

export function FolderDialog({
  open,
  folder,
  palette,
  onClose,
}: {
  open: boolean;
  folder?: Folder;
  palette: string[];
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={folder ? "Edit folder" : "New folder"}
      description={
        folder ? "Rename this folder or change its colour." : "Group related documents together."
      }
      width="sm"
    >
      <FolderForm
        folder={folder}
        palette={palette.length ? palette : FALLBACK_PALETTE}
        onClose={onClose}
      />
    </Dialog>
  );
}

function FolderForm({
  folder,
  palette,
  onClose,
}: {
  folder?: Folder;
  palette: string[];
  onClose: () => void;
}) {
  const toast = useToast();
  const create = useCreateFolder();
  const update = useUpdateFolder();

  const [name, setName] = useState(folder?.name ?? "");
  const [color, setColor] = useState(folder?.color ?? palette[0]);
  const [error, setError] = useState<string | undefined>();

  const saving = create.isPending || update.isPending;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    try {
      if (folder) {
        await update.mutateAsync({ id: folder.id, patch: { name, color } });
        toast.success("Folder updated");
      } else {
        await create.mutateAsync({ name, color });
        toast.success(`Folder “${name}” created`);
      }
      onClose();
    } catch (err) {
      setError(fieldError(err, "name") ?? errorMessage(err));
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <Input
        label="Name"
        name="name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Strategy"
        maxLength={60}
        autoFocus
        required
        error={error}
      />
      <fieldset>
        <legend className="text-[13px] font-medium text-ink">Colour</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {palette.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Use colour ${c}`}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              style={{ background: c }}
              className={cn(
                "size-8 rounded-full transition-transform",
                color === c
                  ? "ring-2 ring-ink/70 ring-offset-2 ring-offset-surface"
                  : "hover:scale-110",
              )}
            />
          ))}
        </div>
      </fieldset>
      <DialogActions>
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving} disabled={!name.trim()}>
          {folder ? "Save changes" : "Create folder"}
        </Button>
      </DialogActions>
    </form>
  );
}
