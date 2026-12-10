import type { Server as HttpServer } from "node:http";
import jwt from "jsonwebtoken";
import { Server, type Socket } from "socket.io";
import { config } from "../config.js";
import { logger } from "../lib/logger.js";
import { Doc } from "../models/Document.js";
import { User } from "../models/User.js";

interface Presence {
  userId: string;
  name: string;
  initials: string;
  color: string;
  socketId: string;
}

const PRESENCE_COLORS = ["#F26A32", "#FFB52E", "#27966B", "#2B6CB0", "#7C3AED", "#D94A42"];
const room = (documentId: string) => `doc:${documentId}`;
const presence = new Map<string, Map<string, Presence>>();

let io: Server | null = null;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((p) => p[0])
    .filter(Boolean)
    .join("")
    .slice(0, 2)
    .toUpperCase();

/** Broadcasts an event to everyone currently viewing a document. */
export function emitToDocument(documentId: string, event: string, payload: unknown) {
  io?.to(room(documentId)).emit(event, payload);
}

function listFor(documentId: string): Presence[] {
  return [...(presence.get(documentId)?.values() ?? [])];
}

export function attachRealtime(server: HttpServer) {
  io = new Server(server, {
    path: "/socket.io",
    cors: { origin: config.clientOrigins, credentials: true },
    serveClient: false,
  });

  // The access token is passed in the handshake; same secret as the REST API.
  io.use(async (socket, next) => {
    try {
      const token = String(socket.handshake.auth?.token ?? "");
      if (!token) return next(new Error("Not authenticated"));
      const payload = jwt.verify(token, config.accessSecret) as jwt.JwtPayload;
      const user = await User.findById(String(payload.sub)).select({ name: 1 }).lean();
      if (!user) return next(new Error("Not authenticated"));
      socket.data.userId = String(user._id);
      socket.data.name = user.name;
      next();
    } catch {
      next(new Error("Not authenticated"));
    }
  });

  io.on("connection", (socket: Socket) => {
    const userId = socket.data.userId as string;
    const joined = new Set<string>();

    socket.on("doc:join", async (documentId: unknown) => {
      if (typeof documentId !== "string") return;
      // Only the owner may watch a document, matching the REST scoping rule.
      const owns = await Doc.exists({ _id: documentId, user: userId }).catch(() => null);
      if (!owns) return;

      socket.join(room(documentId));
      joined.add(documentId);
      const people = presence.get(documentId) ?? new Map<string, Presence>();
      people.set(socket.id, {
        userId,
        name: socket.data.name as string,
        initials: initials(socket.data.name as string),
        color: PRESENCE_COLORS[people.size % PRESENCE_COLORS.length],
        socketId: socket.id,
      });
      presence.set(documentId, people);
      io?.to(room(documentId)).emit("presence", { documentId, people: listFor(documentId) });
    });

    socket.on("doc:leave", (documentId: unknown) => {
      if (typeof documentId !== "string") return;
      leave(documentId);
    });

    socket.on("doc:typing", (payload: unknown) => {
      const { documentId } = (payload ?? {}) as { documentId?: string };
      if (!documentId || !joined.has(documentId)) return;
      socket.to(room(documentId)).emit("doc:typing", {
        documentId,
        userId,
        name: socket.data.name,
        at: Date.now(),
      });
    });

    function leave(documentId: string) {
      socket.leave(room(documentId));
      joined.delete(documentId);
      const people = presence.get(documentId);
      if (people) {
        people.delete(socket.id);
        if (!people.size) presence.delete(documentId);
      }
      io?.to(room(documentId)).emit("presence", { documentId, people: listFor(documentId) });
    }

    socket.on("disconnect", () => {
      for (const documentId of [...joined]) leave(documentId);
    });
  });

  logger.info("[realtime] socket.io attached");
  return io;
}
