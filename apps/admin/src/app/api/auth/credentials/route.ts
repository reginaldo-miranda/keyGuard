import { NextRequest, NextResponse } from 'next/server';
import {
  isHttpsRequest,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE,
} from '@/lib/session';

const API_URL = process.env.API_INTERNAL_URL || 'http://api:4000';
const ADMIN_KEY = process.env.ADMIN_API_KEY || '';

export async function PATCH(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return NextResponse.json(
      { error: 'Sessão expirada. Faça login novamente.' },
      { status: 401 }
    );
  }

  let body: {
    currentPassword?: string;
    newUsername?: string;
    newPassword?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Requisição inválida.' }, { status: 400 });
  }

  const payload: {
    token: string;
    currentPassword?: string;
    newUsername?: string;
    newPassword?: string;
  } = {
    token,
    currentPassword: body.currentPassword,
  };
  if (body.newUsername && body.newUsername.trim().length > 0) {
    payload.newUsername = body.newUsername.trim();
  }
  if (body.newPassword && body.newPassword.length > 0) {
    payload.newPassword = body.newPassword;
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}/v1/admin/auth/credentials`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-key': ADMIN_KEY,
      },
      body: JSON.stringify(payload),
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json(
      { error: 'Não foi possível conectar à API.' },
      { status: 502 }
    );
  }

  const data = await res.json().catch(() => ({ error: 'Resposta inválida da API.' }));
  const secure = isHttpsRequest(req.headers, req.nextUrl.protocol);

  if (!res.ok) {
    const errRes = NextResponse.json(data, { status: res.status });
    if (res.status === 401) {
      errRes.cookies.set(SESSION_COOKIE_NAME, '', {
        httpOnly: true,
        sameSite: 'lax',
        secure,
        path: '/',
        maxAge: 0,
      });
    }
    return errRes;
  }

  const response = NextResponse.json({ user: data.user });
  response.cookies.set(SESSION_COOKIE_NAME, data.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: SESSION_MAX_AGE,
  });
  return response;
}
