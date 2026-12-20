import type { ApiValidationError } from "@/types";

/** Error with an HTTP status; serialised as { message, errors } for the frontend client. */
export class HttpError extends Error {
  constructor(public status: number, message: string, public errors: ApiValidationError[] = []) { super(message); }
}

export const forbidden = (msg = "You do not have permission to do this") => new HttpError(403, msg);
export const notFound = (msg = "Not found") => new HttpError(404, msg);
export const invalid = (message: string, errors: ApiValidationError[] = []) => new HttpError(422, message, errors);
