import { z } from 'zod';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Express 4 does not catch rejected promises from async handlers on its own.
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Validates req[source] with a zod schema and returns the parsed (trimmed / coerced) value.
// Unknown keys are stripped, and every field is typed as a string/number/enum, so Mongo
// operator objects like {"$gt": ""} are rejected before they can reach a query.
export function parse(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    const err = new HttpError(400, 'Invalid input');
    err.details = details;
    throw err;
  }
  return result.data;
}

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const clientIp = (req) => req.ip || req.socket?.remoteAddress || '';
