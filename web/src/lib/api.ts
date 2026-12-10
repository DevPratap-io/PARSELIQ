import type {
  AiResult,
  AiStatus,
  AiUsage,
  AskResponse,
  ChatMessage,
  Comment,
  Conversation,
  Doc,
  DocVersion,
  DocumentList,
  FileType,
  Folder,
  FullDoc,
  Providers,
  Session,
  User,
  WorkspaceStats,
} from "./types";

const API = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/+$/, "");

export const apiBase = API;

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public fields?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const fieldError = (err: unknown, name: string) =>
  err instanceof ApiError ? err.fields?.[name]?.[0] : undefined;

export const errorMessage = (err: unknown, fallback = "Something went wrong") =>
  err instanceof ApiError
    ? err.message
    : err instanceof TypeError
      ? "Could not reach the server. Is the API running?"
      : err instanceof Error && err.message
        ? err.message
        : fallback;

/*
 * The access token lives in memory only — never localStorage — so an XSS bug
 * cannot read it. The refresh token is an httpOnly cookie set by the API.
 */
let accessToken: string | null = null;
let refreshing: Promise<AuthResponse> | null = null;
const signOutListeners = new Set<() => void>();

export const getAccessToken = () => accessToken;

/** Called when the session can no longer be restored, so the UI can redirect. */
export function onSignedOut(listener: () => void) {
  signOutListeners.add(listener);
  return () => signOutListeners.delete(listener);
}

interface AuthResponse {
  user: User;
  accessToken: string;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  /** Multipart uploads pass FormData and must not set a content type. */
  form?: FormData;
  signal?: AbortSignal;
  /** Set for the auth endpoints that rely on the refresh cookie. */
  credentials?: RequestCredentials;
  /** Internal: prevents a refresh loop. */
  retryOn401?: boolean;
  raw?: boolean;
}

async function call<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";

  const res = await fetch(`${API}${path}`, {
    method: opts.method ?? (opts.body !== undefined || opts.form ? "POST" : "GET"),
    headers,
    credentials: opts.credentials ?? "include",
    body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    signal: opts.signal,
  });

  if (res.status === 401 && opts.retryOn401 !== false && !path.startsWith("/api/auth/")) {
    try {
      await refresh();
    } catch {
      for (const listener of signOutListeners) listener();
      throw new ApiError("Your session expired. Sign in again.", 401);
    }
    return call<T>(path, { ...opts, retryOn401: false });
  }

  if (opts.raw) {
    if (!res.ok) throw new ApiError("Request failed", res.status);
    return res as unknown as T;
  }

  const data: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const body = (data ?? {}) as { error?: string; fields?: Record<string, string[]> };
    throw new ApiError(body.error ?? `Request failed (${res.status})`, res.status, body.fields);
  }
  return data as T;
}

function remember(r: AuthResponse) {
  accessToken = r.accessToken;
  return r.user;
}

