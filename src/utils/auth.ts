import { User, StoredAuth, AuthResponse } from '../types/auth';

const AUTH_STORAGE_KEY = 'dpr_auth_session';

export function getStoredAuth(): StoredAuth | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.user && parsed.token) {
      return parsed as StoredAuth;
    }
  } catch (err) {
    console.error('Error reading auth session from storage:', err);
  }
  return null;
}

export function saveStoredAuth(user: User, token: string): void {
  try {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ user, token }));
  } catch (err) {
    console.error('Error saving auth session to storage:', err);
  }
}

export function clearStoredAuth(): void {
  try {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  } catch (err) {
    console.error('Error clearing auth session:', err);
  }
}

async function readJsonResponse(res: Response): Promise<any> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(
      res.ok
        ? 'The server returned an unexpected response.'
        : `Server returned HTTP ${res.status}. Please retry or refresh the page.`
    );
  }
}

export async function loginUser(username: string, password: string): Promise<AuthResponse> {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await readJsonResponse(res);
    if (data.success && data.user && data.token) {
      saveStoredAuth(data.user, data.token);
    }
    return data;
  } catch (err: any) {
    console.error('Login network error:', err);
    return { success: false, error: err.message || 'Network error during login' };
  }
}

export async function registerUser(input: {
  username: string;
  password: string;
  name: string;
  role: string;
  department?: string;
  radioChannel?: string;
  phone?: string;
  email?: string;
}): Promise<AuthResponse> {
  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await readJsonResponse(res);
    if (data.success && data.user && data.token) {
      saveStoredAuth(data.user, data.token);
    }
    return data;
  } catch (err: any) {
    console.error('Registration network error:', err);
    return { success: false, error: err.message || 'Network error during account registration' };
  }
}

export async function verifyCurrentSession(): Promise<User | null> {
  const stored = getStoredAuth();
  if (!stored?.token) return null;

  try {
    const res = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${stored.token}` },
    });
    if (!res.ok) {
      clearStoredAuth();
      return null;
    }
    const data = await readJsonResponse(res);
    if (data.success && data.user) {
      // Refresh stored user data
      saveStoredAuth(data.user, stored.token);
      return data.user;
    }
  } catch (err) {
    console.warn('Session verification error:', err);
    clearStoredAuth();
    return null;
  }
  return null;
}

export async function fetchTeamEngineers(): Promise<User[]> {
  try {
    const res = await fetch('/api/auth/users');
    if (!res.ok) return [];
    const data = await readJsonResponse(res);
    if (data.success && Array.isArray(data.users)) {
      return data.users;
    }
  } catch (err) {
    console.warn('Failed to fetch team engineers:', err);
  }
  return [];
}
