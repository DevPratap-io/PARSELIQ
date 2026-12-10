"use client";

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationOptions,
} from "@tanstack/react-query";
import { aiApi, commentsApi, documentsApi, foldersApi, type DocumentQuery } from "./api";
import type { Doc, FullDoc } from "./types";

export const keys = {
  documents: (query: DocumentQuery) => ["documents", query] as const,
  documentList: ["documents"] as const,
  document: (id: string) => ["document", id] as const,
  versions: (id: string) => ["versions", id] as const,
  stats: ["stats"] as const,
  folders: ["folders"] as const,
  aiStatus: ["ai", "status"] as const,
  aiUsage: ["ai", "usage"] as const,
  conversations: ["ai", "conversations"] as const,
  conversation: (id: string) => ["ai", "conversation", id] as const,
  comments: (documentId: string) => ["comments", documentId] as const,
};

/* ------------------------------------------------------------------- queries */

export function useDocuments(query: DocumentQuery) {
  return useQuery({
    queryKey: keys.documents(query),
    queryFn: ({ signal }) => documentsApi.list(query, signal),
    // Keeps the previous page visible while a new search runs.
    placeholderData: (prev) => prev,
  });
}

export const useDocument = (id: string | undefined) =>
  useQuery({
    queryKey: keys.document(id ?? ""),
    queryFn: ({ signal }) => documentsApi.get(id!, signal),
    enabled: Boolean(id),
  });

export const useWorkspaceStats = () =>
  useQuery({ queryKey: keys.stats, queryFn: documentsApi.stats });

export const useFolders = () =>
  useQuery({ queryKey: keys.folders, queryFn: foldersApi.list });

export const useVersions = (id: string | undefined, enabled = true) =>
  useQuery({
    queryKey: keys.versions(id ?? ""),
    queryFn: () => documentsApi.versions(id!),
    enabled: Boolean(id) && enabled,
  });

export const useAiStatus = () =>
  useQuery({ queryKey: keys.aiStatus, queryFn: aiApi.status, staleTime: 5 * 60 * 1000 });

export const useAiUsage = () => useQuery({ queryKey: keys.aiUsage, queryFn: aiApi.usage });

export const useConversations = () =>
  useQuery({ queryKey: keys.conversations, queryFn: aiApi.conversations });

export const useConversation = (id: string | null) =>
  useQuery({
    queryKey: keys.conversation(id ?? ""),
    queryFn: () => aiApi.conversation(id!),
    enabled: Boolean(id),
  });

export const useComments = (documentId: string | undefined) =>
  useQuery({
    queryKey: keys.comments(documentId ?? ""),
    queryFn: () => commentsApi.list(documentId!),
    enabled: Boolean(documentId),
  });

/* ----------------------------------------------------------------- mutations */

/** Invalidates every list/stat view that a document change can affect. */
export function useRefreshDocuments() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: keys.documentList });
    void qc.invalidateQueries({ queryKey: keys.stats });
    void qc.invalidateQueries({ queryKey: keys.folders });
  };
}

type Opts<TData, TVars> = Omit<UseMutationOptions<TData, Error, TVars>, "mutationFn">;

export function useUpdateDocument(opts: Opts<FullDoc, { id: string; patch: Parameters<typeof documentsApi.update>[1] }> = {}) {
  const qc = useQueryClient();
  const refresh = useRefreshDocuments();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Parameters<typeof documentsApi.update>[1] }) =>
      documentsApi.update(id, patch),
    ...opts,
    // Forward every argument so this stays correct across query-client versions.
    onSuccess: (...args) => {
      const doc = args[0];
      qc.setQueryData(keys.document(doc.id), (prev: FullDoc | undefined) =>
        prev ? { ...prev, ...doc } : doc,
      );
      refresh();
      opts.onSuccess?.(...args);
    },
  });
}

/** Flips the star immediately and rolls back if the request fails. */
export function useToggleStar() {
  const qc = useQueryClient();
  const refresh = useRefreshDocuments();
  return useMutation({
    mutationFn: ({ id, starred }: { id: string; starred: boolean }) =>
      documentsApi.update(id, { starred }),
    onMutate: ({ id, starred }) => {
      const snapshots = qc.getQueriesData<{ documents: Doc[] }>({ queryKey: keys.documentList });
      for (const [key, data] of snapshots) {
        if (!data?.documents) continue;
        qc.setQueryData(key, {
          ...data,
          documents: data.documents.map((d) => (d.id === id ? { ...d, starred } : d)),
        });
      }
      const single = qc.getQueryData<FullDoc>(keys.document(id));
      if (single) qc.setQueryData(keys.document(id), { ...single, starred });
      return { snapshots, single };
    },
    onError: (_err, { id }, ctx) => {
      for (const [key, data] of ctx?.snapshots ?? []) qc.setQueryData(key, data);
      if (ctx?.single) qc.setQueryData(keys.document(id), ctx.single);
    },
    onSettled: refresh,
  });
}

export function useTrashDocument() {
  const refresh = useRefreshDocuments();
  return useMutation({
    mutationFn: (id: string) => documentsApi.trash(id),
    onSuccess: refresh,
  });
}

export function useRestoreDocument() {
  const refresh = useRefreshDocuments();
  return useMutation({
    mutationFn: (id: string) => documentsApi.restore(id),
    onSuccess: refresh,
  });
}

export function usePurgeDocument() {
  const refresh = useRefreshDocuments();
  return useMutation({
    mutationFn: (id: string) => documentsApi.purge(id),
    onSuccess: refresh,
  });
}

export function useCreateDocument() {
  const refresh = useRefreshDocuments();
  return useMutation({
    mutationFn: (body: Parameters<typeof documentsApi.create>[0]) => documentsApi.create(body),
    onSuccess: refresh,
  });
}

export function useUploadDocuments() {
  const refresh = useRefreshDocuments();
  return useMutation({
    mutationFn: ({ files, folderId }: { files: File[]; folderId?: string | null }) =>
      documentsApi.upload(files, folderId),
    onSuccess: refresh,
  });
}

export function useCreateFolder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; color?: string }) => foldersApi.create(body),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.folders }),
  });
}

export function useUpdateFolder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: { name?: string; color?: string } }) =>
      foldersApi.update(id, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.folders }),
  });
}

export function useDeleteFolder() {
  const refresh = useRefreshDocuments();
  return useMutation({
    mutationFn: (id: string) => foldersApi.remove(id),
    onSuccess: refresh,
  });
}

export function useCreateComment(documentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { body: string; parentId?: string | null }) =>
      commentsApi.create({ documentId, ...body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.comments(documentId) }),
  });
}

export function useUpdateComment(documentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: { body?: string; resolved?: boolean } }) =>
      commentsApi.update(id, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.comments(documentId) }),
  });
}

export function useDeleteComment(documentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => commentsApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.comments(documentId) }),
  });
}
