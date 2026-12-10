/**
 * The single document shape the frontend consumes.
 * Keep in sync with `web/src/lib/types.ts`.
 *
 * Accepts a lean object or a hydrated Mongoose document: fields are read
 * through an index signature so both work without a cast at every call site.
 */
export function shapeDocument(input: object, opts: { includeContent?: boolean } = {}) {
  const d = input as Record<string, unknown>;
  const folder = d.folder as unknown;
  return {
    id: String(d._id),
    title: d.title as string,
    type: d.type as string,
    mimeType: d.mimeType as string,
    size: Number(d.size ?? 0),
    pages: Number(d.pages ?? 1),
    words: Number(d.words ?? 0),
    chars: Number(d.chars ?? 0),
    folderId:
      folder && typeof folder === "object" && "_id" in folder
        ? String((folder as { _id: unknown })._id)
        : folder
          ? String(folder)
          : null,
    folderName:
      folder && typeof folder === "object" && "name" in folder
        ? String((folder as { name: unknown }).name)
        : null,
    tags: (d.tags as string[]) ?? [],
    starred: Boolean(d.starred),
    archived: Boolean(d.archived),
    trashed: Boolean(d.trashed),
    excerpt: (d.excerpt as string) ?? "",
    hasFile: Boolean(d.storageKey),
    originalName: (d.originalName as string) ?? null,
    extractionStatus: (d.extraction as { status?: string } | undefined)?.status ?? "none",
    embeddingStatus: (d.embedding as { status?: string } | undefined)?.status ?? "none",
    revision: Number(d.revision ?? 1),
    versionCount: Array.isArray(d.versions) ? d.versions.length : 0,
    createdAt: d.createdAt as Date,
    updatedAt: d.updatedAt as Date,
    ...(opts.includeContent ? { content: (d.content as string) ?? "", text: (d.text as string) ?? "" } : {}),
  };
}

export type ApiDocument = ReturnType<typeof shapeDocument>;
