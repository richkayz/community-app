import type { ErrorRequestHandler, RequestHandler } from "express";

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const notFoundHandler: RequestHandler = (request, _response, next) => {
  next(new AppError(404, "ROUTE_NOT_FOUND", `No route matches ${request.method} ${request.path}.`));
};

export const errorHandler: ErrorRequestHandler = (error: unknown, request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  const knownError = error instanceof AppError ? error : undefined;
  const statusCode = knownError?.statusCode ?? 500;
  const code = knownError?.code ?? "INTERNAL_SERVER_ERROR";

  if (statusCode >= 500) {
    const errorName = error instanceof Error ? error.name : "UnknownError";
    console.error("Request failed", {
      method: request.method,
      path: request.path,
      errorName,
    });
  }

  response.status(statusCode).json({
    error: {
      code,
      message: knownError?.message ?? "An unexpected server error occurred.",
    },
  });
};
