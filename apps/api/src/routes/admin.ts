import crypto from 'crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { generateLicenseKey } from '../lib/crypto';
import {
  hashPassword,
  signAdminSession,
  verifyAdminSession,
  verifyPassword,
} from '../lib/adminAuth';
import {
  encryptSecret,
  getPublicEmailConfig,
  getRawEmailConfig,
  hashResetCode,
  maskEmail,
  sendLicenseEmail,
  sendPasswordResetCodeEmail,
  sendTestEmail,
  verifyResetCode,
} from '../lib/mailer';

function getActor(request: FastifyRequest): string {
  const header = request.headers['x-admin-actor'];
  if (typeof header === 'string' && header.trim().length > 0) {
    return header.trim();
  }
  return 'admin';
}

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Informe o usuário.'),
  password: z.string().min(1, 'Informe a senha.'),
});

const verifySchema = z.object({
  token: z.string().min(1),
});

const updateCredentialsSchema = z.object({
  token: z.string().min(1),
  currentPassword: z.string().min(1, 'Informe a senha atual.'),
  newUsername: z
    .string()
    .trim()
    .min(3, 'Usuário deve ter ao menos 3 caracteres.')
    .max(50, 'Usuário deve ter no máximo 50 caracteres.')
    .regex(/^[a-zA-Z0-9._@-]+$/, 'Usuário só pode conter letras, números e . _ @ -')
    .optional(),
  newPassword: z
    .string()
    .min(8, 'Nova senha deve ter ao menos 8 caracteres.')
    .max(128, 'Nova senha deve ter no máximo 128 caracteres.')
    .optional(),
});

const forgotPasswordSchema = z.object({
  identifier: z.string().trim().min(1, 'Informe seu usuário ou e-mail de recuperação.'),
});

const resetPasswordSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Informe o código de 6 dígitos.'),
  newPassword: z
    .string()
    .min(8, 'Nova senha deve ter ao menos 8 caracteres.')
    .max(128, 'Nova senha deve ter no máximo 128 caracteres.'),
});

const emailConfigSchema = z.object({
  enabled: z.boolean(),
  host: z.string().trim().max(255).default(''),
  port: z.number().int().min(1).max(65535).default(587),
  secure: z.boolean().default(false),
  username: z.string().trim().max(255).default(''),
  password: z.string().max(255).optional(),
  fromName: z.string().trim().max(120).default('KeyGuard'),
  fromEmail: z.string().trim().max(255).default(''),
  recoveryEmail: z.string().trim().max(255).default(''),
});

const testEmailSchema = z.object({
  to: z.string().trim().email('Informe um e-mail válido para o teste.').optional(),
});

const createProductSchema = z.object({
  slug: z.string().min(2).regex(/^[a-z0-9-]+$/),
  name: z.string().min(2),
  description: z.string().optional(),
});

const createPlanSchema = z.object({
  slug: z.string().min(2).regex(/^[a-z0-9-]+$/),
  name: z.string().min(2),
  maxActivations: z.number().int().min(1).default(2),
  offlineGraceDays: z.number().int().min(0).default(7),
  trialDays: z.number().int().min(1).default(7),
  features: z.array(z.string()).default([]),
  productIds: z.array(z.string()).min(1),
});

const createLicenseSchema = z.object({
  customerEmail: z.string().email(),
  customerName: z.string().optional(),
  planId: z.string().min(1),
  status: z.enum(['ACTIVE', 'TRIAL', 'PAST_DUE', 'REVOKED', 'EXPIRED']).default('ACTIVE'),
  daysValid: z.number().int().min(1).optional(),
  sendEmail: z.boolean().optional().default(true),
});

const updateLicenseSchema = z.object({
  status: z.enum(['ACTIVE', 'TRIAL', 'PAST_DUE', 'REVOKED', 'EXPIRED']).optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  planId: z.string().optional(),
});

