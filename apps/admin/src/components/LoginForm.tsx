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

const linkButtonStyle: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  color: '#60a5fa',
  fontSize: 14,
  padding: '4px 0',
};

export function LoginForm() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [recoveryId, setRecoveryId] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfo('');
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

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfo('');
    setSubmitting(true);

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: recoveryId }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Não foi possível enviar o código.');
        return;
      }

      setInfo(
        data.message ||
          'Se os dados estiverem corretos, enviamos um código de 6 dígitos para o e-mail de recuperação.'
      );
      setMode('reset');
    } catch {
      setError('Erro de conexão ao solicitar código.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfo('');
    setSubmitting(true);

    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: resetCode.trim(),
          newPassword: resetNewPassword,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Não foi possível redefinir a senha.');
        return;
      }

      if (data.username) {
        setUsername(data.username);
      }
      setPassword('');
      setResetCode('');
      setResetNewPassword('');
      setInfo('Senha redefinida com sucesso! Faça login com a nova senha.');
      setMode('login');
    } catch {
      setError('Erro de conexão ao redefinir senha.');
    } finally {
      setSubmitting(false);
    }
  }

  function goToMode(next: 'login' | 'forgot' | 'reset') {
    setError('');
    setInfo('');
    setMode(next);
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
            {mode === 'login'
              ? 'Entre com sua conta de administrador para gerenciar licenças.'
              : mode === 'forgot'
                ? 'Informe seu usuário ou e-mail de recuperação para receber um código de 6 dígitos.'
                : 'Digite o código enviado por e-mail e escolha sua nova senha.'}
          </p>
        </div>

        {info && (
          <div
            role="status"
            style={{
              background: '#064e3b',
              border: '1px solid #047857',
              color: '#d1fae5',
              borderRadius: 8,
              padding: '10px 12px',
              fontSize: 14,
              marginBottom: 16,
            }}
          >
            {info}
          </div>
        )}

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
              marginBottom: 16,
            }}
          >
            {error}
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} style={{ display: 'grid', gap: 16 }}>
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

            <div style={{ textAlign: 'center', marginTop: 4 }}>
              <button
                type="button"
                onClick={() => {
                  setRecoveryId(username);
                  goToMode('forgot');
                }}
                style={linkButtonStyle}
              >
                Esqueci minha senha
              </button>
            </div>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={handleForgot} style={{ display: 'grid', gap: 16 }}>
            <div>
              <label htmlFor="recovery-id" style={labelStyle}>
                Usuário ou e-mail de recuperação
              </label>
              <input
                id="recovery-id"
                name="recovery-id"
                type="text"
                autoComplete="username"
                spellCheck={false}
                autoCapitalize="none"
                autoCorrect="off"
                enterKeyHint="done"
                required
                value={recoveryId}
                onChange={(e) => setRecoveryId(e.target.value)}
                style={fieldStyle}
              />
            </div>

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
                opacity: submitting ? 0.8 : 1,
              }}
            >
              {submitting ? 'Enviando...' : 'Enviar código'}
            </button>

            <div style={{ textAlign: 'center' }}>
              <button type="button" onClick={() => goToMode('login')} style={linkButtonStyle}>
                Voltar ao login
              </button>
            </div>
          </form>
        )}

        {mode === 'reset' && (
          <form onSubmit={handleReset} style={{ display: 'grid', gap: 16 }}>
            <div>
              <label htmlFor="reset-code" style={labelStyle}>
                Código de 6 dígitos
              </label>
              <input
                id="reset-code"
                name="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                enterKeyHint="next"
                required
                placeholder="000000"
                value={resetCode}
                onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                style={{ ...fieldStyle, letterSpacing: '0.25em', fontWeight: 700 }}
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
                <label htmlFor="reset-new-password" style={{ ...labelStyle, marginBottom: 0 }}>
                  Nova senha
                </label>
                <button
                  type="button"
                  aria-pressed={showResetPassword}
                  onClick={() => setShowResetPassword((prev) => !prev)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#60a5fa',
                    fontSize: 13,
                    padding: '2px 4px',
                  }}
                >
                  {showResetPassword ? 'Ocultar' : 'Mostrar'}
                </button>
              </div>
              <input
                id="reset-new-password"
                name="new-password"
                type={showResetPassword ? 'text' : 'password'}
                autoComplete="new-password"
                enterKeyHint="done"
                minLength={8}
                required
                value={resetNewPassword}
                onChange={(e) => setResetNewPassword(e.target.value)}
                style={fieldStyle}
              />
            </div>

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
                opacity: submitting ? 0.8 : 1,
              }}
            >
              {submitting ? 'Redefinindo...' : 'Redefinir senha'}
            </button>

            <div style={{ textAlign: 'center' }}>
              <button type="button" onClick={() => goToMode('login')} style={linkButtonStyle}>
                Voltar ao login
              </button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
