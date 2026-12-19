import { cookies } from 'next/headers';

export const SESSION_COOKIE_NAME = 'kg_admin_session';
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 dias

const API_URL = process.env.API_INTERNAL_URL || 'http://api:4000';
const ADMIN_KEY = process.env.ADMIN_API_KEY || '';

export interface AdminSessionUser {
  id: string;
  username: string;
}

export function isHttpsRequest(headersList: Headers, urlProtocol?: string): boolean {
  const forwarded = headersList.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  if (forwarded === 'https') return true;
  if (urlProtocol === 'https:') return true;
  return false;
}

export async function verifySessionToken(
  token: string | undefined
): Promise<AdminSessionUser | null> {
  if (!token) return null;
  try {
    const res = await fetch(`${API_URL}/v1/admin/auth/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-key': ADMIN_KEY,
      },
      body: JSON.stringify({ token }),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { valid?: boolean; user?: AdminSessionUser };
    if (!data.valid || !data.user?.id || !data.user?.username) return null;
    return data.user;
  } catch {
    return null;
  }
}

export async function getServerSessionUser(): Promise<AdminSessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}
