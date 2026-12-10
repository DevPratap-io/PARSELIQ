"use client";

import {
  Clock,
  FileText,
  FolderPlus,
  Home,
  LogOut,
  MoreHorizontal,
  Pencil,
  Settings,
  Sparkles,
  Star,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Avatar } from "@/components/app/avatar";
import { useAuth } from "@/components/app/auth-provider";
import { FolderDialog } from "@/components/app/folder-dialog";
import { Logo } from "@/components/logo";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Menu, MenuItem } from "@/components/ui/menu";
import { SidebarItem } from "@/components/ui/sidebar-item";
import { useDeleteFolder, useFolders, useWorkspaceStats } from "@/lib/queries";
import { useToast } from "@/components/ui/toast";
import { errorMessage } from "@/lib/api";
import { initialsOf } from "@/lib/format";
import { useUi } from "@/lib/store";
import { cn } from "@/lib/cn";
import type { Folder } from "@/lib/types";

const VIEWS = [
  { view: undefined, icon: Home, label: "Home" },
  { view: "all", icon: FileText, label: "All documents" },
  { view: "recent", icon: Clock, label: "Recent" },
  { view: "favorites", icon: Star, label: "Favorites" },
  { view: "archived", icon: FileText, label: "Archived" },
  { view: "trash", icon: Trash2, label: "Trash" },
] as const;

export function Sidebar({ view, folder }: { view?: string; folder?: string }) {
  const { user, signOut } = useAuth();
  const pathname = usePathname();
  const toast = useToast();
  const { data } = useFolders();
  const { data: stats } = useWorkspaceStats();
  const deleteFolder = useDeleteFolder();
  const { sidebarOpen, setSidebarOpen } = useUi();

  const [folderDialog, setFolderDialog] = useState<{ open: boolean; folder?: Folder }>({ open: false });
  const [confirmDelete, setConfirmDelete] = useState<Folder | null>(null);

  const counts: Record<string, number | undefined> = {
    all: stats?.stats.total,
    favorites: stats?.stats.starred,
    archived: stats?.stats.archived,
    trash: stats?.stats.trashed,
  };

  async function removeFolder(target: Folder) {
    try {
      const res = await deleteFolder.mutateAsync(target.id);
      setConfirmDelete(null);
      toast.success(
        `Deleted “${target.name}”`,
        res.documentsMoved
          ? `${res.documentsMoved} ${res.documentsMoved === 1 ? "document" : "documents"} moved to the workspace root.`
          : undefined,
      );
    } catch (err) {
      toast.error("Could not delete the folder", errorMessage(err));
    }
  }

  return (
    <>
      {/* Mobile scrim */}
      {sidebarOpen && (
        <button
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-ink/35 backdrop-blur-sm lg:hidden"
        />
      )}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex h-screen w-64 shrink-0 flex-col border-r border-line bg-surface px-3 py-4 transition-transform lg:static lg:translate-x-0",
          sidebarOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex items-center justify-between px-2">
          <Logo />
          <button
            aria-label="Close navigation"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-2 lg:hidden"
          >
            <X className="size-4" />
          </button>
        </div>

        <nav className="mt-5 flex flex-col gap-0.5" aria-label="Views">
          {VIEWS.map((item) => {
            const href = item.view ? `/dashboard?view=${item.view}` : "/dashboard";
            const active = pathname === "/dashboard" && !folder && (item.view ? view === item.view : !view);
            const count = item.view ? counts[item.view] : undefined;
            return (
              <SidebarItem
                key={item.label}
                href={href}
                icon={item.icon}
                label={item.label}
                active={active}
                badge={count || undefined}
                onNavigate={() => setSidebarOpen(false)}
              />
            );
          })}
          <SidebarItem
            href="/assistant"
            icon={Sparkles}
            label="AI Assistant"
            active={pathname === "/assistant"}
            onNavigate={() => setSidebarOpen(false)}
          />
        </nav>

        <div className="mt-6 flex items-center justify-between px-3 text-xs font-medium uppercase tracking-wide text-ink-muted">
          Folders
          <button
            aria-label="Create folder"
            onClick={() => setFolderDialog({ open: true })}
            className="rounded p-1 transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <FolderPlus className="size-4" />
          </button>
        </div>

        <div className="mt-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
          {data?.folders.length === 0 && (
            <p className="px-3 py-2 text-[13px] leading-5 text-ink-muted">
              No folders yet. Create one to group related documents.
            </p>
          )}
          {data?.folders.map((f) => (
            <div key={f.id} className="group/folder flex items-center">
              <Link
                href={`/dashboard?folder=${f.id}`}
                onClick={() => setSidebarOpen(false)}
                aria-current={folder === f.id ? "page" : undefined}
                className={cn(
                  "flex h-9 min-w-0 flex-1 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
                  folder === f.id
                    ? "bg-brand/10 text-brand-deep"
                    : "text-ink-muted hover:bg-surface-2 hover:text-ink",
                )}
              >
                <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: f.color }} />
                <span className="truncate">{f.name}</span>
                <span className="ml-auto shrink-0 font-mono text-[11px] text-ink-muted">
                  {f.documentCount || ""}
                </span>
              </Link>
              <div className="opacity-0 transition-opacity focus-within:opacity-100 group-hover/folder:opacity-100">
                <Menu label={`Actions for ${f.name}`} trigger={<MoreHorizontal className="size-4" />}>
                  {(close) => (
                    <>
                      <MenuItem
                        onClick={() => {
                          close();
                          setFolderDialog({ open: true, folder: f });
                        }}
                      >
                        <Pencil className="size-4" />
                        Rename or recolour
                      </MenuItem>
                      <MenuItem
                        tone="danger"
                        onClick={() => {
                          close();
                          setConfirmDelete(f);
                        }}
                      >
                        <Trash2 className="size-4" />
                        Delete folder
                      </MenuItem>
                    </>
                  )}
                </Menu>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-3 flex flex-col gap-1 border-t border-line pt-3">
          <SidebarItem
            href="/settings"
            icon={Settings}
            label="Settings"
            active={pathname === "/settings"}
            onNavigate={() => setSidebarOpen(false)}
          />
          <div className="mt-1 flex items-center gap-2 rounded-xl px-2 py-2">
            <Avatar initials={initialsOf(user.name)} src={user.avatarUrl} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{user.name}</p>
              <p className="truncate text-xs text-ink-muted">{user.email}</p>
            </div>
            <button
              aria-label="Sign out"
              className="rounded p-1.5 text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink"
              onClick={() => void signOut()}
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      <FolderDialog
        open={folderDialog.open}
        folder={folderDialog.folder}
        palette={data?.palette ?? []}
        onClose={() => setFolderDialog({ open: false })}
      />
      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => confirmDelete && void removeFolder(confirmDelete)}
        title={`Delete “${confirmDelete?.name}”?`}
        description="The folder is removed. Its documents are kept and move back to the workspace root."
        confirmLabel="Delete folder"
        loading={deleteFolder.isPending}
      />
    </>
  );
}