/** One in-flight refresh at a time, so parallel 401s do not stampede. */
function refresh(): Promise<AuthResponse> {
  refreshing ??= call<AuthResponse>("/api/auth/refresh", {
    method: "POST",
    retryOn401: false,
  })
    .then((r) => {
      accessToken = r.accessToken;
      return r;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

const qs = (params: Record<string, string | number | boolean | undefined | null>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const s = search.toString();
  return s ? `?${s}` : "";
};

/* ------------------------------------------------------------------------ auth */

export const auth = {
  providers: () => call<Providers>("/api/auth/providers"),
  register: (b: { name: string; email: string; password: string }) =>
    call<AuthResponse>("/api/auth/register", { body: b }).then(remember),
  login: (b: { email: string; password: string }) =>
    call<AuthResponse>("/api/auth/login", { body: b }).then(remember),
  restore: () => refresh().then((r) => r.user),
  me: () => call<{ user: User }>("/api/auth/me").then((r) => r.user),
  updateProfile: (b: { name: string }) =>
    call<{ user: User }>("/api/auth/me", { method: "PATCH", body: b }).then((r) => r.user),
  changePassword: (b: { currentPassword?: string; newPassword: string }) =>
    call<{ ok: true; user: User }>("/api/auth/change-password", { body: b }),
  forgotPassword: (b: { email: string }) =>
    call<{ ok: true }>("/api/auth/forgot-password", { body: b, retryOn401: false }),
  resetPassword: (b: { token: string; password: string }) =>
    call<AuthResponse>("/api/auth/reset-password", { body: b, retryOn401: false }).then(remember),
  sessions: () => call<{ sessions: Session[] }>("/api/auth/sessions").then((r) => r.sessions),
  revokeSession: (id: string) =>
    call<{ ok: true }>(`/api/auth/sessions/${id}`, { method: "DELETE" }),
  logout: async () => {
    await call<{ ok: true }>("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    accessToken = null;
  },
  logoutEverywhere: async () => {
    await call<{ ok: true }>("/api/auth/logout-all", { method: "POST" }).catch(() => undefined);
    accessToken = null;
  },
  googleUrl: (returnTo = "/dashboard") =>
    `${API}/api/auth/google${qs({ returnTo })}`,
};

/* --------------------------------------------------------------------- folders */

export const foldersApi = {
  list: () => call<{ folders: Folder[]; palette: string[] }>("/api/folders"),
  create: (b: { name: string; color?: string }) =>
    call<{ folder: Folder }>("/api/folders", { body: b }).then((r) => r.folder),
  update: (id: string, b: { name?: string; color?: string }) =>
    call<{ folder: Folder }>(`/api/folders/${id}`, { method: "PATCH", body: b }).then((r) => r.folder),
  remove: (id: string) =>
    call<{ ok: true; documentsMoved: number }>(`/api/folders/${id}`, { method: "DELETE" }),
};

/* ------------------------------------------------------------------- documents */

export interface DocumentQuery {
  q?: string;
  folder?: string;
  type?: FileType;
  starred?: boolean;
  archived?: boolean;
  trashed?: boolean;
  sort?: "modified" | "created" | "name" | "size";
  page?: number;
  limit?: number;
}

export const documentsApi = {
  list: (query: DocumentQuery = {}, signal?: AbortSignal) =>
    call<DocumentList>(
      `/api/documents${qs({
        q: query.q,
        folder: query.folder,
        type: query.type,
        starred: query.starred ? "1" : undefined,
        archived: query.archived ? "1" : "0",
        trashed: query.trashed ? "1" : undefined,
        sort: query.sort,
        page: query.page,
        limit: query.limit,
      })}`,
      { signal },
    ),
  stats: () => call<{ stats: WorkspaceStats; recent: Doc[] }>("/api/documents/stats"),
  get: (id: string, signal?: AbortSignal) =>
    call<{ document: FullDoc }>(`/api/documents/${id}`, { signal }).then((r) => r.document),
  create: (b: { title?: string; markdown?: string; content?: string; folderId?: string | null; tags?: string[] }) =>
    call<{ document: FullDoc }>("/api/documents", { body: b }).then((r) => r.document),
  upload: (files: File[], folderId?: string | null) => {
    const form = new FormData();
    for (const file of files) form.append("files", file);
    if (folderId) form.append("folderId", folderId);
    return call<{ documents: Doc[]; rejected: { name: string; reason: string }[] }>(
      "/api/documents/upload",
      { form },
    );
  },
  update: (
    id: string,
    b: {
      title?: string;
      content?: string;
      folderId?: string | null;
      tags?: string[];
      starred?: boolean;
      archived?: boolean;
      snapshot?: boolean;
    },
  ) => call<{ document: FullDoc }>(`/api/documents/${id}`, { method: "PATCH", body: b }).then((r) => r.document),
  trash: (id: string) => call<{ ok: true; document: Doc }>(`/api/documents/${id}`, { method: "DELETE" }),
  restore: (id: string) => call<{ ok: true; document: Doc }>(`/api/documents/${id}/restore`, { method: "POST" }),
  purge: (id: string) => call<{ ok: true }>(`/api/documents/${id}/purge`, { method: "DELETE" }),
  emptyTrash: () => call<{ ok: true; deleted: number }>("/api/documents/trash/empty", { method: "POST" }),
  versions: (id: string) =>
    call<{ versions: DocVersion[]; current: { title: string; words: number; savedAt: string } }>(
      `/api/documents/${id}/versions`,
    ),
  restoreVersion: (id: string, versionId: string) =>
    call<{ document: FullDoc }>(`/api/documents/${id}/versions/${versionId}/restore`, { method: "POST" }).then(
      (r) => r.document,
    ),
  /**
   * Downloads through fetch so the bearer token travels with the request,
   * then hands the browser a blob URL.
   */
  download: async (id: string, filename: string) => {
    const res = await call<Response>(`/api/documents/${id}/download`, { raw: true });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
  /**
   * Fetches the original file and returns an object URL for it. An <iframe>
   * or a new tab cannot send the bearer token, so the bytes come through the
   * authenticated client instead. Callers must revoke the URL when done.
   */
  fileObjectUrl: async (id: string) => {
    const res = await call<Response>(`/api/documents/${id}/file`, { raw: true });
    return URL.createObjectURL(await res.blob());
  },
};

/* -------------------------------------------------------------------------- ai */

export const aiApi = {
  status: () => call<AiStatus>("/api/ai/status"),
  usage: () => call<AiUsage>("/api/ai/usage"),
  summarize: (documentId: string) =>
    call<{ result: AiResult; cached: boolean }>("/api/ai/summarize", { body: { documentId } }),
  actionItems: (documentId: string) =>
    call<{ result: AiResult; cached: boolean }>("/api/ai/action-items", { body: { documentId } }),
  rewrite: (b: { text: string; mode: string; documentId?: string }) =>
    call<{ result: { text: string }; cached: boolean }>("/api/ai/rewrite", { body: b }),
  ask: (b: { question: string; documentId?: string; scope?: "document" | "workspace"; conversationId?: string }) =>
    call<AskResponse>("/api/ai/ask", { body: b }),
  conversations: () =>
    call<{ conversations: Conversation[] }>("/api/ai/conversations").then((r) => r.conversations),
  conversation: (id: string) =>
    call<{ conversation: Conversation; messages: ChatMessage[] }>(`/api/ai/conversations/${id}`),
  createConversation: (b: { documentId?: string | null; title?: string }) =>
    call<{ conversation: Conversation; messages: ChatMessage[] }>("/api/ai/conversations", { body: b }),
  deleteConversation: (id: string) =>
    call<{ ok: true }>(`/api/ai/conversations/${id}`, { method: "DELETE" }),
};

/* -------------------------------------------------------------------- comments */

export const commentsApi = {
  list: (documentId: string) =>
    call<{ comments: Comment[] }>(`/api/comments${qs({ document: documentId })}`).then((r) => r.comments),
  create: (b: { documentId: string; body: string; parentId?: string | null }) =>
    call<{ comment: Comment }>("/api/comments", { body: b }).then((r) => r.comment),
  update: (id: string, b: { body?: string; resolved?: boolean }) =>
    call<{ comment: Comment }>(`/api/comments/${id}`, { method: "PATCH", body: b }).then((r) => r.comment),
  remove: (id: string) => call<{ ok: true }>(`/api/comments/${id}`, { method: "DELETE" }),
};

/* ------------------------------------------------------------------------ misc */

export interface HealthResponse {
  ok: boolean;
  env: string;
  db: string;
  features: {
    ai: boolean;
    google: boolean;
    email: boolean;
    storage: string;
    vectorSearch: string;
  };
}

export const health = () => call<HealthResponse>("/api/health");
