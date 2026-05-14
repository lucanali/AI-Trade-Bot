type ApiCallOptions = {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  logout?: () => void;
};

export async function apiCall(url: string, options: ApiCallOptions = {}): Promise<Response> {
  const token = typeof window !== "undefined" ? localStorage.getItem("tradebot_token") : null;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers ?? {}),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (response.status === 401 && options.logout) {
    options.logout();
  }

  return response;
}
