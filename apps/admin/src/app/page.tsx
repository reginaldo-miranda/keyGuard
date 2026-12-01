'use client';

import { useEffect, useState, useCallback } from 'react';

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
  padding: '8px 12px',
  fontSize: 14,
};

const btnStyle: React.CSSProperties = {
  background: '#2563eb',
  color: '#fff',
  border: 'none',
  borderRadius: 6,
  padding: '8px 14px',
  fontSize: 14,
  fontWeight: 600,
};

export default function AdminDashboard() {
  const [tab, setTab] = useState<'licenses' | 'products' | 'logs'>('licenses');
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

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, pr, pl, li, lg] = await Promise.all([
        fetch('/api/admin/overview').then((r) => r.json()),
        fetch('/api/admin/products').then((r) => r.json()),
        fetch('/api/admin/plans').then((r) => r.json()),
        fetch('/api/admin/licenses').then((r) => r.json()),
        fetch('/api/admin/logs').then((r) => r.json()),
      ]);
      setOverview(ov);
      setProducts(Array.isArray(pr) ? pr : []);
      setPlans(Array.isArray(pl) ? pl : []);
      if (Array.isArray(pl) && pl.length > 0 && !planId) {
        setPlanId(pl[0].id);
      }
      setLicenses(Array.isArray(li) ? li : []);
      setLogs(Array.isArray(lg) ? lg : []);
    } finally {
      setLoading(false);
    }
  }, [planId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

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
    if (res.ok) {
      setCustomerEmail('');
      setCustomerName('');
      setMessage('Licença gerada com sucesso!');
      await loadAll();
    } else {
      const err = await res.json();
      setMessage(`Erro: ${err.error || 'Falha ao criar licença'}`);
    }
  }

  async function handleToggleStatus(lic: License) {
    const nextStatus = lic.status === 'REVOKED' ? 'ACTIVE' : 'REVOKED';
    await fetch(`/api/admin/licenses/${lic.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    await loadAll();
  }

  async function handleRemoveActivation(activationId: string) {
    await fetch(`/api/admin/activations/${activationId}`, { method: 'DELETE' });
    await loadAll();
  }

  return (
    <main style={{ maxWidth: 1120, margin: '0 auto', padding: '28px 20px' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24 }}>KeyGuard Admin</h1>
          <p style={{ margin: '4px 0 0', color: '#9ca3af', fontSize: 14 }}>
            Controle centralizado de licenças multi-produto (Desktop + Ed25519)
          </p>
        </div>
        <button onClick={loadAll} style={{ ...btnStyle, background: '#1f2937' }}>
          Atualizar
        </button>
      </header>

      {overview && (
        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 24 }}>
          <div style={cardStyle}>
            <div style={{ color: '#9ca3af', fontSize: 12 }}>Total de Licenças</div>
            <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4 }}>{overview.totalLicenses}</div>
          </div>
          <div style={cardStyle}>
            <div style={{ color: '#9ca3af', fontSize: 12 }}>Licenças Ativas</div>
            <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4, color: '#34d399' }}>{overview.activeLicenses}</div>
          </div>
          <div style={cardStyle}>
            <div style={{ color: '#9ca3af', fontSize: 12 }}>Em Trial</div>
            <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4, color: '#fbbf24' }}>{overview.trialLicenses}</div>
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

      <nav style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
        {(['licenses', 'products', 'logs'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            style={{
              ...btnStyle,
              background: tab === t ? '#2563eb' : '#131a26',
              border: '1px solid #243044',
            }}
          >
            {t === 'licenses' ? 'Licenças' : t === 'products' ? 'Produtos & Planos' : 'Logs'}
          </button>
        ))}
      </nav>

      {loading && <p style={{ color: '#9ca3af' }}>Carregando...</p>}

      {tab === 'licenses' && (
        <div style={{ display: 'grid', gap: 20 }}>
          <form onSubmit={handleCreateLicense} style={{ ...cardStyle, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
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
            <select value={planId} onChange={(e) => setPlanId(e.target.value)} style={inputStyle}>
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
              style={{ ...inputStyle, width: 90 }}
            />
            <button type="submit" style={btnStyle}>
              Criar Licença
            </button>
            {message && <span style={{ width: '100%', fontSize: 13, color: '#93c5fd' }}>{message}</span>}
          </form>

          <div style={{ display: 'grid', gap: 12 }}>
            {licenses.map((lic) => (
              <div key={lic.id} style={cardStyle}>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <code style={{ fontSize: 16, fontWeight: 700, color: '#60a5fa' }}>{lic.key}</code>
                    <span
                      style={{
                        marginLeft: 10,
                        padding: '2px 8px',
                        borderRadius: 999,
                        fontSize: 12,
                        background: lic.status === 'ACTIVE' ? '#064e3b' : lic.status === 'TRIAL' ? '#78350f' : '#7f1d1d',
                      }}
                    >
                      {lic.status}
                    </span>
                    <div style={{ fontSize: 13, color: '#9ca3af', marginTop: 4 }}>
                      {lic.customerEmail} {lic.customerName ? `(${lic.customerName})` : ''} • Plano: <strong>{lic.plan.name}</strong>
                      {lic.expiresAt ? ` • Expira em: ${new Date(lic.expiresAt).toLocaleDateString('pt-BR')}` : ''}
                    </div>
                  </div>
                  <button
                    onClick={() => handleToggleStatus(lic)}
                    style={{
                      ...btnStyle,
                      background: lic.status === 'REVOKED' ? '#059669' : '#dc2626',
                      height: 34,
                    }}
                  >
                    {lic.status === 'REVOKED' ? 'Reativar' : 'Revogar'}
                  </button>
                </div>

                {lic.activations.length > 0 && (
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid #243044', fontSize: 13 }}>
                    <div style={{ color: '#9ca3af', marginBottom: 6 }}>Máquinas ativadas ({lic.activations.length}/{lic.plan.maxActivations}):</div>
                    {lic.activations.map((act) => (
                      <div key={act.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 0' }}>
                        <span>
                          <strong>{act.product.name}</strong> — {act.machineName || 'Sem nome'} ({act.os || 'SO'}) •{' '}
                          <code>{act.hardwareId.slice(0, 12)}...</code>
                        </span>
                        <button
                          onClick={() => handleRemoveActivation(act.id)}
                          style={{ ...btnStyle, background: '#374151', padding: '4px 10px', fontSize: 12 }}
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
                  <strong>{pl.name}</strong> (<code>{pl.slug}</code>) • Máx. {pl.maxActivations} máquinas • Offline {pl.offlineGraceDays}d • Trial {pl.trialDays}d
                  <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 4 }}>
                    Produtos: {pl.products.map((pp) => pp.product.slug).join(', ')} | Features: {pl.features.join(', ')}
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
    </main>
  );
}
