import type { RequestHandler } from "express";
import { z } from "zod";
import { AppError } from "./errors.js";

export interface RequestSchemas {
  body?: z.ZodType;
  params?: z.ZodType;
  query?: z.ZodType;
}

export interface ValidatedRequestData {
  body?: unknown;
  params?: unknown;
  query?: unknown;
}

export function validateRequest(schemas: RequestSchemas): RequestHandler {
  return (request, response, next) => {
    const validated: ValidatedRequestData = {};

    for (const part of ["params", "query", "body"] as const) {
      const schema = schemas[part];
      if (!schema) continue;

      const result = schema.safeParse(request[part]);
      if (!result.success) {
        const issues = result.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        }));
        next(new AppError(400, "REQUEST_VALIDATION_FAILED", JSON.stringify(issues)));
        return;
      }

      validated[part] = result.data;
    }

    response.locals.validatedRequest = validated;
    next();
  };
}
