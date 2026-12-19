import { prisma } from './lib/prisma';
import { hashPassword } from './lib/adminAuth';

export async function ensureAdminUserSeed(): Promise<void> {
  const adminCount = await prisma.adminUser.count();
  if (adminCount > 0) return;

  const username = (process.env.ADMIN_INITIAL_USERNAME || 'admin').trim().toLowerCase();
  const password = process.env.ADMIN_INITIAL_PASSWORD || 'admin123456';
  const passwordHash = await hashPassword(password);

  await prisma.adminUser.create({
    data: {
      username,
      passwordHash,
    },
  });

  console.log(`[KeyGuard] Usuário administrador inicial criado: ${username}`);
}

export async function ensureInitialSeed(): Promise<void> {
  await ensureAdminUserSeed();

  const productCount = await prisma.product.count();
  if (productCount > 0) return;

  const barcash = await prisma.product.create({
    data: { slug: 'barcash', name: 'BarCash', description: 'Sistema PDV e gestão para bares e restaurantes' },
  });
  const erp = await prisma.product.create({
    data: { slug: 'erp', name: 'ERP', description: 'Sistema ERP completo' },
  });
  const erpPet = await prisma.product.create({
    data: { slug: 'erp-pet', name: 'ERP Pet', description: 'Sistema de gestão para pet shops e clínicas veterinárias' },
  });
  const contabil = await prisma.product.create({
    data: { slug: 'contabil', name: 'Contábil', description: 'Sistema de gestão contábil' },
  });

  await prisma.plan.create({
    data: {
      slug: 'pro-barcash',
      name: 'Pro — BarCash',
      maxActivations: 2,
      offlineGraceDays: 7,
      trialDays: 7,
      features: ['core', 'nfce', 'cardapio_digital'],
      products: { create: [{ productId: barcash.id }] },
    },
  });

  await prisma.plan.create({
    data: {
      slug: 'pro-erp',
      name: 'Pro — ERP',
      maxActivations: 3,
      offlineGraceDays: 7,
      trialDays: 7,
      features: ['core', 'nfe', 'integracoes', 'multi_empresa'],
      products: { create: [{ productId: erp.id }] },
    },
  });

  await prisma.plan.create({
    data: {
      slug: 'pro-erp-pet',
      name: 'Pro — ERP Pet',
      maxActivations: 2,
      offlineGraceDays: 7,
      trialDays: 7,
      features: ['core', 'nfe', 'agenda_pet'],
      products: { create: [{ productId: erpPet.id }] },
    },
  });

  await prisma.plan.create({
    data: {
      slug: 'pro-contabil',
      name: 'Pro — Contábil',
      maxActivations: 2,
      offlineGraceDays: 7,
      trialDays: 7,
      features: ['core', 'relatorios_avancados'],
      products: { create: [{ productId: contabil.id }] },
    },
  });

  await prisma.plan.create({
    data: {
      slug: 'suite-completa',
      name: 'Suíte Completa (Todos os Sistemas)',
      maxActivations: 5,
      offlineGraceDays: 7,
      trialDays: 14,
      features: ['core', 'nfe', 'nfce', 'integracoes', 'multi_empresa', 'relatorios_avancados'],
      products: {
        create: [
          { productId: barcash.id },
          { productId: erp.id },
          { productId: erpPet.id },
          { productId: contabil.id },
        ],
      },
    },
  });

  console.log('[KeyGuard] Seed inicial criado: barcash, erp, erp-pet, contabil + planos.');
}
