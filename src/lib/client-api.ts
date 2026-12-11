export type ApiErrorBody = {
  code: string;
  message: string;
  details?: { fieldErrors?: { path: string; message: string }[] };
};

export class ClientApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: ApiErrorBody,
  ) {
    super(body.message);
  }

  fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const { path, message } of this.body.details?.fieldErrors ?? []) out[path] ??= message;
    return out;
  }
}

function withBasePath(url: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  if (!base || !url.startsWith("/") || url.startsWith("//") || url === base || url.startsWith(`${base}/`)) return url;
  return `${base}${url}`;
}

export async function apiFetch<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  let response: Response;
  try {
    response = await fetch(withBasePath(url), {
      ...rest,
      headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...rest.headers },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ClientApiError(0, { code: "network_error", message: "Couldn't reach the server. Check your connection." });
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ClientApiError(
      response.status,
      body?.error ?? { code: "internal_error", message: "Something went wrong. Please try again." },
    );
  }
  return body as T;
}
