'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

const fieldStyle: React.CSSProperties = {
  width: '100%',
  background: '#0b0f17',
  border: '1px solid #2c3a52',
  color: '#f3f4f6',
  borderRadius: 8,
  padding: '12px 14px',
  fontSize: 16,
  lineHeight: 1.4,
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 14,
  fontWeight: 500,
  color: '#d1d5db',
  marginBottom: 6,
};

export function LoginForm() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Usuário ou senha inválidos.');
        return;
      }

      router.replace('/');
      router.refresh();
    } catch {
      setError('Erro de conexão ao tentar entrar.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main
      style={{
        minHeight: '100dvh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 16px',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 400,
          background: '#131a26',
          border: '1px solid #243044',
          borderRadius: 14,
          padding: '28px 24px',
        }}
      >
        <div style={{ marginBottom: 24 }}>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: '#f9fafb' }}>
            KeyGuard Admin
          </h1>
          <p style={{ margin: '6px 0 0', fontSize: 14, color: '#9ca3af' }}>
            Entre com sua conta de administrador para gerenciar licenças.
          </p>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 16 }}>
          <div>
            <label htmlFor="username" style={labelStyle}>
              Usuário
            </label>
            <input
              id="username"
              name="username"
              type="text"
              autoComplete="username"
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              enterKeyHint="next"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              style={fieldStyle}
            />
          </div>

          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 6,
              }}
            >
              <label htmlFor="current-password" style={{ ...labelStyle, marginBottom: 0 }}>
                Senha
              </label>
              <button
                type="button"
                aria-pressed={showPassword}
                onClick={() => setShowPassword((prev) => !prev)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#60a5fa',
                  fontSize: 13,
                  padding: '2px 4px',
                }}
              >
                {showPassword ? 'Ocultar' : 'Mostrar'}
              </button>
            </div>
            <input
              id="current-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              enterKeyHint="done"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={fieldStyle}
            />
          </div>

          {error && (
            <div
              role="alert"
              style={{
                background: '#450a0a',
                border: '1px solid #991b1b',
                color: '#fecaca',
                borderRadius: 8,
                padding: '10px 12px',
                fontSize: 14,
              }}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            style={{
              width: '100%',
              background: submitting ? '#1d4ed8' : '#2563eb',
              color: '#fff',
              border: 'none',
              borderRadius: 8,
              padding: '12px 16px',
              fontSize: 16,
              fontWeight: 600,
              marginTop: 4,
              opacity: submitting ? 0.8 : 1,
            }}
          >
            {submitting ? 'Entrando...' : 'Entrar'}
          </button>
        </form>
      </div>
    </main>
  );
}
