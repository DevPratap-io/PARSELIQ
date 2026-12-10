// Mirrors the API response shapes. Keep in sync with api/src/lib/shape.ts.

export type FileType = "pdf" | "docx" | "md" | "txt";
export type ExtractionStatus = "none" | "pending" | "done" | "failed";

export interface User {
  id: string;
  name: string;
  email: string;
  role: "user" | "admin";
  avatarUrl: string | null;
  hasPassword: boolean;
  createdAt: string;
}

export interface Doc {
  id: string;
  title: string;
  type: FileType;
  mimeType: string;
  size: number;
  pages: number;
  words: number;
  chars: number;
  folderId: string | null;
  folderName: string | null;
  tags: string[];
  starred: boolean;
  archived: boolean;
  trashed: boolean;
  excerpt: string;
  hasFile: boolean;
  originalName: string | null;
  extractionStatus: ExtractionStatus;
  embeddingStatus: ExtractionStatus;
  revision: number;
  versionCount: number;
  createdAt: string;
  updatedAt: string;
}

/** Only `GET /documents/:id` and content saves include the body. */
export interface FullDoc extends Doc {
  content: string;
  text: string;
}

export interface Folder {
  id: string;
  name: string;
  color: string;
  documentCount: number;
}

export interface DocumentList {
  documents: Doc[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface WorkspaceStats {
  total: number;
  starred: number;
  archived: number;
  trashed: number;
  words: number;
  size: number;
}

export interface DocVersion {
  id: string;
  title: string;
  words: number;
  savedAt: string;
}

export interface ActionItem {
  text: string;
  owner: string;
  due: string;
}

export interface Citation {
  label: string;
  page: number;
}

export interface AiResult {
  text: string;
  insights: string[];
  actions: ActionItem[];
  refs: Citation[];
}

export interface AiSource {
  documentId: string;
  documentTitle: string | null;
  page: number;
  heading: string | null;
  score: number;
  snippet: string;
}

export interface AskResponse {
  result: AiResult;
  cached: boolean;
  conversationId: string;
  sources: AiSource[];
}

export interface AiStatus {
  enabled: boolean;
  chatModel: string | null;
  embedModel: string | null;
  dailyLimit: number;
}

export interface AiUsage {
  today: { requests: number; limit: number };
  last30Days: { requests: number; tokensIn: number; tokensOut: number; cached: number };
  byDay: { day: string; requests: number }[];
  byOperation: { op: string; requests: number }[];
}

export interface Conversation {
  id: string;
  title: string;
  documentId: string | null;
  documentTitle?: string | null;
  lastMessageAt: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "ai";
  text: string;
  insights: string[];
  actions: ActionItem[];
  refs: Citation[];
  createdAt: string;
}

export interface CommentAuthor {
  id: string;
  name: string;
  initials: string;
  avatarUrl: string | null;
}

export interface Comment {
  id: string;
  body: string;
  parentId: string | null;
  resolved: boolean;
  mentions: string[];
  author: CommentAuthor | null;
  createdAt: string;
}

export interface Session {
  id: string;
  userAgent: string;
  ip: string | null;
  createdAt: string;
  expiresAt: string;
  current: boolean;
}

export interface Providers {
  google: boolean;
  passwordReset: boolean;
  emailDelivery: boolean;
}

export interface PresencePerson {
  userId: string;
  name: string;
  initials: string;
  color: string;
  socketId: string;
}

export const TYPE_LABEL: Record<FileType, string> = {
  pdf: "PDF",
  docx: "DOCX",
  md: "Markdown",
  txt: "Text",
};
