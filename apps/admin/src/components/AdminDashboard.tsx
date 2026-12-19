'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';

interface Overview {
  totalLicenses: number;
  activeLicenses: number;
  trialLicenses: number;
  totalActivations: number;
  totalProducts: number;
}

interface Product {
  id: string;
  slug: string;
  name: string;
  description?: string;
}

interface Plan {
  id: string;
  slug: string;
  name: string;
  maxActivations: number;
  offlineGraceDays: number;
  trialDays: number;
  features: string[];
  products: { product: Product }[];
}

interface Activation {
  id: string;
  hardwareId: string;
  machineName?: string;
  os?: string;
  lastHeartbeatAt: string;
  product: Product;
}

interface License {
  id: string;
  key: string;
  customerEmail: string;
  customerName?: string;
  status: string;
  expiresAt?: string;
  plan: Plan;
  activations: Activation[];
}

interface AuditLog {
  id: string;
  action: string;
  actor: string;
  createdAt: string;
  details?: Record<string, unknown>;
}

interface EmailConfig {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  username: string;
  hasPassword: boolean;
  fromName: string;
  fromEmail: string;
  recoveryEmail: string;
}

const cardStyle: React.CSSProperties = {
  background: '#131a26',
  border: '1px solid #243044',
  borderRadius: 10,
  padding: 16,
};

const inputStyle: React.CSSProperties = {
  background: '#0b0f17',
  border: '1px solid #2c3a52',
  color: '#f3f4f6',
  borderRadius: 6,
  padding: '10px 12px',
  fontSize: 16,
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 14,
  fontWeight: 500,
  color: '#d1d5db',
  marginBottom: 6,
};

const btnStyle: React.CSSProperties = {
  background: '#2563eb',
  color: '#fff',
  border: 'none',
  borderRadius: 6,
  padding: '10px 14px',
  fontSize: 14,
  fontWeight: 600,
};

