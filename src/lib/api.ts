import "server-only";
import type { z } from "zod";
import { isAuthDisabled } from "@/lib/env";
import { getSessionUser, type SessionUser } from "@/lib/session";
import { createSupabaseServerClient, type SupabaseServerClient } from "@/lib/supabase/server";

export type ApiErrorCode =
  | "unauthorized"
  | "invalid_request"
  | "not_found"
  | "conflict"
  | "ai_not_configured"
  | "ai_rate_limited"
  | "ai_unavailable"
  | "ai_invalid_output"
  | "database_error";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ApiErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export function errorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    return Response.json(
      { error: { code: error.code, message: error.message, details: error.details } },
      { status: error.status },
    );
  }
  console.error(error);
  return Response.json(
    { error: { code: "internal_error", message: "Something went wrong. Please try again." } },
    { status: 500 },
  );
}

export async function requireUser(): Promise<{ supabase: SupabaseServerClient; user: SessionUser }> {
  const user = await getSessionUser();
  if (!user) throw new ApiError(401, "unauthorized", "Sign in to continue.");
  const supabase = await createSupabaseServerClient();
  return { supabase, user };
}

export async function parseJson<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(400, "invalid_request", "Request body must be valid JSON.");
  }
  return validate(body, schema);
}

/** Validates URL query parameters. Repeated parameters keep their last value. */
export function parseQuery<T extends z.ZodType>(request: Request, schema: T): z.infer<T> {
  return validate(Object.fromEntries(new URL(request.url).searchParams), schema);
}

function validate<T extends z.ZodType>(value: unknown, schema: T): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new ApiError(400, "invalid_request", "Some fields are invalid.", {
      fieldErrors: result.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
  }
  return result.data;
}

export function databaseError(error: { message: string; code?: string }, context: string): ApiError {
  console.error(`[db] ${context}:`, error.message, error.code ?? "");
  if (isAuthDisabled() && (error.code === "42501" || error.code === "PGRST301")) {
    return new ApiError(
      503,
      "database_error",
      `Could not ${context}. The database only accepts a signed-in user, and sign-in is temporarily off.`,
    );
  }
  return new ApiError(500, "database_error", `Could not ${context}. Please try again.`);
}
