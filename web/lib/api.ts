const SERVER_URL = process.env.API_URL ?? 'http://localhost:3001';
const CLIENT_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${SERVER_URL}${path}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`GET ${path} failed: ${res.status}`);
  return res.json();
}

/** Like `apiGet`, but resolves to `null` when the resource does not exist (404), e.g. to show a "not found" page. */
export async function apiGetOrNull<T>(path: string): Promise<T | null> {
  const res = await fetch(`${SERVER_URL}${path}`, { cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GET ${path} failed: ${res.status}`);
  return res.json();
}

/** Like `apiGet`, but a rejected request throws an `ApiError` with the API's messages, for pages that show them. */
export async function apiGetOrApiError<T>(path: string): Promise<T> {
  const res = await fetch(`${SERVER_URL}${path}`, { cache: 'no-store' });
  if (!res.ok) throw new ApiError(res.status, await readErrorMessages(res));
  return res.json();
}

/** Error response from the API. `messages` holds the message(s) the API sent, ready to show to the user. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly messages: string[],
  ) {
    super(messages.join('\n'));
    this.name = 'ApiError';
  }
}

// The API (NestJS) answers errors with { message: string } for business rules
// and { message: string[] } for payload validation.
async function readErrorMessages(res: Response): Promise<string[]> {
  try {
    const { message } = await res.json();
    const messages = (Array.isArray(message) ? message : [message]).filter(
      (m): m is string => typeof m === 'string' && m.trim() !== '',
    );
    if (messages.length > 0) return messages;
  } catch {
    // body is not JSON (e.g. a proxy error page)
  }
  return [`Não foi possível concluir a operação (erro ${res.status}).`];
}

async function apiSend<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${CLIENT_URL}${path}`, {
      method,
      ...(method === 'GET' ? { cache: 'no-store' as const } : {}),
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch (err) {
    // fetch only rejects when there is no response at all (API offline, network down, CORS).
    throw new Error('Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.', {
      cause: err,
    });
  }
  if (!res.ok) throw new ApiError(res.status, await readErrorMessages(res));
  if (res.status === 204) return undefined as T;
  return res.json();
}

/**
 * GET from the browser (client components), with the same error handling as POST/PATCH: the API's
 * messages become an `ApiError`, and no connection at all gives the "Não foi possível conectar…" message.
 */
export function apiGetClient<T>(path: string): Promise<T> {
  return apiSend<T>('GET', path);
}

export function apiPost<T>(path: string, body: unknown): Promise<T> {
  return apiSend<T>('POST', path, body);
}

export function apiPatch<T>(path: string, body: unknown): Promise<T> {
  return apiSend<T>('PATCH', path, body);
}

export function apiDelete(path: string): Promise<void> {
  return apiSend<void>('DELETE', path);
}