export function AdminDashboard({ initialUsername }: { initialUsername: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<'licenses' | 'products' | 'logs' | 'email' | 'account'>('licenses');
  const [currentUsername, setCurrentUsername] = useState(initialUsername);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [licenses, setLicenses] = useState<License[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');

  // Form nova licença
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [planId, setPlanId] = useState('');
  const [daysValid, setDaysValid] = useState('365');
  const [sendEmailOnCreate, setSendEmailOnCreate] = useState(true);
  const [resendingId, setResendingId] = useState<string | null>(null);

  // Form E-mail / SMTP
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('587');
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [showSmtpPassword, setShowSmtpPassword] = useState(false);
  const [smtpHasPassword, setSmtpHasPassword] = useState(false);
  const [fromName, setFromName] = useState('KeyGuard');
  const [fromEmail, setFromEmail] = useState('');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [emailSuccess, setEmailSuccess] = useState('');
  const [testEmailTo, setTestEmailTo] = useState('');
  const [testEmailSending, setTestEmailSending] = useState(false);
  const [testEmailStatus, setTestEmailStatus] = useState<{ ok: boolean; text: string } | null>(null);

  // Form conta (usuário e senha)
  const [accountUsername, setAccountUsername] = useState(initialUsername);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [accountSaving, setAccountSaving] = useState(false);
  const [accountError, setAccountError] = useState('');
  const [accountSuccess, setAccountSuccess] = useState('');

  const handleUnauthorized = useCallback(() => {
    router.replace('/login');
    router.refresh();
  }, [router]);

  const fetchAdminJson = useCallback(
    async (url: string) => {
      const res = await fetch(url);
      if (res.status === 401) {
        handleUnauthorized();
        return null;
      }
      return res.json();
    },
    [handleUnauthorized]
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, pr, pl, li, lg, ec] = await Promise.all([
        fetchAdminJson('/api/admin/overview'),
        fetchAdminJson('/api/admin/products'),
        fetchAdminJson('/api/admin/plans'),
        fetchAdminJson('/api/admin/licenses'),
        fetchAdminJson('/api/admin/logs'),
        fetchAdminJson('/api/admin/email/config'),
      ]);
      if (ov) setOverview(ov);
      if (Array.isArray(pr)) setProducts(pr);
      if (Array.isArray(pl)) {
        setPlans(pl);
        if (pl.length > 0 && !planId) {
          setPlanId(pl[0].id);
        }
      }
      if (Array.isArray(li)) setLicenses(li);
      if (Array.isArray(lg)) setLogs(lg);
      if (ec && typeof ec === 'object' && 'host' in ec) {
        const cfg = ec as EmailConfig;
        setEmailEnabled(Boolean(cfg.enabled));
        setSmtpHost(cfg.host || '');
        setSmtpPort(String(cfg.port || 587));
        setSmtpSecure(Boolean(cfg.secure));
        setSmtpUser(cfg.username || '');
        setSmtpHasPassword(Boolean(cfg.hasPassword));
        setFromName(cfg.fromName || 'KeyGuard');
        setFromEmail(cfg.fromEmail || '');
        setRecoveryEmail(cfg.recoveryEmail || '');
        setTestEmailTo((prev) => prev || cfg.recoveryEmail || cfg.fromEmail || '');
      }
    } finally {
      setLoading(false);
    }
  }, [fetchAdminJson, planId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.replace('/login');
    router.refresh();
  }

  async function handleCreateLicense(e: React.FormEvent) {
    e.preventDefault();
    setMessage('');
    const res = await fetch('/api/admin/licenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerEmail,
        customerName: customerName || undefined,
        planId,
        daysValid: daysValid ? Number(daysValid) : undefined,
        sendEmail: sendEmailOnCreate,
      }),
    });
    if (res.status === 401) {
      handleUnauthorized();
      return;
    }
    if (res.ok) {
      const created = await res.json().catch(() => ({}));
      setCustomerEmail('');
      setCustomerName('');
      if (sendEmailOnCreate && created?.emailStatus) {
        if (created.emailStatus.sent) {
          setMessage('Licença gerada e enviada por e-mail para o cliente!');
        } else {
          setMessage(
            `Licença gerada! (E-mail não enviado: ${created.emailStatus.reason || 'configure o SMTP'})`
          );
        }
      } else {
        setMessage('Licença gerada com sucesso!');
      }
      await loadAll();
    } else {
      const err = await res.json().catch(() => ({}));
      setMessage(`Erro: ${err.error || 'Falha ao criar licença'}`);
    }
  }

  async function handleResendLicenseEmail(lic: License) {
    setMessage('');
    setResendingId(lic.id);
    try {
      const res = await fetch(`/api/admin/licenses/${lic.id}/resend-email`, {
        method: 'POST',
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setMessage(`E-mail da licença ${lic.key} reenviado para ${lic.customerEmail}!`);
        await loadAll();
      } else {
        setMessage(`Erro ao reenviar e-mail: ${data.error || 'verifique o SMTP.'}`);
      }
    } finally {
      setResendingId(null);
    }
  }

  async function handleSaveEmailConfig(e: React.FormEvent) {
    e.preventDefault();
    setEmailError('');
    setEmailSuccess('');
    setEmailSaving(true);

    try {
      const res = await fetch('/api/admin/email/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: emailEnabled,
          host: smtpHost.trim(),
          port: Number(smtpPort) || 587,
          secure: smtpSecure,
          username: smtpUser.trim(),
          password: smtpPassword.length > 0 ? smtpPassword : undefined,
          fromName: fromName.trim() || 'KeyGuard',
          fromEmail: fromEmail.trim(),
          recoveryEmail: recoveryEmail.trim(),
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEmailError(data.error || 'Erro ao salvar configurações de e-mail.');
        return;
      }
      setSmtpPassword('');
      setSmtpHasPassword(Boolean(data.hasPassword));
      if (!testEmailTo) {
        setTestEmailTo(data.recoveryEmail || data.fromEmail || '');
      }
      setEmailSuccess('Configurações de SMTP salvas com sucesso!');
      await loadAll();
    } catch {
      setEmailError('Erro de conexão ao salvar configurações.');
    } finally {
      setEmailSaving(false);
    }
  }

  async function handleSendTestEmail(e: React.FormEvent) {
    e.preventDefault();
    setTestEmailStatus(null);
    setTestEmailSending(true);

    try {
      const res = await fetch('/api/admin/email/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: testEmailTo.trim() || undefined,
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTestEmailStatus({
          ok: false,
          text: data.error || 'Falha ao enviar e-mail de teste.',
        });
        return;
      }
      setTestEmailStatus({
        ok: true,
        text: `E-mail de teste enviado para ${data.to}! Verifique sua caixa de entrada (e spam).`,
      });
    } catch {
      setTestEmailStatus({ ok: false, text: 'Erro de conexão ao enviar teste.' });
    } finally {
      setTestEmailSending(false);
    }
  }

  async function handleToggleStatus(lic: License) {
    const nextStatus = lic.status === 'REVOKED' ? 'ACTIVE' : 'REVOKED';
    const res = await fetch(`/api/admin/licenses/${lic.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.status === 401) {
      handleUnauthorized();
      return;
    }
    await loadAll();
  }

  async function handleRemoveActivation(activationId: string) {
    const res = await fetch(`/api/admin/activations/${activationId}`, { method: 'DELETE' });
    if (res.status === 401) {
      handleUnauthorized();
      return;
    }
    await loadAll();
  }

  async function handleUpdateCredentials(e: React.FormEvent) {
    e.preventDefault();
    setAccountError('');
    setAccountSuccess('');
    setAccountSaving(true);

    try {
      const trimmedUser = accountUsername.trim().toLowerCase();
      const body: {
        currentPassword: string;
        newUsername?: string;
        newPassword?: string;
      } = {
        currentPassword,
      };
      if (trimmedUser && trimmedUser !== currentUsername) {
        body.newUsername = trimmedUser;
      }
      if (newPassword.length > 0) {
        body.newPassword = newPassword;
      }

      const res = await fetch('/api/auth/credentials', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) {
        setAccountError(data.error || 'Não foi possível atualizar os dados de acesso.');
        return;
      }

      if (data.user?.username) {
        setCurrentUsername(data.user.username);
        setAccountUsername(data.user.username);
      }
      setCurrentPassword('');
      setNewPassword('');
      setAccountSuccess('Dados de acesso atualizados com sucesso!');
      await loadAll();
    } catch {
      setAccountError('Erro de conexão ao salvar alterações.');
    } finally {
      setAccountSaving(false);
    }
  }

  return (
    <main style={{ maxWidth: 1120, margin: '0 auto', padding: '24px 16px' }}>
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 24,
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 24 }}>KeyGuard Admin</h1>
          <p style={{ margin: '4px 0 0', color: '#9ca3af', fontSize: 14 }}>
            Controle centralizado de licenças multi-produto (Desktop + Ed25519)
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <span style={{ color: '#9ca3af', fontSize: 13 }}>
            Conectado como <strong style={{ color: '#e5e7eb' }}>{currentUsername}</strong>
          </span>
          <button onClick={loadAll} style={{ ...btnStyle, background: '#1f2937' }}>
            Atualizar
          </button>
          <button
            onClick={handleLogout}
            style={{ ...btnStyle, background: '#374151', border: '1px solid #4b5563' }}
          >
            Sair
          </button>
        </div>
      </header>

      {overview && (
        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: 12,
            marginBottom: 24,
          }}
        >
          <div style={cardStyle}>
            <div style={{ color: '#9ca3af', fontSize: 12 }}>Total de Licenças</div>
            <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4 }}>{overview.totalLicenses}</div>
          </div>
          <div style={cardStyle}>
            <div style={{ color: '#9ca3af', fontSize: 12 }}>Licenças Ativas</div>
            <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4, color: '#34d399' }}>
              {overview.activeLicenses}
            </div>
          </div>
          <div style={cardStyle}>
            <div style={{ color: '#9ca3af', fontSize: 12 }}>Em Trial</div>
            <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4, color: '#fbbf24' }}>
              {overview.trialLicenses}
            </div>
          </div>
          <div style={cardStyle}>
            <div style={{ color: '#9ca3af', fontSize: 12 }}>Máquinas Ativadas</div>
            <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4 }}>{overview.totalActivations}</div>
          </div>
          <div style={cardStyle}>
            <div style={{ color: '#9ca3af', fontSize: 12 }}>Produtos</div>
            <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4 }}>{overview.totalProducts}</div>
          </div>
        </section>
      )}

      <nav style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
        {(['licenses', 'products', 'logs', 'email', 'account'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            style={{
              ...btnStyle,
              background: tab === t ? '#2563eb' : '#131a26',
              border: '1px solid #243044',
            }}
          >
            {t === 'licenses'
              ? 'Licenças'
              : t === 'products'
                ? 'Produtos & Planos'
                : t === 'logs'
                  ? 'Logs'
                  : t === 'email'
                    ? 'E-mail / SMTP'
                    : 'Conta'}
          </button>
        ))}
      </nav>

      {loading && tab !== 'account' && tab !== 'email' && (
        <p style={{ color: '#9ca3af' }}>Carregando...</p>
      )}

      {tab === 'licenses' && (
        <div style={{ display: 'grid', gap: 20 }}>
          <form
            onSubmit={handleCreateLicense}
            style={{ ...cardStyle, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}
          >
            <strong style={{ width: '100%', fontSize: 15 }}>Gerar Nova Licença</strong>
            <input
              type="email"
              required
              placeholder="E-mail do cliente"
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
              style={{ ...inputStyle, flex: '1 1 220px' }}
            />
            <input
              type="text"
              placeholder="Nome (opcional)"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              style={{ ...inputStyle, flex: '1 1 160px' }}
            />
            <select
              value={planId}
              onChange={(e) => setPlanId(e.target.value)}
              style={{ ...inputStyle, flex: '1 1 180px' }}
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              placeholder="Dias"
              value={daysValid}
              onChange={(e) => setDaysValid(e.target.value)}
              style={{ ...inputStyle, width: 100 }}
            />
            <button type="submit" style={btnStyle}>
              Criar Licença
            </button>
            <label
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 14,
                color: '#d1d5db',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={sendEmailOnCreate}
                onChange={(e) => setSendEmailOnCreate(e.target.checked)}
                style={{ width: 16, height: 16 }}
              />
              Enviar chave por e-mail para o cliente
            </label>
            {message && (
              <span style={{ width: '100%', fontSize: 13, color: '#93c5fd' }}>{message}</span>
            )}
          </form>

          <div style={{ display: 'grid', gap: 12 }}>
            {licenses.map((lic) => (
              <div key={lic.id} style={cardStyle}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 10,
                  }}
                >
                  <div>
                    <code style={{ fontSize: 16, fontWeight: 700, color: '#60a5fa' }}>{lic.key}</code>
                    <span
                      style={{
                        marginLeft: 10,
                        padding: '2px 8px',
                        borderRadius: 999,
                        fontSize: 12,
                        background:
                          lic.status === 'ACTIVE'
                            ? '#064e3b'
                            : lic.status === 'TRIAL'
                              ? '#78350f'
                              : '#7f1d1d',
                      }}
                    >
                      {lic.status}
                    </span>
                    <div style={{ fontSize: 13, color: '#9ca3af', marginTop: 4 }}>
                      {lic.customerEmail} {lic.customerName ? `(${lic.customerName})` : ''} • Plano:{' '}
                      <strong>{lic.plan.name}</strong>
                      {lic.expiresAt
                        ? ` • Expira em: ${new Date(lic.expiresAt).toLocaleDateString('pt-BR')}`
                        : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                    <button
                      onClick={() => handleResendLicenseEmail(lic)}
                      disabled={resendingId === lic.id}
                      style={{
                        ...btnStyle,
                        background: '#1f2937',
                        border: '1px solid #374151',
                        height: 38,
                        opacity: resendingId === lic.id ? 0.7 : 1,
                      }}
                    >
                      {resendingId === lic.id ? 'Enviando...' : 'Reenviar e-mail'}
                    </button>
                    <button
                      onClick={() => handleToggleStatus(lic)}
                      style={{
                        ...btnStyle,
                        background: lic.status === 'REVOKED' ? '#059669' : '#dc2626',
                        height: 38,
                      }}
                    >
                      {lic.status === 'REVOKED' ? 'Reativar' : 'Revogar'}
                    </button>
                  </div>
                </div>

                {lic.activations.length > 0 && (
                  <div
                    style={{
                      marginTop: 12,
                      paddingTop: 10,
                      borderTop: '1px solid #243044',
                      fontSize: 13,
                    }}
                  >
                    <div style={{ color: '#9ca3af', marginBottom: 6 }}>
                      Máquinas ativadas ({lic.activations.length}/{lic.plan.maxActivations}):
                    </div>
                    {lic.activations.map((act) => (
                      <div
                        key={act.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 8,
                          padding: '4px 0',
                        }}
                      >
                        <span>
                          <strong>{act.product.name}</strong> — {act.machineName || 'Sem nome'} (
                          {act.os || 'SO'}) • <code>{act.hardwareId.slice(0, 12)}...</code>
                        </span>
                        <button
                          onClick={() => handleRemoveActivation(act.id)}
                          style={{
                            ...btnStyle,
                            background: '#374151',
                            padding: '4px 10px',
                            fontSize: 12,
                          }}
                        >
                          Remover máquina
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'products' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div style={cardStyle}>
            <h2 style={{ margin: '0 0 12px', fontSize: 17 }}>Produtos Cadastrados</h2>
            <div style={{ display: 'grid', gap: 8 }}>
              {products.map((p) => (
                <div key={p.id} style={{ padding: 10, background: '#0b0f17', borderRadius: 6 }}>
                  <strong>{p.name}</strong> (<code>{p.slug}</code>) — {p.description || 'Sem descrição'}
                </div>
              ))}
            </div>
          </div>

          <div style={cardStyle}>
            <h2 style={{ margin: '0 0 12px', fontSize: 17 }}>Planos & Combos</h2>
            <div style={{ display: 'grid', gap: 8 }}>
              {plans.map((pl) => (
                <div key={pl.id} style={{ padding: 10, background: '#0b0f17', borderRadius: 6 }}>
                  <strong>{pl.name}</strong> (<code>{pl.slug}</code>) • Máx. {pl.maxActivations}{' '}
                  máquinas • Offline {pl.offlineGraceDays}d • Trial {pl.trialDays}d
                  <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 4 }}>
                    Produtos: {pl.products.map((pp) => pp.product.slug).join(', ')} | Features:{' '}
                    {pl.features.join(', ')}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'logs' && (
        <div style={cardStyle}>
          <h2 style={{ margin: '0 0 12px', fontSize: 17 }}>Últimos Eventos de Auditoria</h2>
          <div style={{ display: 'grid', gap: 6, fontSize: 13 }}>
            {logs.map((lg) => (
              <div key={lg.id} style={{ padding: 8, background: '#0b0f17', borderRadius: 6 }}>
                <strong>{lg.action}</strong> • Ator: <code>{lg.actor}</code> •{' '}
                {new Date(lg.createdAt).toLocaleString('pt-BR')}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'email' && (
        <div style={{ display: 'grid', gap: 16, maxWidth: 640 }}>
          <div style={cardStyle}>
            <h2 style={{ margin: '0 0 6px', fontSize: 18 }}>Configurações de E-mail (SMTP)</h2>
            <p style={{ margin: '0 0 18px', fontSize: 14, color: '#9ca3af' }}>
              Configure sua conta SMTP (ex.: <code>mail.netuno.com.br</code>, Locaweb ou Gmail com
              Senha de App). A senha é salva criptografada no banco de dados.
            </p>

            <form onSubmit={handleSaveEmailConfig} style={{ display: 'grid', gap: 14 }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 15,
                  fontWeight: 600,
                  color: '#f3f4f6',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={emailEnabled}
                  onChange={(e) => setEmailEnabled(e.target.checked)}
                  style={{ width: 18, height: 18 }}
                />
                Ativar envio de e-mail (SMTP)
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                <div>
                  <label htmlFor="smtp-host" style={labelStyle}>
                    Servidor SMTP
                  </label>
                  <input
                    id="smtp-host"
                    type="text"
                    placeholder="mail.netuno.com.br ou smtp.gmail.com"
                    spellCheck={false}
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    style={{ ...inputStyle, width: '100%' }}
                  />
                </div>

                <div>
                  <label htmlFor="smtp-port" style={labelStyle}>
                    Porta
                  </label>
                  <input
                    id="smtp-port"
                    type="number"
                    min={1}
                    max={65535}
                    placeholder="587"
                    value={smtpPort}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSmtpPort(val);
                      if (val === '465') setSmtpSecure(true);
                      if (val === '587') setSmtpSecure(false);
                    }}
                    style={{ ...inputStyle, width: '100%' }}
                  />
                </div>
              </div>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 14,
                  color: '#d1d5db',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={smtpSecure}
                  onChange={(e) => setSmtpSecure(e.target.checked)}
                  style={{ width: 16, height: 16 }}
                />
                Usar SSL/TLS direto (marque para porta 465; desmarque para 587 STARTTLS)
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                <div>
                  <label htmlFor="smtp-user" style={labelStyle}>
                    Usuário SMTP
                  </label>
                  <input
                    id="smtp-user"
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    autoCapitalize="none"
                    autoCorrect="off"
                    placeholder="suporte@netuno.com.br"
                    value={smtpUser}
                    onChange={(e) => setSmtpUser(e.target.value)}
                    style={{ ...inputStyle, width: '100%' }}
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
                    <label htmlFor="smtp-password" style={{ ...labelStyle, marginBottom: 0 }}>
                      Senha SMTP
                    </label>
                    <button
                      type="button"
                      aria-pressed={showSmtpPassword}
                      onClick={() => setShowSmtpPassword((prev) => !prev)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#60a5fa',
                        fontSize: 13,
                        padding: '2px 4px',
                      }}
                    >
                      {showSmtpPassword ? 'Ocultar' : 'Mostrar'}
                    </button>
                  </div>
                  <input
                    id="smtp-password"
                    type={showSmtpPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder={
                      smtpHasPassword ? 'Senha salva ✓ — deixe em branco para manter' : 'Senha da conta ou Senha de App'
                    }
                    value={smtpPassword}
                    onChange={(e) => setSmtpPassword(e.target.value)}
                    style={{ ...inputStyle, width: '100%' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                <div>
                  <label htmlFor="smtp-from-name" style={labelStyle}>
                    Nome do remetente
                  </label>
                  <input
                    id="smtp-from-name"
                    type="text"
                    placeholder="KeyGuard"
                    value={fromName}
                    onChange={(e) => setFromName(e.target.value)}
                    style={{ ...inputStyle, width: '100%' }}
                  />
                </div>

                <div>
                  <label htmlFor="smtp-from-email" style={labelStyle}>
                    E-mail remetente
                  </label>
                  <input
                    id="smtp-from-email"
                    type="email"
                    placeholder="suporte@netuno.com.br"
                    spellCheck={false}
                    value={fromEmail}
                    onChange={(e) => setFromEmail(e.target.value)}
                    style={{ ...inputStyle, width: '100%' }}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="smtp-recovery-email" style={labelStyle}>
                  E-mail de recuperação do Admin
                </label>
                <input
                  id="smtp-recovery-email"
                  type="email"
                  placeholder="seuemail@netuno.com.br"
                  spellCheck={false}
                  value={recoveryEmail}
                  onChange={(e) => setRecoveryEmail(e.target.value)}
                  style={{ ...inputStyle, width: '100%' }}
                />
                <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 4 }}>
                  Recebe o código de 6 dígitos quando você clicar em &ldquo;Esqueci minha senha&rdquo;.
                </div>
              </div>

              {emailError && (
                <div
                  role="alert"
                  style={{
                    background: '#450a0a',
                    border: '1px solid #991b1b',
                    color: '#fecaca',
                    borderRadius: 6,
                    padding: '10px 12px',
                    fontSize: 14,
                  }}
                >
                  {emailError}
                </div>
              )}

              {emailSuccess && (
                <div
                  role="status"
                  style={{
                    background: '#064e3b',
                    border: '1px solid #047857',
                    color: '#d1fae5',
                    borderRadius: 6,
                    padding: '10px 12px',
                    fontSize: 14,
                  }}
                >
                  {emailSuccess}
                </div>
              )}

              <button
                type="submit"
                disabled={emailSaving}
                style={{
                  ...btnStyle,
                  padding: '12px 16px',
                  fontSize: 15,
                  opacity: emailSaving ? 0.8 : 1,
                }}
              >
                {emailSaving ? 'Salvando...' : 'Salvar configurações'}
              </button>
            </form>
          </div>

          <div style={cardStyle}>
            <h2 style={{ margin: '0 0 6px', fontSize: 17 }}>Testar envio de e-mail</h2>
            <p style={{ margin: '0 0 14px', fontSize: 14, color: '#9ca3af' }}>
              Salve as configurações acima primeiro e envie um teste para confirmar a conexão SMTP.
            </p>
            <form
              onSubmit={handleSendTestEmail}
              style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}
            >
              <input
                type="email"
                required
                placeholder="destino@exemplo.com.br"
                value={testEmailTo}
                onChange={(e) => setTestEmailTo(e.target.value)}
                style={{ ...inputStyle, flex: '1 1 240px' }}
              />
              <button
                type="submit"
                disabled={testEmailSending}
                style={{
                  ...btnStyle,
                  background: '#059669',
                  padding: '11px 16px',
                  opacity: testEmailSending ? 0.8 : 1,
                }}
              >
                {testEmailSending ? 'Enviando teste...' : 'Enviar e-mail de teste'}
              </button>
            </form>

            {testEmailStatus && (
              <div
                role={testEmailStatus.ok ? 'status' : 'alert'}
                style={{
                  marginTop: 12,
                  background: testEmailStatus.ok ? '#064e3b' : '#450a0a',
                  border: `1px solid ${testEmailStatus.ok ? '#047857' : '#991b1b'}`,
                  color: testEmailStatus.ok ? '#d1fae5' : '#fecaca',
                  borderRadius: 6,
                  padding: '10px 12px',
                  fontSize: 14,
                }}
              >
                {testEmailStatus.text}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'account' && (
        <div style={{ ...cardStyle, maxWidth: 480 }}>
          <h2 style={{ margin: '0 0 6px', fontSize: 18 }}>Alterar usuário e senha</h2>
          <p style={{ margin: '0 0 18px', fontSize: 14, color: '#9ca3af' }}>
            Ao salvar, esta sessão permanece ativa e as sessões antigas em outros dispositivos são
            encerradas por segurança.
          </p>

          <form onSubmit={handleUpdateCredentials} style={{ display: 'grid', gap: 14 }}>
            <div>
              <label htmlFor="account-username" style={labelStyle}>
                Usuário
              </label>
              <input
                id="account-username"
                name="username"
                type="text"
                autoComplete="username"
                spellCheck={false}
                autoCapitalize="none"
                autoCorrect="off"
                enterKeyHint="next"
                required
                minLength={3}
                value={accountUsername}
                onChange={(e) => setAccountUsername(e.target.value)}
                style={{ ...inputStyle, width: '100%' }}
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
                <label htmlFor="account-current-password" style={{ ...labelStyle, marginBottom: 0 }}>
                  Senha atual
                </label>
                <button
                  type="button"
                  aria-pressed={showCurrentPassword}
                  onClick={() => setShowCurrentPassword((prev) => !prev)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#60a5fa',
                    fontSize: 13,
                    padding: '2px 4px',
                  }}
                >
                  {showCurrentPassword ? 'Ocultar' : 'Mostrar'}
                </button>
              </div>
              <input
                id="account-current-password"
                name="current-password"
                type={showCurrentPassword ? 'text' : 'password'}
                autoComplete="current-password"
                enterKeyHint="next"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                style={{ ...inputStyle, width: '100%' }}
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
                <label htmlFor="account-new-password" style={{ ...labelStyle, marginBottom: 0 }}>
                  Nova senha (opcional)
                </label>
                <button
                  type="button"
                  aria-pressed={showNewPassword}
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#60a5fa',
                    fontSize: 13,
                    padding: '2px 4px',
                  }}
                >
                  {showNewPassword ? 'Ocultar' : 'Mostrar'}
                </button>
              </div>
              <input
                id="account-new-password"
                name="new-password"
                type={showNewPassword ? 'text' : 'password'}
                autoComplete="new-password"
                enterKeyHint="done"
                minLength={8}
                placeholder="Deixe em branco para manter a senha atual"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                style={{ ...inputStyle, width: '100%' }}
              />
            </div>

            {accountError && (
              <div
                role="alert"
                style={{
                  background: '#450a0a',
                  border: '1px solid #991b1b',
                  color: '#fecaca',
                  borderRadius: 6,
                  padding: '10px 12px',
                  fontSize: 14,
                }}
              >
                {accountError}
              </div>
            )}

            {accountSuccess && (
              <div
                role="status"
                style={{
                  background: '#064e3b',
                  border: '1px solid #047857',
                  color: '#d1fae5',
                  borderRadius: 6,
                  padding: '10px 12px',
                  fontSize: 14,
                }}
              >
                {accountSuccess}
              </div>
            )}

            <button
              type="submit"
              disabled={accountSaving}
              style={{
                ...btnStyle,
                padding: '12px 16px',
                fontSize: 15,
                opacity: accountSaving ? 0.8 : 1,
              }}
            >
              {accountSaving ? 'Salvando...' : 'Salvar alterações'}
            </button>
          </form>
        </div>
      )}
    </main>
  );
}
