import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { generateLicenseKey, getPublicKeyPem, signLicenseToken } from '../lib/crypto';
import { getRawEmailConfig, sendLicenseRequestSupportEmail } from '../lib/mailer';

const trialSchema = z.object({
  productSlug: z.string().min(1),
  hardwareId: z.string().min(8),
  machineName: z.string().optional(),
  os: z.string().optional(),
  customerEmail: z.string().email().optional(),
});

const licenseActionSchema = z.object({
  licenseKey: z.string().min(5),
  productSlug: z.string().min(1),
  hardwareId: z.string().min(8),
  machineName: z.string().optional(),
  os: z.string().optional(),
});

const licenseRequestSchema = z.object({
  productSlug: z.string().trim().min(1),
  hardwareId: z.string().trim().min(8),
  companyName: z.string().trim().min(2, 'Informe o nome da empresa ou cliente.').max(120),
  contactEmail: z.string().trim().email('Informe um e-mail válido.').optional().or(z.literal('')),
  contactPhone: z.string().trim().max(40).optional(),
  notes: z.string().trim().max(500).optional(),
  machineName: z.string().trim().max(120).optional(),
  os: z.string().trim().max(120).optional(),
});

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

async function buildSignedTokenResponse(licenseId: string, hardwareId: string) {
  const license = await prisma.license.findUniqueOrThrow({
    where: { id: licenseId },
    include: {
      plan: {
        include: {
          products: { include: { product: true } },
        },
      },
    },
  });

  const now = new Date();
  const offlineUntil = addDays(now, license.plan.offlineGraceDays);
  const productSlugs = license.plan.products.map((pp) => pp.product.slug);

  const token = await signLicenseToken({
    licenseId: license.id,
    licenseKey: license.key,
    plan: license.plan.slug,
    status: license.status,
    products: productSlugs,
    features: license.plan.features,
    hardwareId,
    expiresAt: license.expiresAt ? license.expiresAt.toISOString() : null,
    offlineUntil: offlineUntil.toISOString(),
    issuedAt: now.toISOString(),
  });

  return {
    token,
    license: {
      key: license.key,
      status: license.status,
      plan: license.plan.slug,
      products: productSlugs,
      features: license.plan.features,
      expiresAt: license.expiresAt?.toISOString() ?? null,
      offlineUntil: offlineUntil.toISOString(),
    },
  };
}

function checkLicenseUsable(license: { status: string; expiresAt: Date | null }): string | null {
  if (license.status === 'REVOKED') return 'Licença revogada.';
  if (license.status === 'PAST_DUE') return 'Assinatura com pagamento pendente.';
  if (license.status === 'EXPIRED') return 'Licença expirada.';
  if (license.expiresAt && license.expiresAt.getTime() < Date.now()) {
    return 'Licença expirada.';
  }
  return null;
}

