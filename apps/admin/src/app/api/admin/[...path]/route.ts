import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/session';

const API_URL = process.env.API_INTERNAL_URL || 'http://api:4000';
const ADMIN_KEY = process.env.ADMIN_API_KEY || '';

async function proxy(request: NextRequest, params: Promise<{ path: string[] }>) {
  const { path } = await params;

  if (path[0] === 'auth') {
    return NextResponse.json({ error: 'Rota proibida.' }, { status: 403 });
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const user = await verifySessionToken(token);
  if (!user) {
    return NextResponse.json(
      { error: 'Sessão expirada ou não autenticada.' },
      { status: 401 }
    );
  }

  const targetUrl = `${API_URL}/v1/admin/${path.join('/')}${request.nextUrl.search}`;

  const headers: Record<string, string> = {
    'x-admin-key': ADMIN_KEY,
    'x-admin-actor': user.username,
  };

  const init: RequestInit = {
    method: request.method,
    headers,
    cache: 'no-store',
  };

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const text = await request.text();
    if (text) {
      headers['Content-Type'] = 'application/json';
      init.body = text;
    }
  }

  const res = await fetch(targetUrl, init);
  const data = await res.text();
  return new NextResponse(data, {
    status: res.status,
    headers: { 'Content-Type': res.headers.get('Content-Type') || 'application/json' },
  });
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxy(req, ctx.params);
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxy(req, ctx.params);
}

export async function PUT(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxy(req, ctx.params);
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxy(req, ctx.params);
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxy(req, ctx.params);
}
