import type { z } from "zod";
import { badRequest } from "./errors.js";

/** Parses with zod and throws a 400 carrying per-field messages on failure. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const fields: Record<string, string[]> = {};
    for (const issue of result.error.issues) {
      const key = issue.path.join(".") || "_";
      (fields[key] ??= []).push(issue.message);
    }
    const first = Object.values(fields)[0]?.[0];
    throw badRequest(first ?? "Invalid input", fields);
  }
  return result.data;
}
