"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Select } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { errorMessage } from "@/lib/api";
import { useFolders, useUpdateDocument } from "@/lib/queries";
import type { Doc } from "@/lib/types";

export function MoveDialog({
  doc,
  docs,
  onClose,
}: {
  /** A single document, or several when the action came from the selection bar. */
  doc?: Doc | null;
  docs?: Doc[];
  onClose: () => void;
}) {
  const targets = docs?.length ? docs : doc ? [doc] : [];
  return (
    <Dialog
      open={targets.length > 0}
      onClose={onClose}
      title={targets.length === 1 ? "Move document" : `Move ${targets.length} documents`}
      description="Choose where these should live."
      width="sm"
    >
      {targets.length > 0 && <MoveForm targets={targets} onClose={onClose} />}
    </Dialog>
  );
}

function MoveForm({ targets, onClose }: { targets: Doc[]; onClose: () => void }) {
  const toast = useToast();
  const { data } = useFolders();
  const update = useUpdateDocument();
  const [folderId, setFolderId] = useState(targets[0]?.folderId ?? "");

  async function move() {
    try {
      for (const target of targets) {
        await update.mutateAsync({ id: target.id, patch: { folderId: folderId || null } });
      }
      const name = data?.folders.find((f) => f.id === folderId)?.name;
      toast.success(
        targets.length === 1 ? `Moved “${targets[0].title}”` : `Moved ${targets.length} documents`,
        name ? `Now in ${name}.` : "Now in the workspace root.",
      );
      onClose();
    } catch (err) {
      toast.error("Could not move", errorMessage(err));
    }
  }

  return (
    <div className="flex flex-col">
      <Select label="Folder" value={folderId} onChange={(e) => setFolderId(e.target.value)}>
        <option value="">No folder (workspace root)</option>
        {data?.folders.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </Select>
      <DialogActions>
        <Button variant="outline" onClick={onClose} disabled={update.isPending}>
          Cancel
        </Button>
        <Button onClick={() => void move()} loading={update.isPending}>
          Move
        </Button>
      </DialogActions>
    </div>
  );
}
