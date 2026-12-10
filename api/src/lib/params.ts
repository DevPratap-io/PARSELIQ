import type { Request } from "express";
import { notFound } from "./errors.js";

/**
 * Express 5 types route params as `string | string[]`. Routes here only ever
 * declare single-value params, so this narrows and rejects anything odd.
 */
export function param(req: Request, name: string): string {
  const value = (req.params as Record<string, string | string[] | undefined>)[name];
  if (typeof value === "string" && value) return value;
  throw notFound();
}
