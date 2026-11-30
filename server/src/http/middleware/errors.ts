import type { NextFunction, Request, Response } from "express";
import type { ApiErrorResponse } from "@vendorgraph/shared";

export function sendApiError(
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: unknown,
): void {
  const body: ApiErrorResponse = {
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
    },
  };
  res.status(status).json(body);
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (res.headersSent) return;
  const message = err instanceof Error ? err.message : "Internal server error";
  sendApiError(res, 500, "INTERNAL_ERROR", message);
}
