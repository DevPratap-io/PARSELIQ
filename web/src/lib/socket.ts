"use client";

import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { apiBase, getAccessToken } from "./api";
import type { Comment, Doc, PresencePerson } from "./types";

let socket: Socket | null = null;

/**
 * One shared connection for the whole tab. The access token is passed in the
 * handshake, so the server can scope every room to its owner.
 */
function getSocket(): Socket | null {
  const token = getAccessToken();
  if (!token) return null;
  if (!socket) {
    socket = io(apiBase, {
      path: "/socket.io",
      auth: { token },
      withCredentials: true,
      transports: ["websocket", "polling"],
      reconnectionDelay: 1000,
      reconnectionDelayMax: 8000,
    });
  } else if (socket.auth && typeof socket.auth === "object") {
    (socket.auth as { token?: string }).token = token;
  }
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}

export interface DocumentRealtime {
  people: PresencePerson[];
  connected: boolean;
}

interface Handlers {
  onDocumentUpdated?: (doc: Doc) => void;
  onComment?: (comment: Comment) => void;
  onCommentUpdated?: (comment: Comment) => void;
  onCommentDeleted?: (commentId: string) => void;
}

/**
 * Joins a document room for presence and live updates. Realtime is a bonus
 * layer: if the socket never connects, the rest of the page still works.
 */
export function useDocumentRealtime(
  documentId: string | undefined,
  handlers: Handlers = {},
): DocumentRealtime {
  const [people, setPeople] = useState<PresencePerson[]>([]);
  const [connected, setConnected] = useState(false);
  const latest = useRef(handlers);

  // Handlers are read through a ref so re-renders do not rejoin the room.
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    if (!documentId) return;
    const s = getSocket();
    if (!s) return;

    const join = () => {
      setConnected(true);
      s.emit("doc:join", documentId);
    };
    const onDisconnect = () => setConnected(false);

    const onPresence = (payload: { documentId: string; people: PresencePerson[] }) => {
      if (payload.documentId === documentId) setPeople(payload.people);
    };
    const onUpdated = (payload: { document: Doc }) => latest.current.onDocumentUpdated?.(payload.document);
    const onComment = (payload: { documentId: string; comment: Comment }) => {
      if (payload.documentId === documentId) latest.current.onComment?.(payload.comment);
    };
    const onCommentUpdated = (payload: { documentId: string; comment: Comment }) => {
      if (payload.documentId === documentId) latest.current.onCommentUpdated?.(payload.comment);
    };
    const onCommentDeleted = (payload: { documentId: string; commentId: string }) => {
      if (payload.documentId === documentId) latest.current.onCommentDeleted?.(payload.commentId);
    };

    if (s.connected) join();
    s.on("connect", join);
    s.on("disconnect", onDisconnect);
    s.on("presence", onPresence);
    s.on("doc:updated", onUpdated);
    s.on("comment:new", onComment);
    s.on("comment:updated", onCommentUpdated);
    s.on("comment:deleted", onCommentDeleted);

    return () => {
      s.emit("doc:leave", documentId);
      s.off("connect", join);
      s.off("disconnect", onDisconnect);
      s.off("presence", onPresence);
      s.off("doc:updated", onUpdated);
      s.off("comment:new", onComment);
      s.off("comment:updated", onCommentUpdated);
      s.off("comment:deleted", onCommentDeleted);
      setPeople([]);
    };
  }, [documentId]);

  return { people, connected };
}