export async function adminRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (request, reply) => {
    const adminKey = process.env.ADMIN_API_KEY;
    const provided = request.headers['x-admin-key'];
    if (!adminKey || provided !== adminKey) {
      return reply.code(401).send({ error: 'Não autorizado.' });
    }
  });

  app.post('/auth/login', async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message || 'Dados inválidos.',
      });
    }

    const { username, password } = parsed.data;
    const user = await prisma.adminUser.findUnique({
      where: { username: username.toLowerCase() },
    });

    const valid = user ? await verifyPassword(password, user.passwordHash) : false;
    if (!user || !valid) {
      return reply.code(401).send({ error: 'Usuário ou senha inválidos.' });
    }

    const token = await signAdminSession({
      sub: user.id,
      username: user.username,
      ver: user.tokenVersion,
    });

    await prisma.auditLog.create({
      data: {
        action: 'ADMIN_LOGIN',
        actor: user.username,
      },
    });

    return {
      token,
      user: { id: user.id, username: user.username },
    };
  });

  app.post('/auth/verify', async (request, reply) => {
    const parsed = verifySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(401).send({ valid: false });
    }

    const payload = await verifyAdminSession(parsed.data.token);
    if (!payload) {
      return reply.code(401).send({ valid: false });
    }

    const user = await prisma.adminUser.findUnique({
      where: { id: payload.sub },
    });

    if (!user || user.tokenVersion !== payload.ver) {
      return reply.code(401).send({ valid: false });
    }

    return {
      valid: true,
      user: { id: user.id, username: user.username },
    };
  });

  app.patch('/auth/credentials', async (request, reply) => {
    const parsed = updateCredentialsSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message || 'Dados inválidos.',
      });
    }

    const { token, currentPassword, newUsername, newPassword } = parsed.data;
    const payload = await verifyAdminSession(token);
    if (!payload) {
      return reply.code(401).send({ error: 'Sessão inválida ou expirada.' });
    }

    const user = await prisma.adminUser.findUnique({
      where: { id: payload.sub },
    });
    if (!user || user.tokenVersion !== payload.ver) {
      return reply.code(401).send({ error: 'Sessão inválida ou expirada.' });
    }

    const currentValid = await verifyPassword(currentPassword, user.passwordHash);
    if (!currentValid) {
      return reply.code(400).send({ error: 'Senha atual incorreta.' });
    }

    const targetUsername = newUsername ? newUsername.toLowerCase() : user.username;
    const usernameChanged = targetUsername !== user.username;
    const passwordChanged = Boolean(newPassword);

    if (!usernameChanged && !passwordChanged) {
      return reply.code(400).send({ error: 'Informe um novo usuário ou uma nova senha.' });
    }

    if (usernameChanged) {
      const conflict = await prisma.adminUser.findUnique({
        where: { username: targetUsername },
      });
      if (conflict && conflict.id !== user.id) {
        return reply.code(409).send({ error: 'Este usuário já está em uso.' });
      }
    }

    const updated = await prisma.adminUser.update({
      where: { id: user.id },
      data: {
        username: targetUsername,
        ...(newPassword ? { passwordHash: await hashPassword(newPassword) } : {}),
        tokenVersion: { increment: 1 },
      },
    });

    const newToken = await signAdminSession({
      sub: updated.id,
      username: updated.username,
      ver: updated.tokenVersion,
    });

    await prisma.auditLog.create({
      data: {
        action: 'ADMIN_CREDENTIALS_UPDATED',
        actor: updated.username,
        details: { usernameChanged, passwordChanged },
      },
    });

    return {
      token: newToken,
      user: { id: updated.id, username: updated.username },
    };
  });

  app.post('/auth/forgot-password', async (request, reply) => {
    const parsed = forgotPasswordSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message || 'Dados inválidos.',
      });
    }

    const cfg = await getRawEmailConfig();
    if (!cfg || !cfg.enabled || !cfg.host || !cfg.fromEmail || !cfg.recoveryEmail) {
      return reply.code(400).send({
        error: 'Recuperação por e-mail ainda não está configurada no painel.',
      });
    }

    const user = await prisma.adminUser.findFirst();
    if (!user) {
      return reply.code(400).send({ error: 'Administrador não encontrado.' });
    }

    const recent = await prisma.passwordResetCode.findFirst({
      where: {
        userId: user.id,
        createdAt: { gt: new Date(Date.now() - 60_000) },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (recent) {
      return reply.code(429).send({
        error: 'Aguarde 1 minuto antes de solicitar outro código.',
      });
    }

    const idLower = parsed.data.identifier.toLowerCase();
    const matches =
      idLower === user.username.toLowerCase() ||
      idLower === cfg.recoveryEmail.toLowerCase();

    if (!matches) {
      return {
        ok: true,
        message:
          'Se os dados estiverem corretos, enviamos um código de 6 dígitos para o e-mail de recuperação.',
      };
    }

    await prisma.passwordResetCode.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
    const created = await prisma.passwordResetCode.create({
      data: {
        userId: user.id,
        codeHash: hashResetCode(code),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });

    const result = await sendPasswordResetCodeEmail({
      to: cfg.recoveryEmail,
      username: user.username,
      code,
    });

    if (!result.sent) {
      await prisma.passwordResetCode.update({
        where: { id: created.id },
        data: { usedAt: new Date() },
      });
      return reply.code(502).send({
        error: `Falha ao enviar e-mail: ${result.reason || 'verifique o SMTP.'}`,
      });
    }

    await prisma.auditLog.create({
      data: {
        action: 'ADMIN_PASSWORD_RESET_REQUESTED',
        actor: user.username,
      },
    });

    return {
      ok: true,
      message: `Código de 6 dígitos enviado para ${maskEmail(cfg.recoveryEmail)} (válido por 15 minutos).`,
    };
  });

  app.post('/auth/reset-password', async (request, reply) => {
    const parsed = resetPasswordSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message || 'Dados inválidos.',
      });
    }

    const record = await prisma.passwordResetCode.findFirst({
      where: {
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!record || record.attempts >= 5) {
      return reply.code(400).send({
        error: 'Código inválido ou expirado. Solicite um novo código.',
      });
    }

    if (!verifyResetCode(parsed.data.code, record.codeHash)) {
      await prisma.passwordResetCode.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      return reply.code(400).send({
        error: 'Código incorreto. Verifique o e-mail e tente novamente.',
      });
    }

    const passwordHash = await hashPassword(parsed.data.newPassword);
    const updated = await prisma.$transaction(async (tx) => {
      await tx.passwordResetCode.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      });

      const user = await tx.adminUser.update({
        where: { id: record.userId },
        data: {
          passwordHash,
          tokenVersion: { increment: 1 },
        },
      });

      await tx.auditLog.create({
        data: {
          action: 'ADMIN_PASSWORD_RESET_COMPLETED',
          actor: user.username,
        },
      });

      return user;
    });

    return { ok: true, username: updated.username };
  });

  app.get('/email/config', async () => {
    return getPublicEmailConfig();
  });

  app.put('/email/config', async (request, reply) => {
    const parsed = emailConfigSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message || 'Dados de e-mail inválidos.',
      });
    }

    const data = parsed.data;
    if (data.enabled) {
      if (!data.host) {
        return reply.code(400).send({ error: 'Informe o servidor SMTP.' });
      }
      if (!z.string().email().safeParse(data.fromEmail).success) {
        return reply.code(400).send({ error: 'Informe um e-mail remetente válido.' });
      }
    } else if (data.fromEmail && !z.string().email().safeParse(data.fromEmail).success) {
      return reply.code(400).send({ error: 'E-mail remetente inválido.' });
    }

    if (data.recoveryEmail && !z.string().email().safeParse(data.recoveryEmail).success) {
      return reply.code(400).send({ error: 'E-mail de recuperação inválido.' });
    }

    const existing = await getRawEmailConfig();
    const passwordEnc =
      data.password && data.password.length > 0
        ? encryptSecret(data.password)
        : existing?.passwordEnc || '';

    await prisma.emailConfig.upsert({
      where: { id: 'default' },
      create: {
        id: 'default',
        enabled: data.enabled,
        host: data.host,
        port: data.port,
        secure: data.secure,
        username: data.username,
        passwordEnc,
        fromName: data.fromName || 'KeyGuard',
        fromEmail: data.fromEmail,
        recoveryEmail: data.recoveryEmail,
      },
      update: {
        enabled: data.enabled,
        host: data.host,
        port: data.port,
        secure: data.secure,
        username: data.username,
        passwordEnc,
        fromName: data.fromName || 'KeyGuard',
        fromEmail: data.fromEmail,
        recoveryEmail: data.recoveryEmail,
      },
    });

    await prisma.auditLog.create({
      data: {
        action: 'EMAIL_CONFIG_UPDATED',
        actor: getActor(request),
        details: {
          enabled: data.enabled,
          host: data.host,
          port: data.port,
          secure: data.secure,
          passwordUpdated: Boolean(data.password && data.password.length > 0),
        },
      },
    });

    return getPublicEmailConfig();
  });

  app.post('/email/test', async (request, reply) => {
    const parsed = testEmailSchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message || 'E-mail de destino inválido.',
      });
    }

    const cfg = await getRawEmailConfig();
    const target = parsed.data.to || cfg?.recoveryEmail || cfg?.fromEmail || '';
    if (!target) {
      return reply.code(400).send({
        error: 'Informe um e-mail de destino para o teste.',
      });
    }

    const result = await sendTestEmail(target);
    if (!result.sent) {
      return reply.code(502).send({
        error: result.reason || 'Falha ao enviar e-mail de teste.',
      });
    }

    await prisma.auditLog.create({
      data: {
        action: 'EMAIL_TEST_SENT',
        actor: getActor(request),
        details: { to: target },
      },
    });

    return { ok: true, to: target };
  });

  app.get('/overview', async () => {
    const [totalLicenses, activeLicenses, trialLicenses, totalActivations, totalProducts] =
      await Promise.all([
        prisma.license.count(),
        prisma.license.count({ where: { status: 'ACTIVE' } }),
        prisma.license.count({ where: { status: 'TRIAL' } }),
        prisma.activation.count(),
        prisma.product.count(),
      ]);

    return {
      totalLicenses,
      activeLicenses,
      trialLicenses,
      totalActivations,
      totalProducts,
    };
  });

  app.get('/products', async () => {
    return prisma.product.findMany({
      orderBy: { createdAt: 'asc' },
      include: { _count: { select: { activations: true, plans: true } } },
    });
  });

  app.post('/products', async (request, reply) => {
    const body = createProductSchema.parse(request.body);
    const product = await prisma.product.create({ data: body });
    return reply.code(201).send(product);
  });

  app.get('/plans', async () => {
    return prisma.plan.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        products: { include: { product: true } },
        _count: { select: { licenses: true } },
      },
    });
  });

  app.post('/plans', async (request, reply) => {
    const body = createPlanSchema.parse(request.body);
    const plan = await prisma.plan.create({
      data: {
        slug: body.slug,
        name: body.name,
        maxActivations: body.maxActivations,
        offlineGraceDays: body.offlineGraceDays,
        trialDays: body.trialDays,
        features: body.features,
        products: {
          create: body.productIds.map((productId) => ({ productId })),
        },
      },
      include: { products: { include: { product: true } } },
    });
    return reply.code(201).send(plan);
  });

  app.get('/licenses', async () => {
    return prisma.license.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        plan: { include: { products: { include: { product: true } } } },
        activations: { include: { product: true } },
      },
    });
  });

  app.post('/licenses', async (request, reply) => {
    const body = createLicenseSchema.parse(request.body);
    const expiresAt = body.daysValid
      ? new Date(Date.now() + body.daysValid * 24 * 60 * 60 * 1000)
      : null;

    const license = await prisma.license.create({
      data: {
        key: generateLicenseKey('KG'),
        customerEmail: body.customerEmail,
        customerName: body.customerName,
        planId: body.planId,
        status: body.status,
        expiresAt,
      },
      include: {
        plan: { include: { products: { include: { product: true } } } },
        activations: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        licenseId: license.id,
        action: 'LICENSE_CREATED_ADMIN',
        actor: getActor(request),
        details: { customerEmail: body.customerEmail, planId: body.planId },
      },
    });

    let emailStatus: { sent: boolean; reason?: string } | null = null;
    if (body.sendEmail) {
      const cfg = await getRawEmailConfig();
      const emailResult = await sendLicenseEmail({
        to: license.customerEmail,
        customerName: license.customerName,
        licenseKey: license.key,
        planName: license.plan.name,
        products: license.plan.products.map((pp) => pp.product.name),
        expiresAt: license.expiresAt,
        maxActivations: license.plan.maxActivations,
      });
      emailStatus = emailResult;

      if (emailResult.sent) {
        await prisma.auditLog.create({
          data: {
            licenseId: license.id,
            action: 'LICENSE_EMAIL_SENT',
            actor: getActor(request),
            details: { to: license.customerEmail },
          },
        });
      } else if (cfg?.enabled) {
        await prisma.auditLog.create({
          data: {
            licenseId: license.id,
            action: 'LICENSE_EMAIL_FAILED',
            actor: getActor(request),
            details: { to: license.customerEmail, reason: emailResult.reason },
          },
        });
      }
    }

    return reply.code(201).send({ ...license, emailStatus });
  });

  app.post('/licenses/:id/resend-email', async (request, reply) => {
    const { id } = request.params as { id: string };
    const license = await prisma.license.findUnique({
      where: { id },
      include: {
        plan: { include: { products: { include: { product: true } } } },
      },
    });

    if (!license) {
      return reply.code(404).send({ error: 'Licença não encontrada.' });
    }

    const emailResult = await sendLicenseEmail({
      to: license.customerEmail,
      customerName: license.customerName,
      licenseKey: license.key,
      planName: license.plan.name,
      products: license.plan.products.map((pp) => pp.product.name),
      expiresAt: license.expiresAt,
      maxActivations: license.plan.maxActivations,
    });

    if (!emailResult.sent) {
      await prisma.auditLog.create({
        data: {
          licenseId: license.id,
          action: 'LICENSE_EMAIL_FAILED',
          actor: getActor(request),
          details: { to: license.customerEmail, reason: emailResult.reason },
        },
      });
      return reply.code(502).send({
        error: emailResult.reason || 'Não foi possível enviar o e-mail.',
      });
    }

    await prisma.auditLog.create({
      data: {
        licenseId: license.id,
        action: 'LICENSE_EMAIL_RESENT',
        actor: getActor(request),
        details: { to: license.customerEmail },
      },
    });

    return { ok: true, to: license.customerEmail };
  });

  app.patch('/licenses/:id', async (request) => {
    const { id } = request.params as { id: string };
    const body = updateLicenseSchema.parse(request.body);

    const updated = await prisma.license.update({
      where: { id },
      data: {
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.planId !== undefined ? { planId: body.planId } : {}),
        ...(body.expiresAt !== undefined
          ? { expiresAt: body.expiresAt ? new Date(body.expiresAt) : null }
          : {}),
      },
    });

    await prisma.auditLog.create({
      data: {
        licenseId: id,
        action: 'LICENSE_UPDATED_ADMIN',
        actor: getActor(request),
        details: body,
      },
    });

    return updated;
  });

  app.delete('/activations/:id', async (request) => {
    const { id } = request.params as { id: string };
    const activation = await prisma.activation.delete({ where: { id } });

    await prisma.auditLog.create({
      data: {
        licenseId: activation.licenseId,
        action: 'ACTIVATION_REVOKED_ADMIN',
        actor: getActor(request),
        details: { hardwareId: activation.hardwareId },
      },
    });

    return { ok: true };
  });

  app.get('/logs', async () => {
    return prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  });
}
