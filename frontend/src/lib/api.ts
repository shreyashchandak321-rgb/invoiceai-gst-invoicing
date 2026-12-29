import { useAuth } from "@clerk/react";
import { useCallback } from "react";

export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly fields: Record<string, string> = {}) {
    super(message);
  }
}

async function send(path: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError(0, "You seem to be offline. Nothing was saved");
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string; fields?: Record<string, string> } } | null;
    throw new ApiError(res.status, body?.error?.message ?? "Something went wrong. Please try again", body?.error?.fields);
  }
  return res;
}

export async function publicGet<T>(path: string): Promise<T> {
  return (await send(path, {})).json() as Promise<T>;
}

/** The only way signed-in pages talk to the API, so no request can forget its token. */
export function useApi() {
  const { getToken } = useAuth();
  const request = useCallback(
    async (method: string, path: string, body?: unknown) => {
      const token = await getToken();
      const isFile = body instanceof Blob;
      return send(path, {
        method,
        headers: {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(body === undefined ? {} : { "content-type": isFile ? body.type : "application/json" }),
        },
        ...(body === undefined ? {} : { body: isFile ? body : JSON.stringify(body) }),
      });
    },
    [getToken],
  );
  const json = useCallback(
    async <T>(method: string, path: string, body?: unknown): Promise<T> => {
      const res = await request(method, path, body);
      return (res.status === 204 ? undefined : await res.json()) as T;
    },
    [request],
  );
  const download = useCallback(
    async (path: string, filename: string) => {
      const url = URL.createObjectURL(await (await request("GET", path)).blob());
      const a = Object.assign(document.createElement("a"), { href: url, download: filename });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    [request],
  );
  return { json, download };
}
