"use client";

import { create } from "zustand";
import type { FileType } from "./types";

export type Layout = "grid" | "list";
export type SortKey = "modified" | "created" | "name" | "size";

interface UiState {
  layout: Layout;
  sort: SortKey;
  typeFilter: FileType | null;
  onlyStarred: boolean;
  selected: Set<string>;
  sidebarOpen: boolean;

  setLayout: (l: Layout) => void;
  setSort: (s: SortKey) => void;
  setTypeFilter: (t: FileType | null) => void;
  toggleStarredFilter: () => void;
  clearFilters: () => void;

  toggleSelected: (id: string) => void;
  selectMany: (ids: string[]) => void;
  clearSelection: () => void;

  setSidebarOpen: (open: boolean) => void;
}

/**
 * Client-only view state. Nothing here is persisted: server data lives in
 * TanStack Query and auth tokens stay in memory (see lib/api.ts).
 */
export const useUi = create<UiState>((set) => ({
  layout: "grid",
  sort: "modified",
  typeFilter: null,
  onlyStarred: false,
  selected: new Set<string>(),
  sidebarOpen: false,

  setLayout: (layout) => set({ layout }),
  setSort: (sort) => set({ sort }),
  setTypeFilter: (typeFilter) => set({ typeFilter }),
  toggleStarredFilter: () => set((s) => ({ onlyStarred: !s.onlyStarred })),
  clearFilters: () => set({ typeFilter: null, onlyStarred: false }),

  toggleSelected: (id) =>
    set((s) => {
      const selected = new Set(s.selected);
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      return { selected };
    }),
  selectMany: (ids) => set({ selected: new Set(ids) }),
  clearSelection: () => set({ selected: new Set<string>() }),

  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
}));
