import { NextRequest, NextResponse } from 'next/server';
import {
  isHttpsRequest,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE,
} from '@/lib/session';

const API_URL = process.env.API_INTERNAL_URL || 'http://api:4000';
const ADMIN_KEY = process.env.ADMIN_API_KEY || '';

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Requisição inválida.' }, { status: 400 });
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}/v1/admin/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-key': ADMIN_KEY,
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json(
      { error: 'Não foi possível conectar à API.' },
      { status: 502 }
    );
  }

  const data = await res.json().catch(() => ({ error: 'Resposta inválida da API.' }));
  if (!res.ok) {
    return NextResponse.json(data, { status: res.status });
  }

  const response = NextResponse.json({ user: data.user });
  response.cookies.set(SESSION_COOKIE_NAME, data.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsRequest(req.headers, req.nextUrl.protocol),
    path: '/',
    maxAge: SESSION_MAX_AGE,
  });
  return response;
}
