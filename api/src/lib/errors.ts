import type { NextFunction, Request, RequestHandler, Response } from "express";

/** An error with a status code that is safe to show to the client. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public fields?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const badRequest = (m = "Invalid input", f?: Record<string, string[]>) =>
  new HttpError(400, m, f);
export const unauthorized = (m = "Not authenticated") => new HttpError(401, m);
export const forbidden = (m = "You do not have access to this") => new HttpError(403, m);
export const notFound = (m = "Not found") => new HttpError(404, m);
export const conflict = (m = "Already exists") => new HttpError(409, m);
export const tooLarge = (m = "File is too large") => new HttpError(413, m);
export const unprocessable = (m = "Could not process this request") => new HttpError(422, m);
export const rateLimited = (m = "Too many requests. Try again later.") => new HttpError(429, m);
export const unavailable = (m = "This feature is not configured") => new HttpError(503, m);

/**
 * Express 5 forwards rejected promises, but wrapping keeps the behaviour
 * explicit and works the same for sync throws.
 */
export function asyncHandler<T extends RequestHandler>(fn: T): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    void Promise.resolve(fn(req, res, next)).catch(next);
  };
}
