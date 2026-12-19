import { NextRequest, NextResponse } from 'next/server';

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
    res = await fetch(`${API_URL}/v1/admin/auth/forgot-password`, {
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
  return NextResponse.json(data, { status: res.status });
}
