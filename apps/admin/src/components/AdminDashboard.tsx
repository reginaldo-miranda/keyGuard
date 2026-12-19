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
  const [tab, setTab] = useState<'licenses' | 'products' | 'logs' | 'account'>('licenses');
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
      const [ov, pr, pl, li, lg] = await Promise.all([
        fetchAdminJson('/api/admin/overview'),
        fetchAdminJson('/api/admin/products'),
        fetchAdminJson('/api/admin/plans'),
        fetchAdminJson('/api/admin/licenses'),
        fetchAdminJson('/api/admin/logs'),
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
      }),
    });
    if (res.status === 401) {
      handleUnauthorized();
      return;
    }
    if (res.ok) {
      setCustomerEmail('');
      setCustomerName('');
      setMessage('Licença gerada com sucesso!');
      await loadAll();
    } else {
      const err = await res.json().catch(() => ({}));
      setMessage(`Erro: ${err.error || 'Falha ao criar licença'}`);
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
        {(['licenses', 'products', 'logs', 'account'] as const).map((t) => (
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
                  : 'Conta'}
          </button>
        ))}
      </nav>

      {loading && tab !== 'account' && <p style={{ color: '#9ca3af' }}>Carregando...</p>}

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
