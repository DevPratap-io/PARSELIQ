"use client";

import { FileUp, Trash2, UploadCloud } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Select } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { FileIcon } from "@/components/app/file-icon";
import { errorMessage } from "@/lib/api";
import { formatBytes } from "@/lib/format";
import { useFolders, useUploadDocuments } from "@/lib/queries";
import { cn } from "@/lib/cn";
import type { FileType } from "@/lib/types";

const ACCEPT = ".pdf,.docx,.doc,.md,.markdown,.txt";
const MAX_BYTES = 25 * 1024 * 1024;
const MAX_FILES = 10;

function typeOf(name: string): FileType {
  const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  if (ext === "pdf") return "pdf";
  if (ext === "docx" || ext === "doc") return "docx";
  if (ext === "md" || ext === "markdown") return "md";
  return "txt";
}

const isSupported = (name: string) => /\.(pdf|docx?|md|markdown|txt)$/i.test(name);

export function UploadDialog({
  open,
  onClose,
  defaultFolderId,
}: {
  open: boolean;
  onClose: () => void;
  defaultFolderId?: string | null;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Upload documents"
      description={`PDF, Word, Markdown or plain text. Up to ${MAX_FILES} files, ${formatBytes(MAX_BYTES)} each.`}
    >
      <UploadForm defaultFolderId={defaultFolderId} onClose={onClose} />
    </Dialog>
  );
}

function UploadForm({
  defaultFolderId,
  onClose,
}: {
  defaultFolderId?: string | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const upload = useUploadDocuments();
  const { data: folderData } = useFolders();
  const inputRef = useRef<HTMLInputElement>(null);

  const [files, setFiles] = useState<File[]>([]);
  const [folderId, setFolderId] = useState(defaultFolderId ?? "");
  const [dragging, setDragging] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);

  function addFiles(incoming: FileList | File[]) {
    const accepted: File[] = [];
    const issues: string[] = [];
    for (const file of Array.from(incoming)) {
      if (!isSupported(file.name)) {
        issues.push(`${file.name} — only PDF, DOCX, TXT and Markdown are supported`);
      } else if (file.size > MAX_BYTES) {
        issues.push(`${file.name} — larger than ${formatBytes(MAX_BYTES)}`);
      } else if (!file.size) {
        issues.push(`${file.name} — the file is empty`);
      } else {
        accepted.push(file);
      }
    }

    const names = new Set(files.map((f) => `${f.name}:${f.size}`));
    const merged = [...files];
    for (const file of accepted) {
      if (!names.has(`${file.name}:${file.size}`)) merged.push(file);
    }
    if (merged.length > MAX_FILES) {
      issues.push(`Only ${MAX_FILES} files can be uploaded at once.`);
    }
    setFiles(merged.slice(0, MAX_FILES));
    setProblems(issues);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
  }

  async function submit() {
    if (!files.length) return;
    try {
      const res = await upload.mutateAsync({ files, folderId: folderId || null });
      const count = res.documents.length;
      toast.success(
        `${count} ${count === 1 ? "document" : "documents"} uploaded`,
        "Text extraction and AI indexing run in the background.",
      );
      if (res.rejected?.length) {
        toast.error(
          `${res.rejected.length} ${res.rejected.length === 1 ? "file was" : "files were"} skipped`,
          res.rejected.map((r) => `${r.name}: ${r.reason}`).join(" · "),
        );
      }
      onClose();
    } catch (err) {
      toast.error("Upload failed", errorMessage(err));
    }
  }

  const total = files.reduce((n, f) => n + f.size, 0);

  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          "flex flex-col items-center rounded-card border-2 border-dashed px-6 py-10 text-center transition-colors",
          dragging ? "border-brand bg-brand/5" : "border-line bg-surface-2/40",
        )}
      >
        <span className="grid size-12 place-items-center rounded-2xl bg-accent-light text-accent-ink">
          <UploadCloud className="size-6" />
        </span>
        <p className="mt-3 text-sm font-medium">Drag files here</p>
        <p className="mt-1 text-[13px] text-ink-muted">or choose them from your computer</p>
        <Button variant="outline" size="sm" className="mt-4" onClick={() => inputRef.current?.click()}>
          Browse files
        </Button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {files.length > 0 && (
        <ul className="flex flex-col gap-2">
          {files.map((file) => (
            <li
              key={`${file.name}:${file.size}`}
              className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2"
            >
              <FileIcon type={typeOf(file.name)} className="size-8" iconClassName="size-4" />
              <span className="min-w-0 flex-1 truncate text-sm">{file.name}</span>
              <span className="shrink-0 font-mono text-xs text-ink-muted">{formatBytes(file.size)}</span>
              <button
                aria-label={`Remove ${file.name}`}
                onClick={() => setFiles((list) => list.filter((f) => f !== file))}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-2 hover:text-danger"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
          <li className="px-1 font-mono text-xs text-ink-muted">Total {formatBytes(total)}</li>
        </ul>
      )}

      {problems.length > 0 && (
        <ul
          role="alert"
          className="flex flex-col gap-1 rounded-xl bg-danger/10 px-3 py-2 text-[13px] text-danger"
        >
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}

      <Select
        label="Folder"
        value={folderId}
        onChange={(e) => setFolderId(e.target.value)}
        hint="Documents can be moved later."
      >
        <option value="">No folder</option>
        {folderData?.folders.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </Select>

      <DialogActions>
        <Button variant="outline" onClick={onClose} disabled={upload.isPending}>
          Cancel
        </Button>
        <Button onClick={() => void submit()} loading={upload.isPending} disabled={!files.length}>
          <FileUp className="size-4" />
          Upload {files.length ? `${files.length} ${files.length === 1 ? "file" : "files"}` : ""}
        </Button>
      </DialogActions>
    </div>
  );
}
