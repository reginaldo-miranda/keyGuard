import { NextRequest, NextResponse } from 'next/server';
import { isHttpsRequest, SESSION_COOKIE_NAME } from '@/lib/session';

export async function POST(req: NextRequest) {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsRequest(req.headers, req.nextUrl.protocol),
    path: '/',
    maxAge: 0,
  });
  return response;
}
