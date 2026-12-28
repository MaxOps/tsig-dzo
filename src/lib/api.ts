// Admin session token is held strictly in JS memory (never persisted to localStorage/sessionStorage).
let adminToken: string | null = null;

export function setAdminToken(token: string | null): void {
  adminToken = token && token.trim() ? token.trim() : null;
}

export function getAdminToken(): string | null {
  return adminToken;
}

export function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (adminToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${adminToken}`);
  }
  return fetch(input, {...init, headers, cache: 'no-store'});
}