export async function publicRoutes(app: FastifyInstance) {
  app.get('/public-key', async () => ({
    algorithm: 'Ed25519',
    publicKeyPem: getPublicKeyPem(),
  }));

  app.post('/trials/start', async (request, reply) => {
    const body = trialSchema.parse(request.body);

    const product = await prisma.product.findUnique({
      where: { slug: body.productSlug },
      include: {
        plans: {
          include: { plan: true },
        },
      },
    });

    if (!product) {
      return reply.code(404).send({ error: 'Produto não encontrado.' });
    }

    const existingTrial = await prisma.trialRecord.findUnique({
      where: {
        productId_hardwareId: {
          productId: product.id,
          hardwareId: body.hardwareId,
        },
      },
    });

    if (existingTrial) {
      return reply.code(409).send({
        error: 'Período de avaliação já utilizado neste computador para este produto.',
      });
    }

    const plan = product.plans[0]?.plan;
    if (!plan) {
      return reply.code(400).send({ error: 'Nenhum plano configurado para este produto.' });
    }

    const expiresAt = addDays(new Date(), plan.trialDays || 7);

    const license = await prisma.$transaction(async (tx) => {
      const created = await tx.license.create({
        data: {
          key: generateLicenseKey('TRIAL'),
          customerEmail: body.customerEmail || `trial+${body.hardwareId.slice(0, 8)}@local`,
          planId: plan.id,
          status: 'TRIAL',
          expiresAt,
        },
      });

      await tx.trialRecord.create({
        data: {
          productId: product.id,
          hardwareId: body.hardwareId,
          licenseId: created.id,
        },
      });

      await tx.activation.create({
        data: {
          licenseId: created.id,
          productId: product.id,
          hardwareId: body.hardwareId,
          machineName: body.machineName,
          os: body.os,
        },
      });

      await tx.auditLog.create({
        data: {
          licenseId: created.id,
          action: 'TRIAL_STARTED',
          actor: body.hardwareId,
          details: { productSlug: body.productSlug, machineName: body.machineName },
        },
      });

      return created;
    });

    return buildSignedTokenResponse(license.id, body.hardwareId);
  });

  app.post('/licenses/activate', async (request, reply) => {
    const body = licenseActionSchema.parse(request.body);

    const license = await prisma.license.findUnique({
      where: { key: body.licenseKey.trim().toUpperCase() },
      include: {
        plan: { include: { products: { include: { product: true } } } },
        activations: true,
      },
    });

    if (!license) {
      return reply.code(404).send({ error: 'Chave de licença não encontrada.' });
    }

    const unusableReason = checkLicenseUsable(license);
    if (unusableReason) {
      return reply.code(403).send({ error: unusableReason });
    }

    const targetProduct = license.plan.products.find(
      (pp) => pp.product.slug === body.productSlug
    )?.product;

    if (!targetProduct) {
      return reply.code(403).send({
        error: `Esta licença não dá acesso ao produto "${body.productSlug}".`,
      });
    }

    const alreadyActivated = license.activations.find(
      (a) => a.productId === targetProduct.id && a.hardwareId === body.hardwareId
    );

    if (!alreadyActivated) {
      const distinctMachines = new Set(license.activations.map((a) => a.hardwareId));
      if (!distinctMachines.has(body.hardwareId) && distinctMachines.size >= license.plan.maxActivations) {
        return reply.code(409).send({
          error: `Limite de ${license.plan.maxActivations} máquina(s) atingido. Desative uma máquina antiga para continuar.`,
        });
      }

      await prisma.activation.create({
        data: {
          licenseId: license.id,
          productId: targetProduct.id,
          hardwareId: body.hardwareId,
          machineName: body.machineName,
          os: body.os,
        },
      });

      await prisma.auditLog.create({
        data: {
          licenseId: license.id,
          action: 'LICENSE_ACTIVATED',
          actor: body.hardwareId,
          details: { productSlug: body.productSlug, machineName: body.machineName },
        },
      });
    } else {
      await prisma.activation.update({
        where: { id: alreadyActivated.id },
        data: { lastHeartbeatAt: new Date(), machineName: body.machineName ?? alreadyActivated.machineName },
      });
    }

    return buildSignedTokenResponse(license.id, body.hardwareId);
  });

  app.post('/licenses/validate', async (request, reply) => {
    const body = licenseActionSchema.parse(request.body);

    const license = await prisma.license.findUnique({
      where: { key: body.licenseKey.trim().toUpperCase() },
      include: {
        plan: { include: { products: { include: { product: true } } } },
        activations: true,
      },
    });

    if (!license) {
      return reply.code(404).send({ error: 'Licença não encontrada.' });
    }

    const unusableReason = checkLicenseUsable(license);
    if (unusableReason) {
      return reply.code(403).send({ error: unusableReason });
    }

    const targetProduct = license.plan.products.find(
      (pp) => pp.product.slug === body.productSlug
    )?.product;

    if (!targetProduct) {
      return reply.code(403).send({ error: 'Produto não autorizado por esta licença.' });
    }

    const activation = license.activations.find(
      (a) => a.productId === targetProduct.id && a.hardwareId === body.hardwareId
    );

    if (!activation) {
      return reply.code(403).send({ error: 'Esta máquina não está ativada para esta licença.' });
    }

    await prisma.activation.update({
      where: { id: activation.id },
      data: { lastHeartbeatAt: new Date() },
    });

    return buildSignedTokenResponse(license.id, body.hardwareId);
  });

  app.post('/licenses/deactivate', async (request, reply) => {
    const body = licenseActionSchema.parse(request.body);

    const license = await prisma.license.findUnique({
      where: { key: body.licenseKey.trim().toUpperCase() },
    });

    if (!license) {
      return reply.code(404).send({ error: 'Licença não encontrada.' });
    }

    const product = await prisma.product.findUnique({
      where: { slug: body.productSlug },
    });

    if (!product) {
      return reply.code(404).send({ error: 'Produto não encontrado.' });
    }

    await prisma.activation.deleteMany({
      where: {
        licenseId: license.id,
        productId: product.id,
        hardwareId: body.hardwareId,
      },
    });

    await prisma.auditLog.create({
      data: {
        licenseId: license.id,
        action: 'LICENSE_DEACTIVATED',
        actor: body.hardwareId,
        details: { productSlug: body.productSlug },
      },
    });

    return { ok: true, message: 'Máquina desativada com sucesso.' };
  });

  app.post('/licenses/request', async (request, reply) => {
    const parsed = licenseRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message || 'Dados inválidos.',
      });
    }

    const body = parsed.data;
    const hasEmail = Boolean(body.contactEmail && body.contactEmail.trim().length > 0);
    const hasPhone = Boolean(body.contactPhone && body.contactPhone.trim().length > 0);
    if (!hasEmail && !hasPhone) {
      return reply.code(400).send({
        error: 'Informe um e-mail ou telefone/WhatsApp para contato.',
      });
    }

    const product = await prisma.product.findUnique({
      where: { slug: body.productSlug },
    });
    if (!product) {
      return reply.code(404).send({ error: 'Produto não encontrado.' });
    }

    const recentRequest = await prisma.auditLog.findFirst({
      where: {
        action: 'LICENSE_REQUESTED_SUPPORT',
        actor: body.hardwareId,
        createdAt: { gt: new Date(Date.now() - 5 * 60 * 1000) },
      },
    });
    if (recentRequest) {
      return reply.code(429).send({
        error: 'Já recebemos uma solicitação recente deste computador. Aguarde alguns minutos.',
      });
    }

    await prisma.auditLog.create({
      data: {
        action: 'LICENSE_REQUESTED_SUPPORT',
        actor: body.hardwareId,
        details: {
          productSlug: product.slug,
          productName: product.name,
          companyName: body.companyName,
          contactEmail: body.contactEmail || null,
          contactPhone: body.contactPhone || null,
          machineName: body.machineName || null,
          os: body.os || null,
          notes: body.notes || null,
        },
      },
    });

    const cfg = await getRawEmailConfig();
    const supportTo = cfg?.recoveryEmail || cfg?.fromEmail || '';

    if (cfg?.enabled && supportTo) {
      const result = await sendLicenseRequestSupportEmail({
        to: supportTo,
        productSlug: product.slug,
        productName: product.name,
        companyName: body.companyName,
        contactEmail: body.contactEmail || undefined,
        contactPhone: body.contactPhone || undefined,
        notes: body.notes || undefined,
        hardwareId: body.hardwareId,
        machineName: body.machineName,
        os: body.os,
      });

      if (!result.sent) {
        await prisma.auditLog.create({
          data: {
            action: 'LICENSE_REQUEST_EMAIL_FAILED',
            actor: body.hardwareId,
            details: { reason: result.reason },
          },
        });
        return reply.code(502).send({
          error: 'Pedido registrado no painel, mas houve falha ao enviar e-mail ao suporte.',
        });
      }

      return {
        ok: true,
        emailed: true,
        message:
          'Solicitação enviada ao suporte! Assim que receber o código KG-..., digite-o acima para liberar.',
      };
    }

    return {
      ok: true,
      emailed: false,
      message:
        'Solicitação registrada no painel KeyGuard! (Para receber também por e-mail, ative o SMTP na aba E-mail/SMTP do KeyGuard.)',
    };
  });
}
