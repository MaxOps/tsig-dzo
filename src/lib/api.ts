// Admin session is stored in an HttpOnly cookie (set by the server) so sign-in persists across reloads.
export function setAdminToken(_token: string | null): void {
  // No-op kept for caller compatibility; session state is managed via HttpOnly cookie.
}

export function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'fetch');
  }
  return fetch(input, {
    ...init,
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
  });
}
