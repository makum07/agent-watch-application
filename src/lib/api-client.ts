// The one client every feature's api/ folder uses to call AgentWatch's own /api routes from the browser.

type Params = Record<
  string,
  string | number | boolean | string[] | undefined | null
>;

type RequestOptions = {
  method?: string;
  body?: unknown;
  params?: Params;
};

/** A non-2xx response; `message` is the route's `{ error }` text when it sent one. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function buildUrl(url: string, params?: Params): string {
  if (!params) return url;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    for (const v of Array.isArray(value) ? value : [value])
      search.append(key, String(v));
  }
  const query = search.toString();
  return query ? `${url}?${query}` : url;
}

async function request<T>(
  url: string,
  { method = 'GET', body, params }: RequestOptions = {},
): Promise<T> {
  // FormData (file uploads) goes as-is so the browser sets the multipart boundary.
  const isForm = body instanceof FormData;
  const response = await fetch(buildUrl(url, params), {
    method,
    headers:
      body === undefined || isForm
        ? undefined
        : { 'Content-Type': 'application/json' },
    body: body === undefined || isForm ? body : JSON.stringify(body),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      data?.error ?? `HTTP ${response.status}`,
      response.status,
    );
  }
  return data as T;
}

type ParamsOption = Pick<RequestOptions, 'params'>;

export const api = {
  get: <T>(url: string, options?: ParamsOption) => request<T>(url, options),
  post: <T>(url: string, body?: unknown, options?: ParamsOption) =>
    request<T>(url, { ...options, method: 'POST', body }),
  put: <T>(url: string, body?: unknown, options?: ParamsOption) =>
    request<T>(url, { ...options, method: 'PUT', body }),
  patch: <T>(url: string, body?: unknown, options?: ParamsOption) =>
    request<T>(url, { ...options, method: 'PATCH', body }),
  delete: <T>(url: string, options?: ParamsOption) =>
    request<T>(url, { ...options, method: 'DELETE' }),
};
