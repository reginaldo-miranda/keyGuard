import { prisma } from './lib/prisma';

export async function ensureInitialSeed(): Promise<void> {
  const productCount = await prisma.product.count();
  if (productCount > 0) return;

  const sysA = await prisma.product.create({
    data: { slug: 'sistema-a', name: 'Sistema A', description: 'Aplicação Desktop A' },
  });
  const sysB = await prisma.product.create({
    data: { slug: 'sistema-b', name: 'Sistema B', description: 'Aplicação Desktop B' },
  });
  const sysC = await prisma.product.create({
    data: { slug: 'sistema-c', name: 'Sistema C', description: 'Aplicação Desktop C' },
  });

  await prisma.plan.create({
    data: {
      slug: 'pro-sistema-a',
      name: 'Pro — Sistema A',
      maxActivations: 2,
      offlineGraceDays: 7,
      trialDays: 7,
      features: ['core', 'export_pdf', 'multi_empresa'],
      products: { create: [{ productId: sysA.id }] },
    },
  });

  await prisma.plan.create({
    data: {
      slug: 'pro-sistema-b',
      name: 'Pro — Sistema B',
      maxActivations: 2,
      offlineGraceDays: 7,
      trialDays: 7,
      features: ['core', 'relatorios_avancados'],
      products: { create: [{ productId: sysB.id }] },
    },
  });

  await prisma.plan.create({
    data: {
      slug: 'pro-sistema-c',
      name: 'Pro — Sistema C',
      maxActivations: 2,
      offlineGraceDays: 7,
      trialDays: 7,
      features: ['core', 'api_sync'],
      products: { create: [{ productId: sysC.id }] },
    },
  });

  await prisma.plan.create({
    data: {
      slug: 'suite-combo',
      name: 'Suíte Combo (3 Sistemas)',
      maxActivations: 3,
      offlineGraceDays: 7,
      trialDays: 14,
      features: ['core', 'export_pdf', 'multi_empresa', 'relatorios_avancados', 'api_sync'],
      products: {
        create: [
          { productId: sysA.id },
          { productId: sysB.id },
          { productId: sysC.id },
        ],
      },
    },
  });

  console.log('[KeyGuard] Seed inicial criado: sistema-a, sistema-b, sistema-c + planos.');
}
