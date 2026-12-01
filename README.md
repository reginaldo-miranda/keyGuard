# KeyGuard — Sistema de Controle de Licenças Multi-Produto

Plataforma própria de licenciamento para aplicações Desktop (Electron / Tauri) com:
- **Multi-produto & Combos:** gerencia vários sistemas distintos no mesmo servidor.
- **Validação Online + Carência Offline:** tokens assinados com **Ed25519** (`EdDSA`).
- **Vinculação por Hardware ID:** limite configurável de máquinas por licença, com desativação pelo usuário.
- **Trials, Assinaturas e Feature Flags:** controle granular por plano.
- **Webhooks de Pagamento:** adaptadores prontos para **Asaas**, **Mercado Pago** e **Stripe** com idempotência.

## Estrutura

- `apps/api`: API REST em Fastify + TypeScript + Prisma + PostgreSQL.
- `apps/admin`: Painel Administrativo em Next.js.
- `packages/sdk`: SDK `@keyguard/sdk` para embutir nos aplicativos Desktop.

## Como rodar com Docker

1. Copie `.env.example` para `.env` (já criado para desenvolvimento local) e ajuste se necessário.
2. Suba os containers:
   ```bash
   docker compose up -d --build
   ```
3. Acesse:
   - API: `http://localhost:4000/health`
   - Painel Admin: `http://localhost:3000`
   - PostgreSQL: `localhost:5433`
